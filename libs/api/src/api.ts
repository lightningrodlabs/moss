import {
  AgentPubKey,
  AppClient,
  CreateCloneCellRequest,
  CreateCloneCellResponse,
  DisableCloneCellRequest,
  DnaHash,
  EnableCloneCellRequest,
  EntryHash,
  decodeHashFromBase64,
  encodeHashToBase64,
  TransportStats,
} from '@holochain/client';
import {
  AssetInfo,
  WAL,
  RenderInfo,
  AppletHash,
  AppletInfo,
  AssetLocationAndInfo,
  OpenAssetMode,
  CreatableType,
  CreatableName,
  Hrl,
  WeaveLocation,
  FrameNotification,
  RecordInfo,
  PeerStatusUpdate,
  UnsubscribeFunction,
  AssetStore,
  MossAccountability,
  ScreenSelection,
} from './types';
import { postMessage } from './utils.js';
import type { LocalModelsApi } from './asr.js';
import type { ServicesApi } from './services.js';
import type { MembraneApi } from './membrane.js';
import type { RelayApi } from './relay.js';
import type { ExportDataFn, ImportDataFn } from './data-migration.js';
import type { SearchAssetsFn } from './search.js';
import { decode, encode } from '@msgpack/msgpack';
import { fromUint8Array, toUint8Array } from 'js-base64';
import type { AudioSourceCapture, CaptureAudioSourcesOptions } from './audio-source-capture.js';
import { readUiHints, subscribeUiHints, type UiHints, type UiHintsCallback } from './ui-hints.js';

declare global {
  interface Window {
    __WEAVE_API__: WeaveServices;
    __WEAVE_APPLET_SERVICES__: AppletServices;
    __WEAVE_RENDER_INFO__: RenderInfo;
    __WEAVE_PROTOCOL_VERSION__: string;
    __MOSS_VERSION__: string;
    __WEAVE_LOCALE__: string;
    __WEAVE_UI_HINTS__?: UiHints;
  }
}

/**
 * The null hash is used in case a WAL is to address a DNA only, not specific
 * DHT content. It starts with the prefix of an EntryHash, followed by zeroes
 */
export const NULL_HASH = new Uint8Array([132, 33, 36, 219, 175, ...new Uint8Array(34)]);

/**
 *
 * @returns bool: Returns whether this function is being called in a Weave context.
 */
export const isWeaveContext = () =>
  window.location.protocol === 'applet:' || !!window.__WEAVE_API__;

/**
 *
 * @param appletHash Hash of the applet to generate the link for
 * @param webPrefix Whether to make the link work via web browsers. Default is true.
 * @returns
 */
export const weaveUrlFromAppletHash = (appletHash: AppletHash, webPrefix = false) => {
  let url: string = '';
  if (webPrefix) {
    url = 'https://theweave.social/wal?';
  }
  url =
    url +
    `weave-${window.__WEAVE_PROTOCOL_VERSION__ || '0.12'}://applet/${encodeHashToBase64(appletHash)}`;
  return url;
};

export function weaveUrlFromWal(wal: WAL, webPrefix = false) {
  let url: string = '';
  if (webPrefix) {
    url = 'https://theweave.social/wal?';
  }
  url =
    url +
    `weave-${window.__WEAVE_PROTOCOL_VERSION__ || '0.12'}://hrl/${encodeHashToBase64(wal.hrl[0])}/${encodeHashToBase64(wal.hrl[1])}${
      wal.context ? `?context=${encodeContext(wal.context)}` : ''
    }`;
  return url;
}

export function weaveUrlToLocation(url: string): WeaveLocation {
  if (!url.startsWith(`weave-${window.__WEAVE_PROTOCOL_VERSION__ || '0.12'}://`)) {
    throw new Error(`Got invalid Weave url: ${url}`);
  }

  const split = url.split('://');
  // ['we', 'hrl/uhC0k-GO_J2D51Ibh2jKjVJHAHPadV7gndBwrqAmDxRW3b…kzMgM3yU2RkmaCoiY8IVcUQx_TLOjJe8SxJVy7iIhoVIvlZrD']
  const split2 = split[1].split('/');
  // ['hrl', 'uhC0k-GO_J2D51Ibh2jKjVJHAHPadV7gndBwrqAmDxRW3buMpVRa9', 'uhCkkzMgM3yU2RkmaCoiY8IVcUQx_TLOjJe8SxJVy7iIhoVIvlZrD']

  if (split2[0] === 'hrl') {
    const contextSplit = split2[2].split('?context=');
    return {
      type: 'asset',
      wal: {
        hrl: [decodeHashFromBase64(split2[1]), decodeHashFromBase64(contextSplit[0])],
        context: contextSplit[1] ? decodeContext(contextSplit[1]) : undefined,
      },
    };
  } else if (split2[0] === 'group') {
    throw new Error(
      'Needs to be implemented in Moss version 0.13.x by changing group to invitation',
    );
  } else if (split2[0] === 'applet') {
    return {
      type: 'applet',
      appletHash: decodeHashFromBase64(split2[1]),
    };
  }
  throw new Error(`Got We url of unknown format: ${url}`);
}

export function weaveUrlToWAL(url: string): WAL {
  const weaveLocation = weaveUrlToLocation(url);
  if (weaveLocation.type !== 'asset') {
    throw new Error('Passed URL is not a valid asset locator.');
  }
  return weaveLocation.wal;
}

export function stringifyHrl(hrl: Hrl): string {
  return `hrl://${encodeHashToBase64(hrl[0])}/${encodeHashToBase64(hrl[1])}`;
}

export function stringifyWal(wal: WAL): string {
  // If the context field is missing, it will be encoded differently than if it's undefined
  // or null so the field needs to be explicitly added here to make sure it leads to a
  // consistent result in both cases
  wal = {
    hrl: wal.hrl,
    context: 'context' in wal ? wal.context : null,
  };
  return fromUint8Array(encode(wal));
}

export function deStringifyWal(walStringified: string): WAL {
  return decode(toUint8Array(walStringified)) as WAL;
}

export function encodeContext(context: any) {
  return fromUint8Array(encode(context), true);
}

export function decodeContext(contextStringified: string): any {
  return decode(toUint8Array(contextStringified));
}

export const initializeHotReload = async () => {
  try {
    const appletIframeScript = await postMessage<string>({
      type: 'get-applet-iframe-script',
    });
    eval(appletIframeScript);
  } catch (e) {
    throw new Error(
      `Failed to initialize applet hot-reloading: ${e}.\n\nIf the applet is running in production mode (.webhapp) 'initializeHotReload()' needs to be removed.`,
    );
  }
};

export class AppletServices {
  constructor() {
    ((this.creatables = {}),
      (this.search = async (_appletClient, _appletHash, _weaveServices, _searchFilter) => []),
      (this.getAssetInfo = async (_appletClient, _wal, _recordInfo) => undefined));
  }

  /**
   * Creatables that this Applet offers to be created from a We dialog
   */
  creatables: Record<CreatableName, CreatableType>;

  /**
   * Get info about the specified entry of this Applet
   */
  getAssetInfo: (
    appletClient: AppClient,
    wal: WAL,
    recordInfo?: RecordInfo,
  ) => Promise<AssetInfo | undefined>;
  /**
   * Search in this Applet
   */
  search: (
    appletClient: AppClient,
    appletHash: AppletHash,
    weaveServices: WeaveServices,
    searchFilter: string,
  ) => Promise<Array<WAL>>;
  /**
   * Search in this Tool and return one hit per item, with the item's name, its icon and the
   * places where the text matched. If a Tool implements it, Moss calls it in place of `search`
   * and shows the hits without one `getAssetInfo` request per hit. Return the most
   * recent hits first and at most `options.limit` of them. Moss shows no more than that.
   * `snippetAround` makes the snippet of a match from an item's text.
   * Keep `search` as well, because an earlier Moss version only calls `search`.
   */
  searchAssets?: SearchAssetsFn;

  /**
   * Return all data of this Tool instance that a later version must be able to import.
   * Implement it together with `importData` so that Moss can move data to a new Tool version.
   * Moss stops waiting after 10 minutes. `bytes` is copied in memory when it crosses to Moss,
   * so a very large export needs several times its size in memory. A thrown error reaches Moss
   * as its message text only.
   */
  exportData?: ExportDataFn;
  /**
   * Write previously exported data into this Tool instance. Must be safe to run twice.
   * It must accept every `formatVersion` that `exportData` ever produced.
   * Moss stops waiting after 10 minutes. `data.bytes` is copied in memory when it crosses to
   * the Tool, so a very large import needs several times its size in memory. A thrown error
   * reaches Moss as its message text only.
   */
  importData?: ImportDataFn;
}

export interface AssetServices {
  /**
   * Gets information about an entry in any other Applet in We
   * @param wal
   * @returns
   */
  assetInfo: (wal: WAL) => Promise<AssetLocationAndInfo | undefined>;
  /**
   * Communicate that an asset is being dragged
   * @param wal
   * @param context
   * @returns
   */
  dragAsset: (wal: WAL) => Promise<void>;
  /**
   * Adds the specified HRL to the We-internal clipboard
   * @param wal
   * @returns
   */
  assetToPocket: (wal: WAL) => Promise<void>;
  /**
   * Prompts the user to select an Asset and returns the associated WAL as soon
   * as the user has selected an asset or returns undefined if the user cancels
   * the selection process.
   * By default it will let the user select the Asset from the pocket but other
   * means of selecting the asset can be specified optionally with the "from"
   * argument.
   *
   * @param from (optional) source of the WAL
   * @returns
   */
  userSelectAsset: (
    from?: 'search' | 'pocket' | 'create' | 'pocket-no-create',
  ) => Promise<WAL | undefined>;
  /**
   * Prompts the user with a dialog to select an asset relation tag.
   * Returns the associated tag as a string as soon as the user has
   * selected a tag or undefined it the user cancels the selection
   * process.
   *
   * @returns
   */
  userSelectAssetRelationTag: () => Promise<string | undefined>;
  /**
   * Adds new tags to an asset
   *
   * @param wal
   * @param tags
   * @returns
   */
  addTagsToAsset: (wal: WAL, tags: string[]) => Promise<void>;
  /**
   * Removes the given tags from an asset.
   *
   * @param wal
   * @param tags
   * @returns
   */
  removeTagsFromAsset: (wal: WAL, tags: string[]) => Promise<void>;
  /**
   * Adds a new asset relation. This function deliberately returns no value because
   * Tool frontends should subscribe to the AssetStore(s) to update their frontend
   * state.
   *
   * @param srcWal
   * @param dstWal
   * @param tags
   * @returns
   */
  addAssetRelation: (srcWal: WAL, dstWal: WAL, tags?: string[]) => Promise<void>;
  /**
   * Removes an asset relation and all its tags. This function deliberately returns
   * no value because Tool frontends should subscribe to the AssetStore(s) to update
   * their frontend state.
   *
   * @param relationHash
   * @returns
   */
  removeAssetRelation: (relationHash: EntryHash) => Promise<void>;
  /**
   * Adds new tags to an existing asset relation
   *
   * @param relationHash
   * @param tags
   * @returns
   */
  addTagsToAssetRelation: (relationHash: EntryHash, tags: string[]) => Promise<void>;
  /**
   * Removes the specified tags from an asset relation
   *
   * @param relationHash
   * @param tags
   * @returns
   */
  removeTagsFromAssetRelation: (relationHash: EntryHash, tags: string[]) => Promise<void>;
  /**
   * Get all asset relation tags that have been used so far in the group. Useful for
   * example to display in a tag selection UI element.
   *
   * @param crossGroup Whether to get all tags across all groups. By default false.
   * @returns
   */
  getAllAssetRelationTags: (crossGroup?: boolean) => Promise<string[]>;
  /**
   * Returns a Svelte readable store that can be subscribed to in order to get updated
   * about the latest information about this asset (tags and other related assets)
   *
   * @param wal
   * @returns
   */
  assetStore: (wal: WAL) => AssetStore;
}

export interface WeaveServices {
  assets: AssetServices;
  /**
   * On-device model access. Optional — undefined when the host has
   * no local models configured or when the applet doesn't have the
   * (future) `localModels` permission. Currently only ASR is exposed;
   * additional sub-namespaces (translation, embeddings) may be added
   * later without breaking changes.
   */
  localModels?: LocalModelsApi;
  /**
   * Discovery of the host services (Transcription, Audio Sources, ...) and
   * the person's switch for each. Undefined on hosts without services.
   */
  services?: ServicesApi;
  /**
   * @experimental A group's membrane to the web: publish public pages and pull
   * messages the public sent. Every call except `targets()` needs the person's
   * grant for that target. Undefined on hosts without it.
   */
  membrane?: MembraneApi;
  /**
   * @experimental TURN/STUN servers from the group's relay, for tools that use
   * WebRTC. Needs the person's grant. Undefined on hosts without it.
   */
  relay?: RelayApi;
  /**
   *
   * @returns Version of Moss within which this method is being called in
   */
  mossVersion: () => string;
  /**
   * Get what the host tells this Tool about how its UI is presented: the
   * locale, the color scheme, and other hints as the host adds them.
   * @returns The hints in force now
   */
  getUiHints: () => UiHints;
  /**
   * Register a callback to be called when one or more UI hints change
   * @param callback Callback that receives all hints and the names of the changed ones
   * @returns Unsubscribe function
   */
  onUiHintsChange: (callback: UiHintsCallback) => UnsubscribeFunction;
  /**
   * Get the current UI locale (e.g. 'en', 'de', 'fr', 'es')
   * @returns The current locale string
   * @deprecated Use `getUiHints().locale`.
   */
  getLocale: () => string;
  /**
   * Register a callback to be called when the UI locale changes
   * @param callback Callback that receives the new locale string
   * @returns Unsubscribe function
   * @deprecated Use `onUiHintsChange`.
   */
  onLocaleChange: (callback: (locale: string) => any) => UnsubscribeFunction;
  /**
   * Event handler for peer status updates.
   *
   * @param callback Callback that gets called if a peer status update event is emitted
   * @returns
   */
  onPeerStatusUpdate: (callback: (payload: PeerStatusUpdate) => any) => UnsubscribeFunction;
  /**
   * Event handler for network stats updates.
   *
   * @param callback Callback that gets called when a new network stats update is available.
   * @returns
   */
  onNetworkStatsUpdate: (callback: (payload: TransportStats) => any) => UnsubscribeFunction;
  /**
   * Event listener allowing to register a callback that will get executed before the
   * applet gets reloaded, for example to save intermediate user input (e.g. commit
   * the most recent changes of a document to the source chain).
   *
   * If this callback takes too long, users may be offered to force reload, thereby
   * ignoring/cancelling the pending callback.
   *
   * @param callback Callback that gets called before the Applet gets reloaded
   * @returns
   */
  onBeforeUnload: (callback: () => void) => UnsubscribeFunction;
  /**
   * Open the main view of the specified Applet
   * @param appletHash
   * @returns
   */
  openAppletMain: (appletHash: EntryHash, wal?: WAL) => Promise<void>;
  /**
   * Open the cross-group main view of the specified Tool class.
   * @param toolCompatibilityId
   * @returns
   */
  openCrossGroupMain: (toolCompatibilityId: string) => Promise<void>;
  /**
   * Open the asset associated to the specified WAL
   * @param wal
   * @param context
   * @returns
   */
  openAsset: (wal: WAL, mode?: OpenAssetMode) => Promise<void>;
  /**
   * Get the AgentPubKey of the installer of a tool for the specified group
   * @param appletHash - The hash of the applet/tool
   * @param groupHash - The group hash. If not provided, uses the groupHash from the current applet instance's renderInfo
   * @returns
   */
  toolInstaller: (appletHash: AppletHash, groupHash?: DnaHash) => Promise<AgentPubKey | undefined>;
  /**
   * Get the group profile of the specified group
   * @param groupHash
   * @returns
   */
  groupProfile: (groupHash: DnaHash) => Promise<any>;
  /**
   * @param groupHash - The group hash. If not provided, uses the groupHash from the current applet instance's renderInfo
   * @returns the bootstrap urls in use for a group
   */
  bootstrapUrls: (groupHash?: DnaHash) => string[];
  /**
   * Returns Applet info of the specified Applet
   * @param appletHash
   * @returns
   */
  appletInfo: (appletHash: AppletHash) => Promise<AppletInfo | undefined>;
  /**
   * Sends notifications to We and depending on user settings and urgency level
   * further to the operating system.
   * @param notifications
   * @returns
   */
  notifyFrame: (notifications: Array<FrameNotification>) => Promise<any>;
  /**
   * Let's the user select a Screen or Window and returns the selected id. Useful
   * for screen sharing applications.
   */
  userSelectScreen: () => Promise<string>;
  /**
   * Lets the user select a screen or window, and optionally a portion of a
   * screen, as in Zoom. Use it to share only part of a screen: crop the
   * captured frames to `area` before sending them.
   *
   * Capture `sourceId` as with `userSelectScreen`. When `area` is set, it is in
   * fractions of the whole captured frame of `sourceId` (see `ShareArea`); the
   * host's overlay is closed before the promise resolves. Each side of the
   * area is at least 64 device-independent pixels on the display. Windows and
   * whole screens resolve with `area: null`. Rejects when the user cancels.
   *
   * The host offers "Portion of screen" only for screens it can match to a
   * display, and not on a native Wayland session, where it cannot place the
   * selection overlay; the user then picks a whole screen or window.
   *
   * Absent on hosts without the feature: feature-detect with
   * `if (client.userSelectScreenArea)` and fall back to `userSelectScreen`.
   */
  userSelectScreenArea?: () => Promise<ScreenSelection>;
  /**
   * Asks the host for audio playing on the user's machine. The host shows its
   * own picker. Resolves `null` when the user declines. Rejects with an
   * `AudioSourceUnavailableError` when the host cannot capture: its backend
   * is unsupported on this machine, or its Audio Sources service is off.
   * Absent on hosts without the feature and on hosts whose Audio Sources
   * service was off when the Tool loaded — feature-detect with
   * `client.captureAudioSources?.`.
   */
  captureAudioSources?: (opts?: CaptureAudioSourcesOptions) => Promise<AudioSourceCapture | null>;
  /**
   * Tells the host which Tool instances a cross-group main view shows, for
   * example after the user filters some out. The host connects the groups of
   * these instances to the view in its group sidebar. Pass `undefined` to
   * mean all instances, which is also what the host assumes before the first
   * call. Has no effect from an applet view.
   *
   * Absent on hosts without the feature: call it as `client.setShownApplets?.(...)`.
   */
  setShownApplets?: (appletHashes: AppletHash[] | undefined) => Promise<void>;
  /**
   * Requests to close the containing window. Will only work if the applet is being run in its
   * own window
   */
  requestClose: () => Promise<void>;
  /**
   * Gets the agent's accountabilities for this applet.
   * May be used to restrict certain actions in the UI.
   * @returns
   */
  myAccountabilitiesPerGroup: () => Promise<[DnaHash, MossAccountability[]][]>;
  /**
   * Gets all the agents that joined the Tool instance of the Tool calling this function
   * @returns
   */
  appletParticipants: () => Promise<AgentPubKey[]>;
  /**
   * Allows to send small sized "fire-and-forget" signals to all group participants
   * that are currently online.
   *
   * @param payload Arbitrary payload, for example any msgpack encoded javascript object
   * @param toAgents (optional) To which agents to send the signal. Default is all agents
   * of the group in which this instance of the Tool is installed in.
   * @returns
   */
  sendRemoteSignal: (payload: Uint8Array, toAgents?: AgentPubKey[]) => Promise<void>;
  /**
   * Event listener allowing to register a callback that will get executed if a remote
   * signal that had been sent with `WeaveClient.sendRemoteSignal()` arrives.
   *
   * @param callback
   * @returns
   */
  onRemoteSignal: (callback: (payload: Uint8Array) => any) => UnsubscribeFunction;

  /**
   * Create a cloned cell and optionally have it be registered in the group DNA for other
   * group members or always-online nodes to be able to automatically join it too.
   *
   * @param req
   * @param publicToGroupMembers Whether this cloned cell should be registered in the group DNA such that
   * other group members or alway-online nodes may automatically install it too.
   * @returns
   */
  createCloneCell: (
    req: CreateCloneCellRequest,
    publicToGroupMembers: boolean,
  ) => Promise<CreateCloneCellResponse>;

  enableCloneCell: (req: EnableCloneCellRequest) => Promise<CreateCloneCellResponse>;

  disableCloneCell: (req: DisableCloneCellRequest) => Promise<void>;
}

export class WeaveClient implements WeaveServices {
  get renderInfo(): RenderInfo {
    return window.__WEAVE_RENDER_INFO__;
  }

  private constructor() {}

  /**
   * A client carrying the optional features this host offers. `captureAudioSources`,
   * `userSelectScreenArea` and `setShownApplets` are only present when the host exposes them, so Tools feature-detect it on the
   * client rather than on the host object.
   */
  private static fromHost(): WeaveClient {
    const client = new WeaveClient();
    const hostCapture = window.__WEAVE_API__?.captureAudioSources;
    if (hostCapture) client.captureAudioSources = (opts) => hostCapture(opts);
    const hostSelectArea = window.__WEAVE_API__?.userSelectScreenArea;
    if (hostSelectArea) client.userSelectScreenArea = () => hostSelectArea();
    const hostSetShown = window.__WEAVE_API__?.setShownApplets;
    if (hostSetShown) client.setShownApplets = (appletHashes) => hostSetShown(appletHashes);
    return client;
  }

  static async connect(appletServices?: AppletServices): Promise<WeaveClient> {
    if (window.__WEAVE_RENDER_INFO__) {
      if (appletServices) {
        window.__WEAVE_APPLET_SERVICES__ = appletServices;
      }
      window.dispatchEvent(new CustomEvent('weave-client-connected'));
      return WeaveClient.fromHost();
    } else {
      await new Promise((resolve, _reject) => {
        const listener = () => {
          window.removeEventListener('applet-iframe-ready', listener);
          resolve(null);
        };
        window.addEventListener('applet-iframe-ready', listener);
      });
      if (appletServices) {
        window.__WEAVE_APPLET_SERVICES__ = appletServices;
      }
      window.dispatchEvent(new CustomEvent('weave-client-connected'));
      return WeaveClient.fromHost();
    }
  }

  mossVersion = () => window.__MOSS_VERSION__;

  getUiHints = (): UiHints => readUiHints(window);

  onUiHintsChange = (callback: UiHintsCallback): UnsubscribeFunction =>
    subscribeUiHints(window, callback);

  getLocale = () => this.getUiHints().locale;

  onLocaleChange = (callback: (locale: string) => any): UnsubscribeFunction => {
    const listener = (e: CustomEvent<string>) => callback(e.detail);
    window.addEventListener('locale-change', listener as EventListener);
    return () => window.removeEventListener('locale-change', listener as EventListener);
  };

  onPeerStatusUpdate = (callback: (payload: PeerStatusUpdate) => any): UnsubscribeFunction =>
    window.__WEAVE_API__.onPeerStatusUpdate(callback);

  onNetworkStatsUpdate = (callback: (payload: TransportStats) => any): UnsubscribeFunction =>
    window.__WEAVE_API__.onNetworkStatsUpdate(callback);

  onBeforeUnload = (callback: () => any): UnsubscribeFunction =>
    window.__WEAVE_API__.onBeforeUnload(callback);

  openAppletMain = async (appletHash: EntryHash, wal?: WAL): Promise<void> =>
    window.__WEAVE_API__.openAppletMain(appletHash, wal);

  openCrossGroupMain = (toolCompatibilityId: string): Promise<void> =>
    window.__WEAVE_API__.openCrossGroupMain(toolCompatibilityId);

  openAsset = (wal: WAL, mode?: OpenAssetMode): Promise<void> =>
    window.__WEAVE_API__.openAsset(wal, mode);

  assets: AssetServices = {
    dragAsset: (wal: WAL): Promise<void> => window.__WEAVE_API__.assets.dragAsset(wal),
    assetInfo: (wal: WAL) => window.__WEAVE_API__.assets.assetInfo(wal),
    assetToPocket: (wal: WAL) => window.__WEAVE_API__.assets.assetToPocket(wal),
    userSelectAsset: (from?: 'search' | 'pocket' | 'create' | 'pocket-no-create') =>
      window.__WEAVE_API__.assets.userSelectAsset(from),
    userSelectAssetRelationTag: () => window.__WEAVE_API__.assets.userSelectAssetRelationTag(),
    addTagsToAsset: (wal: WAL, tags: string[]) =>
      window.__WEAVE_API__.assets.addTagsToAsset(wal, tags),
    removeTagsFromAsset: (wal: WAL, tags: string[]) =>
      window.__WEAVE_API__.assets.removeTagsFromAsset(wal, tags),
    addAssetRelation: (srcWal: WAL, dstWal: WAL, tags?: string[]) =>
      window.__WEAVE_API__.assets.addAssetRelation(srcWal, dstWal, tags),
    removeAssetRelation: (relationHash: EntryHash) =>
      window.__WEAVE_API__.assets.removeAssetRelation(relationHash),
    addTagsToAssetRelation: (relationHash: EntryHash, tags: string[]) =>
      window.__WEAVE_API__.assets.addTagsToAssetRelation(relationHash, tags),
    removeTagsFromAssetRelation: (relationHash: EntryHash, tags: string[]) =>
      window.__WEAVE_API__.assets.removeTagsFromAssetRelation(relationHash, tags),
    getAllAssetRelationTags: (crossGroup?: boolean) =>
      window.__WEAVE_API__.assets.getAllAssetRelationTags(crossGroup),
    assetStore: (wal: WAL) => window.__WEAVE_API__.assets.assetStore(wal),
  };

  toolInstaller = (appletHash: AppletHash, groupHash?: DnaHash) => {
    // The installer is a property of an applet within a single group, so the
    // question is not answerable from a cross-group view unless the caller
    // disambiguates by passing an explicit groupHash. Resolve to undefined in
    // that case so shared code paths can call this without try/catch noise.
    const effectiveGroupHash =
      groupHash ?? (this.renderInfo.type === 'applet-view' ? this.renderInfo.groupHash : undefined);
    if (!effectiveGroupHash) {
      return Promise.resolve(undefined);
    }
    return window.__WEAVE_API__.toolInstaller(appletHash, effectiveGroupHash);
  };

  /**
   * Local on-device models. Reads through to the host implementation
   * set up in the applet iframe, which proxies over postMessage to
   * Moss main. Undefined when the host has no localModels surface
   * configured.
   */
  get localModels(): LocalModelsApi | undefined {
    return window.__WEAVE_API__.localModels;
  }

  /** @experimental A group's membrane to the web. Undefined on hosts without it. */
  get membrane(): MembraneApi | undefined {
    return window.__WEAVE_API__.membrane;
  }

  /** @experimental The group's relay for WebRTC. Undefined on hosts without it. */
  get relay(): RelayApi | undefined {
    return window.__WEAVE_API__.relay;
  }

  /** Host service discovery. Undefined on hosts without services. */
  get services(): ServicesApi | undefined {
    return window.__WEAVE_API__.services;
  }

  bootstrapUrls = (groupHash?: DnaHash) => window.__WEAVE_API__.bootstrapUrls(groupHash);

  groupProfile = (groupHash: DnaHash) => window.__WEAVE_API__.groupProfile(groupHash);

  appletInfo = (appletHash: AppletHash) => window.__WEAVE_API__.appletInfo(appletHash);

  notifyFrame = (notifications: Array<FrameNotification>) =>
    window.__WEAVE_API__.notifyFrame(notifications);

  userSelectScreen = () => window.__WEAVE_API__.userSelectScreen();

  /** Present only when the host offers selecting a portion of a screen. */
  userSelectScreenArea?: () => Promise<ScreenSelection>;

  /** Present only when the host offers audio-source capture; a refusal at request time is an `AudioSourceUnavailableError`. */
  captureAudioSources?: (opts?: CaptureAudioSourcesOptions) => Promise<AudioSourceCapture | null>;

  /** Present only when the host offers reporting the instances a cross-group view shows. */
  setShownApplets?: (appletHashes: AppletHash[] | undefined) => Promise<void>;

  requestClose = () => window.__WEAVE_API__.requestClose();

  myAccountabilitiesPerGroup = () => window.__WEAVE_API__.myAccountabilitiesPerGroup();

  appletParticipants = () => window.__WEAVE_API__.appletParticipants();

  sendRemoteSignal = (payload: Uint8Array, toAgents?: AgentPubKey[]) =>
    window.__WEAVE_API__.sendRemoteSignal(payload, toAgents);

  onRemoteSignal = (callback: (payload: Uint8Array) => any) =>
    window.__WEAVE_API__.onRemoteSignal(callback);

  createCloneCell = (req: CreateCloneCellRequest, publicToGroupMembers: boolean) =>
    window.__WEAVE_API__.createCloneCell(req, publicToGroupMembers);

  enableCloneCell = (req: EnableCloneCellRequest) => window.__WEAVE_API__.enableCloneCell(req);

  disableCloneCell = (req: DisableCloneCellRequest) => window.__WEAVE_API__.disableCloneCell(req);
}
