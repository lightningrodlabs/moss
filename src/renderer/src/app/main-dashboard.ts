import { consume, provide } from '@lit/context';
import { classMap } from 'lit/directives/class-map.js';
import { state, customElement, query, property } from 'lit/decorators.js';
import { repeat } from 'lit/directives/repeat.js';
import { encodeHashToBase64, DnaHash, decodeHashFromBase64, DnaHashB64 } from '@holochain/client';
import { LitElement, html, css, nothing, TemplateResult } from 'lit';
import {
  StoreSubscriber,
  asyncDeriveStore,
  completed,
  joinAsyncMap,
  toPromise,
} from '@holochain-open-dev/stores';
import { Hrl, mapValues } from '@holochain-open-dev/utils';
import { notify, notifyError, wrapPathInSvg } from '@holochain-open-dev/elements';
import { localized, msg, str } from '@lit/localize';
import type { MossSettings } from '../self/settings/moss-settings.js';
import { mdiAccountLockOpen, mdiAccountMultiplePlus, mdiPuzzle } from '@mdi/js';
import {
  AppletHash,
  AppletId,
  WAL,
  OpenAssetMode,
  WeaveLocation,
  weaveUrlToLocation,
  weaveUrlFromWal,
  decodeContext,
} from '@theweave/api';
import { InviteParseError, invitePropsToPartialModifiers, weaveLinkVersion } from '@theweave/utils';
import { WEAVE_PROTOCOL_VERSION } from '@theweave/moss-types';
import { foreignVersionLinkMessage, inviteErrorMessage } from '../invite-error.js';
import { releaseSeriesFromVersion } from '../release-series.js';
import type { AppletHostResponse } from '../types.js';

import '@holochain-open-dev/elements/dist/elements/display-error.js';
import '@shoelace-style/shoelace/dist/components/spinner/spinner.js';
import '@shoelace-style/shoelace/dist/components/alert/alert.js';
import '@shoelace-style/shoelace/dist/components/button/button.js';
import '@shoelace-style/shoelace/dist/components/icon/icon.js';
import '@shoelace-style/shoelace/dist/components/icon-button/icon-button.js';

import '@theweave/elements/dist/elements/weave-client-context.js';
import '@theweave/elements/dist/elements/wal-to-pocket.js';

import '../self/home/welcome-view/welcome-view.js';
import './home-actions.js';
import { homeActionIcon, type HomeActionDetail } from './home-actions.js';
import { animateFromOrigin } from '../ui/dialog-origin-animation.js';
import '../self/home/activity-view/activity-view.js';
import '../assets/assets-graph/assets-graph.js';
import '../groups/elements/entry-title.js';
import './navigation/groups-sidebar.js';
import './dialogs/join-group-dialog.js';
import '../self/cross-group/cross-group-main.js';
import '../tool-library/tool-library.js';
import '../layout/views/asset-view.js';
import '../groups/elements/group-container.js';
import {
  GROUP_FRAME_COLOR_EVENT,
  type GroupContainer,
} from '../groups/elements/group-container.js';
import type { GroupContextAction } from './navigation/group-context-menu-items.js';
import './debugging-panel/debugging-panel.js';

import '../ui/moss-dialog.js';
import '../self/settings/moss-settings.js';
import '../self/services/services-panel.js';
import type { MossServicesPanel } from '../self/services/services-panel.js';
import { audioSourceGrants } from '../audio-sources/grants-store.js';
import './design-feedback/design-feedback-controller.js';
import '../theme/elements/theme-editor.js';
import './dialogs/tool-info-dialog.js';
import '../audio-sources/audio-source-chips.js';
import { initAudioSourceGrantsStore } from '../audio-sources/grants-store.js';
import { ToolInfoDialog, ToolInfoInput } from './dialogs/tool-info-dialog.js';
import './dialogs/reenable-tool-dialog.js';
import { ReenableToolDialog, ReenableToolInput } from './dialogs/reenable-tool-dialog.js';

import { mossStyles } from '../shared-styles.js';
import { mossStoreContext } from '../context.js';
import { MossStore } from '../moss-store.js';
import { JoinGroupDialog } from './dialogs/join-group-dialog.js';
import { CreateGroupDialog } from './dialogs/create-group-dialog.js';

import '../assets/asset-tags/tag-selection-dialog.js';
import '../assets/pocket/pocket.js';
import '../assets/pocket/pocket-drop.js';
import '../assets/creatables/creatable-palette.js';
import { MossPocket } from '../assets/pocket/pocket.js';
import { nextOpenDialog } from '../assets/pocket/pocket-layout.js';
import { CreatablePalette } from '../assets/creatables/creatable-palette.js';
import { appletMessageHandler, handleAppletIframeMessage } from '../applets/applet-host.js';
import { installServiceBridge, migrateLegacyServiceState } from '../services/singletons.js';
import { openViewsContext } from '../layout/context.js';
import { AppOpenViews } from '../layout/types.js';
import { progenitorFromProperties } from '../utils.js';
import { dialogMessagebox } from '../electron-api.js';
import { UpdateFeedMessage } from '../types.js';
import { ToolCompatibilityId } from '@theweave/moss-types';
import { TagSelectionDialog } from '../assets/asset-tags/tag-selection-dialog.js';
import {
  chevronDoubleLeftIcon,
  chevronDoubleRightIcon,
  closeIcon,
  magnifyingGlassIcon,
  turingBlobIcon,
  turingBlobIconHover,
} from '../ui/icons.js';
import { MossDialog } from '../ui/moss-dialog.js';
import '../ui/moss-context-menu.js';
import type { MossContextMenu } from '../ui/moss-context-menu.js';

type OpenTab =
  | {
      type: 'wal';
      wal: WAL;
      groupHashesB64: DnaHashB64[];
      appletIds: AppletId[];
    }
  | {
      type: 'html';
      template: TemplateResult;
      title: string;
      icon?: string;
    }
  | {
      type: 'not found';
    };

export type TabInfo = {
  id: string;
  tab: OpenTab;
};

export type PersonalViewState =
  | {
      type: 'moss';
      name: string;
    }
  | {
      type: 'tool';
      toolCompatibilityId: ToolCompatibilityId;
    };

export type DashboardState =
  | {
      viewType: 'personal';
      viewState: PersonalViewState;
    }
  | { viewType: 'group'; groupHash: DnaHash; appletHash?: AppletHash; wal?: WAL };

export type AssetViewerState = {
  position: 'side';
  visible: boolean;
};

@localized()
@customElement('main-dashboard')
export class MainDashboard extends LitElement {
  @consume({ context: mossStoreContext })
  @state()
  _mossStore!: MossStore;

  @query('#join-group-dialog')
  joinGroupDialog!: JoinGroupDialog;

  @query('#create-group-dialog')
  createGroupDialog!: CreateGroupDialog;

  @query('#tool-info-dialog')
  toolInfoDialog!: ToolInfoDialog;

  @query('#reenable-tool-dialog')
  reenableToolDialog!: ReenableToolDialog;

  @query('#add-group-dialog')
  addGroupDialog!: MossDialog;

  @query('#settings-dialog')
  settingsDialog!: MossDialog;

  @query('#home-context-menu')
  homeContextMenu!: MossContextMenu;

  @query('#services-dialog')
  servicesDialog!: MossDialog;

  @query('moss-services-panel')
  servicesPanel: MossServicesPanel | undefined;

  /**
   * The Services panel calls the service bridge as soon as it connects, and
   * the bridge is installed after the first render, so the panel is created
   * only when the dialog first opens.
   */
  @state()
  _servicesOpened = false;

  @query('moss-settings')
  _mossSettings!: MossSettings;

  @state()
  _feedbackUnread = 0;

  private _feedbackUnreadUnsub: (() => void) | undefined;
  private _openFeedbackSettingsUnsub: (() => void) | undefined;

  @query('#tag-selection-dialog')
  _tagSelectionDialog!: TagSelectionDialog;

  @query('#pocket')
  _pocket!: MossPocket;

  @query('#creatable-palette')
  _creatablePalette!: CreatablePalette;

  @property()
  initialGroup: DnaHash | undefined;

  @state()
  appVersion: string | undefined;

  @state()
  _drawerWidth: number = 380;

  /** Where the Library button was when the Library opened, for its open and close animations. */
  private _libraryOrigin: DOMRect | undefined;
  /** The view the Library was opened from, which its close button returns to. */
  private _libraryReturnState: DashboardState | undefined;

  @state()
  _drawerResizing = false;

  @state()
  _resizeDrawerX: number | null = null;

  @state()
  showCreatablePanel: boolean = false;

  @state()
  _pocketDrop = false;

  @state()
  _openTabs: Record<string, TabInfo> = {}; // open tabs by id

  @state()
  _openGroups: DnaHash[] = [];

  @state()
  _openApplets: AppletHash[] = [];

  @state()
  _selectedTab: TabInfo | undefined;

  @state()
  _updateFeed: Array<UpdateFeedMessage> = [];

  @state()
  hoverPersonalView = false;

  @state()
  reloading = false;

  @state()
  slowLoading = false;

  @state()
  slowReloadTimeout: number | undefined;

  /** Audio captures running now; the Services button shows a dot while there are any. */
  _liveCaptures = new StoreSubscriber(
    this,
    () => audioSourceGrants,
    () => [],
  );

  _dashboardState = new StoreSubscriber(
    this,
    () => this._mossStore.dashboardState(),
    () => [this._mossStore],
  );

  /** The Tool whose cross-group main view is open, if any. */
  openCrossGroupTool(): ToolCompatibilityId | undefined {
    const state = this._dashboardState.value;
    return state.viewType === 'personal' && state.viewState.type === 'tool'
      ? state.viewState.toolCompatibilityId
      : undefined;
  }

  _crossGroupShownGroups = new StoreSubscriber(
    this,
    () => {
      const toolCompatibilityId = this.openCrossGroupTool();
      return toolCompatibilityId
        ? this._mossStore.crossGroupShownGroups.get(toolCompatibilityId)
        : completed<DnaHashB64[]>([]);
    },
    () => [this._mossStore, this.openCrossGroupTool()],
  );

  _assetViewerState = new StoreSubscriber(
    this,
    () => this._mossStore.assetViewerState(),
    () => [this._mossStore],
  );

  _draggedWal = new StoreSubscriber(
    this,
    () => this._mossStore.draggedWal(),
    () => [this._mossStore],
  );

  _addedToPocket = new StoreSubscriber(
    this,
    () => this._mossStore.addedToPocket(),
    () => [this._mossStore],
  );

  _allGroupHashes = new StoreSubscriber(
    this,
    () => this._mossStore.allGroupsDnaHashes,
    () => [this._mossStore],
  );

  _runningApplets = new StoreSubscriber(
    this,
    () => this._mossStore.runningApplets,
    () => [this._mossStore],
  );

  _runningAppletClasses = new StoreSubscriber(
    this,
    () => this._mossStore.runningAppletClasses,
    () => [this, this._mossStore],
  );

  _reloadingApplets: Array<AppletId> = [];

  // Listener references for cleanup in disconnectedCallback
  private _appletMessageListener: ((event: MessageEvent) => void) | undefined;
  private _keydownListener: ((event: KeyboardEvent) => void) | undefined;
  private _openAssetUnsub: (() => void) | undefined;

  @provide({ context: openViewsContext })
  @property()
  openViews: AppOpenViews = {
    openAppletMain: async (appletHash, wal) => {
      const groupsForApplet = await toPromise(this._mossStore.groupsForApplet.get(appletHash)!);
      const groupDnaHashes = Array.from(groupsForApplet.keys());
      if (groupDnaHashes.length === 0) {
        notifyError(msg('Tool not found in any of your groups.'));
        throw new Error('Tool not found in any of your groups.');
      }
      if (
        !this._openApplets
          .map((appletHash) => appletHash.toString())
          .includes(appletHash.toString())
      ) {
        this._openApplets = [...this._openApplets, appletHash];
      }
      // pick an arbitrary group this applet is installed in
      const groupDnaHash = groupDnaHashes[0];
      this._mossStore.setDashboardState({
        viewType: 'group',
        groupHash: groupDnaHash,
        appletHash,
        wal,
      });
    },
    openCrossGroupMain: (toolCompatibilityId) => {
      this._mossStore.setDashboardState({
        viewType: 'personal',
        viewState: {
          type: 'tool',
          toolCompatibilityId,
        },
      });
    },
    openAsset: async (wal: WAL, mode?: OpenAssetMode) => {
      const tabId = weaveUrlFromWal(wal);
      try {
        const [groupContextHashesB64, appletContextIds] = await this.getRelatedGroupsAndApplets(
          wal.hrl,
        );
        const tabInfo: TabInfo = {
          id: tabId,
          tab: {
            type: 'wal',
            wal,
            groupHashesB64: groupContextHashesB64,
            appletIds: appletContextIds,
          },
        };
        this.openTab(tabInfo, mode);
      } catch (e) {
        console.error(e);
        this.openTab({
          id: Date.now().toString(),
          tab: {
            type: 'not found',
          },
        });
      }
    },
    userSelectWal: async (from, groupDnaHash) => {
      if (from === 'create') {
        this._creatablePalette.show(groupDnaHash);
      } else {
        if (from == 'pocket-no-create') {
          this._pocket.show('select-no-create');
        } else {
          this._pocket.show('select');
        }
      }

      return new Promise((resolve) => {
        const listener = (e) => {
          switch (e.type) {
            case 'cancel-select-wal':
              this.removeEventListener('cancel-select-wal', listener);
              return resolve(undefined);
            case 'wal-selected':
              const wal: WAL = e.detail.wal;
              this.removeEventListener('wal-selected', listener);
              this._pocket.hide();
              return resolve(wal);
          }
        };
        this.addEventListener('wal-selected', listener);
        this.addEventListener('cancel-select-wal', listener);
      });
    },
    userSelectAssetRelationTag: async () => {
      this._tagSelectionDialog.show();

      return new Promise((resolve) => {
        const listener = (e) => {
          switch (e.type) {
            case 'cancel-select-asset-relation-tag':
              this.removeEventListener('cancel-select-asset-relation-tag', listener);
              return resolve(undefined);
            case 'asset-relation-tag-selected':
              const tag: string = e.detail;
              this.removeEventListener('asset-relation-tag-selected', listener);
              this._tagSelectionDialog.hide();
              return resolve(tag);
          }
        };
        this.addEventListener('asset-relation-tag-selected', listener);
        this.addEventListener('cancel-select-asset-relation-tag', listener);
      });
    },
    toggleSearch: () => this.toggleSearch(),
    togglePocket: () => this.togglePocket(),
  };

  openZomeCallPanel() {
    const tabId = 'debugging-panel';
    const tabInfo: TabInfo = {
      id: tabId,
      tab: {
        type: 'html',
        title: 'Debugging Panel',
        template: html` <debugging-panel></debugging-panel> `,
      },
    };
    this._mossStore.setAssetViewerState({ position: 'side', visible: true });
    this.openTab(tabInfo);
  }

  async getRelatedGroupsAndApplets(hrl: Hrl): Promise<[DnaHashB64[], AppletId[]]> {
    console.debug('getRelatedGroupsAndApplets', hrl);
    const first = this._mossStore.hrlLocations.get(hrl[0])!;
    console.debug('getRelatedGroupsAndApplets first', first);
    const location = await toPromise(first.get(hrl[1])!);
    if (!location) {
      return [[], []];
    }
    const appletContextHashes = [encodeHashToBase64(location.dnaLocation.appletHash)];
    const groupsForApplet = await toPromise(
      this._mossStore.groupsForApplet.get(location.dnaLocation.appletHash)!,
    );
    const groupDnaHashes = Array.from(groupsForApplet.keys());
    const groupContextHashesB64 = groupDnaHashes.map((hash) => encodeHashToBase64(hash));
    return [groupContextHashesB64, appletContextHashes];
  }

  async openTab(tabInfo: TabInfo, mode?: OpenAssetMode) {
    console.debug('openTab', tabInfo, mode);
    if (mode === 'window') throw Error("Mode 'window' cannot be opened in a tab");
    const alreadyOpen = Object.values(this._openTabs).find(
      (tabInfoExisting) => tabInfo.id === tabInfoExisting.id,
    );
    if (!alreadyOpen) {
      this._openTabs[tabInfo.id] = tabInfo;
    }
    this._mossStore.setAssetViewerState({
      position: 'side',
      visible: true,
    });
    this._selectedTab = tabInfo;
  }

  async handleOpenInvite(inviteProps: string) {
    const groups = await toPromise(
      asyncDeriveStore(this._mossStore.groupStores, (groups) =>
        joinAsyncMap(mapValues(groups, (groupStore) => groupStore.modifiers)),
      ),
    );

    const modifiers = invitePropsToPartialModifiers(inviteProps);

    const alreadyJoinedGroup = Array.from(groups.entries()).find(
      ([_, groupModifiers]) =>
        groupModifiers.network_seed === modifiers.networkSeed &&
        progenitorFromProperties(groupModifiers.properties) === modifiers.progenitor,
    );

    if (alreadyJoinedGroup) {
      notify(msg("You're already part of this group."));
      this.openGroup(alreadyJoinedGroup[0]);
    } else {
      this.joinGroupDialog.open(modifiers);
    }
  }

  async handleOpenGroup(networkSeed: string) {
    const groups = await toPromise(
      asyncDeriveStore(this._mossStore.groupStores, (groups) =>
        joinAsyncMap(mapValues(groups, (groupStore) => groupStore.modifiers)),
      ),
    );

    const alreadyJoinedGroup = Array.from(groups.entries()).find(
      ([_, groupModifiers]) => groupModifiers.network_seed === networkSeed,
    );

    if (alreadyJoinedGroup) {
      this.openGroup(alreadyJoinedGroup[0]);
    } else {
      notifyError(msg('The link is for a group you are not part of.'));
    }
  }

  async handleOpenWal(wal: WAL) {
    const tabId = weaveUrlFromWal(wal);
    const alreadyOpen = Object.values(this._openTabs).find((tabInfo) => tabInfo.id === tabId);
    if (alreadyOpen) {
      this.openTab(alreadyOpen);
      return;
    }
    try {
      const [groupContextHashesB64, appletContextIds] = await this.getRelatedGroupsAndApplets(
        wal.hrl,
      );
      const tabInfo: TabInfo = {
        id: tabId,
        tab: {
          type: 'wal',
          wal,
          groupHashesB64: groupContextHashesB64,
          appletIds: appletContextIds,
        },
      };
      this.openTab(tabInfo);
    } catch (e) {
      this.openTab({
        id: Date.now().toString(),
        tab: {
          type: 'not found',
        },
      });
    }
  }

  async handleOpenWurl(wurl: string) {
    let weaveLocation: WeaveLocation | undefined;
    try {
      weaveLocation = weaveUrlToLocation(wurl);
    } catch (e) {
      notifyError(msg('Invalid URL'));
      console.error(e);
      return;
    }
    if (!weaveLocation) {
      notifyError(msg('Failed to parse URL'));
    } else {
      switch (weaveLocation.type) {
        case 'applet':
          return this.handleOpenAppletMain(weaveLocation.appletHash);
        case 'group':
          // TODO fix after renaming of group links to invite links
          notifyError(msg('URL type not supported.'));
          return;
        case 'invitation':
          // TODO implement after renaming of group links to invite links
          notifyError(msg('URL type not supported.'));
          return;
        case 'asset':
          return this.handleOpenWal(weaveLocation.wal);
      }
    }
  }

  async handleOpenAppletMain(appletHash: AppletHash, wal?: WAL) {
    this.openViews.openAppletMain(appletHash, wal);
  }

  hardRefresh() {
    this.slowLoading = false;
    window.removeEventListener('beforeunload', this.beforeUnloadListener);
    // The logic to set this variable lives in walwindow.html
    if ((window as any).__WINDOW_CLOSING__) {
      (window as any).electronAPI.closeWindow();
    } else {
      window.location.reload();
    }
  }

  beforeUnloadListener = async (e) => {
    console.log('GOT BEFOREUNLOAD EVENT: ', e);
    // Wait first to check whether it's triggered by a will-navigate or will-frame-navigate
    // event to an external location (https, mailto, ...) and this listener should therefore
    // not be executed (https://github.com/electron/electron/issues/29921)
    let shouldProceed = true;
    await new Promise((resolve) => {
      window.electronAPI.onWillNavigateExternal(() => {
        shouldProceed = false;
        window.electronAPI.removeWillNavigateListeners();
        resolve(null);
      });
      setTimeout(() => {
        resolve(null);
      }, 500);
    });

    e.preventDefault();

    if (shouldProceed) {
      e.preventDefault();
      this.reloading = true;
      console.log('onbeforeunload event');
      // If it takes longer than 5 seconds to unload, offer to hard reload
      this.slowReloadTimeout = window.setTimeout(() => {
        this.slowLoading = true;
      }, 4500);
      await this._mossStore.iframeStore.postMessageToAppletIframes(
        { type: 'all' },
        { type: 'on-before-unload' },
      );
      console.log('on-before-unload callbacks finished.');
      window.removeEventListener('beforeunload', this.beforeUnloadListener);
      // The logic to set this variable lives in index.html
      window.location.reload();
      if ((window as any).__WINDOW_CLOSING__) {
        console.log('__WINDOW_CLOSING__ is true');
        window.electronAPI.closeMainWindow();
      } else {
        window.location.reload();
      }
    }
  };

  private _toolInfoListener = (e: Event) => {
    const detail = (e as CustomEvent<ToolInfoInput>).detail;
    if (!detail) return;
    this.toolInfoDialog?.show(detail);
  };

  private _reenableToolListener = (e: Event) => {
    const detail = (e as CustomEvent<ReenableToolInput>).detail;
    if (!detail) return;
    this.reenableToolDialog?.show(detail);
  };

  /**
   * The frame and the border of the selected group's icon take the color of
   * the group's theme. Without one they keep the color of the user's theme.
   */
  private setFrameColor(color: string | undefined) {
    if (color) this.style.setProperty('--moss-frame-bg', color);
    else this.style.removeProperty('--moss-frame-bg');
  }

  protected updated() {
    if (this._dashboardState.value.viewType !== 'group') this.setFrameColor(undefined);
  }

  private _frameColorListener = (e: Event) =>
    this.setFrameColor((e as CustomEvent<{ color?: string }>).detail.color);

  connectedCallback(): void {
    super.connectedCallback();
    this.addEventListener('open-tool-info', this._toolInfoListener);
    this.addEventListener('open-reenable-tool', this._reenableToolListener);
    this.addEventListener(GROUP_FRAME_COLOR_EVENT, this._frameColorListener);
    window.electronAPI
      .getFeedbackUnreadCount()
      .then((count) => (this._feedbackUnread = count))
      .catch((e) => console.warn('Failed to read feedback unread count: ', e));
    this._feedbackUnreadUnsub = window.electronAPI.onFeedbackUnreadChanged((_, count) => {
      this._feedbackUnread = count;
    });
    this._openFeedbackSettingsUnsub = window.electronAPI.onOpenFeedbackSettings(() => {
      this._mossSettings?.showFeedbackTab();
      this.settingsDialog?.show();
    });
  }

  async firstUpdated() {
    if (this.initialGroup) this.openGroup(this.initialGroup);
    // add the beforeunload listener only 10 seconds later as there won't be anything
    // meaningful to save by applets before and it will ensure that the iframes
    // are ready to respond to the on-before-reload event
    setTimeout(() => {
      window.addEventListener('beforeunload', this.beforeUnloadListener);
    }, 10000);

    this._appletMessageListener = appletMessageHandler(this._mossStore, this.openViews);
    window.addEventListener('message', this._appletMessageListener);

    // Route host service events from main to this window's frames, and move
    // service switches and consents stored by older versions into main.
    installServiceBridge(this._mossStore.iframeStore);
    void migrateLegacyServiceState().catch((e) =>
      console.warn('[services] moving stored switches and consents to main failed', e),
    );
    // The speech model's cold start can take several seconds and is
    // otherwise invisible; say so while it happens.
    window.electronAPI.onAsrStatus((_e, status) => {
      if (status === 'starting') {
        notify(msg('Starting local transcription model…'), 'primary', undefined, 8000);
      }
    });
    window.electronAPI.onAppletToParentMessage(async (_e, payload) => {
      // Always send SOMETHING back — the main process waits up to 60s
      // on this response, so any uncaught throw here would surface in
      // the WAL window as a 60s timeout instead of the real error.
      try {
        if (!payload.message.source) {
          throw new Error('source not defined in AppletToParentMessage');
        }
        const result = await handleAppletIframeMessage(
          this._mossStore,
          this.openViews,
          payload.message.source,
          payload.message.request,
          'wal-window',
        );
        const response: AppletHostResponse = { type: 'success', result };
        await window.electronAPI.appletMessageToParentResponse(response, payload.id);
      } catch (e) {
        const error = e instanceof Error ? e.message : String(e);
        const response: AppletHostResponse = { type: 'error', error };
        await window.electronAPI.appletMessageToParentResponse(response, payload.id);
      }
    });
    void initAudioSourceGrantsStore();

    // Received from WAL windows on request when the main window is reloaded
    window.electronAPI.onIframeStoreSync((_e, payload) => {
      const [appletIframes, crossGroupIframes] = payload;
      Object.entries(appletIframes).forEach(([appletId, iframes]) => {
        iframes.forEach(({ id, subType }) => {
          this._mossStore.iframeStore.registerAppletIframe(appletId, {
            id,
            subType,
            source: 'wal-window',
          });
        });
      });
      Object.entries(crossGroupIframes).forEach(([toolCompatibilityId, iframes]) => {
        iframes.forEach(({ id, subType }) => {
          this._mossStore.iframeStore.registerCrossGroupIframe(toolCompatibilityId, {
            id,
            subType,
            source: 'wal-window',
          });
        });
      });
    });

    window.electronAPI.onSwitchToWeaveLocation((_, weaveLocation) => {
      if (weaveLocation) {
        if (weaveLocation.type === 'applet') {
          this.openViews.openAppletMain(weaveLocation.appletHash /*, weaveLocation.wal*/);
        } else if (weaveLocation.type === 'group') {
          this.openGroup(weaveLocation.dnaHash);
        }
      }
    });

    window.electronAPI.onDeepLinkReceived(async (_, deepLink) => {
      console.log('Received deeplink: ', deepLink);
      try {
        // A link made by another Moss version points at content this version cannot
        // reach, so say so rather than acting on a half-understood link.
        const linkVersion = weaveLinkVersion(deepLink);
        if (linkVersion && linkVersion !== WEAVE_PROTOCOL_VERSION) {
          notifyError(foreignVersionLinkMessage(deepLink, linkVersion));
          return;
        }
        const split = deepLink.split('://');
        // ['we', 'hrl/uhC0k-GO_J2D51Ibh2jKjVJHAHPadV7gndBwrqAmDxRW3b…kzMgM3yU2RkmaCoiY8IVcUQx_TLOjJe8SxJVy7iIhoVIvlZrD']
        const split2 = split[1].split('/');
        // ['hrl', 'uhC0k-GO_J2D51Ibh2jKjVJHAHPadV7gndBwrqAmDxRW3buMpVRa9', 'uhCkkzMgM3yU2RkmaCoiY8IVcUQx_TLOjJe8SxJVy7iIhoVIvlZrD']

        console.log('split 1: ', split);
        console.log('split 2: ', split2);

        if (split2[0] === 'hrl') {
          const contextSplit = split2[2].split('?context=');
          console.log('contextSplit', contextSplit);
          await this.handleOpenWal({
            hrl: [decodeHashFromBase64(split2[1]), decodeHashFromBase64(contextSplit[0])],
            context: contextSplit[1] ? decodeContext(contextSplit[1]) : undefined,
          });
        } else if (split2[0] === 'invite') {
          await this.handleOpenInvite(split2[1]);
        } else if (split2[0] === 'group') {
          await this.handleOpenGroup(split2[1]);
        } else if (split2[0] === 'applet') {
          await this.handleOpenAppletMain(decodeHashFromBase64(split2[1]));
        } else {
          notifyError(msg('Error opening the link.'));
        }
      } catch (e) {
        console.error(e);
        notifyError(
          e instanceof InviteParseError ? inviteErrorMessage(e) : msg('Error opening the link.'),
        );
      }
    });

    window.electronAPI.onRequestFactoryReset(() => {
      this.settingsDialog.show();
    });

    // Shortcuts for the search and the Pocket dialogs. The key match is case sensitive.
    this._keydownListener = (zEvent: KeyboardEvent) => {
      if (!zEvent.altKey) return;
      if (zEvent.key === 's') this.toggleSearch();
      if (zEvent.key === 'p') this.togglePocket();
    };
    window.addEventListener('keydown', this._keydownListener);

    this._openAssetUnsub = this._mossStore.on('open-asset', (wal) => {
      this.handleOpenWal(wal);
    });

    // setInterval(() => {
    //   const allIframes = getAllIframes();
    //   console.log('CURRENT IFRAME COUNT: ', allIframes.length);
    // }, 10000);

    this.appVersion = this._mossStore.version;

    // The feed is keyed by Moss release series, so it follows the running version
    // rather than needing an edit each time the series is bumped.
    const releaseSeries = releaseSeriesFromVersion(this.appVersion);
    if (!releaseSeries) {
      console.warn('Skipping Moss update feed: unrecognized app version ', this.appVersion);
    } else {
      // Fetch Moss update feed
      try {
        const response = await fetch(
          'https://raw.githubusercontent.com/lightningrodlabs/moss/main/news.json',
        );
        const updateFeed = await response.json();
        if (updateFeed[releaseSeries]) {
          this._updateFeed = updateFeed[releaseSeries];
        }
      } catch (e) {
        console.warn('Failed to fetch update feed: ', e);
      }
    }

    await window.electronAPI.requestIframeStoreSync();

    // Load all notifications for the last week
    // await this._mossStore.loadNotificationFeed(7);

    // Load Debug Panel for network stats polling
    // TODO: Have Network stats polling done somewhere else than debug-panel
    this.openZomeCallPanel();
    this._mossStore.setAssetViewerState({ position: 'side', visible: false });
  }

  /**
   * Opens the search or the Pocket dialog, or closes it when it is the one on screen.
   */
  private toggleAssetDialog(requested: 'search' | 'pocket') {
    const next = nextOpenDialog(this._pocket.openMode, requested);
    if (next === undefined) {
      this._pocket.hide();
    } else if (next === requested) {
      void this._pocket.show(requested);
    }
  }

  toggleSearch() {
    this.toggleAssetDialog('search');
  }

  /** The vertical middle of the Pocket button, where the "Added to Pocket" note points. */
  private pocketButtonCenterY(): number {
    const rect = this.shadowRoot?.querySelector('#pocket-button')?.getBoundingClientRect();
    return rect ? rect.top + rect.height / 2 : 0;
  }

  togglePocket() {
    this.toggleAssetDialog('pocket');
  }

  openCreatablePanel() {
    this.showCreatablePanel = true;
    this._creatablePalette.show(this.selectedGroupDnaHash());
    this._creatablePalette.focus();
  }

  resizeMouseDownHandler(e: MouseEvent) {
    e.preventDefault();
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
    this._drawerResizing = true;
    this._resizeDrawerX = e.clientX;
    document.addEventListener('mousemove', this.resizeMouseMoveHandler);
    document.addEventListener('mouseup', this.resizeMouseUpHandler);
  }

  resizeMouseMoveHandler = (e: MouseEvent) => {
    if (this._resizeDrawerX) {
      const deltaX = this._resizeDrawerX - e.clientX;
      this._drawerWidth = this._drawerWidth + deltaX;
    }
    this._resizeDrawerX = e.clientX;
  };

  resizeMouseUpHandler = (_e: MouseEvent) => {
    document.body.style.removeProperty('cursor');
    document.body.style.removeProperty('user-select');
    document.removeEventListener('mousemove', this.resizeMouseMoveHandler);
    document.removeEventListener('mouseup', this.resizeMouseUpHandler);
    this._drawerResizing = false;
  };

  disconnectedCallback(): void {
    super.disconnectedCallback();
    this.removeEventListener('open-tool-info', this._toolInfoListener);
    this.removeEventListener('open-reenable-tool', this._reenableToolListener);
    this.removeEventListener(GROUP_FRAME_COLOR_EVENT, this._frameColorListener);
    this._feedbackUnreadUnsub?.();
    this._feedbackUnreadUnsub = undefined;
    this._openFeedbackSettingsUnsub?.();
    this._openFeedbackSettingsUnsub = undefined;
    if (this._appletMessageListener) {
      window.removeEventListener('message', this._appletMessageListener);
      this._appletMessageListener = undefined;
    }
    if (this._keydownListener) {
      window.removeEventListener('keydown', this._keydownListener);
      this._keydownListener = undefined;
    }
    if (this._openAssetUnsub) {
      this._openAssetUnsub();
      this._openAssetUnsub = undefined;
    }
    window.removeEventListener('beforeunload', this.beforeUnloadListener);
  }

  displayMossView(name: string) {
    return (
      this._dashboardState.value.viewType === 'personal' &&
      this._dashboardState.value.viewState.type === 'moss' &&
      this._dashboardState.value.viewState.name === name
    );
  }

  displayCrossGroupTool(toolCompatibilityId: ToolCompatibilityId) {
    return (
      this._dashboardState.value.viewType === 'personal' &&
      this._dashboardState.value.viewState.type === 'tool' &&
      this._dashboardState.value.viewState.toolCompatibilityId === toolCompatibilityId
    );
  }

  displayApplet(appletHash: AppletHash) {
    return (
      this._dashboardState.value.viewType === 'group' &&
      this._dashboardState.value.appletHash &&
      encodeHashToBase64(this._dashboardState.value.appletHash) === encodeHashToBase64(appletHash)
    );
  }

  displayGroupContainer(groupHash: DnaHash) {
    return (
      this._dashboardState.value.viewType === 'group' &&
      encodeHashToBase64(this._dashboardState.value.groupHash) === encodeHashToBase64(groupHash)
    );
  }

  selectedGroupDnaHash() {
    return this._dashboardState.value.viewType === 'group'
      ? this._dashboardState.value.groupHash
      : undefined;
  }

  async openGroup(groupDnaHash: DnaHash) {
    if (
      !this._openGroups
        .map((hash) => encodeHashToBase64(hash))
        .includes(encodeHashToBase64(groupDnaHash))
    ) {
      this._openGroups = [...this._openGroups, groupDnaHash];
    }
    this._mossStore.setDashboardState({
      viewType: 'group',
      groupHash: groupDnaHash,
    });
    // Clear foyer unread count since group home (with foyer) is now visible
    try {
      const allGroupStores = await toPromise(this._mossStore.groupStores);
      const groupStore = allGroupStores.get(groupDnaHash);
      groupStore?.clearGroupNotificationStatus();
    } catch (e) {
      console.warn('Failed to clear group notification status:', e);
    }
    // this.dynamicLayout.openTab({
    //   id: `group-home-${encodeHashToBase64(groupDnaHash)}`,
    //   type: "component",
    //   componentType: "group-home",
    //   componentState: {
    //     groupDnaHash: encodeHashToBase64(groupDnaHash),
    //   },
    // });
  }

  /** Selects the group, then opens the dialog for the action picked in its context menu. */
  async openGroupAction(groupDnaHash: DnaHash, action: GroupContextAction) {
    await this.openGroup(groupDnaHash);
    await this.updateComplete;
    const groupHashB64 = encodeHashToBase64(groupDnaHash);
    const containers = Array.from(
      this.shadowRoot?.querySelectorAll<GroupContainer>('group-container') ?? [],
    );
    const container = containers.find((c) => encodeHashToBase64(c.groupDnaHash) === groupHashB64);
    // Only the dialog for this action stays open, in this group or any other
    containers.forEach((c) => c.closeGroupActionDialogs(c === container ? action : undefined));
    await container?.requestGroupAction(action);
  }

  async activateAppletsForGroup(groupDnaHash) {
    console.log('Activating applets for group: ', encodeHashToBase64(groupDnaHash));

    if (
      !this._openGroups
        .map((hash) => encodeHashToBase64(hash))
        .includes(encodeHashToBase64(groupDnaHash))
    ) {
      this._openGroups = [...this._openGroups, groupDnaHash];
    }

    const groupStore = await this._mossStore.groupStore(groupDnaHash);
    if (groupStore) {
      const runningGroupApplets = await toPromise(groupStore.allMyRunningApplets);
      const openApplets = this._openApplets;
      const openAppletsStringified = openApplets.map((appletHash) => appletHash.toString());
      runningGroupApplets.forEach((appletHash) => {
        if (!openAppletsStringified.includes(appletHash.toString())) {
          openApplets.push(appletHash);
        }
      });
    } else {
      console.warn('Failed to activate applets for group since group store is not (yet) defined.');
    }
    this.requestUpdate();
  }

  renderToolCrossGroupViews() {
    const personalToolView =
      this._dashboardState.value.viewType === 'personal' &&
      this._dashboardState.value.viewState.type === 'tool';
    switch (this._runningAppletClasses.value.status) {
      case 'pending':
        return personalToolView ? html`${msg('Loading running Tools...')}` : html``;
      case 'error':
        return personalToolView
          ? html`${msg(str`Failed to get running Tools: ${this._runningAppletClasses.value.error}`)}`
          : html``;
      case 'complete':
        return repeat(
          Object.keys(this._runningAppletClasses.value.value),
          (toolCompatibilityId) => toolCompatibilityId,
          (toolCompatibilityId) => html`
            <cross-group-main
              .toolCompatibilityId=${toolCompatibilityId}
              style="flex: 1; ${this.displayCrossGroupTool(toolCompatibilityId)
                ? ''
                : 'display: none;'}
                ${this._drawerResizing ? 'pointer-events: none; user-select: none;' : ''}
                overflow-x: auto;"
            ></cross-group-main>
          `,
        );
      default:
        return html`Invalid async status`;
    }
  }

  renderMossViews() {
    return html`
      <welcome-view
        id="welcome-view"
        .updateFeed=${this._updateFeed}
        style="${this.displayMossView('welcome')
          ? 'display: flex; flex: 1;'
          : 'display: none;'}${this._drawerResizing
          ? 'pointer-events: none; user-select: none;'
          : ''} overflow: hidden;"
        @request-create-group=${() => this.createGroupDialog.open()}
        @request-join-group=${(_e) => this.joinGroupDialog.open()}
        @open-applet-main=${(e: CustomEvent) => {
          this.openViews.openAppletMain(e.detail.applet, e.detail.wal);
        }}
        @open-wal=${async (e) => {
          console.debug('welcome-view open-wal event: ', e);
          await this.handleOpenWal(e.detail);
        }}
        @applet-selected=${(e: CustomEvent) => {
          this.openViews.openAppletMain(e.detail.appletHash);
        }}
        @open-group=${(e: CustomEvent) => {
          this.openGroup(e.detail.groupDnaHash);
        }}
        @personal-view-selected=${(e: CustomEvent) => {
          this._mossStore.setDashboardState({
            viewType: 'personal',
            viewState: e.detail,
          });
        }}
      >
        <home-actions
          slot="top-right"
          .feedbackUnread=${this._feedbackUnread}
          .captureLive=${this._liveCaptures.value.length > 0}
          @open-library=${(e: CustomEvent<HomeActionDetail>) => this.openLibrary(e.detail.origin)}
          @open-services=${(e: CustomEvent<HomeActionDetail>) => this.openServices(e.detail.origin)}
          @open-settings=${(e: CustomEvent<HomeActionDetail>) =>
            this.settingsDialog.showFrom(e.detail.origin)}
        ></home-actions>
      </welcome-view>

      <assets-graph
        id="assets-graph"
        style="${this.displayMossView('assets-graph')
          ? 'display: flex; flex: 1;'
          : 'display: none;'}${this._drawerResizing
          ? 'pointer-events: none; user-select: none;'
          : ''} overflow-x: hidden;"
      ></assets-graph>

      <activity-view
        @open-wal=${async (e) => {
          await this.handleOpenWal(e.detail);
        }}
        @open-applet-main=${(e: CustomEvent) => {
          this.openViews.openAppletMain(e.detail.applet, e.detail.wal);
        }}
        @open-group=${(e: CustomEvent) => {
          this.openGroup(e.detail.groupDnaHash);
        }}
        style="${this.displayMossView('activity-view')
          ? 'display: flex; flex: 1;'
          : 'display: none;'}${this._drawerResizing
          ? 'pointer-events: none; user-select: none;'
          : ''} overflow-x: hidden; overflow-y: auto;"
      ></activity-view>

      <tool-library
        style="${this.displayMossView('tool-library')
          ? 'display: flex; flex: 1;'
          : 'display: none;'}${this._drawerResizing
          ? 'pointer-events: none; user-select: none;'
          : ''} position: relative; overflow-x: auto;"
        @close-library=${() => this.closeLibrary()}
        @applet-installed=${(e: {
          detail: {
            appletEntryHash: AppletHash;
            groupDnaHash: DnaHash;
          };
        }) => {
          if (
            !this._openApplets
              .map((appletHash) => appletHash.toString())
              .includes(e.detail.appletEntryHash.toString())
          ) {
            this._openApplets = [...this._openApplets, e.detail.appletEntryHash];
          }
          this._mossStore.setDashboardState({
            viewType: 'group',
            groupHash: e.detail.groupDnaHash,
            appletHash: e.detail.appletEntryHash,
          });
        }}
      ></tool-library>
    `;
  }

  renderGroupArea() {
    switch (this._allGroupHashes.value.status) {
      case 'pending':
        return html`${msg('loading groups...')}`;
      case 'error':
        return html`${msg(str`error: ${this._allGroupHashes.value.error}`)}`;
      case 'complete':
        return html`
          ${repeat(
            this._allGroupHashes.value.value,
            (group) => encodeHashToBase64(group),
            (groupHash) => html`
              <group-context .groupDnaHash=${groupHash}>
                <group-container
                  class="group-container"
                  .groupDnaHash=${groupHash}
                  style="flex: 1; position: relative; ${this.displayGroupContainer(groupHash)
                    ? ''
                    : 'display: none'}"
                  @group-left=${() => {
                    this._mossStore.setDashboardState({
                      viewType: 'personal',
                      viewState: { type: 'moss', name: 'welcome' },
                    });
                  }}
                  @group-selected=${(e: CustomEvent) => {
                    this.openGroup(e.detail.groupDnaHash);
                  }}
                  @disable-group=${async (e: CustomEvent) => {
                    const confirmation = await dialogMessagebox({
                      message:
                        'WARNING: Disabling a group will refresh Moss. Save any unsaved content in Tools of other groups before you proceed.',
                      type: 'warning',
                      buttons: ['Cancel', 'Continue'],
                    });
                    if (confirmation.response === 0) return;
                    try {
                      await this._mossStore.disableGroup(e.detail);
                      window.location.reload();
                    } catch (e) {
                      console.error(`Failed to disable Group: ${e}`);
                      notifyError(msg('Failed to disable Group.'));
                    }
                  }}
                  @applet-installed=${(e: {
                    detail: {
                      appletEntryHash: AppletHash;
                      groupDnaHash: DnaHash;
                    };
                  }) => {
                    if (
                      !this._openApplets
                        .map((appletHash) => appletHash.toString())
                        .includes(e.detail.appletEntryHash.toString())
                    ) {
                      this._openApplets = [...this._openApplets, e.detail.appletEntryHash];
                    }
                    this._mossStore.setDashboardState({
                      viewType: 'group',
                      groupHash: e.detail.groupDnaHash,
                      appletHash: e.detail.appletEntryHash,
                    });
                  }}
                  @applets-disabled=${(e: { detail: Array<AppletHash> }) => {
                    // Make sure applet iframes get removed in the background
                    const disabledApplets = e.detail.map((appletHash) => appletHash.toString());
                    this._openApplets = this._openApplets.filter(
                      (appletHash) => !disabledApplets.includes(appletHash.toString()),
                    );
                  }}
                  @group-home-selected=${() => {
                    this._mossStore.setDashboardState({
                      viewType: 'group',
                      groupHash: (this._dashboardState.value as any).groupHash,
                    });
                  }}
                  @applet-selected=${(e: {
                    detail: { appletHash: AppletHash; groupDnaHash: DnaHash };
                  }) => {
                    if (
                      !this._openApplets
                        .map((appletHash) => appletHash.toString())
                        .includes(e.detail.appletHash.toString())
                    ) {
                      this._openApplets = [...this._openApplets, e.detail.appletHash];
                    }
                    this._mossStore.setDashboardState({
                      viewType: 'group',
                      groupHash: e.detail.groupDnaHash,
                      appletHash: e.detail.appletHash,
                    });
                    this.openViews.openAppletMain(e.detail.appletHash);
                  }}
                  @add-tool-requested=${() => this.openLibrary()}
                  @custom-view-selected=${(_e) => {
                    throw new Error('Displaying custom views is currently not implemented.');
                  }}
                ></group-container>
              </group-context>
            `,
          )}
        `;
    }
  }

  renderOpenTabs() {
    const allOpenTabs = Object.values(this._openTabs);
    if (allOpenTabs.length === 0) {
      return html`<div class="column center-content" style="display: flex; flex: 1;">
        <div style="font-size: 40px; font-weight: bold; margin-bottom: 60px; text-align: center;">
          ${msg('Asset Viewer')}
        </div>
        <div style="font-size: 20px; max-width: 800px; text-align: center;">
          ${msg(
            'This is where assets are displayed. Opening an asset from one of your Tools will create a new tab here.',
          )}
        </div>
      </div>`;
    }
    return repeat(
      allOpenTabs,
      (tab) => tab.id,
      (tab) => {
        return html`
          <div
            class="column"
            style="overflow: auto; display: flex; flex: 1; ${this._selectedTab &&
            this._selectedTab.id === tab.id
              ? ''
              : 'display: none;'}"
          >
            ${this.renderTabContent(tab)}
          </div>
        `;
      },
    );
  }

  renderTabContent(info: TabInfo) {
    switch (info.tab.type) {
      case 'wal':
        return html`<asset-view
          @jump-to-applet=${(e) => {
            this.openViews.openAppletMain(e.detail.applet, e.detail.wal);
          }}
          .wal=${info.tab.wal}
          style="display: flex; flex: 1;"
        ></asset-view>`;
      case 'html':
        return info.tab.template;
      case 'not found':
        return html`<div
          class="column center-content"
          style="font-size: 40px; font-weight: bold; flex: 1;"
        >
          ${msg('404 - Not Found')}
        </div>`;
      default:
        return html`Invalid tab type.`;
    }
  }

  renderCloseTab(tabId: string) {
    return html`
      <div
        class="close-tab-button"
        tabindex="0"
        @click=${async (e) => {
          e.stopPropagation();
          const openTabs = Object.values(this._openTabs);
          const nextOpenTab = openTabs.length > 1 ? openTabs[openTabs.length - 2] : undefined;
          delete this._openTabs[tabId];
          if (nextOpenTab) {
            this._selectedTab = nextOpenTab;
            this._mossStore.setAssetViewerState({
              position: this._assetViewerState.value.position,
              visible: true,
            });
          } else {
            this._mossStore.setAssetViewerState({
              position: this._assetViewerState.value.position,
              visible: false,
            });
          }
        }}
        @keypress=${async (e: KeyboardEvent) => {
          if (e.key === 'Enter') {
            e.stopPropagation();
            const openTabs = Object.values(this._openTabs);
            const nextOpenTab = openTabs.length > 1 ? openTabs[openTabs.length - 2] : undefined;
            delete this._openTabs[tabId];
            if (nextOpenTab) {
              this._selectedTab = nextOpenTab;
              this._mossStore.setAssetViewerState({
                position: this._assetViewerState.value.position,
                visible: true,
              });
            } else {
              this._mossStore.setAssetViewerState({
                position: this._assetViewerState.value.position,
                visible: false,
              });
            }
          }
        }}
      >
        ${closeIcon(36)}
      </div>
    `;
  }

  renderEntryTabBar() {
    const openTabs = Object.values(this._openTabs);
    if (openTabs.length === 0) {
      return html`<span style="margin-left: 10px; font-size: 20px;"
        >${msg('No open assets...')}</span
      >`;
    }
    return openTabs.map((tabInfo) => {
      switch (tabInfo.tab.type) {
        case 'wal':
          return html`
            <div
              class="entry-tab row ${this._selectedTab && this._selectedTab.id === tabInfo.id
                ? 'tab-selected'
                : ''}"
              style="align-items: center; padding-left: 8px;"
              tabindex="0"
              @click=${async (e) => {
                e.stopPropagation();
                this._selectedTab = tabInfo;
                this._mossStore.setAssetViewerState({
                  position: this._assetViewerState.value.position,
                  visible: true,
                });
              }}
              @keypress=${async (e: KeyboardEvent) => {
                if (e.key === 'Enter') {
                  e.stopPropagation();
                  this._selectedTab = tabInfo;
                  this._mossStore.setAssetViewerState({
                    position: this._assetViewerState.value.position,
                    visible: true,
                  });
                }
              }}
            >
              ${this.renderCloseTab(tabInfo.id)}
              <entry-title .wal=${tabInfo.tab.wal}></entry-title>
            </div>
          `;
        case 'html':
          return html`
            <div
              class="entry-tab row ${this._selectedTab && this._selectedTab.id === tabInfo.id
                ? 'tab-selected'
                : ''}"
              style="align-items: center; padding-left: 8px;"
              tabindex="0"
              @click=${async (e) => {
                e.stopPropagation();
                this._selectedTab = tabInfo;
              }}
              @keypress=${async (e: KeyboardEvent) => {
                if (e.key === 'Enter') {
                  e.stopPropagation();
                  this._selectedTab = tabInfo;
                }
              }}
            >
              ${this.renderCloseTab(tabInfo.id)}
              <span>${tabInfo.tab.title}</span>
            </div>
          `;
        case 'not found':
          return html` <div
            class="entry-tab row ${this._selectedTab && this._selectedTab.id === tabInfo.id
              ? 'tab-selected'
              : ''}"
            style="align-items: center; padding-left: 8px;"
            tabindex="0"
            @click=${async (e) => {
              e.stopPropagation();
              this._selectedTab = tabInfo;
            }}
            @keypress=${async (e: KeyboardEvent) => {
              if (e.key === 'Enter') {
                e.stopPropagation();
                this._selectedTab = tabInfo;
              }
            }}
          >
            ${this.renderCloseTab(tabInfo.id)}
            <span>${msg('404 - Not Found')}</span>
          </div>`;
      }
    });
  }

  renderAddGroupDialog() {
    return html`
      <moss-dialog headerAlign="center" id="add-group-dialog" width="670px">
        <span slot="header">${msg('Add Group')}</span>

        <div class="row" slot="content" style="justify-content:space-between">
          <button
            class="moss-button"
            style="margin: 0 5px; padding: 5px 10px;"
            variant="primary"
            @click=${(_e) => {
              this.joinGroupDialog.open();
              this.addGroupDialog.hide();
            }}
          >
            <div class="row center-content" style="margin: 8px;">
              <sl-icon
                .src=${wrapPathInSvg(mdiAccountLockOpen)}
                style="height: 40px; width: 40px; margin-right: 10px;"
              ></sl-icon>
              <span>${msg('Join Group')}</span>
            </div>
          </button>
          <button
            class="moss-button"
            style="margin: 0 5px; padding: 5px 10px;"
            variant="primary"
            @click=${() => {
              this.createGroupDialog.open();
              this.addGroupDialog.hide();
            }}
          >
            <div class="row center-content" style="margin: 8px;">
              <sl-icon
                .src=${wrapPathInSvg(mdiAccountMultiplePlus)}
                style="height: 40px; width: 40px; margin-right: 10px;"
              ></sl-icon>
              <span>${msg('Create Group')}</span>
            </div>
          </button>
        </div>
      </moss-dialog>
    `;
  }
  /** Opens the Services dialog, growing out of `origin` when one is given. */
  openServices(origin?: Element): void {
    if (this._servicesOpened) void this.servicesPanel?.reload();
    this._servicesOpened = true;
    void (origin ? this.servicesDialog.showFrom(origin) : this.servicesDialog.show());
  }

  /**
   * The home button names unread feedback replies, so they are noticed from any
   * group, not only on My Moss where the Settings button shows their count.
   */
  homeButtonLabel(): string {
    return this._feedbackUnread > 0 ? msg('My Moss: new feedback replies') : msg('My Moss');
  }

  /** Offers the My Moss corner actions without leaving the current view. */
  openHomeContextMenu(e: MouseEvent) {
    e.preventDefault();
    const origin = e.currentTarget as HTMLElement;
    this.homeContextMenu.show(
      [
        {
          label: msg('Library'),
          icon: homeActionIcon('open-library'),
          onSelect: () => void this.openLibrary(origin),
        },
        {
          label: msg('Services'),
          icon: homeActionIcon('open-services'),
          onSelect: () => this.openServices(origin),
        },
        {
          label: msg('Settings'),
          icon: homeActionIcon('open-settings'),
          onSelect: () => void this.settingsDialog.showFrom(origin),
        },
      ],
      { x: e.clientX, y: e.clientY },
    );
  }

  sideDrawerOpen(): boolean {
    const { visible, position } = this._assetViewerState.value;
    return visible && position === 'side';
  }

  sideDrawerWidth(): number {
    return Math.max(this._drawerWidth, 200);
  }

  /** Distance from the window's right edge to the asset viewer handle. */
  assetViewerHandleRight(): number {
    const frame = 8;
    return this.sideDrawerOpen() ? frame + this.sideDrawerWidth() : frame;
  }

  /** Opens the Library, growing out of `origin` when one is given. */
  async openLibrary(origin?: Element): Promise<void> {
    this._libraryOrigin = origin?.getBoundingClientRect();
    if (!this.isLibraryShown()) this._libraryReturnState = this._dashboardState.value;
    this._mossStore.setDashboardState({
      viewType: 'personal',
      viewState: { type: 'moss', name: 'tool-library' },
    });
    if (!this._libraryOrigin) return;
    await this.updateComplete;
    for (const el of this.libraryLayers()) animateFromOrigin(el, this._libraryOrigin, 'show');
  }

  /** The Library's frame and its content, which animate together. */
  private libraryLayers(): Element[] {
    const root = this.shadowRoot;
    if (!root) return [];
    return [root.querySelector('.library-viewer'), root.querySelector('tool-library')].filter(
      (el): el is Element => el !== null,
    );
  }

  private isLibraryShown(): boolean {
    const state = this._dashboardState.value;
    return (
      state.viewType === 'personal' &&
      state.viewState.type === 'moss' &&
      state.viewState.name === 'tool-library'
    );
  }

  /**
   * Returns from the Library to the view it was opened from, shrinking back
   * into the button that opened it.
   */
  async closeLibrary(): Promise<void> {
    const origin = this._libraryOrigin;
    const animations = origin
      ? this.libraryLayers().map((el) => animateFromOrigin(el, origin, 'hide'))
      : [];
    await Promise.all(animations.map((a) => a.finished));
    // The user may have gone somewhere else while the Library was closing.
    if (this.isLibraryShown()) {
      this._mossStore.setDashboardState(
        this._libraryReturnState ?? {
          viewType: 'personal',
          viewState: { type: 'moss', name: 'welcome' },
        },
      );
      await this.updateComplete;
    }
    animations.forEach((a) => a.cancel());
  }

  render() {
    return html`
      <img
        src="turing-pattern-bottom-left.svg"
        style="position: fixed; bottom: 0; left: 0; height: 250px;"
      />
      <moss-dialog id="settings-dialog" width="900px" contentPadding="40px 60px">
        <span slot="header">${msg('Settings')}</span>
        <div slot="content">
          <moss-settings></moss-settings>
        </div>
      </moss-dialog>
      <moss-dialog id="services-dialog" width="900px" contentPadding="40px 60px">
        <span slot="header">${msg('Services')}</span>
        <div slot="content">
          ${this._servicesOpened ? html`<moss-services-panel></moss-services-panel>` : html``}
        </div>
      </moss-dialog>
      <design-feedback-controller></design-feedback-controller>
      <moss-theme-editor
        .openGroup=${this._dashboardState.value.viewType === 'group'
          ? encodeHashToBase64(this._dashboardState.value.groupHash)
          : undefined}
      ></moss-theme-editor>
      <moss-audio-source-chips></moss-audio-source-chips>
      <tag-selection-dialog
        id="tag-selection-dialog"
        @asset-relation-tag-selected=${(e) => {
          this.dispatchEvent(
            new CustomEvent('asset-relation-tag-selected', {
              detail: e.detail,
              bubbles: false,
              composed: false,
            }),
          );
        }}
        @sl-hide=${(_e) => {
          this.dispatchEvent(
            new CustomEvent('cancel-select-asset-relation-tag', {
              bubbles: false,
              composed: false,
            }),
          );
        }}
      ></tag-selection-dialog>
      <moss-pocket
        id="pocket"
        @click=${(e) => e.stopPropagation()}
        @open-wal=${async (e) => await this.handleOpenWal(e.detail.wal)}
        @open-wurl=${async (e) => await this.handleOpenWurl(e.detail.wurl)}
        @open-creatable-palette=${() => this._creatablePalette.show(this.selectedGroupDnaHash())}
        @wal-selected=${(e) => {
          this.dispatchEvent(
            new CustomEvent('wal-selected', {
              detail: e.detail,
              bubbles: false,
              composed: false,
            }),
          );
        }}
        @sl-hide=${(_e) => {
          this.dispatchEvent(
            new CustomEvent('cancel-select-wal', {
              bubbles: false,
              composed: false,
            }),
          );
        }}
      ></moss-pocket>
      <creatable-palette
        id="creatable-palette"
        @click=${(e) => e.stopPropagation()}
        @open-wal=${async (e) => await this.handleOpenWal(e.detail.wal)}
        @wal-selected=${(e) => {
          this.dispatchEvent(
            new CustomEvent('wal-selected', {
              detail: e.detail,
              bubbles: false,
              composed: false,
            }),
          );
        }}
      ></creatable-palette>

      ${this.renderAddGroupDialog()}

      <join-group-dialog
        id="join-group-dialog"
        @group-joined=${(e) => this.openGroup(e.detail.groupDnaHash)}
      ></join-group-dialog>

      <create-group-dialog
        id="create-group-dialog"
        @group-created=${(e: CustomEvent) => {
          this.openGroup(e.detail.groupDnaHash);
        }}
      ></create-group-dialog>

      <tool-info-dialog id="tool-info-dialog"></tool-info-dialog>
      <reenable-tool-dialog id="reenable-tool-dialog"></reenable-tool-dialog>

      <div
        class="group-viewer invisible-scrollbars column ${this._dashboardState.value.viewType ===
        'group'
          ? 'top-8'
          : 'personal-view'}"
      >
        <div
          class="library-viewer invisible-scrollbars column ${this._dashboardState.value
            .viewType === 'personal' &&
          this._dashboardState.value.viewState.type == 'moss' &&
          this._dashboardState.value.viewState.name === 'tool-library'
            ? 'top-80'
            : 'personal-view'}"
        ></div>
        <div class="row" style="flex: 1; min-height: 0;">
          <!-- PERSONAL VIEW -->
          ${this.renderToolCrossGroupViews()} ${this.renderMossViews()}

          <!-- GROUP VIEW -->
          <div
            id="group-view-area ${this._dashboardState.value.viewType === 'personal'
              ? 'height-constrained'
              : ''}"
            style="${this._dashboardState.value.viewType === 'group'
              ? 'display: flex; flex: 1;'
              : 'display: none;'}${this._drawerResizing
              ? 'pointer-events: none; user-select: none;'
              : ''} overflow-x: auto;"
          >
            ${this.renderGroupArea()}
          </div>
          <div
            class="drawer-separator"
            style="${this._assetViewerState.value.visible ? '' : 'display: none;'}"
            @mousedown=${(e) => {
              this.resizeMouseDownHandler(e);
            }}
          ></div>

          <div
            id="asset-viewer"
            class="${classMap({
              'side-drawer': this._assetViewerState.value.position === 'side',
              'drawer-closed': !this.sideDrawerOpen(),
              'drawer-resizing': this._drawerResizing,
              'drawer-height-constrained': this._dashboardState.value.viewType === 'personal',
            })}"
            style="${this._drawerResizing
              ? 'pointer-events: none; user-select: none;'
              : ''}--drawer-width: ${this.sideDrawerWidth()}px;"
            @click=${(e) => {
              // Prevent propagation such hat only clicks outside of this container bubble up and we
              // can close the asset-view-container on side-click
              e.stopPropagation();
            }}
          >
            ${this.renderOpenTabs()}
          </div>
        </div>

        <!-- BOTTOM BAR -->
        <div
          class="asset-view-bar ${this._assetViewerState.value.visible &&
          this._dashboardState.value.viewType === 'group'
            ? ''
            : 'bar-closed'}"
          @click=${(e) => {
            // Prevent propagation such hat only clicks outside of this container bubble up and we
            // can close the asset-view-container on side-click
            e.stopPropagation();
          }}
        >
          ${this.renderEntryTabBar()}
        </div>
      </div>

      <!-- LEFT SIDEBAR -->
      <div
        @dragover=${(e: DragEvent) => {
          e.preventDefault();
        }}
        @drop=${(e: any) => {
          console.log('GOT DROP EVENT: ', e);
        }}
        class="column left-sidebar items-center"
      >
        <div class="column items-center sidebar-items">
          <sl-tooltip .content=${this.homeButtonLabel()} placement="right" hoist>
            <button
              class="moss-sidebar-button home-button"
              aria-current=${this._dashboardState.value.viewType === 'personal' ? 'page' : nothing}
              style="margin-top: 25px;"
              aria-label=${this.homeButtonLabel()}
              @contextmenu=${(e: MouseEvent) => this.openHomeContextMenu(e)}
              @click=${() => {
                this._mossStore.setDashboardState({
                  viewType: 'personal',
                  viewState: { type: 'moss', name: 'welcome' },
                });
              }}
              @keypress=${(e: KeyboardEvent) => {
                if (e.key === 'Enter') {
                  this._mossStore.setDashboardState({
                    viewType: 'personal',
                    viewState: { type: 'moss', name: 'welcome' },
                  });
                  this._mossStore.setAssetViewerState({
                    position: this._assetViewerState.value.position,
                    visible: false,
                  });
                }
              }}
            >
              <div class="column center-content">
                <img src="moss-m-white.svg" style="width: 38px; height: 38px;" />
              </div>
              ${this._feedbackUnread > 0 ? html`<div class="home-unread-dot"></div>` : nothing}
            </button>
          </sl-tooltip>
          <moss-context-menu id="home-context-menu"></moss-context-menu>

          <sl-tooltip .content=${msg('Search')} placement="right" hoist>
            <button
              class="moss-sidebar-button"
              style="margin-top: 8px;"
              aria-label=${msg('Search')}
              @click=${() => this.toggleSearch()}
            >
              <div class="column center-content">${magnifyingGlassIcon(26)}</div>
            </button>
          </sl-tooltip>

          <sl-tooltip .content=${msg('Pocket')} placement="right" hoist>
            <button
              id="pocket-button"
              class="moss-sidebar-button"
              aria-label=${msg('Pocket')}
              @click=${() => this.togglePocket()}
            >
              <div class="column center-content"><div class="sidebar-pocket-mark"></div></div>
            </button>
          </sl-tooltip>
          ${this._liveCaptures.value.length > 0
            ? html`<sl-tooltip
                .content="${msg('Services: a tool is capturing audio')}"
                placement="right"
                hoist
              >
                <button
                  class="moss-sidebar-button"
                  aria-label=${msg('Services')}
                  @click=${() => this.openServices()}
                >
                  <div class="column center-content" style="position: relative;">
                    <sl-icon .src=${wrapPathInSvg(mdiPuzzle)} style="font-size: 24px;"></sl-icon>
                    <div class="capture-live-dot"></div>
                  </div>
                </button>
              </sl-tooltip>`
            : html``}
        </div>

        <div class="sidebar-divider" style="margin-top: 8px;"></div>

        <groups-sidebar
          class="left-group-sidebar"
          .selectedGroupDnaHash=${this._dashboardState.value.viewType === 'group'
            ? this._dashboardState.value.groupHash
            : undefined}
          .connectedGroupDnaHashes=${this._crossGroupShownGroups.value.status === 'complete'
            ? this._crossGroupShownGroups.value.value
            : []}
          .indicatedGroupDnaHashes=${this._assetViewerState.value.visible &&
          this._selectedTab &&
          this._selectedTab.tab.type === 'wal'
            ? this._selectedTab.tab.groupHashesB64
            : []}
          @group-selected=${(e: CustomEvent) => {
            this.openGroup(e.detail.groupDnaHash);
          }}
          @group-action-requested=${(
            e: CustomEvent<{ groupDnaHash: DnaHash; action: GroupContextAction }>,
          ) => this.openGroupAction(e.detail.groupDnaHash, e.detail.action)}
          @request-add-group=${() =>
            (this.shadowRoot?.getElementById('add-group-dialog') as MossDialog).show()}
          @agents-online=${async (e: CustomEvent) => {
            /// Only start applet iframes for groups where agents are actually online
            await this.activateAppletsForGroup(e.detail);
          }}
        ></groups-sidebar>

        <span style="display: flex; flex: 1;"></span>

        <!-- TAB BAR BUTTON -->
        <div class="row center-content" style="margin-bottom: 5px; position: relative;">
          <sl-tooltip content="${msg('Create New Asset')}" placement="right" hoist>
            <button
              tabindex="0"
              class="create-asset-btn"
              style="all: unset; cursor: pointer;"
              @click=${() => this.openCreatablePanel()}
              @keypress=${(e: KeyboardEvent) => {
                if (e.key === 'Enter') {
                  this.openCreatablePanel();
                }
              }}
            >
              <div class="column center-content default-image">${turingBlobIcon()}</div>
              <div class="column center-content hover-image">${turingBlobIconHover()}</div>
            </button>
          </sl-tooltip>
        </div>
        <div
          @dblclick=${() => this.openZomeCallPanel()}
          style="/* color-check-ignore: on the app frame, which is dark in both schemes */ color: white; text-align: center; margin-bottom: 3px;"
          title=${this.appVersion ? `Moss version ${this.appVersion}` : ``}
        >
          ${this.appVersion ? `v${this.appVersion}` : ''}
        </div>
      </div>

      ${this.hoverPersonalView && this._dashboardState.value.viewType === 'group'
        ? html`<div class="personal-view-indicator">${msg('switch to personal view')}</div>`
        : html``}

      <!-- ASSET VIEWER TOGGLE -->

      <div
        class="row asset-viewer-handle ${this._drawerResizing ? 'drawer-resizing' : ''}"
        style="right: ${this.assetViewerHandleRight()}px;"
      >
        <sl-tooltip
          content="${this._assetViewerState.value.visible
            ? msg('Hide Asset Viewer')
            : msg('Show Asset Viewer')}"
          placement="left"
          hoist
        >
          <button
            id="tab-bar-button"
            class="asset-viever-toggle-btn ${this._assetViewerState.value.visible &&
            this._assetViewerState.value.position === 'side'
              ? 'btn-selected'
              : ''}"
            tabindex="0"
            @click="${(_e) => {
              if (
                this._assetViewerState.value.visible &&
                this._assetViewerState.value.position === 'side'
              ) {
                this._mossStore.setAssetViewerState({ position: 'side', visible: false });
                return;
              }
              this._mossStore.setAssetViewerState({ position: 'side', visible: true });
            }}"
            @keypress="${(e: KeyboardEvent) => {
              if (e.key === 'Enter') {
                if (
                  this._assetViewerState.value.visible &&
                  this._assetViewerState.value.position === 'side'
                ) {
                  this._mossStore.setAssetViewerState({ position: 'side', visible: false });
                  return;
                }
                this._mossStore.setAssetViewerState({ position: 'side', visible: true });
              }
            }}"
          >
            <div class="column center-content">
              ${this._assetViewerState.value.visible
                ? chevronDoubleRightIcon(16)
                : chevronDoubleLeftIcon(16)}
            </div>
          </button>
        </sl-tooltip>
      </div>

      <!-- Reloading overlay -->
      <div
        class="overlay column center-content reloading-overlay"
        style="${this.reloading ? '' : 'display: none;'}"
      >
        <img src="loading_animation.svg" />
        <div style="margin-left: 10px; font-size: 18px; color: var(--moss-color-text)">
          ${this.reloading ? msg('reloading...') : msg('loading...')}
        </div>
        ${this.slowLoading
          ? html`
              <div class="column items-center" style="margin-top: 50px; max-width: 600px;">
                <div>
                  ${msg(
                    'One or more Tools take unusually long to unload. Do you want to force reload?',
                  )}
                </div>
                <div style="margin-top: 10px; margin-bottom: 20px;">
                  ${msg(
                    html`(<b>Warning:</b> Force reloading may interrupt the Tool from saving unsaved
                      content)`,
                  )}
                </div>
                <button
                  class="moss-button"
                  @click=${() => this.hardRefresh()}
                  style="margin-top: 20px; min-width: 150px;"
                >
                  ${msg('Force Reload')}
                </button>
              </div>
            `
          : html``}
      </div>

      <!-- Added to pocket indicator -->
      ${this._addedToPocket.value
        ? html`
            <div
              class="row items-center"
              style="position: fixed; left: 60px; top: ${this.pocketButtonCenterY()}px; transform: translateY(-50%); cursor: default;"
              @click=${() => void this._pocket.show('pocket')}
            >
              <div class="arrow-left" style="z-index: 1;"></div>
              <div class="row items-center justify-center added-to-pocket">
                <img style="height: 30px;" src="pocket_black.png" />
                <span style="margin-left: 10px;">${msg('Added to Pocket')}</span>
              </div>
            </div>
          `
        : html``}

      <!-- POCKET OVERLAY -->
      <!-- disabled for now because it's not working across origins. Possible workaround: https://github.com/James-E-Adams/iframe-drag-n-drop -->
      <!-- ${this._draggedWal.value
        ? html` <div class="overlay column">
            <pocket-drop class="flex flex-1" style="z-index: 999;"></pocket-drop>
          </div>`
        : html``} -->
    `;
  }

  static get styles() {
    return [
      mossStyles,
      css`
        :host {
          flex: 1;
          display: flex;
        }

        /* A capture is running: shown like a recording light on the Services button. */
        .capture-live-dot {
          position: absolute;
          top: -2px;
          right: -4px;
          width: 8px;
          height: 8px;
          border-radius: 50%;
          background: var(--moss-color-danger);
        }

        .overlay {
          position: fixed;
          top: 0;
          bottom: 0;
          left: 0;
          right: 0;
          background: transparent;
          z-index: 99;
          display: flex;
        }

        .reloading-overlay {
          background: url(Moss-launch-background.png);
          background-size: cover;
        }
        :host-context(html[data-moss-color-scheme='dark']) .reloading-overlay {
          background-image: url(Moss-launch-background-dark.png);
        }
        :host-context(html[data-moss-color-scheme='dark']) img[src='loading_animation.svg'] {
          filter: invert(1);
        }

        .arrow-left {
          width: 0;
          height: 0;
          border-top: 15px solid transparent;
          border-bottom: 15px solid transparent;
          border-right: 15px solid #dbe755; /* color-check-ignore: on the app frame, which is dark in both schemes */
        }

        /* The pocket picture is used as a mask, so the mark takes the color of the button's icons. */
        .sidebar-pocket-mark {
          height: 30px;
          width: 30px;
          background: currentColor;
          mask: url('pocket_white.png') center / contain no-repeat;
        }

        .added-to-pocket {
          padding: 20px 5px;
          border-radius: 10px;
          background: #dbe755; /* color-check-ignore: on the app frame, which is dark in both schemes */
          color: black; /* color-check-ignore: on the fixed yellow of the indicator */
          min-width: 200px;
          box-shadow: 0 0 2px 2px #042007b4; /* color-check-ignore: shadow */
        }

        .hidden {
          display: none;
        }

        .home-button {
          position: relative;
        }

        .home-unread-dot {
          position: absolute;
          top: 2px;
          right: 2px;
          width: 10px;
          height: 10px;
          border-radius: 50%;
          background: var(--moss-color-accent);
        }

        .moss-sidebar-items {
          position: relative;
        }

        .sidebar-divider {
          width: 40px;
          height: 1px;
          background: white; /* color-check-ignore: on the app frame, which is dark in both schemes */
          opacity: 0.4;
        }

        .hover-browser {
          flex: 1;
          position: fixed;
          left: var(--sidebar-width);
          top: 0;
          right: 0;
          background: var(--sl-color-primary-200);
          height: var(--sidebar-width);
        }

        .drawer-separator {
          width: 4px;
          background: var(--moss-color-border);
          cursor: col-resize;
          z-index: 1000;
        }

        /* The side drawer slides by animating its width. Its content keeps the
           full drawer width and is clipped, so it moves with the drawer's edge
           instead of reflowing. Once closed it turns invisible, which takes its
           content out of the tab order. Size containment keeps the drawer's
           content from setting the height of the row, open or closed. */
        .side-drawer {
          contain: size;
          position: relative;
          display: flex;
          flex: 0 0 auto;
          z-index: 1;
          width: var(--drawer-width);
          overflow: hidden;
          visibility: visible;
          background: var(--moss-color-surface);
          border-top: 4px solid var(--moss-color-surface);
          transition:
            width 0.25s ease,
            visibility 0s;
        }

        .side-drawer > * {
          min-width: var(--drawer-width);
        }

        .side-drawer.drawer-closed {
          width: 0;
          visibility: hidden;
          transition:
            width 0.25s ease,
            visibility 0s linear 0.25s;
        }

        .side-drawer.drawer-resizing,
        .asset-viewer-handle.drawer-resizing {
          transition: none;
        }

        .drawer-height-constrained {
          max-height: 100vh;
        }

        .asset-viewer {
          overflow: hidden;
          display: flex;
          flex: 1;
          position: fixed;
          top: 79px;
          left: 79px;
          bottom: 50px;
          right: 0;
          background: var(--moss-color-surface);
          box-shadow: 0 0 4px 1px var(--moss-color-surface);
          border-radius: 20px 0 0 0;
        }

        .group-viewer {
          /* display: flex; */
          flex: 1;
          position: fixed;
          top: 8px;
          left: 80px;
          bottom: 8px;
          right: 8px;
          background-color: var(--moss-frame-bg);
          border-radius: 0 0 10px 10px;
          overflow: hidden;
        }

        .library-viewer {
          /* display: flex; */
          flex: 1;
          position: fixed;
          top: 180px;
          left: 80px;
          bottom: 8px;
          right: 8px;
          background-color: var(--moss-frame-bg);
          border-radius: 0 0 10px 10px;
          overflow-x: auto;
        }

        .top-8 {
          top: 8px;
          border-radius: 10px;
        }

        .top-80 {
          top: 8px;
          border-radius: 10px;
        }

        .group-container {
          display: flex;
          padding: 8px 8px 8px 0;
        }

        .personal-view {
          /* background-color: #689d19; */
          /* background-color: var(--moss-color-text); */
          background: none;
        }

        #group-view-area {
          overflow: hidden;
        }

        .height-constrained {
          max-height: calc(100vh - 70px);
        }

        .close-tab-button {
          font-size: 26px;
          display: flex;
          align-items: center;
          justify-content: center;
          flex-direction: row;
          height: 20px;
          width: 20px;
          position: absolute;
          right: 5px;
          border-radius: 3px;
        }

        .close-tab-button:hover {
          background: var(--moss-color-button-bg);
          color: var(--moss-color-text-on-accent);
        }

        /* The tab row under the group view slides with the side drawer. The
           row above it shrinks to make room, as it is a flex item with no
           minimum height. */
        .asset-view-bar {
          display: flex;
          flex: 0 0 auto;
          align-items: center;
          padding-left: 5px;
          height: 50px;
          overflow: hidden;
          visibility: visible;
          transition:
            height 0.25s ease,
            visibility 0s;
          border-radius: 5px 0 5px 5px;
          color: var(--moss-color-text);
          background: var(--moss-color-panel);
          z-index: 1;
        }

        .entry-tab {
          height: 40px;
          width: 200px;
          background: var(--moss-color-control-hover);
          color: var(--moss-color-text);
          border-radius: 4px;
          margin-right: 5px;
          padding-left: 4px;
          cursor: default;
          position: relative;
        }

        .entry-tab:hover {
          background: var(--moss-color-surface);
        }

        .tab-selected {
          background: var(--moss-color-surface);
          box-shadow: 0 0 3px #808080; /* color-check-ignore: shadow */
        }

        /* A pull tab on the left edge of the side drawer, or of the window frame
           when the drawer is closed, centered vertically. */
        .asset-viewer-handle {
          position: fixed;
          top: 50%;
          transform: translateY(-50%);
          z-index: 100;
          transition: right 0.25s ease;
        }

        /* The drawer, its tab row and its pull tab move without sliding. */
        @media (prefers-reduced-motion: reduce) {
          .side-drawer,
          .side-drawer.drawer-closed,
          .asset-view-bar,
          .asset-view-bar.bar-closed,
          .asset-viewer-handle {
            transition: none;
          }
        }

        .asset-viever-toggle-btn {
          all: unset;
          display: flex;
          align-items: center;
          justify-content: center;
          flex-direction: row;
          color: var(--moss-color-accent);
          background: color-mix(in srgb, var(--moss-color-surface) 50%, transparent);
          cursor: pointer;
          height: 56px;
          width: 16px;
          border-radius: 8px 0 0 8px;
        }

        .asset-viever-toggle-btn:hover {
          background: var(--moss-color-surface-hover);
          color: var(--moss-color-text);
          /* margin: 0; */
          /* border-radius: 5px 0 0 5px; */
          /* height: 50px; */
        }

        .asset-viever-toggle-btn:focus-visible {
          background: var(--moss-color-surface-hover);
          color: var(--moss-color-text);
        }

        .btn-selected {
          background: var(--moss-color-surface-hover);
          color: var(--moss-color-text);
          /* margin: 0;
          border-radius: 5px 0 0 5px;
          height: 50px; */
        }

        .asset-viever-toggle-btn.btn-selected {
          background: color-mix(in srgb, var(--moss-color-surface) 50%, transparent);
        }

        .asset-view-bar.bar-closed {
          height: 0;
          visibility: hidden;
          transition:
            height 0.25s ease,
            visibility 0s linear 0.25s;
        }

        .btn-selected img {
          filter: none;
        }

        .open-tab-btn {
          background: var(--sl-color-primary-900);
          font-weight: 600;
          color: white; /* color-check-ignore: on the app frame, which is dark in both schemes */
          height: 40px;
          align-items: center;
          padding: 0 8px;
          border-radius: 4px;
          cursor: pointer;
        }

        .open-tab-btn:hover {
          background: var(--sl-color-primary-600);
        }

        .left-sidebar {
          position: fixed;
          left: 0;
          top: 0;
          bottom: 0;
          /* background: linear-gradient(270deg, #142510 0%, #3a622d 100%); */
          width: 80px;
        }

        .left-group-sidebar {
          width: var(--sidebar-width);
          display: flex;
          overflow-y: auto;
          overflow-x: hidden;
          -ms-overflow-style: none; /* IE and Edge */
          scrollbar-width: none; /* Firefox */
        }

        .left-group-sidebar::-webkit-scrollbar {
          display: none;
        }

        .top-bar {
          position: relative;
          background: var(--moss-color-app-bg);
          min-height: var(--sidebar-width);
          align-items: center;
          overflow-x: auto;
          -ms-overflow-style: none; /* IE and Edge */
          scrollbar-width: none; /* Firefox */
          border-radius: 12px 12px 0 0;
        }

        .top-bar::-webkit-scrollbar {
          display: none;
        }

        .personal-top-bar {
          background: transparent;
          border-radius: 0;
        }

        .personal-view-indicator {
          position: absolute;
          top: 80px;
          left: 80px;
          font-size: 18px;
          background: var(--moss-color-success);
          padding: 5px;
          border-radius: 0 0 10px 10px;
        }

        /* Create New Asset Button */

        .create-asset-btn .default-image {
          display: block;
        }

        .create-asset-btn .hover-image {
          display: none;
        }

        .create-asset-btn:hover .default-image,
        .create-asset-btn:focus-visible .default-image {
          display: none;
        }

        .create-asset-btn:hover .hover-image,
        .create-asset-btn:focus-visible .hover-image {
          display: block;
        }
      `,
    ];
  }
}
