// See the Electron documentation for details on how to use preload scripts:
// https://www.electronjs.org/docs/latest/tutorial/process-model#preload-scripts
// IPC_CHANGE_HERE
import { AgentPubKeyB64, CallZomeRequest, DnaHashB64, RoleSettingsMap } from '@holochain/client';
import { contextBridge, ipcRenderer } from 'electron';
import {
  AppletId,
  AppletToParentMessage,
  FrameNotification,
  GroupProfile,
  ParentToAppletMessage,
  WAL,
  WeaveLocation,
} from '@theweave/api';
import type { AsrHostStatus } from '@theweave/api';
import type { RelayConfig } from '@theweave/turn-broker-client';
import type { ServiceCallIpcRequest } from '../main/services/wireUp';
import type { ServiceGrant, ServicesState } from '../main/services/types';

interface ServiceEventIpcMessage {
  frameKey: string;
  service: string;
  sessionId?: string;
  event: unknown;
}
import type { AppletHostResponse } from '../main/sharedTypes';
import type {
  FeedbackActionResult,
  FeedbackRecord,
  FeedbackRecordSummary,
  FeedbackReporterStatus,
  FeedbackSubmitInput,
  FeedbackSubmitResult,
  FeedbackSyncResult,
} from '../main/feedback';
import {
  AppHashes,
  AssetSource,
  AudioSourceGrantInfo,
  AudioSourcePickerRequest,
  AudioSourcePortDelivery,
  AsrModelDownloadEnded,
  AsrModelDownloadProgress,
  AsrModelListEntry,
  DistributionInfo,
  ResourceLocation,
  ToolCompatibilityId,
  ToolTransferManifest,
  ToolTransferRequest,
} from '@theweave/moss-types';
import { ProgressInfo } from 'electron-updater';

contextBridge.exposeInMainWorld('__HC_ZOME_CALL_SIGNER__', {
  signZomeCall: (request: CallZomeRequest) => ipcRenderer.invoke('sign-zome-call', request),
});

contextBridge.exposeInMainWorld('electronAPI', {
  signZomeCallApplet: (request: CallZomeRequest, callerAppletIds: string[]) =>
    ipcRenderer.invoke('sign-zome-call-applet', request, callerAppletIds),
  appletMessageToParentResponse: (response: AppletHostResponse, id: string) =>
    ipcRenderer.invoke('applet-message-to-parent-response', response, id),
  parentToAppletMessage: (message: ParentToAppletMessage, forApplet: AppletId) =>
    ipcRenderer.invoke('parent-to-applet-message', message, forApplet),
  dialogMessagebox: (options: Electron.MessageBoxOptions) =>
    ipcRenderer.invoke('dialog-messagebox', options),
  installApp: (filePath: string, appId: string, networkSeed?: string) =>
    ipcRenderer.invoke('install-app', filePath, appId, networkSeed),
  refreshAppletSigningScope: () => ipcRenderer.invoke('refresh-applet-signing-scope'),
  lairSetupRequired: () => ipcRenderer.invoke('lair-setup-required'),
  findLegacyImportOffer: () => ipcRenderer.invoke('find-legacy-profiles'),
  copyLegacyProfile: (keystorePath: string) =>
    ipcRenderer.invoke('import-legacy-profile', keystorePath),
  launch: () => ipcRenderer.invoke('launch'),
  validateMediaUrl: (url: string, kind: 'image' | 'iframe') =>
    ipcRenderer.invoke('validate-media-url', url, kind),
  isAppletDev: () => ipcRenderer.invoke('is-applet-dev'),
  appletDevConfig: () => ipcRenderer.invoke('applet-dev-config'),
  getToolCurationOverride: () => ipcRenderer.invoke('get-tool-curation-override'),
  factoryReset: () => ipcRenderer.invoke('factory-reset'),
  getNetworkOverrides: () => ipcRenderer.invoke('get-network-overrides'),
  setNetworkOverrides: (overrides: { bootstrapUrl?: string; relayUrl?: string }) =>
    ipcRenderer.invoke('set-network-overrides', overrides),
  clearNetworkOverrides: () => ipcRenderer.invoke('clear-network-overrides'),
  getLanDiscovery: () => ipcRenderer.invoke('get-lan-discovery'),
  setLanDiscovery: (enabled: boolean) => ipcRenderer.invoke('set-lan-discovery', enabled),
  setNativeThemeSource: (source: 'system' | 'light' | 'dark') =>
    ipcRenderer.invoke('set-native-theme-source', source),
  setThemeColors: (colors: string) => ipcRenderer.invoke('set-theme-colors', colors),
  relaunchMoss: () => ipcRenderer.invoke('relaunch-moss'),
  openLogs: () => ipcRenderer.invoke('open-logs'),
  stopLeftoverProcesses: () => ipcRenderer.invoke('stop-leftover-processes'),
  exportLogs: () => ipcRenderer.invoke('export-logs'),
  onMossUpdateProgress: (callback: (e: Electron.IpcRendererEvent, payload: ProgressInfo) => any) =>
    ipcRenderer.on('moss-update-progress', callback),
  onRequestFactoryReset: (callback: (e: Electron.IpcRendererEvent) => any) =>
    ipcRenderer.on('request-factory-reset', callback),
  onAppletToParentMessage: (
    callback: (
      e: Electron.IpcRendererEvent,
      payload: { message: AppletToParentMessage; id: string },
    ) => any,
  ) => ipcRenderer.on('applet-to-parent-message', callback),
  onDeepLinkReceived: (callback: (e: Electron.IpcRendererEvent, payload: string) => any) =>
    ipcRenderer.on('deep-link-received', callback),
  onSwitchToWeaveLocation: (
    callback: (e: Electron.IpcRendererEvent, payload: WeaveLocation) => any,
  ) => ipcRenderer.on('switch-to-weave-location', callback),
  onWindowClosing: (callback: (e: Electron.IpcRendererEvent) => any) =>
    ipcRenderer.on('window-closing', callback),
  onWillNavigateExternal: (callback: (e: Electron.IpcRendererEvent) => any) =>
    ipcRenderer.on('will-navigate-external', callback),
  onIframeStoreSync: (callback: (e: Electron.IpcRendererEvent) => any) =>
    ipcRenderer.on('iframe-store-sync', callback),
  requestIframeStoreSync: () => ipcRenderer.invoke('request-iframe-store-sync'),
  removeWillNavigateListeners: () => ipcRenderer.removeAllListeners('will-navigate-external'),
  closeMainWindow: () => ipcRenderer.invoke('close-main-window'),
  openWalWindow: (iframeSrc: string, appletId: AppletId, groupId: DnaHashB64, wal: WAL) => {
    ipcRenderer.invoke('open-wal-window', iframeSrc, appletId, groupId, wal);
  },
  getAllAppAssetsInfos: () => ipcRenderer.invoke('get-all-app-assets-infos'),
  getAppletDevPort: (lowerCaseAppletIdB64: string) =>
    ipcRenderer.invoke('get-applet-dev-port', lowerCaseAppletIdB64),
  getAppletIframeScript: () => ipcRenderer.invoke('get-applet-iframe-script'),
  getAppVersion: () => ipcRenderer.invoke('get-app-version'),
  getInstalledApps: () => ipcRenderer.invoke('get-installed-apps'),
  getConductorInfo: () => ipcRenderer.invoke('get-conductor-info'),
  storeGroupProfile: (groupDnaHashB64: DnaHashB64, groupProfile: GroupProfile) =>
    ipcRenderer.invoke('store-group-profile', groupDnaHashB64, groupProfile),
  getGroupProfile: (groupDnaHashB64: DnaHashB64) =>
    ipcRenderer.invoke('get-group-profile', groupDnaHashB64),
  getToolIcon: (toolId: string, resourceLocation?: ResourceLocation) =>
    ipcRenderer.invoke('get-tool-icon', toolId, resourceLocation),
  mossUpdateAvailable: () => ipcRenderer.invoke('moss-update-available'),
  installMossUpdate: () => ipcRenderer.invoke('install-moss-update'),
  installAppletBundle: (
    appId: string,
    networkSeed: string,
    happOrWebHappUrl: string,
    distributionInfo: DistributionInfo,
    appHashes: AppHashes,
    uiPort?: number,
    roles_settings?: RoleSettingsMap,
    assetSource?: AssetSource,
  ) =>
    ipcRenderer.invoke(
      'install-applet-bundle',
      appId,
      networkSeed,
      happOrWebHappUrl,
      distributionInfo,
      appHashes,
      uiPort,
      roles_settings,
      assetSource,
    ),
  readToolAssetsManifest: (request: ToolTransferRequest, chunkSize: number) =>
    ipcRenderer.invoke('read-tool-assets-manifest', request, chunkSize),
  listLocalTools: () => ipcRenderer.invoke('list-local-tools'),
  areToolAssetsPresent: (request: ToolTransferRequest) =>
    ipcRenderer.invoke('are-tool-assets-present', request),
  readToolAssetsChunk: (request: ToolTransferRequest, index: number, chunkSize: number) =>
    ipcRenderer.invoke('read-tool-assets-chunk', request, index, chunkSize),
  storeToolAssetsFromPeer: (
    manifest: ToolTransferManifest,
    bytes: Uint8Array,
    expected: ToolTransferRequest,
  ) => ipcRenderer.invoke('store-tool-assets-from-peer', manifest, bytes, expected),
  uninstallAppletBundle: (appId: string) => ipcRenderer.invoke('uninstall-applet-bundle', appId),
  isDevModeEnabled: () => ipcRenderer.invoke('is-dev-mode-enabled'),
  isMainWindowFocused: () => ipcRenderer.invoke('is-main-window-focused'),
  joinGroup: (networkSeed: string, progenitor: AgentPubKeyB64 | undefined) =>
    ipcRenderer.invoke('join-group', networkSeed, progenitor),
  installGroupHapp: (useProgenitor: boolean, customGroupSeed: string | undefined = undefined) =>
    ipcRenderer.invoke('install-group-happ', useProgenitor, customGroupSeed),
  silentExportGroupsData: () => ipcRenderer.invoke('silent-export-groups-data'),
  exportGroupsData: () => ipcRenderer.invoke('export-groups-data'),
  importGroupsData: (curationUrls: string[]) =>
    ipcRenderer.invoke('import-groups-data', curationUrls),
  consumePendingGroupsImport: (curationUrls: string[]) =>
    ipcRenderer.invoke('consume-pending-groups-import', curationUrls),
  onImportGroupsProgress: (callback: (e: Electron.IpcRendererEvent, payload: unknown) => void) =>
    ipcRenderer.on('import-groups-progress', callback),
  notification: (
    notification: FrameNotification,
    showInSystray: boolean,
    notifyOS: boolean,
    weaveLocation: WeaveLocation | undefined,
    appletName: string | undefined,
  ) =>
    ipcRenderer.invoke(
      'notification',
      notification,
      showInSystray,
      notifyOS,
      weaveLocation,
      appletName,
    ),
  selectScreenOrWindow: () => ipcRenderer.invoke('select-screen-or-window'),
  selectScreenArea: () => ipcRenderer.invoke('select-screen-area'),
  stopAudioSources: (grantId: string, reason: 'user-stopped' | 'iframe-unloaded') =>
    ipcRenderer.invoke('stop-audio-sources', grantId, reason),
  onShowAudioSourcePicker: (
    callback: (e: Electron.IpcRendererEvent, request: AudioSourcePickerRequest) => any,
  ) => ipcRenderer.on('show-audio-source-picker', callback),
  audioSourcesSelected: (pickerId: string, ids: string[] | null) =>
    ipcRenderer.invoke('audio-sources-selected', pickerId, ids),
  listAudioSourceGrants: () => ipcRenderer.invoke('list-audio-source-grants'),
  getAudioCapabilities: () => ipcRenderer.invoke('get-audio-capabilities'),
  onAudioSourceGrantsChanged: (
    callback: (e: Electron.IpcRendererEvent, grants: AudioSourceGrantInfo[]) => any,
  ) => ipcRenderer.on('audio-source-grants-changed', callback),
  captureScreen: () => ipcRenderer.invoke('capture-screen'),
  submitFeedback: (input: FeedbackSubmitInput): Promise<FeedbackSubmitResult> =>
    ipcRenderer.invoke('feedback-submit', input),
  listFeedback: (): Promise<FeedbackRecordSummary[]> => ipcRenderer.invoke('feedback-list'),
  getFeedback: (id: string): Promise<FeedbackRecord | undefined> =>
    ipcRenderer.invoke('feedback-get', id),
  getFeedbackReporterStatus: (): Promise<FeedbackReporterStatus> =>
    ipcRenderer.invoke('feedback-reporter-status'),
  syncFeedbackNow: (): Promise<FeedbackSyncResult> => ipcRenderer.invoke('feedback-sync-now'),
  replyFeedback: (id: string, text: string): Promise<FeedbackActionResult> =>
    ipcRenderer.invoke('feedback-reply', id, text),
  resolveFeedback: (id: string): Promise<FeedbackActionResult> =>
    ipcRenderer.invoke('feedback-resolve', id),
  markFeedbackRead: (id: string): Promise<FeedbackRecordSummary | undefined> =>
    ipcRenderer.invoke('feedback-mark-read', id),
  getFeedbackUnreadCount: (): Promise<number> => ipcRenderer.invoke('feedback-unread-count'),
  onFeedbackUnreadChanged: (callback: (e: Electron.IpcRendererEvent, count: number) => void) => {
    ipcRenderer.on('feedback-unread-changed', callback);
    return () => ipcRenderer.removeListener('feedback-unread-changed', callback);
  },
  onOpenFeedbackSettings: (callback: (e: Electron.IpcRendererEvent) => void) => {
    ipcRenderer.on('open-feedback-settings', callback);
    return () => ipcRenderer.removeListener('open-feedback-settings', callback);
  },
  batchUpdateAppletUis: (
    toolCompatibilityId: ToolCompatibilityId,
    happOrWebHappUrl: string,
    distributionInfo: DistributionInfo,
    sha256Happ: string,
    sha256Ui: string,
    sha256Webhapp: string,
  ) =>
    ipcRenderer.invoke(
      'batch-update-applet-uis',
      toolCompatibilityId,
      happOrWebHappUrl,
      distributionInfo,
      sha256Happ,
      sha256Ui,
      sha256Webhapp,
    ),
  updateAppletUi: (
    appId: string,
    happOrWebHappUrl: string,
    distributionInfo: DistributionInfo,
    sha256Happ: string,
    sha256Ui: string,
    sha256Webhapp: string,
  ) =>
    ipcRenderer.invoke(
      'update-applet-ui',
      appId,
      happOrWebHappUrl,
      distributionInfo,
      sha256Happ,
      sha256Ui,
      sha256Webhapp,
    ),
  uninstallApplet: (appId: string) => ipcRenderer.invoke('uninstall-applet', appId),
  dumpNetworkStats: () => ipcRenderer.invoke('dump-network-stats'),
  getRendererProcessMemory: async () => {
    const memInfo = await process.getProcessMemoryInfo();
    return {
      residentSetKB: memInfo.residentSet,
      privateKB: memInfo.private,
      sharedKB: memInfo.shared,
    };
  },
  getMainProcessMemory: () => ipcRenderer.invoke('get-main-process-memory'),
  getConductorProcessMemory: () => ipcRenderer.invoke('get-conductor-process-memory'),
  fetchAndValidateHappOrWebhapp: (url: string, uiPort?: number) =>
    ipcRenderer.invoke('fetch-and-validate-happ-or-webhapp', url, uiPort),
  validateHappOrWebhapp: (bytes: number[]) => ipcRenderer.invoke('validate-happ-or-webhapp', bytes),
  // Dev UI Override
  selectDevUiWebhapp: () => ipcRenderer.invoke('select-dev-ui-webhapp'),
  setDevUiOverride: (appId: string, webhappPath: string) =>
    ipcRenderer.invoke('set-dev-ui-override', appId, webhappPath),
  clearDevUiOverride: (appId: string) => ipcRenderer.invoke('clear-dev-ui-override', appId),
  getDevUiOverride: (appId: string) => ipcRenderer.invoke('get-dev-ui-override', appId),
  lanBeaconSetListening: (listening: boolean) =>
    ipcRenderer.invoke('lan-beacon-set-listening', listening),
  lanBeaconStartAdvertising: (payload: Uint8Array, durationMs: number) =>
    ipcRenderer.invoke('lan-beacon-start-advertising', payload, durationMs),
  lanBeaconSetHello: (payload: Uint8Array) => ipcRenderer.invoke('lan-beacon-set-hello', payload),
  lanBeaconStopAdvertising: (id?: number) => ipcRenderer.invoke('lan-beacon-stop-advertising', id),
  lanBeaconUnicast: (payload: Uint8Array, address: string, port: number) =>
    ipcRenderer.invoke('lan-beacon-unicast', payload, address, port),
  lanBeaconDiagnostics: () => ipcRenderer.invoke('lan-beacon-diagnostics'),
  onLanBeaconDatagram: (
    callback: (
      e: Electron.IpcRendererEvent,
      payload: { bytes: Uint8Array; address: string; port: number },
    ) => unknown,
  ) => ipcRenderer.on('lan-beacon-datagram', callback),

  // ── Host services (src/main/services) ──
  serviceCall: (req: ServiceCallIpcRequest) => ipcRenderer.invoke('service-call', req),
  serviceReleaseFrame: (frameKey: string) =>
    ipcRenderer.invoke('service-release-frame', frameKey) as Promise<void>,
  onServiceEvent: (callback: (e: Electron.IpcRendererEvent, m: ServiceEventIpcMessage) => void) =>
    ipcRenderer.on('service-event', callback),
  servicesState: () => ipcRenderer.invoke('services-state') as Promise<ServicesState>,
  servicesStateSync: () => ipcRenderer.sendSync('services-state-sync') as ServicesState,
  onServicesStateChanged: (callback: (e: Electron.IpcRendererEvent, s: ServicesState) => void) =>
    ipcRenderer.on('services-state-changed', callback),
  servicesSetEnabled: (service: string, enabled: boolean) =>
    ipcRenderer.invoke('services-set-enabled', service, enabled) as Promise<void>,
  servicesRevoke: (service: string, callerKey: string, scope?: string) =>
    ipcRenderer.invoke('services-revoke', service, callerKey, scope) as Promise<void>,
  membraneTargetsList: () => ipcRenderer.invoke('membrane-targets-list'),
  membraneTargetsPut: (target: {
    id: string;
    name: string;
    mossGroupId: string;
    gatewayUrl: string;
    groupId: string;
    publishKey: string;
  }) => ipcRenderer.invoke('membrane-targets-put', target) as Promise<void>,
  membraneTargetsRemove: (id: string) =>
    ipcRenderer.invoke('membrane-targets-remove', id) as Promise<void>,
  relayConfigSet: (
    mossGroupId: string,
    relay: { config: RelayConfig; agentPubKey: Uint8Array; groupName?: string } | undefined,
  ) => ipcRenderer.invoke('relay-config-set', mossGroupId, relay) as Promise<void>,
  relayConfigList: () =>
    ipcRenderer.invoke('relay-config-list') as Promise<
      Array<{ mossGroupId: string; brokerOrigin: string; label?: string }>
    >,
  servicesImportLegacy: (legacy: { enabled: Record<string, boolean>; grants: ServiceGrant[] }) =>
    ipcRenderer.invoke('services-import-legacy', legacy) as Promise<void>,

  // ── Local ASR settings (model management; tool calls go through serviceCall) ──
  onAsrStatus: (callback: (e: Electron.IpcRendererEvent, status: AsrHostStatus) => void) =>
    ipcRenderer.on('asr-status', callback),
  asrModelsList: () => ipcRenderer.invoke('asr-models-list') as Promise<AsrModelListEntry[]>,
  asrModelDownload: (req: { id: string }) =>
    ipcRenderer.invoke('asr-model-download', req) as Promise<'complete' | 'cancelled'>,
  asrModelCancelDownload: (req: { id: string }) =>
    ipcRenderer.invoke('asr-model-cancel-download', req) as Promise<void>,
  asrModelDelete: (req: { id: string }) =>
    ipcRenderer.invoke('asr-model-delete', req) as Promise<void>,
  asrModelSelect: (req: { id: string }) =>
    ipcRenderer.invoke('asr-model-select', req) as Promise<void>,
  asrOpenSessionCount: () => ipcRenderer.invoke('asr-open-session-count') as Promise<number>,
  onAsrModelDownloadProgress: (
    callback: (e: Electron.IpcRendererEvent, p: AsrModelDownloadProgress) => void,
  ) => {
    ipcRenderer.on('asr-model-download-progress', callback);
    return () => ipcRenderer.removeListener('asr-model-download-progress', callback);
  },
  onAsrModelDownloadEnded: (
    callback: (e: Electron.IpcRendererEvent, ended: AsrModelDownloadEnded) => void,
  ) => {
    ipcRenderer.on('asr-model-download-ended', callback);
    return () => ipcRenderer.removeListener('asr-model-download-ended', callback);
  },
  onWalWindowClosed: (
    callback: (e: Electron.IpcRendererEvent, info: { webContentsId: number }) => void,
  ) => ipcRenderer.on('wal-window-closed', callback),
});

declare global {
  interface Window {
    electronAPI: unknown;
  }
}

// A grant's MessagePort arrives from main on this channel; it cannot be
// proxied through the context bridge, so it is re-posted into the page where
// the applet host forwards it to the requesting Tool.
ipcRenderer.on('audio-source-port', (event, payload: AudioSourcePortDelivery) => {
  window.postMessage({ type: 'audio-source-port', ...payload }, '*', event.ports);
});
