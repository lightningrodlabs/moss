import {
  asyncDerived,
  asyncDeriveStore,
  asyncReadable,
  completed,
  derived,
  get,
  lazyLoad,
  manualReloadStore,
  mapAndJoin,
  pipe,
  Readable,
  readable,
  toPromise,
  Unsubscriber,
  Writable,
  writable,
} from '@holochain-open-dev/stores';
import { GetonlyMap, pickBy, slice } from '@holochain-open-dev/utils';
import { groupsShownInCrossGroupView } from './self/cross-group/shown-groups.js';
import {
  ActionHash,
  AdminWebsocket,
  AgentPubKeyB64,
  AppAuthenticationToken,
  AppInfo,
  AppStatusFilter,
  AppWebsocket,
  decodeHashFromBase64,
  DnaHash,
  DnaHashB64,
  DnaHashMap,
  encodeHashToBase64,
  EntryHash,
  EntryHashB64,
  HoloHashMap,
  InstalledAppId,
  LazyHoloHashMap,
  ProvisionedCell,
  RoleSettingsMap,
  WsClient,
} from '@holochain/client';
import {
  AppletHash,
  AppletId,
  CreatableName,
  CreatableResult,
  CreatableType,
  deStringifyWal,
  GroupProfile as GroupProfilePartial,
  IframeKind,
  NULL_HASH,
  FrameNotification,
  ParentToAppletMessage,
  ProfilesLocation,
  UiHints,
  WAL,
  WeaveLocation,
  ZomeCallLogInfo,
} from '@theweave/api';
import { GroupFiles } from './groups/file-transfer/group-files.js';
import { foyerImageStore } from './groups/foyer-image-store.js';
import { GroupStore } from './groups/group-store.js';
import { DnaLocation, HrlLocation, locateHrl } from './processes/hrl/locate-hrl.js';
import {
  ConductorInfo,
  getAllAppAssetsInfos,
  getAppletDevPort,
  getGroupProfile,
  getToolIcon,
  installGroupHapp,
  joinGroup,
  silentExportGroupsData,
  storeGroupProfile,
} from './electron-api.js';
import {
  devModeToolLibraryFromDevConfig,
  encodeAndStringify,
  findAppForDnaHash,
  getNotificationState,
  sortVersionsDescending,
  storeAppletNotifications,
  validateWal,
  onlineDebugLog,
  safeSetInterval,
} from './utils.js';
import { NetworkMetricsPoller } from './network/network-metrics-poller.js';
import { AppletStore } from './applets/applet-store.js';
import { ToolHostUnavailableError } from './applets/host-timeout.js';
import {
  mergeSearchHits,
  MossSearchHit,
  rankSearchHits,
  sanitizeSearchEntries,
  SEARCH_HIT_LIMIT,
  SEARCH_MATCH_LIMIT,
  withoutAssetInfo,
} from './search/search-hits.js';
import {
  classifySearchError,
  formatSearchReport,
  SearchOutcome,
  SearchReport,
} from './search/search-report.js';
import { toolLibraryFetch } from './tool-library/library-fetch.js';
import {
  AppHashes,
  AppletInstallProgress,
  AssetSource,
  DeveloperCollective,
  DeveloperCollectiveToolList,
  DistributionInfo,
  ResourceLocation,
  TDistributionInfo,
  ToolCompatibilityId,
  ToolInfoAndVersions,
  WeaveDevConfig,
} from '@theweave/moss-types';
import {
  appIdFromAppletHash,
  appIdFromAppletId,
  appletHashFromAppId,
  appletIdFromAppId,
  createAppWebsocket,
  deriveToolCompatibilityId,
  getLatestVersionFromToolInfo,
  instrumentZomeCallLogging,
  isAppDisabled,
  isAppRunning,
  rolesSettingsFor,
  toolCompatibilityIdFromDistInfo,
  toolCompatibilityIdFromDistInfoString,
} from '@theweave/utils';
import { Value } from '@sinclair/typebox/value';
import {
  CallbackWithId,
  MossEvent,
  MossEventMap,
  MossNotification,
  NotificationOptions,
  NotificationSource,
  ToolAndCurationInfo,
  ToolInfoAndLatestVersion,
} from './types.js';
import { Applet, AssetsClient, GroupClient, GroupProfile } from '@theweave/group-client';
import { fromUint8Array } from 'js-base64';
import { encode } from '@msgpack/msgpack';
import { AssetViewerState, DashboardState } from './app/main-dashboard.js';
import { PersistedStore, SectionReadStates } from './persisted-store.js';
import { MossCache } from './cache.js';
import { groupsByTool, type InstalledTool } from './tool-library/installed-groups.js';
import { compareVersions } from 'compare-versions';
import { IframeStore } from './iframe-store.js';
import { notificationAudio } from './services/notification-audio.js';

export class LazyMap<K, V> implements GetonlyMap<K, V> {
  map = new Map<K, V>();

  constructor(protected newValue: (hash: K) => V) {}

  get(hash: K): V {
    if (!this.map.has(hash)) {
      this.map.set(hash, this.newValue(hash));
    }
    return this.map.get(hash)!;
  }
}

export type SearchStatus = 'complete' | 'loading';

type ZomeCallLogInfoExtended = {
  info: ZomeCallLogInfo;
  subType?: string;
};

export type ZomeCallCounts = {
  firstCall: number;
  totalCounts: number;
  functionCalls: Record<
    string,
    {
      timestamp: number;
      durationMs: number;
      iframeType?: string;
    }[]
  >;
};

export type WalInPocket = {
  addedAt: number;
  wal: string;
};

export type DevModeToolLibrary = {
  tools: ToolAndCurationInfo[];
  devCollective: DeveloperCollective;
};

function getNotificationFeedEntryId({ source, notification }: MossNotification): string {
  const sourceKey =
    source.type === 'applet' ? `applet:${source.appletId}` : `group:${source.groupDnaHash}`;

  return `${sourceKey}:${encodeAndStringify(notification)}`;
}

export class MossStore {
  /** Shared dumpNetworkMetrics polling for the debugging panel and group sync screens. */
  networkMetricsPoller = new NetworkMetricsPoller(
    async (appId) => (await this.getAppClient(appId))[0],
    (tick, intervalMs) => {
      const handle = safeSetInterval({
        name: 'networkMetricsPoller',
        fn: tick,
        intervalMs,
        runImmediately: true,
      });
      return () => handle.cancel();
    },
    2000,
  );

  constructor(
    public adminWebsocket: AdminWebsocket,
    public conductorInfo: ConductorInfo,
    // public toolsLibraryStore: ToolsLibraryStore,
    public appletDevConfig: WeaveDevConfig | undefined,
  ) {
    this.myLatestActivity = Date.now();
    this.version = conductorInfo.moss_version;
    this.isAppletDev = !!appletDevConfig;
    if (appletDevConfig) this.devModeToolLibrary = devModeToolLibraryFromDevConfig(appletDevConfig);

    foyerImageStore().prepare();

    // Preload notification sounds
    notificationAudio.preloadBuiltinSounds();
    const soundSettings = this.persistedStore.notificationSoundSettings.value();
    notificationAudio.preloadCustomSounds(soundSettings.customSounds);
  }

  /**
   * Moss version number
   */
  version: string;

  persistedStore: PersistedStore = new PersistedStore();

  private _groupFiles = new DnaHashMap<GroupFiles>();

  /**
   * The files that a group exchanges. They live here because a GroupStore is
   * replaced whenever groups or Tools change, and offers and downloads must
   * outlast that. Each new GroupStore passes its client.
   */
  groupFiles(groupDnaHash: DnaHash, groupClient: GroupClient): GroupFiles {
    let files = this._groupFiles.get(groupDnaHash);
    if (files) {
      files.use(groupClient);
    } else {
      files = new GroupFiles(groupClient);
      this._groupFiles.set(groupDnaHash, files);
    }
    return files;
  }

  mossCache: MossCache = new MossCache();

  /**
   * --------------------------------------------------------------------------
   * Applet Dev Mode Related Logic
   * --------------------------------------------------------------------------
   */

  public isAppletDev: boolean;

  public devModeToolLibrary: DevModeToolLibrary | undefined;

  /**
   * Ports of applets running with hot-reloading in dev mode
   */
  _appletDevPorts: Record<AppletId, number> = {};

  async getAppletDevPort(iframeKind: IframeKind) {
    let appletId: AppletId;
    if (iframeKind.type === 'applet') {
      appletId = encodeHashToBase64(iframeKind.appletHash);
    } else {
      const applets: Record<EntryHashB64, [AppAuthenticationToken, ProfilesLocation]> =
        await toPromise(this.appletsForToolId.get(iframeKind.toolCompatibilityId));
      const appletIds = Object.keys(applets);
      if (appletIds.length === 0)
        throw new Error(
          'Failed to get applet dev port: No applet found for the given ToolCompatibilityId',
        );
      appletId = appletIds[0];
    }

    const maybePort = this._appletDevPorts[appletId];
    if (maybePort) return maybePort;
    const port = await getAppletDevPort(appIdFromAppletId(appletId));
    const appletPorts = this._appletDevPorts;
    appletPorts[appletId] = port;
    this._appletDevPorts = appletPorts;
    return port;
  }

  /**
   * --------------------------------------------------------------------------
   * iframe references and logic to post messages to them
   * --------------------------------------------------------------------------
   */

  iframeStore = new IframeStore();

  /**
   * --------------------------------------------------------------------------
   * Peer Status Related Logic
   * --------------------------------------------------------------------------
   */

  /**
   * Timestamp of when the latest user activity has been detected in Moss
   * (mouse movement, keypress, ...). This value is being updated in the
   * MossApp component through event listeners and used to derive one's
   * "online status" to be sent to other peers
   */
  myLatestActivity: number;

  _tzUtcOffset: number | undefined;

  tzUtcOffset(): number {
    return this._tzUtcOffset ? this._tzUtcOffset : new Date().getTimezoneOffset();
  }

  /**
   * --------------------------------------------------------------------------
   * Moss Event Logic
   * --------------------------------------------------------------------------
   */

  _eventCallbacks: Record<MossEvent, CallbackWithId[]> = { 'open-asset': [] };

  emit(event: MossEvent, detail: MossEventMap[MossEvent]): void {
    const callbacksWithId = this._eventCallbacks[event];
    console.log('Got callbacks: ', callbacksWithId);
    if (callbacksWithId) {
      callbacksWithId.forEach((cb) => cb.callback(detail));
    }
  }

  on<MossEvent extends keyof MossEventMap>(
    event: MossEvent,
    callback: (e: MossEventMap[MossEvent]) => any,
  ): Unsubscriber {
    const existingCallbacks = this._eventCallbacks[event] || [];
    let newCallbackId = 0;
    const existingCallbackIds = existingCallbacks.map((callbackWithId) => callbackWithId.id);
    if (existingCallbackIds && existingCallbackIds.length > 0) {
      // every new callback gets a new id in increasing manner
      const highestId = existingCallbackIds.sort((a, b) => b - a)[0];
      newCallbackId = highestId + 1;
    }

    existingCallbacks.push({ id: newCallbackId, callback });

    this._eventCallbacks[event] = existingCallbacks;

    const unlisten = () => {
      const allCallbacks = this._eventCallbacks[event] || [];
      this._eventCallbacks[event] = allCallbacks.filter(
        (callbackWithId) => callbackWithId.id !== newCallbackId,
      );
    };

    // We return an unlistener function which removes the callback from the list of callbacks
    return unlisten;
  }

  /**
   * --------------------------------------------------------------------------
   * States used by UI components
   * --------------------------------------------------------------------------
   */

  /**
   * The dashboard state must be accessible by the AppletHost, which is why it needs to be tracked
   * here at the MossStore level
   */
  private _dashboardState: Writable<DashboardState> = writable({
    viewType: 'personal',
    viewState: {
      type: 'moss',
      name: 'welcome',
    },
  });

  dashboardState(): Readable<DashboardState> {
    return derived(this._dashboardState, (state) => state);
  }

  setDashboardState(dashboardState: DashboardState) {
    this._dashboardState.set(dashboardState);
  }

  private _assetViewerState: Writable<AssetViewerState> = writable({
    position: 'side',
    visible: false,
  });

  assetViewerState(): Readable<AssetViewerState> {
    return derived(this._assetViewerState, (state) => state);
  }

  setAssetViewerState(state: AssetViewerState) {
    this._assetViewerState.set(state);
  }

  private _appletSidebarCollapsed: Writable<boolean | null> = writable(null);

  appletSidebarCollapsed: Readable<boolean | null> = readable<boolean | null>(false, (set) => {
    if (get(this._appletSidebarCollapsed) === null) {
      this._appletSidebarCollapsed.set(this.persistedStore.appletSidebarCollapsed.value());
    }
    const unsubscribe = this._appletSidebarCollapsed.subscribe(set);
    return unsubscribe;
  });

  setAppletSidebarCollapsed(value: boolean): void {
    this.persistedStore.appletSidebarCollapsed.set(value);
    this._appletSidebarCollapsed.set(value);
  }

  /**
   * --------------------------------------------------------------------------
   * Notification Section Read States
   * --------------------------------------------------------------------------
   */

  private _sectionReadStates: Writable<SectionReadStates | null> = writable(null);

  sectionReadStates(): Readable<SectionReadStates> {
    return readable<SectionReadStates>({}, (set) => {
      if (get(this._sectionReadStates) === null) {
        this._sectionReadStates.set(this.persistedStore.sectionReadStates.value());
      }
      const unsubscribe = this._sectionReadStates.subscribe((states) => {
        set(states ?? {});
      });
      return unsubscribe;
    });
  }

  /**
   * Records that a section was viewed with the given count
   */
  recordSectionViewed(section: string, count: number): void {
    const states = get(this._sectionReadStates) ?? {};
    const newStates: SectionReadStates = {
      ...states,
      [section]: {
        section,
        lastViewedCount: count,
        lastViewedAt: Date.now(),
      },
    };
    this.persistedStore.sectionReadStates.set(newStates);
    this._sectionReadStates.set(newStates);
  }

  /**
   * Clears the read state for a section (marks as unread)
   */
  markSectionAsUnread(section: string): void {
    const states = get(this._sectionReadStates) ?? {};
    const newStates = { ...states };
    delete newStates[section];
    this.persistedStore.sectionReadStates.set(newStates);
    this._sectionReadStates.set(newStates);
  }

  /**
   * --------------------------------------------------------------------------
   * Applet Search
   * --------------------------------------------------------------------------
   */

  /**
   * search filter as well as number of applet hosts from which a response is expected
   */
  _searchParams: [string, number] = ['', 0];

  /**
   * Number of responses that were received for a given set of search parameters
   */
  _searchResponses: [string, number] = ['', 0];

  /** How each Tool answered the latest search. */
  _searchReport: SearchReport | undefined;

  lastSearchReport(): SearchReport | undefined {
    return this._searchReport;
  }

  _searchResults: Writable<[string, Array<MossSearchHit>, SearchStatus]> = writable([
    '',
    [],
    'complete',
  ]);

  updateSearchParams(filter: string, waitingForNHosts: number) {
    this._searchParams = [filter, waitingForNHosts];
    this._searchResponses = [filter, 0];
  }

  updateSearchResults(
    filter: string,
    appletHash: AppletHash,
    results: MossSearchHit[],
    fromCache: boolean,
  ) {
    if (!fromCache && this._searchResponses[0] === filter)
      this._searchResponses = [filter, this._searchResponses[1] + 1];
    let searchStatus: SearchStatus | undefined;
    // Only update the search status if the filter is the same as the filter in the _searchResponses
    // otherwise results of earlier queries that arrive late may wrongly overrite the search status
    // to be still loading
    if (this._searchResponses[0] === filter) {
      searchStatus = this._searchResponses[1] === this._searchParams[1] ? 'complete' : 'loading';
    }
    this._searchResults.update((store) => {
      if (this._searchParams[0] !== store[0] || this._searchParams[0] === '') {
        return [filter, rankSearchHits(results), searchStatus ? searchStatus : store[2]];
      } else if (this._searchParams[0] === filter) {
        return [
          filter,
          rankSearchHits(mergeSearchHits(store[1], appletHash, results)),
          searchStatus ? searchStatus : store[2],
        ];
      }
      return store;
    });
  }

  clearSearchResults() {
    this._searchResults.set(['', [], 'complete']);
  }

  searchResults(): Readable<[MossSearchHit[], SearchStatus]> {
    return derived(this._searchResults, (store): [MossSearchHit[], SearchStatus] => [
      store[1],
      store[2],
    ]);
  }

  async search(filter: string) {
    const appletStores = await toPromise(this.allRunningApplets);

    const storesArray = Array.from(appletStores.entries());
    this.updateSearchParams(filter, storesArray.length);

    const report = new SearchReport(filter, storesArray.length);
    this._searchReport = report;
    const finishReport = (
      appletId: AppletId,
      outcome: SearchOutcome,
      resultCount: number,
      detail?: string,
    ) => {
      report.finish(appletId, outcome, resultCount, detail);
      if (report.isComplete() && this._searchReport === report) {
        console.info(formatSearchReport(report));
      }
    };

    // In setTimeout, store results to cache and update searchResults store in mossStore if latest search filter
    // is still the same

    const promises: Array<Promise<void>> = [];

    for (const [appletHash, appletStore] of storesArray) {
      promises.push(
        (async () => {
          const appletId = encodeHashToBase64(appletHash);
          report.start(appletId, get(appletStore.name));
          const cachedResults = this.mossCache.searchHits.value(appletHash, filter);
          // Update with cached results immediately if there are cached results
          if (cachedResults) {
            this.updateSearchResults(filter, appletHash, cachedResults, true);
          }
          try {
            const host = await appletStore.getHost();
            const results = host
              ? sanitizeSearchEntries(
                  await host.searchAssets(filter, SEARCH_HIT_LIMIT, SEARCH_MATCH_LIMIT),
                  appletHash,
                  SEARCH_HIT_LIMIT,
                  SEARCH_MATCH_LIMIT,
                )
              : [];
            this.updateSearchResults(filter, appletHash, results, false);
            if (host) {
              finishReport(appletId, 'ok', results.length);
            } else {
              finishReport(appletId, 'no-host', 0);
            }

            // Cache results here for an applet/filter pair.
            this.mossCache.searchHits.set(withoutAssetInfo(results), appletHash, filter);
          } catch (e) {
            console.warn(`Search in applet ${appletId} failed: ${e}`);
            finishReport(appletId, classifySearchError(e), 0, String(e));
            // Count the response so that the search can reach the 'complete' state, and keep
            // what the cache gave for this tool.
            this.updateSearchResults(filter, appletHash, cachedResults ?? [], false);
          }
        })(),
      );
    }

    // Do this async and return function immediately.
    setTimeout(async () => await Promise.all(promises));
  }

  /**
   * --------------------------------------------------------------------------
   * Creatables
   * --------------------------------------------------------------------------
   */

  _allCreatableTypes: Writable<Record<AppletId, Record<CreatableName, CreatableType>>> = writable(
    {},
  );

  allCreatableTypes(): Readable<Record<AppletId, Record<CreatableName, CreatableType>>> {
    return derived(this._allCreatableTypes, (store) => store);
  }

  updateCreatableTypes(appletId: AppletId, creatableTypes: Record<CreatableName, CreatableType>) {
    this._allCreatableTypes.update((store) => {
      store[appletId] = creatableTypes;
      return store;
    });
  }

  /**
   * Contains a record of CreatableContextRestult ordered by dialog id.
   */
  _creatableDialogResults: Writable<Record<string, CreatableResult>> = writable({});

  setCreatableDialogResult(dialogId: string, result: CreatableResult) {
    this._creatableDialogResults.update((store) => {
      store[dialogId] = result;
      return store;
    });
  }

  creatableDialogResult(dialogId: string): Readable<CreatableResult | undefined> {
    return derived(this._creatableDialogResults, (store) => store[dialogId]);
  }

  clearCreatableDialogResult(dialogId): void {
    this._creatableDialogResults.update((store) => {
      delete store[dialogId];
      return store;
    });
  }

  /**
   * --------------------------------------------------------------------------
   * WAL drag and drop
   * --------------------------------------------------------------------------
   */

  _dragWal: Writable<WAL | undefined> = writable(undefined);

  dragWal(wal: WAL) {
    this._dragWal.set(wal);
  }

  draggedWal(): Readable<WAL | undefined> {
    return derived(this._dragWal, (store) => store);
  }

  clearDraggedWal() {
    this._dragWal.set(undefined);
  }

  /**
   * --------------------------------------------------------------------------
   * Pocket
   * --------------------------------------------------------------------------
   */

  _addedToPocket: Writable<boolean> = writable(false);

  addedToPocket() {
    return derived(this._addedToPocket, (store) => store);
  }

  walToPocket(wal: WAL) {
    wal = validateWal(wal);
    const pocketContent = this.persistedStore.pocket.value();
    const walStringified = fromUint8Array(encode(wal));
    const walToAdd: WalInPocket = {
      addedAt: Date.now(),
      wal: walStringified,
    };
    const newPocketContent = pocketContent.filter(
      (walInPocket) => walInPocket.wal !== walToAdd.wal,
    );
    newPocketContent.push(walToAdd);
    this.persistedStore.pocket.set(newPocketContent);
    this._addedToPocket.set(true);
    setTimeout(() => {
      this._addedToPocket.set(false);
    }, 2200);
  }

  removeWalFromPocket(wal: WAL) {
    const pocketContent = this.persistedStore.pocket.value();
    const walStringified = fromUint8Array(encode(wal));
    const newPocketContent = pocketContent.filter(
      (walInPocket) => walInPocket.wal !== walStringified,
    );
    this.persistedStore.pocket.set(newPocketContent);
  }

  clearPocket() {
    this.persistedStore.pocket.set([]);
  }

  walToRecentlyCreated(wal: WAL) {
    wal = validateWal(wal);
    let recentlyCreatedContent = this.persistedStore.recentlyCreated.value();
    const walStringified = fromUint8Array(encode(wal));
    // Only add if it's not already there
    if (
      recentlyCreatedContent.filter(
        (walStringifiedStored) => walStringifiedStored === walStringified,
      ).length === 0
    ) {
      recentlyCreatedContent.push(walStringified);
    }
    // keep the 8 latest created items only
    recentlyCreatedContent = recentlyCreatedContent.slice(0, 8);
    this.persistedStore.recentlyCreated.set(recentlyCreatedContent);
  }

  /**
   * --------------------------------------------------------------------------
   * Notification Feed
   * --------------------------------------------------------------------------
   */

  _notificationFeed: Writable<MossNotification[]> = writable([]);

  notificationFeed(): Readable<MossNotification[]> {
    return derived(this._notificationFeed, (store) => store);
  }

  /**
   * Loads the notification feed n days back for all installed applets.
   * Note: Only loads persisted applet notifications. Ephemeral group notifications
   * are added to the feed in real-time via handleNotification().
   *
   * @param nDaysBack
   */
  async loadNotificationFeed(nDaysBack: number, maxNotifications = 1000) {
    const allApplets = await toPromise(this.runningApplets);
    const allAppletIds = allApplets.map((appletHash) => encodeHashToBase64(appletHash));
    let allNotifications: MossNotification[][] = [];
    const daysSinceEpochToday = Math.floor(Date.now() / 8.64e7);
    for (let i = 0; i < nDaysBack + 1; i++) {
      const daysSinceEpoch = daysSinceEpochToday - i;
      allAppletIds.forEach((appletId) => {
        const notifications = this.persistedStore.appletNotifications.value(
          appletId,
          daysSinceEpoch,
        );
        allNotifications.push(
          notifications.map((notification) => ({
            source: {
              type: 'applet' as const,
              appletId,
              appletHash: decodeHashFromBase64(appletId),
            },
            notification,
          })),
        );
      });
    }
    const allNotificationsFlattened = allNotifications.flat(1);
    this._notificationFeed.set(
      allNotificationsFlattened
        .sort(
          (appletNotification_a, appletNotification_b) =>
            appletNotification_b.notification.timestamp -
            appletNotification_a.notification.timestamp,
        )
        .slice(0, maxNotifications),
    );
  }

  /**
   * Unified notification handler for both applet and group notifications.
   * This is the single entry point for all notifications in the system.
   *
   * @param source The source of the notification (applet or group)
   * @param notifications Array of notifications to process
   * @param options Configuration for how to handle the notifications
   */
  async handleNotification(
    source: NotificationSource,
    notifications: FrameNotification[],
    options: NotificationOptions,
  ): Promise<void> {
    const mainWindowFocused = await window.electronAPI.isMainWindowFocused();

    // 1. Persist if requested (tools do this, foyer doesn't)
    if (options.persist && source.type === 'applet') {
      storeAppletNotifications(notifications, source.appletId, true, this.persistedStore);
    }

    // Deduplicate incoming notifications against what's already in the feed so that
    // OS notifications, sounds, and unread counts are not triggered for duplicates.
    const existingFeedIds = new Set(
      get(this._notificationFeed).map((entry) => getNotificationFeedEntryId(entry)),
    );
    const seenInBatch = new Set<string>();
    const newNotifications = notifications.filter((notification) => {
      const id = getNotificationFeedEntryId({
        source,
        notification,
        sourceName: options.sourceName,
      });
      if (existingFeedIds.has(id) || seenInBatch.has(id)) return false;
      seenInBatch.add(id);
      return true;
    });

    for (const notification of newNotifications) {
      // 2. Update unread count for sidebar dot
      if (options.updateUnreadCount) {
        if (source.type === 'applet') {
          const appletStoreReadable = this.appletStores.get(source.appletHash);
          if (appletStoreReadable) {
            try {
              const appletStore = await toPromise(appletStoreReadable);
              const unreadNotifications = this.persistedStore.appletNotificationsUnread.value(
                source.appletId,
              );
              appletStore.setUnreadNotifications(getNotificationState(unreadNotifications));
            } catch (e) {
              console.warn('Failed to update applet notification count:', e);
            }
          }
        } else {
          // Group notifications - update the group store's unread count
          const allGroupStores = await toPromise(this.groupStores);
          const groupStore = allGroupStores.get(decodeHashFromBase64(source.groupDnaHash));
          if (groupStore) {
            groupStore.incrementUnreadGroupNotifications(notification.urgency);
          }
        }
      }

      // 4. Send OS notification if conditions are met
      if (
        options.sendOSNotification &&
        !mainWindowFocused &&
        Date.now() - notification.timestamp < 300000
      ) {
        const weaveLocation: WeaveLocation =
          source.type === 'applet'
            ? { type: 'applet', appletHash: source.appletHash }
            : { type: 'group', dnaHash: decodeHashFromBase64(source.groupDnaHash) };

        await window.electronAPI.notification(
          notification,
          true, // showInSystray
          notification.urgency === 'high',
          weaveLocation,
          options.sourceName,
        );
      }

      // 5. Play notification sound (based on urgency, independent of OS notification)
      if (options.playSound && Date.now() - notification.timestamp < 300000) {
        const soundSettings = this.persistedStore.notificationSoundSettings.value();
        notificationAudio.playForUrgency(notification.urgency, soundSettings);
      }
    }

    // 3. Add to activity feed (done once after the loop to avoid O(k*n²))
    if (options.showInFeed && newNotifications.length > 0) {
      this._notificationFeed.update((feed) => {
        const newEntries: MossNotification[] = newNotifications.map((notification) => ({
          source,
          notification,
          sourceName: options.sourceName,
        }));
        return [...newEntries, ...feed].sort(
          (a, b) => b.notification.timestamp - a.notification.timestamp,
        );
      });
    }
  }

  /**
   * --------------------------------------------------------------------------
   * Persisted Tool Icons & Group Profiles
   * --------------------------------------------------------------------------
   */

  _toolIcons: Record<ToolCompatibilityId, string> = {};

  /**
   *
   * @param toolId
   * @param toolName If provided and in devmode, the tool is picked from the dev config
   * @returns
   */
  async toolIcon(toolId: ToolCompatibilityId, toolName?: string): Promise<string | undefined> {
    let toolIcon: string | undefined = this._toolIcons[toolId];
    if (toolIcon) return toolIcon;
    let resourceLocation: ResourceLocation | undefined;
    if (toolName && this.appletDevConfig) {
      const appletConfig = this.appletDevConfig.applets.find(
        (appletConfig) => appletConfig.name === toolName,
      );
      if (appletConfig) {
        resourceLocation = appletConfig.icon;
      }
    }
    toolIcon = await getToolIcon(toolId, resourceLocation);
    if (toolIcon) this._toolIcons[toolId] = toolIcon;
    return toolIcon;
  }

  /**
   * Group profiles as persisted on disk and used to display for disabled groups
   * (otherwise the group profile is fetched from the DHT)
   */
  _groupProfiles: Record<DnaHashB64, GroupProfilePartial> = {};

  async groupProfile(groupDnaHashB64: DnaHashB64): Promise<GroupProfilePartial | undefined> {
    let groupProfile: GroupProfilePartial | undefined = this._groupProfiles[groupDnaHashB64];
    if (groupProfile) return groupProfile;
    groupProfile = await getGroupProfile(groupDnaHashB64);
    if (groupProfile) this._groupProfiles[groupDnaHashB64] = groupProfile;
    return groupProfile;
  }

  /**
   * --------------------------------------------------------------------------
   * Tool Updates and Remote Tool Info
   * --------------------------------------------------------------------------
   */

  private _availableToolUpdates: Writable<Record<ToolCompatibilityId, ToolInfoAndLatestVersion>> =
    writable({});

  availableToolUpdates(): Readable<Record<ToolCompatibilityId, ToolInfoAndLatestVersion>> {
    return derived(this._availableToolUpdates, (store) => store);
  }

  async checkForUiUpdates() {
    console.log('Checking for UI updates...');
    // 1. Get all AppAssetsInfos
    const toolsWithAvailableUpdates: Record<ToolCompatibilityId, ToolInfoAndLatestVersion> = {};
    const appAssetsInfos = await getAllAppAssetsInfos();
    // 2. For each Tool class, fetch the latest info from the associated Tool list
    await Promise.allSettled(
      Object.values(appAssetsInfos).map(async ([appAssetInfo, _weaveConfig]) => {
        if (
          appAssetInfo.distributionInfo.type === 'web2-tool-list' &&
          appAssetInfo.type === 'webhapp' &&
          appAssetInfo.sha256
        ) {
          const toolCompatibilityId = appAssetInfo.distributionInfo.info.toolCompatibilityId;
          const toolListUrl = appAssetInfo.distributionInfo.info.toolListUrl;
          // Only fetch once for each Tool class
          if (
            !toolsWithAvailableUpdates[toolCompatibilityId] &&
            !toolListUrl.startsWith('###DEVCONFIG###')
          ) {
            try {
              const toolInfo = await this.toolInfoFromRemote(
                toolListUrl,
                appAssetInfo.distributionInfo.info.toolId,
                appAssetInfo.distributionInfo.info.versionBranch,
                true,
              );
              if (toolInfo) {
                const latestVersion = getLatestVersionFromToolInfo(
                  toolInfo,
                  appAssetInfo.happ.sha256,
                );
                if (latestVersion) {
                  if (
                    compareVersions(
                      latestVersion.version,
                      appAssetInfo.distributionInfo.info.toolVersion,
                    ) === 1
                  ) {
                    toolsWithAvailableUpdates[toolCompatibilityId] = {
                      toolInfo,
                      latestVersion,
                      distributionInfo: {
                        type: 'web2-tool-list',
                        info: {
                          toolListUrl: appAssetInfo.distributionInfo.info.toolListUrl,
                          developerCollectiveId:
                            appAssetInfo.distributionInfo.info.developerCollectiveId,
                          toolId: appAssetInfo.distributionInfo.info.toolId,
                          toolName: toolInfo.title,
                          versionBranch: appAssetInfo.distributionInfo.info.versionBranch,
                          toolVersion: latestVersion.version,
                          toolCompatibilityId:
                            appAssetInfo.distributionInfo.info.toolCompatibilityId,
                        },
                      },
                    };
                  }
                }
              }
            } catch (e) {
              console.warn('Failed to check for UI update: ', e);
            }
          }
        }
      }),
    );

    this._availableToolUpdates.set(toolsWithAvailableUpdates);
  }

  _toolInfoRemoteCache: Record<ToolCompatibilityId, ToolInfoAndVersions> = {};

  async toolInfoFromRemote(
    toolListUrl: string,
    toolId: string,
    versionBranch: string,
    noCache = false,
  ): Promise<ToolInfoAndVersions | undefined> {
    const toolCompatibilityId = deriveToolCompatibilityId({
      toolListUrl,
      toolId,
      versionBranch,
    });
    // If it's a Tool from the dev config, take it from the dev mode tool library
    if (this.devModeToolLibrary && toolListUrl.startsWith('###DEVCONFIG###')) {
      return this.devModeToolLibrary.tools.find(
        (tool) => tool.toolCompatibilityId === toolCompatibilityId,
      )?.toolInfoAndVersions;
    }
    const maybeCachedInfo = this._toolInfoRemoteCache[toolCompatibilityId];
    if (!noCache && maybeCachedInfo) return maybeCachedInfo;
    // Fetch latest version of the Tool
    try {
      const resp = await toolLibraryFetch.fetch(toolListUrl, { cache: 'no-cache' });
      const toolList: DeveloperCollectiveToolList = await resp.json();
      const toolInfo = toolList.tools.find(
        (tool) => tool.id === toolId && tool.versionBranch === versionBranch,
      );
      if (toolInfo) {
        // Sort versions in descending order (highest first)
        toolInfo.versions = sortVersionsDescending(toolInfo.versions);
        this._toolInfoRemoteCache[toolCompatibilityId] = toolInfo;
      }
      return toolInfo;
    } catch (e) {
      throw new Error(`Failed to fetch or parse Tool info: ${e}`);
    }
  }

  /**
   * --------------------------------------------------------------------------
   * Installed / Running
   * --------------------------------------------------------------------------
   */

  installedApps = manualReloadStore(async () => this.adminWebsocket.listApps({}));

  runningApps = asyncDerived(this.installedApps, (apps) => apps.filter((app) => isAppRunning(app)));

  /**
   * --------------------------------------------------------------------------
   * Groups
   * --------------------------------------------------------------------------
   */

  /**
   * Actions
   */

  /**
   * Clones the group DNA with a new unique network seed, and creates a group info entry in that DNA
   */
  public async createGroup(name: string, logo: string, useProgenitor: boolean): Promise<AppInfo> {
    if (!logo) throw new Error('No logo provided.');

    const appInfo = await installGroupHapp(useProgenitor);

    await this.reloadManualStores();

    const groupDnaHash: DnaHash = (appInfo.cell_info['group'][0].value as ProvisionedCell)
      .cell_id[0];

    const groupStore = await this.groupStore(groupDnaHash);

    const groupProfile: GroupProfile = {
      icon_src: logo,
      name,
    };

    try {
      if (!groupStore) throw new Error('GroupStore still undefined after joining group.');
      // Note that the person that creates the group is always the progenitor so they
      // don't need to provide a permission_hash in the GroupProfile
      await groupStore.groupClient.setGroupProfile(groupProfile);
    } catch (e) {
      if ((e as any).toString().includes('source chain head has moved')) {
        console.log('Source chain head has moved error, retrying to create profile...');
        try {
          await groupStore!.groupClient.setGroupProfile(groupProfile);
        } catch (e) {
          try {
            await this.leaveGroup(groupDnaHash);
            console.error(`Failed to set up group profile - left group again: ${e}`);
          } catch (err) {
            throw new Error(`Failed to leave group after failed profile creation: ${err}`);
          }
        }
      } else {
        try {
          await this.leaveGroup(groupDnaHash);
          console.error(`Failed to set up group profile - left group again: ${e}`);
        } catch (err) {
          throw new Error(`Failed to leave group after failed profile creation: ${err}`);
        }
      }
    }

    await this.reloadManualStores();
    silentExportGroupsData().catch((e) => console.warn('Auto-export after createGroup failed:', e));
    return appInfo;
  }

  public async joinGroup(networkSeed: string, progenitor: AgentPubKeyB64 | null): Promise<AppInfo> {
    try {
      const appInfo = await joinGroup(networkSeed, progenitor);
      await this.reloadManualStores();
      silentExportGroupsData().catch((e) => console.warn('Auto-export after joinGroup failed:', e));
      return appInfo;
    } catch (e) {
      console.error('Error installing group app: ', e);
      return Promise.reject(new Error(`Failed to install group app: ${e}`));
    }
  }

  /**
   * Uninstalls the group DNA and all Applet DNA's that have been installed
   * only in this group
   *
   * @param groupDnaHash
   */
  public async leaveGroup(groupDnaHash: DnaHash) {
    // To cover the case where a Group app may be disable, we do the following:
    // 1. enable the Group DNA to make sure it's running
    // 2. load the GroupStores to make sure the GroupStore for that Group is available
    const allApps = await this.adminWebsocket.listApps({});
    const groupApps = allApps.filter((app) => app.installed_app_id.startsWith('group#'));

    const appToLeave = groupApps.find(
      (app) =>
        encodeHashToBase64((app.cell_info['group'][0].value as ProvisionedCell).cell_id[0]) ===
        encodeHashToBase64(groupDnaHash),
    );

    if (!appToLeave) throw new Error('Group with this DNA hash not found in the conductor.');

    await this.adminWebsocket.enableApp({
      installed_app_id: appToLeave.installed_app_id,
    });
    await this.reloadManualStores();

    const groupStore = await this.groupStore(groupDnaHash);

    if (!groupStore)
      throw new Error(
        'GroupStore not found even after enabling Group app and reloading GroupStores.',
      );

    // We get all Applets here already before we uninstall anything, in case it fails.
    const applets = await groupStore.groupClient.getMyJoinedAppletsHashes();

    await this.adminWebsocket.uninstallApp({
      installed_app_id: appToLeave.installed_app_id,
    });
    await this.closeAppClient(appToLeave.installed_app_id);

    await Promise.all(
      applets.map(async (appletHash) => {
        // TODO: Is this safe? groupsForApplet depends on the network so it may not always
        // actually return all groups that depend on this applet
        const groupsForApplet = await this.getGroupsForApplet(appletHash);

        // console.warn(`@leaveGroup: found groups for applet ${encodeHashToBase64(appletHash)}: ${groupsForApplet.map(hash => encodeHashToBase64(hash))}`);

        if (groupsForApplet.length === 0) {
          const appletAppId = appIdFromAppletHash(appletHash);
          // console.warn("@leaveGroup: Uninstalling applet with app id: ", encodeHashToBase64(appletHash));
          await this.adminWebsocket.uninstallApp({
            installed_app_id: appletAppId,
          });
          await this.closeAppClient(appletAppId);
          const backgroundIframe = document.getElementById(encodeHashToBase64(appletHash)) as
            | HTMLIFrameElement
            | undefined;
          if (backgroundIframe) {
            backgroundIframe.remove();
          }
        }
      }),
    );

    await this.reloadManualStores();
    this._groupFiles.get(groupDnaHash)?.cleanup();
    this._groupFiles.delete(groupDnaHash);
    this.persistedStore.removeFoyerHistory(encodeHashToBase64(groupDnaHash));
  }

  /**
   * Disables all applets in the group, then disables the group dna itself.
   *
   * @param groupDnaHash
   */
  public async disableGroup(groupDnaHash: DnaHash): Promise<AppletHash[]> {
    const groupStore = await this.groupStore(groupDnaHash);
    if (!groupStore) throw new Error('No group store found for group.');

    // 0. Store latest group profile to disk
    try {
      const groupProfile = await toPromise(groupStore.groupProfile);
      const groupProfilePartial: GroupProfilePartial | undefined = groupProfile
        ? {
            name: groupProfile?.name,
            icon_src: groupProfile?.icon_src,
          }
        : undefined;
      if (groupProfilePartial)
        storeGroupProfile(encodeHashToBase64(groupDnaHash), groupProfilePartial);
    } catch (e) {
      console.warn('Failed to store group profile while disabling group: ', e);
    }

    // 1. disable all applets of that group
    try {
      await groupStore.disableAllApplets();
    } catch (e) {
      throw new Error(`Failed to disable applets of the group: ${e}`);
    }

    // 2. disable the group app itself
    const allApps = await this.adminWebsocket.listApps({});
    const groupApps = allApps.filter((app) => app.installed_app_id.startsWith('group#'));

    const appToDisable = groupApps.find(
      (app) =>
        encodeHashToBase64((app.cell_info['group'][0].value as ProvisionedCell).cell_id[0]) ===
        encodeHashToBase64(groupDnaHash),
    );

    if (!appToDisable) throw new Error('Group with this DNA hash not found in the conductor.');

    await this.adminWebsocket.disableApp({
      installed_app_id: appToDisable.installed_app_id,
    });
    silentExportGroupsData().catch((e) =>
      console.warn('Auto-export after changing group state failed:', e),
    );
    // Remove applet iframes
    const applets = await toPromise(groupStore.allMyRunningApplets);

    applets.forEach((applet) => {
      const backgroundIframe = document.getElementById(encodeHashToBase64(applet)) as
        | HTMLIFrameElement
        | undefined;
      if (backgroundIframe) {
        console.log('REMOVING IFRAME');
        backgroundIframe.remove();
      }
    });

    return applets;
  }

  /**
   * Enables the group app then enables all the applets within the group.
   *
   * @param groupDnaHash
   */
  public async enableGroup(groupDnaHash: DnaHash) {
    // 1. enable the group app
    const allApps = await this.adminWebsocket.listApps({});
    const groupApps = allApps.filter((app) => app.installed_app_id.startsWith('group#'));

    const appToEnable = groupApps.find(
      (app) =>
        encodeHashToBase64((app.cell_info['group'][0].value as ProvisionedCell).cell_id[0]) ===
        encodeHashToBase64(groupDnaHash),
    );

    if (!appToEnable) throw new Error('Group with this DNA hash not found in the conductor.');

    await this.adminWebsocket.enableApp({
      installed_app_id: appToEnable.installed_app_id,
    });

    await this.disabledGroups.reload();
    silentExportGroupsData().catch((e) =>
      console.warn('Auto-export after changing group state failed:', e),
    );
    await this.groupStores.reload();

    const groupStore = await this.groupStore(groupDnaHash);
    if (!groupStore) throw new Error('No group store found for group after enabling group.');

    // 2. enable all applets of that group
    try {
      await groupStore.reEnableAllApplets();
    } catch (e) {
      throw new Error(`Failed to re-enable applets of the group: ${e}`);
    }
  }

  /** -- Stores -- */

  private _previousGroupStores: DnaHashMap<GroupStore> | undefined;

  groupStores = manualReloadStore(async () => {
    // Clean up old GroupStore instances (intervals + signal handlers) before creating new ones
    if (this._previousGroupStores) {
      const oldCount = Array.from(this._previousGroupStores.entries()).length;
      console.log(
        `[OnlineDebug] groupStores.reload(): cleaning up ${oldCount} old GroupStore instances`,
      );
      for (const [hash, store] of this._previousGroupStores.entries()) {
        console.log(
          `[OnlineDebug]   - cleanup group ${encodeHashToBase64(hash).slice(0, 8)} (instance=${store._instanceId})`,
        );
        store.cleanup();
      }
    } else {
      onlineDebugLog('[OnlineDebug] groupStores.reload(): initial load (no previous stores)');
    }

    this.persistedStore.removeExpiredFoyerHistories();

    const groupStores = new DnaHashMap<GroupStore>();
    const apps = await this.adminWebsocket.listApps({});
    const runningGroupsApps = apps
      .filter((app) => app.installed_app_id.startsWith('group#'))
      .filter((app) => isAppRunning(app));
    console.log('RUNNING GROUP APPS: ', runningGroupsApps);
    await Promise.all(
      runningGroupsApps.map(async (app) => {
        const groupDnaHash = (app.cell_info['group'][0].value as ProvisionedCell).cell_id[0];
        const [groupAppWebsocket, token] = await this.getAppClient(app.installed_app_id);
        const assetsClient = new AssetsClient(groupAppWebsocket);
        groupStores.set(
          groupDnaHash,
          new GroupStore(groupAppWebsocket, token, groupDnaHash, this, assetsClient),
        );
      }),
    );
    console.log(
      `[OnlineDebug] groupStores.reload(): created ${Array.from(groupStores.entries()).length} new GroupStore instances`,
    );
    this._previousGroupStores = groupStores;
    return groupStores;
  });

  async groupStore(groupDnaHash: DnaHash): Promise<GroupStore | undefined> {
    const groupStores = await toPromise(this.groupStores);
    return groupStores.get(groupDnaHash);
  }

  runningGroupsApps = asyncDerived(this.runningApps, (apps) =>
    apps.filter((app) => app.installed_app_id.startsWith('group#')),
  );

  groupsDnaHashes = asyncDerived(this.runningGroupsApps, (apps) => {
    const groupApps = apps.filter((app) => app.installed_app_id.startsWith('group#'));

    const groupsDnaHashes = groupApps.map((app) => {
      const cell = app.cell_info['group'][0].value as ProvisionedCell;
      return cell.cell_id[0];
    });
    return groupsDnaHashes;
  });

  disabledGroups = manualReloadStore(async () => {
    const apps = await this.adminWebsocket.listApps({});
    return apps
      .filter((app) => app.installed_app_id.startsWith('group#'))
      .filter((app) => isAppDisabled(app))
      .map((app) => (app.cell_info['group'][0].value as ProvisionedCell).cell_id[0] as DnaHash);
  });

  /** The conductor's record of a group's app, also if the group is disabled. */
  async groupAppInfo(groupDnaHash: DnaHash): Promise<AppInfo | undefined> {
    const dnaHashB64 = encodeHashToBase64(groupDnaHash);
    const apps = await this.adminWebsocket.listApps({});
    return apps
      .filter((app) => app.installed_app_id.startsWith('group#'))
      .find(
        (app) =>
          encodeHashToBase64((app.cell_info['group'][0].value as ProvisionedCell).cell_id[0]) ===
          dnaHashB64,
      );
  }

  allGroupsDnaHashes = pipe(this.groupsDnaHashes, (runningGroupHashes) =>
    asyncDerived(this.disabledGroups, (disabledGroupHashes) => {
      // Combine running and disabled groups
      const allHashes = [...runningGroupHashes];

      // Add disabled groups that aren't already in the list
      for (const disabledHash of disabledGroupHashes) {
        const disabledHashB64 = encodeHashToBase64(disabledHash);
        if (!allHashes.some((h) => encodeHashToBase64(h) === disabledHashB64)) {
          allHashes.push(disabledHash);
        }
      }

      return allHashes;
    }),
  );

  groupProfilePersisted = new LazyMap((groupDnaHashB64: DnaHashB64) => {
    return asyncReadable<GroupProfilePartial | undefined>(async (set) => {
      const groupProfile = await this.groupProfile(groupDnaHashB64);
      set(groupProfile);
    });
  });

  allGroupsProfiles = asyncDeriveStore(this.groupStores, (stores) =>
    mapAndJoin(stores, (store) => store.groupProfile),
  );

  /**
   * --------------------------------------------------------------------------
   * Applets
   * --------------------------------------------------------------------------
   */

  /**
   * Actions
   */

  /**
   * Live status of Tool installs in progress, keyed by applet id, so every
   * surface that starts an install can show the same feedback.
   */
  appletInstallProgress: Writable<Record<AppletId, AppletInstallProgress>> = writable({});

  private setInstallProgress(
    appletId: AppletId,
    progress: AppletInstallProgress | undefined,
  ): void {
    this.appletInstallProgress.update((all) => {
      const next = { ...all };
      if (progress) next[appletId] = progress;
      else delete next[appletId];
      return next;
    });
  }

  /**
   * Resolves where to download the Tool from and which hashes to verify, using
   * the developer collective's tool list (or the dev config in applet dev mode).
   */
  private async resolveToolLibraryInstall(
    applet: Applet,
    distributionInfo: Extract<DistributionInfo, { type: 'web2-tool-list' }>,
  ): Promise<{ appHashes: AppHashes; happOrWebhappUrl: string; uiPort?: number }> {
    // In case it's applet dev mode *and* it's a tool from the dev config
    // then derive the relevant info right here
    if (this.appletDevConfig && distributionInfo.info.toolListUrl.startsWith('###DEVCONFIG###')) {
      const toolConfig = this.appletDevConfig.applets.find(
        (config) => config.name === distributionInfo.info.toolId,
      );
      if (!toolConfig) throw new Error('No matching Tool found in the dev config.');

      let happOrWebhappUrl: string;
      switch (toolConfig.source.type) {
        case 'filesystem':
          happOrWebhappUrl = `file://${toolConfig.source.path}`;
          break;
        case 'https':
          happOrWebhappUrl = toolConfig.source.url;
          break;
        case 'localhost':
          happOrWebhappUrl = `file://${toolConfig.source.happPath}`;
          break;
      }

      const appHashes: AppHashes =
        toolConfig.source.type === 'localhost'
          ? {
              type: 'happ',
              sha256: '###DEVCONFIG###',
            }
          : {
              type: 'webhapp',
              sha256: '###DEVCONFIG###',
              happ: {
                sha256: '###DEVCONFIG###',
              },
              ui: {
                sha256: '###DEVCONFIG###',
              },
            };

      const uiPortString = distributionInfo.info.toolListUrl.replace('###DEVCONFIG###', '');
      const uiPort = uiPortString ? parseInt(uiPortString) : undefined;
      return { appHashes, happOrWebhappUrl, uiPort };
    }

    // Fetch latest version of the Tool
    const resp = await toolLibraryFetch.fetch(distributionInfo.info.toolListUrl, {
      cache: 'no-cache',
    });
    const toolList: DeveloperCollectiveToolList = await resp.json();

    const toolInfo = toolList.tools.find(
      (tool) =>
        tool.id === distributionInfo.info.toolId &&
        tool.versionBranch == distributionInfo.info.versionBranch,
    );
    if (!toolInfo) throw new Error('No tool info found in developer collective.');
    // Filter by versions that have a valid semver version and the same sha256 as stored in the Applet entry
    const latestVersion = getLatestVersionFromToolInfo(toolInfo, applet.sha256_happ);
    if (!latestVersion)
      throw new Error(
        'No version found for the Tool with a valid semver version and the correct happ sha256.',
      );

    const appHashes: AppHashes = {
      type: 'webhapp',
      sha256: latestVersion.hashes.webhappSha256, // The sha256 of the happ needs to match the one in the AppletEntry
      happ: {
        sha256: applet.sha256_happ,
      },
      ui: {
        sha256: latestVersion.hashes.uiSha256,
      },
    };
    return { appHashes, happOrWebhappUrl: latestVersion.url };
  }

  /**
   * Installs an applet that is registered in a group. The tool library is the
   * primary source; when a group store is given and the library path fails,
   * the Tool is fetched from online group members instead.
   */
  async installApplet(
    appletHash: EntryHash,
    applet: Applet,
    groupStore?: GroupStore,
  ): Promise<AppInfo> {
    console.log('Installing applet with hash: ', encodeHashToBase64(appletHash));
    const appletId: AppletId = encodeHashToBase64(appletHash);
    const appId = appIdFromAppletHash(appletHash);
    if (!applet.network_seed) {
      throw new Error(
        'Network Seed not defined. Undefined network seed is currently not supported.',
      );
    }

    const distributionInfo: DistributionInfo = JSON.parse(applet.distribution_info);
    Value.Assert(TDistributionInfo, distributionInfo);
    if (distributionInfo.type !== 'web2-tool-list') {
      throw new Error(
        "Distribution info types other than 'web2-tool-list' are currently not supported.",
      );
    }
    const roles_settings = rolesSettingsFor(applet.properties);

    try {
      this.setInstallProgress(appletId, { phase: 'library' });
      const { appHashes, happOrWebhappUrl, uiPort } = await this.resolveToolLibraryInstall(
        applet,
        distributionInfo,
      );
      // Only in dev mode AppHashes of type 'happ' are currently allowed
      if (appHashes.type !== 'webhapp' && !this.isAppletDev) {
        throw new Error(`Got invalid AppHashes type: ${appHashes.type}. AppHashes: ${appHashes}`);
      }
      this.setInstallProgress(appletId, { phase: 'installing' });
      const appInfo = await window.electronAPI.installAppletBundle(
        appId,
        applet.network_seed,
        happOrWebhappUrl,
        distributionInfo,
        appHashes,
        uiPort,
        roles_settings,
      );
      this.setInstallProgress(appletId, { phase: 'done' });
      return appInfo;
    } catch (libraryError) {
      const libraryMessage =
        libraryError instanceof Error ? libraryError.message : String(libraryError);
      console.warn(`Installing from the tool library failed: ${libraryMessage}`);
      this.setInstallProgress(appletId, { phase: 'library-failed', error: libraryMessage });
      try {
        // The bytes may already be here from another group or an earlier
        // install, in which case neither the library nor a member is needed.
        const localAppInfo = await this.installAppletFromLocalAssets(
          appletHash,
          applet,
          distributionInfo,
          roles_settings,
        );
        if (localAppInfo) return localAppInfo;
        if (!groupStore) {
          throw new Error('The Tool is not on this computer and there is no group to ask.');
        }
        return await this.installAppletFromPeers(
          appletHash,
          applet,
          groupStore,
          distributionInfo,
          roles_settings,
        );
      } catch (fallbackError) {
        const fallbackMessage =
          fallbackError instanceof Error ? fallbackError.message : String(fallbackError);
        this.setInstallProgress(appletId, { phase: 'failed', error: fallbackMessage });
        throw new Error(`Tool library: ${libraryMessage}. Fallback: ${fallbackMessage}`);
      }
    } finally {
      // Keep the terminal state on screen long enough to be read, then clear it.
      setTimeout(() => this.setInstallProgress(appletId, undefined), 4000);
    }
  }

  private async installAppletFromPeers(
    appletHash: EntryHash,
    applet: Applet,
    groupStore: GroupStore,
    distributionInfo: DistributionInfo,
    roles_settings: RoleSettingsMap,
  ): Promise<AppInfo> {
    const appletId: AppletId = encodeHashToBase64(appletHash);
    this.setInstallProgress(appletId, { phase: 'peer-search' });
    const peers = await groupStore.onlineAppletPeers(appletHash);
    if (peers.length === 0) {
      this.setInstallProgress(appletId, { phase: 'peer-none' });
      throw new Error('No online group member has this Tool.');
    }
    await groupStore.fetchToolFromPeers(appletHash, applet, (event) => {
      const peer = encodeHashToBase64(event.peer);
      switch (event.type) {
        case 'requesting':
          this.setInstallProgress(appletId, { phase: 'peer-request', peer });
          break;
        case 'progress':
          this.setInstallProgress(appletId, {
            phase: 'peer-download',
            peer,
            chunksDone: event.chunksDone,
            chunksTotal: event.chunksTotal,
          });
          break;
        case 'peer-failed':
          this.setInstallProgress(appletId, { phase: 'peer-failed', peer, error: event.error });
          break;
      }
    });
    return this.installFromAppletEntryHashes(appletHash, applet, distributionInfo, roles_settings, {
      type: 'peer',
    });
  }

  /**
   * Installs from assets already on this computer, or resolves undefined when
   * they are not all here. Nothing is fetched either way.
   */
  private async installAppletFromLocalAssets(
    appletHash: EntryHash,
    applet: Applet,
    distributionInfo: DistributionInfo,
    roles_settings: RoleSettingsMap,
  ): Promise<AppInfo | undefined> {
    if (!applet.sha256_ui || !applet.sha256_webhapp) return undefined;
    const present = await window.electronAPI.areToolAssetsPresent({
      happSha256: applet.sha256_happ,
      uiSha256: applet.sha256_ui,
      toolCompatibilityId: toolCompatibilityIdFromDistInfoString(applet.distribution_info),
    });
    if (!present) return undefined;
    this.setInstallProgress(encodeHashToBase64(appletHash), { phase: 'local' });
    return this.installFromAppletEntryHashes(appletHash, applet, distributionInfo, roles_settings, {
      type: 'local',
    });
  }

  /**
   * Installs the exact happ, UI and webhapp the group's Applet entry names,
   * from assets already on disk. Used once the tool library is out of the
   * picture, so no download URL is involved.
   */
  private async installFromAppletEntryHashes(
    appletHash: EntryHash,
    applet: Applet,
    distributionInfo: DistributionInfo,
    roles_settings: RoleSettingsMap,
    assetSource: AssetSource,
  ): Promise<AppInfo> {
    const appletId: AppletId = encodeHashToBase64(appletHash);
    if (!applet.sha256_ui || !applet.sha256_webhapp) {
      throw new Error('Applet entry lacks UI or webhapp hashes.');
    }
    this.setInstallProgress(appletId, { phase: 'installing' });
    const appHashes: AppHashes = {
      type: 'webhapp',
      sha256: applet.sha256_webhapp,
      happ: { sha256: applet.sha256_happ },
      ui: { sha256: applet.sha256_ui },
    };
    const appInfo = await window.electronAPI.installAppletBundle(
      appIdFromAppletHash(appletHash),
      applet.network_seed!,
      '',
      distributionInfo,
      appHashes,
      undefined,
      roles_settings,
      assetSource,
    );
    this.setInstallProgress(appletId, { phase: 'done' });
    return appInfo;
  }

  async uninstallApplet(appletHash: EntryHash): Promise<void> {
    // console.warn("@we-store: Uninstalling applet.");
    const appId = appIdFromAppletHash(appletHash);
    await window.electronAPI.uninstallAppletBundle(appId);
    await this.closeAppClient(appId);
    const iframe = document.getElementById(encodeHashToBase64(appletHash)) as
      | HTMLIFrameElement
      | undefined;
    if (iframe) {
      // console.warn("Got iframe with id. Removing it from DOM.");
      iframe.remove();
    }
    await this.reloadManualStores();
  }

  async disableApplet(appletHash: EntryHash) {
    const installed = await toPromise(this.isInstalled.get(appletHash)!);
    if (!installed) return;

    await this.adminWebsocket.disableApp({
      installed_app_id: appIdFromAppletHash(appletHash),
    });
    await this.reloadAfterAppletEnableDisable();
  }

  async enableApplet(appletHash: EntryHash) {
    const installed = await toPromise(this.isInstalled.get(appletHash)!);
    if (!installed) return;

    await this.adminWebsocket.enableApp({
      installed_app_id: appIdFromAppletHash(appletHash),
    });
    await this.reloadAfterAppletEnableDisable();
  }

  /**
   * Stores
   */

  installedApplets = asyncDerived(this.installedApps, async (apps) =>
    apps
      .filter((app) => app.installed_app_id.startsWith('applet#'))
      .map((app) => appletHashFromAppId(app.installed_app_id)),
  );

  runningApplets = asyncDerived(this.runningApps, async (apps) =>
    apps
      .filter((app) => app.installed_app_id.startsWith('applet#'))
      .map((app) => appletHashFromAppId(app.installed_app_id)),
  );

  isInstalled = new LazyHoloHashMap((appletHash: EntryHash) => {
    this.installedApps.reload(); // required after fresh installation of app
    return asyncDerived(
      this.installedApplets,
      (appletsHashes) =>
        !!appletsHashes.find((hash) => encodeHashToBase64(hash) === encodeHashToBase64(appletHash)),
    );
  });

  isRunning = new LazyHoloHashMap((appletHash: EntryHash) =>
    asyncDerived(
      this.runningApplets,
      (appletsHashes) =>
        !!appletsHashes.find((hash) => encodeHashToBase64(hash) === encodeHashToBase64(appletHash)),
    ),
  );

  appletStores = new LazyHoloHashMap((appletHash: EntryHash) =>
    asyncReadable<AppletStore>(async (set) => {
      // console.log("@appletStores: attempting to get AppletStore for applet with hash: ", encodeHashToBase64(appletHash));
      const groups = await toPromise(this.groupsForApplet.get(appletHash)!);
      // console.log(
      //   '@appletStores: groups: ',
      //   Array.from(groups.keys()).map((hash) => encodeHashToBase64(hash)),
      // );

      if (groups.size === 0) throw new Error('Applet is not installed in any of the groups');

      const applet = await Promise.race(
        Array.from(groups.values()).map((groupStore) =>
          toPromise(groupStore!.applets.get(appletHash)!),
        ),
      );

      if (!applet) throw new Error('Applet not found yet');

      const token = await this.getAuthenticationToken(appIdFromAppletHash(appletHash));

      const groupStore = Array.from(groups.values())[0];
      const name = groupStore
        ? derived(groupStore.toolNames.get(appletHash)!, (status) =>
            status.status === 'complete' && status.value ? status.value : applet.custom_name,
          )
        : undefined;

      set(
        new AppletStore(
          appletHash,
          applet,
          this.conductorInfo,
          token,
          this.isAppletDev,
          this.iframeStore,
          name,
        ),
      );
    }),
  );

  allRunningApplets = pipe(this.runningApplets, async (appletsHashes) => {
    // sliceAndJoin won't work here in case appletStores.get() returns an error
    // because an applet is installed in the conductor but not part of any of the groups
    const runningAppletStores = new HoloHashMap<AppletHash, AppletStore>();
    for (const hash of appletsHashes) {
      try {
        const appletStore = await toPromise(this.appletStores.get(hash)!);
        runningAppletStores.set(hash, appletStore);
      } catch (e) {
        console.warn(
          `Failed to get AppletStore for applet with hash ${encodeHashToBase64(hash)}: ${e}`,
        );
      }
    }
    return runningAppletStores;
  });

  appletLogo = new LazyHoloHashMap((appletHash: AppletHash) =>
    pipe(this.allAppAssetInfos, (assetInfos) => {
      const assetInfoAndAppId = Object.entries(assetInfos).find(
        ([installedAppId, _]) => appIdFromAppletHash(appletHash) === installedAppId,
      );
      if (!assetInfoAndAppId) return undefined;
      const toolCompatibilityId = toolCompatibilityIdFromDistInfo(
        assetInfoAndAppId[1][0].distributionInfo,
      );
      return this.toolLogo.get(toolCompatibilityId);
    }),
  );

  appletToolVersion = new LazyHoloHashMap((appletHash: AppletHash) =>
    pipe(this.allAppAssetInfos, (assetInfos) => {
      const assetInfoAndAppId = Object.entries(assetInfos).find(
        ([installedAppId, _]) => appIdFromAppletHash(appletHash) === installedAppId,
      );
      if (!assetInfoAndAppId) return undefined;
      const distributionInfo = assetInfoAndAppId[1][0].distributionInfo;
      return distributionInfo.type === 'web2-tool-list'
        ? distributionInfo.info.toolVersion
        : undefined;
    }),
  );

  /** Per Tool, the instances that its cross-group main view reports as shown; absent means all. */
  private _crossGroupShownApplets = writable<
    Partial<Record<ToolCompatibilityId, EntryHashB64[] | undefined>>
  >({});

  setCrossGroupShownApplets(
    toolCompatibilityId: ToolCompatibilityId,
    appletHashes: EntryHashB64[] | undefined,
  ) {
    this._crossGroupShownApplets.update((shown) => ({
      ...shown,
      [toolCompatibilityId]: appletHashes,
    }));
  }

  /** The groups each installed Tool belongs to, keyed by its Tool compatibility id. */
  installedToolGroups = pipe(this.installedApplets, async (appletHashes) => {
    const installs: InstalledTool[] = [];
    for (const appletHash of appletHashes) {
      try {
        const appletStore = await toPromise(this.appletStores.get(appletHash)!);
        const groups = await toPromise(this.groupsForApplet.get(appletHash)!);
        installs.push({
          toolCompatibilityId: toolCompatibilityIdFromDistInfoString(
            appletStore.applet.distribution_info,
          ),
          groups: Array.from(groups.keys()).map((hash) => encodeHashToBase64(hash)),
        });
      } catch {
        // An applet installed in the conductor but in no group has no applet store.
      }
    }
    return groupsByTool(installs);
  });

  /** The groups whose content the cross-group main view of a Tool shows. */
  crossGroupShownGroups = new LazyMap((toolCompatibilityId: ToolCompatibilityId) =>
    pipe(
      this.allRunningApplets,
      () =>
        pipe(this.groupStores, (allGroups) => mapAndJoin(allGroups, (store) => store.allMyApplets)),
      () => derived(this._crossGroupShownApplets, (shown) => shown[toolCompatibilityId]),
      (shownApplets, appletsByGroup, runningApplets): DnaHashB64[] => {
        const toolApplets = Array.from(runningApplets.entries())
          .filter(
            ([_hash, appletStore]) =>
              toolCompatibilityIdFromDistInfoString(appletStore.applet.distribution_info) ===
              toolCompatibilityId,
          )
          .map(([hash]) => encodeHashToBase64(hash));
        return groupsShownInCrossGroupView(
          toolApplets,
          shownApplets,
          Array.from(appletsByGroup.entries()).map(([groupDnaHash, applets]) => [
            encodeHashToBase64(groupDnaHash),
            applets.map((hash) => encodeHashToBase64(hash)),
          ]),
        );
      },
    ),
  );

  appletsForToolId = new LazyMap((toolCompatibilityId: ToolCompatibilityId) =>
    pipe(
      this.allRunningApplets,
      (runningApplets) =>
        completed(
          pickBy(
            runningApplets,
            (appletStore) =>
              toolCompatibilityIdFromDistInfoString(appletStore.applet.distribution_info) ===
              toolCompatibilityId,
          ),
        ),
      (appletsForThisToolId) =>
        mapAndJoin(appletsForThisToolId, (_, appletHash) => this.groupsForApplet.get(appletHash)!),
      async (groupsByApplets) => {
        const appletsB64: Record<EntryHashB64, [AppAuthenticationToken, ProfilesLocation]> = {};

        for (const [appletHash, groups] of Array.from(groupsByApplets.entries())) {
          const appletToken = await this.getAuthenticationToken(appIdFromAppletHash(appletHash));
          if (groups.size > 0) {
            const firstGroupToken = Array.from(groups.values())[0]!.groupClient.authenticationToken;
            appletsB64[encodeHashToBase64(appletHash)] = [
              appletToken,
              {
                authenticationToken: firstGroupToken,
                profilesRoleName: 'group',
              },
            ];
          }
        }
        return appletsB64;
      },
    ),
  );

  groupsForApplet = new LazyHoloHashMap((appletHash: AppletHash) =>
    pipe(
      this.groupStores,
      (allGroups) => mapAndJoin(allGroups, (store) => store.allMyApplets),
      async (appletsByGroup) => {
        const appletId = encodeHashToBase64(appletHash);
        const groupDnaHashes = Array.from(appletsByGroup.entries())
          .filter(([_groupDnaHash, appletsHashes]) =>
            appletsHashes.find((hash) => encodeHashToBase64(hash) === appletId),
          )
          .map(([groupDnaHash, _]) => groupDnaHash);
        const groupStores = await toPromise(this.groupStores);
        return slice(groupStores, groupDnaHashes);
      },
    ),
  );

  /**
   * A reliable function to get the groups for an applet and is guaranteed
   * to reflect the current state.
   */
  async getGroupsForApplet(appletHash: AppletHash): Promise<Array<DnaHash>> {
    const allApps = await this.adminWebsocket.listApps({ status_filter: AppStatusFilter.Enabled });
    const groupApps = allApps.filter((app) => app.installed_app_id.startsWith('group#'));
    const groupsWithApplet: Array<DnaHash> = [];
    await Promise.all(
      groupApps.map(async (app) => {
        const [groupAppWebsocket, token] = await this.getAppClient(app.installed_app_id);
        const groupClient = new GroupClient(groupAppWebsocket, token, 'group');
        const allMyAppletHashes = await groupClient.getMyJoinedAppletsHashes();
        if (allMyAppletHashes.map((hash) => hash.toString()).includes(appletHash.toString())) {
          const groupDnaHash: DnaHash = (app.cell_info['group'][0].value as ProvisionedCell)
            .cell_id[0];
          groupsWithApplet.push(groupDnaHash);
        }
      }),
    );
    return groupsWithApplet;
  }

  /**
   * --------------------------------------------------------------------------
   * Applet Classes
   * --------------------------------------------------------------------------
   */

  /**
   * This only returns applets whose UI supports a cross group view according
   * to its weave.config.json
   */
  runningAppletClasses = pipe(this.runningApplets, (applets) =>
    asyncDerived(this.allAppAssetInfos, (assetInfos) => {
      const runningAppletIds = applets.map((appletHash) => encodeHashToBase64(appletHash));
      const appletClasses: Record<
        ToolCompatibilityId,
        { appletIds: AppletId[]; toolName: string }
      > = {};
      Object.entries(assetInfos).forEach(([appId, [info, weaveConfig]]) => {
        if (
          appId.startsWith('applet#') &&
          info.distributionInfo.type === 'web2-tool-list' &&
          weaveConfig?.crossGroupView
        ) {
          const appletId = appletIdFromAppId(appId);
          if (runningAppletIds.includes(appletId)) {
            const classId = info.distributionInfo.info.toolCompatibilityId;
            const otherAppletsOfSameClass = appletClasses[classId]?.appletIds;
            if (otherAppletsOfSameClass) {
              appletClasses[classId] = {
                toolName: info.distributionInfo.info.toolName,
                appletIds: [...otherAppletsOfSameClass, appletId],
              };
            } else {
              appletClasses[classId] = {
                toolName: info.distributionInfo.info.toolName,
                appletIds: [appletId],
              };
            }
          }
        }
      });
      return appletClasses;
    }),
  );

  appletClassInfo = new LazyMap((toolCompatibilityId: ToolCompatibilityId) => {
    return pipe(this.runningAppletClasses, (appletClasses) => {
      const found = Object.entries(appletClasses).find(([id, _]) => id === toolCompatibilityId);
      if (found) {
        return {
          toolCompatibilityId: found[0],
          toolName: found[1].toolName,
        };
      }
      return undefined;
    });
  });

  toolLogo = new LazyMap((toolCompatibilityId: ToolCompatibilityId) => {
    return asyncReadable<string | undefined>(async (set) => {
      const toolIcon = await this.toolIcon(toolCompatibilityId);
      set(toolIcon);
    });
  });

  /**
   * --------------------------------------------------------------------------
   * Assets
   * --------------------------------------------------------------------------
   */

  dnaLocations = new LazyHoloHashMap((dnaHash: DnaHash) =>
    asyncDerived(this.installedApps, async (installedApps) => {
      let app = findAppForDnaHash(installedApps, dnaHash);

      if (!app) {
        const installedAppsRecent = await this.adminWebsocket.listApps({});
        app = findAppForDnaHash(installedAppsRecent, dnaHash);
        if (!app) throw new Error('The given dna is not installed');
      }
      if (!app.appInfo.installed_app_id.startsWith('applet#')) {
        throw new Error("The given dna is part of an app that's not an applet.");
      }
      return {
        appletHash: appletHashFromAppId(app.appInfo.installed_app_id),
        appInfo: app.appInfo,
        roleName: app.roleName,
      } as DnaLocation;
    }),
  );

  hrlLocations = new LazyHoloHashMap(
    (dnaHash: DnaHash) =>
      new LazyHoloHashMap((hash: EntryHash | ActionHash) => {
        return asyncDerived(this.dnaLocations.get(dnaHash)!, async (dnaLocation: DnaLocation) => {
          if (encodeHashToBase64(hash) === encodeHashToBase64(NULL_HASH)) {
            return {
              dnaLocation,
              entryDefLocation: undefined,
            } as HrlLocation;
          }
          const [appClient, _] = await this.getAppClient(dnaLocation.appInfo.installed_app_id);
          const entryDefLocation = await locateHrl(this.adminWebsocket, appClient, dnaLocation, [
            dnaHash,
            hash,
          ]);
          if (!entryDefLocation) return undefined;

          return {
            dnaLocation,
            entryDefLocation,
          } as HrlLocation;
        });
      }),
  );

  assetInfo = new LazyMap((walStringified: string) => {
    const wal = deStringifyWal(walStringified);
    return pipe(this.hrlLocations.get(wal.hrl[0])!.get(wal.hrl[1])!, (location) =>
      location
        ? pipe(this.appletStores.get(location.dnaLocation.appletHash)!, (appletStore) =>
            lazyLoad(async () => {
              const host = await appletStore!.getHost();
              if (!host) {
                throw new ToolHostUnavailableError(
                  encodeHashToBase64(location.dnaLocation.appletHash),
                );
              }
              return host.getAppletAssetInfo(
                wal,
                location.entryDefLocation
                  ? {
                      roleName: location.dnaLocation.roleName,
                      integrityZomeName: location.entryDefLocation.integrity_zome,
                      entryType: location.entryDefLocation.entry_def,
                    }
                  : undefined,
              );
            }),
          )
        : completed(undefined),
    );
  });

  allAppAssetInfos = manualReloadStore(async () => getAllAppAssetsInfos());

  /**
   * --------------------------------------------------------------------------
   * App Clients and Logging
   * --------------------------------------------------------------------------
   */

  _authenticationTokens: Record<InstalledAppId, AppAuthenticationToken> = {};

  async getAuthenticationToken(appId: InstalledAppId): Promise<AppAuthenticationToken> {
    let token = this._authenticationTokens[appId];
    if (!token) {
      token = (
        await this.adminWebsocket.issueAppAuthenticationToken({
          installed_app_id: appId,
          single_use: false,
          expiry_seconds: 0,
        })
      ).token;
      this._authenticationTokens[appId] = token;
    }
    return token;
  }

  _appClients: Record<InstalledAppId, [AppWebsocket, AppAuthenticationToken]> = {};

  async getAppClient(appId: InstalledAppId): Promise<[AppWebsocket, AppAuthenticationToken]> {
    const cached = this._appClients[appId];
    if (cached && this.isAppClientHealthy(cached[0])) return cached;
    if (cached) await this.closeAppClient(appId);
    return this.connectAppClient(appId);
  }

  private isAppClientHealthy(appWs: AppWebsocket): boolean {
    // The cached AppWebsocket can become unusable for two reasons we can't
    // recover from in-place: the underlying socket is no longer OPEN, or
    // holochain-client-js cleared its internal auth token after a failed
    // reconnect (in which case future requests reject with WebsocketClosedError
    // forever). The readyState check catches the former; we fall back to
    // rebuilding the client in either case.
    const socket = (appWs as unknown as { client: { socket: WebSocket } }).client.socket;
    return socket.readyState === WebSocket.OPEN;
  }

  private async connectAppClient(
    appId: InstalledAppId,
  ): Promise<[AppWebsocket, AppAuthenticationToken]> {
    let token = await this.getAuthenticationToken(appId);
    let appWs: AppWebsocket;
    try {
      appWs = await createAppWebsocket({ token });
    } catch (e) {
      // If the conductor rejects the cached token (e.g. the conductor
      // restarted and lost its in-memory token store), drop the cached
      // token and re-issue once.
      if (this.isInvalidTokenError(e)) {
        delete this._authenticationTokens[appId];
        token = await this.getAuthenticationToken(appId);
        appWs = await createAppWebsocket({ token });
      } else {
        throw e;
      }
    }
    if (window.__ZOME_CALL_LOGGING_ENABLED__) {
      // ZOME_CALL_LOGGING (this comment is just for the purpose of code searchability)
      instrumentZomeCallLogging(appWs, ({ fnName, durationMs }) =>
        this.logZomeCall({
          info: { durationMs, fnName, installedAppId: appId },
        }),
      );
    }
    this._appClients[appId] = [appWs, token];
    return [appWs, token];
  }

  private isInvalidTokenError(e: unknown): boolean {
    return e instanceof Error && e.name === 'InvalidTokenError';
  }

  async closeAppClient(appId: InstalledAppId): Promise<void> {
    const client = this._appClients[appId];
    if (client) {
      try {
        await (client[0].client as WsClient).close();
      } catch (e) {
        console.warn(`Failed to close WebSocket for ${appId}:`, e);
      }
      delete this._appClients[appId];
      delete this._authenticationTokens[appId];
    }
  }

  zomeCallLogs: Record<InstalledAppId, ZomeCallCounts> = {};

  logZomeCall(info: ZomeCallLogInfoExtended) {
    let logs = this.zomeCallLogs[info.info.installedAppId];
    if (!logs) {
      logs = {
        totalCounts: 0,
        functionCalls: {},
        firstCall: Date.now(),
      };
    }

    logs.totalCounts += 1;
    let functionCallsFn = logs.functionCalls[info.info.fnName];
    if (!functionCallsFn) functionCallsFn = [];
    functionCallsFn.push({
      timestamp: Date.now(),
      durationMs: info.info.durationMs,
      iframeType: info.subType ? info.subType : undefined,
    });

    logs.functionCalls[info.info.fnName] = functionCallsFn;
    this.zomeCallLogs[info.info.installedAppId] = logs;
  }

  /**
   * --------------------------------------------------------------------------
   * Utilities
   * --------------------------------------------------------------------------
   */

  async reloadManualStores() {
    onlineDebugLog(
      '[OnlineDebug] reloadManualStores() called',
      new Error().stack?.split('\n').slice(1, 4).join(' <- '),
    );
    await this.disabledGroups.reload();
    await this.groupStores.reload();
    await this.installedApps.reload();
    await this.allAppAssetInfos.reload();
  }

  /**
   * Refresh the stores that go stale when an applet is activated (joined) in a
   * group: the conductor's installed-app list and the activating group's
   * joined-applet state.
   */
  async reloadAfterAppletActivation(groupStore: GroupStore) {
    await this.installedApps.reload();
    await this.allAppAssetInfos.reload();
    await groupStore.allMyApplets.reload();
  }

  /**
   * Refresh the conductor's installed-app list, which is the authority the
   * per-group applet status stores derive from.
   */
  async reloadAfterAppletEnableDisable() {
    await this.installedApps.reload();
  }

  async emitParentToAppletMessage(message: ParentToAppletMessage, forApplets: AppletId[]) {
    // Send to iframes of main window
    this.iframeStore.postMessageToAppletIframes({ type: 'some', ids: forApplets }, message);
    // Send to iframes of WAL windows
    return window.electronAPI.parentToAppletMessage(message, forApplets);
  }

  /**
   * Tell all applet iframes which UI hints changed
   */
  broadcastUiHintsChange(hints: Partial<UiHints>) {
    const message: ParentToAppletMessage = { type: 'ui-hints-change', hints };
    // Send to all applet iframes in main window
    this.iframeStore.postMessageToAppletIframes({ type: 'all' }, message);
    this.iframeStore.postMessageToCrossGroupIframes(message);
    // Also broadcast to WAL windows
    window.electronAPI.parentToAppletMessage(message, []);
  }
}
