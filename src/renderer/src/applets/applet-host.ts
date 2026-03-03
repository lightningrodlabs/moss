import { withSigningScopeRefresh } from './signing-scope';
import { get, toPromise } from '@holochain-open-dev/stores';
import {
  type AssetInfo,
  type AssetLocationAndInfo,
  type WAL,
  type AppletToParentRequest,
  type ParentToAppletMessage,
  type IframeConfig,
  type WeaveServices,
  type GroupProfile,
  type FrameNotification,
  type RecordInfo,
  type PeerStatusUpdate,
  type IframeKind,
  type AppletToParentMessage,
  MossAccountability,
  MossRole,
} from '@theweave/api';
import {
  AgentPubKey,
  decodeHashFromBase64,
  DnaHash,
  encodeHashToBase64,
  EntryHash,
} from '@holochain/client';

import { AppOpenViews } from '../layout/types.js';
import {
  getAppletDevPort,
  getAppletIframeScript,
  selectScreenOrWindow,
  selectScreenArea,
  signZomeCallApplet,
} from '../electron-api.js';
import { audioSourceGrantsClient, releaseGrantsFor } from '../audio-sources/singletons.js';
import { TransferableReply, audioSourceReply } from '../transferable-reply.js';
import { MossStore } from '../moss-store.js';
// import { AppletNotificationSettings } from './types.js';
import {
  AppletHash,
  AppletId,
  stringifyWal,
  type DataMigrationSupport,
  type ToolDataExport,
  type ToolDataImportResult,
} from '@theweave/api';

import {
  getAppletIdFromOrigin,
  getToolCompatibilityIdFromOrigin,
  openWalInWindow,
  validateNotifications,
} from '../utils.js';
import { assertValidRequest } from './request-validation.js';
import { hostTimeoutMessage, type IframeReadiness } from './host-timeout.js';
import { warmUpRefusal } from '../asr/warm-up-gate.js';
import { AppletStore } from './applet-store.js';
import { getAsrRendererBridge, type SessionOrigin } from './asr-bridge.js';
import { resolveAppletName } from './applet-name.js';
import {
  requestDataMigrationSupport,
  requestExportData,
  requestImportData,
} from './data-migration-host.js';
import { GroupRemoteSignal, Accountability } from '@theweave/group-client';
import { appIdFromAppletHash, toolCompatibilityIdFromDistInfoString } from '@theweave/utils';
import { GroupStore } from '../groups/group-store.js';
import { HrlLocation } from '../processes/hrl/locate-hrl.js';
import { getLocale } from '../locales/localization.js';

export function getIframeKind(
  message: MessageEvent<AppletToParentMessage>,
  isAppletDev: boolean,
): IframeKind | undefined {
  let receivedFromSource: IframeKind;

  if (message.origin.startsWith('applet://')) {
    const appletId = getAppletIdFromOrigin(message.origin);
    receivedFromSource = {
      type: 'applet',
      appletHash: decodeHashFromBase64(appletId),
      groupHash: message.data.source.type === 'applet' ? message.data.source.groupHash : null,
      subType: message.data.source.subType,
    };
  } else if (message.origin.startsWith('cross-group://')) {
    const toolCompatibilityId = getToolCompatibilityIdFromOrigin(message.origin);
    receivedFromSource = {
      type: 'cross-group',
      toolCompatibilityId,
      subType: message.data.source.subType,
    };
  } else if (
    (message.origin.startsWith('http://127.0.0.1') ||
      message.origin.startsWith('http://localhost')) &&
    isAppletDev
  ) {
    // in dev mode trust the applet about what it claims
    receivedFromSource = message.data.source;
  } else if (message.origin.startsWith('default-app://')) {
    // There is another message handler for those messages in moss-app.ts.
    return undefined;
  } else {
    throw new Error(`Received message from applet with invalid origin: ${message.origin}`);
  }
  return receivedFromSource;
}

export function appletMessageHandler(
  mossStore: MossStore,
  openViews: AppOpenViews,
): (message: MessageEvent<AppletToParentMessage>) => Promise<void> {
  return async (message) => {
    try {
      // The preload relays grant ports into this page with window.postMessage;
      // those are this window's own messages, never an applet's.
      if (message.source === window) return;

      let receivedFromSource = getIframeKind(message, mossStore.isAppletDev);
      if (!receivedFromSource) return; // This is the case for the 'default-app://' protocol which needs to be handled elsewhere

      const result = await handleAppletIframeMessage(
        mossStore,
        openViews,
        receivedFromSource,
        message.data.request,
        message.source,
      );
      if (result instanceof TransferableReply) {
        message.ports[0].postMessage({ type: 'success', result: result.result }, result.transfer);
      } else {
        message.ports[0].postMessage({ type: 'success', result });
      }
    } catch (e) {
      console.error('Error while handling applet iframe message. Error: ', e, 'Message: ', message);
      console.log(
        'Source: ',
        message.data.source.type === 'applet'
          ? {
              type: 'applet',
              appletId: encodeHashToBase64(message.data.source.appletHash),
            }
          : message.data.source,
      );
      message.ports[0].postMessage({ type: 'error', error: (e as any).message });
    }
  };
}

export function buildHeadlessWeaveClient(mossStore: MossStore): WeaveServices {
  return {
    mossVersion() {
      return mossStore.version;
    },
    getLocale() {
      return getLocale();
    },
    onLocaleChange(_) {
      // Headless clients don't need to react to locale changes
      return () => undefined;
    },
    onPeerStatusUpdate(_) {
      return () => undefined;
    },
    onNetworkStatsUpdate(_) {
      return () => undefined;
    },
    onBeforeUnload(_) {
      return () => undefined;
    },
    onRemoteSignal(_) {
      return () => undefined;
    },
    /** TODO: groupHash argument is not used yet as Holochain does not allow different bootstrap URLs for the moment */
    bootstrapUrls(_groupHash?: DnaHash) {
      return mossStore.conductorInfo.network_info.bootstrap_urls;
    },
    // why: cast lets us add `isAppletInstalled` here without bloating the
    // public AssetServices type in @theweave/api. `<wal-embed>` reaches it
    // via optional chaining on `window.__WEAVE_API__.assets`.
    assets: {
      assetInfo: async (wal: WAL): Promise<AssetLocationAndInfo | undefined> => {
        const maybeCachedInfo = mossStore.mossCache.assetInfo.value(wal);
        if (maybeCachedInfo) {
          // why: even if cached, inject the dev port when in applet-dev mode
          // so host-renderer consumers (group-dashboard wal-embed tiles) get
          // a working http://localhost iframe src instead of `applet://...`
          // which the main process can't serve for dev-mode applets.
          if (mossStore.isAppletDev && !maybeCachedInfo.appletDevPort) {
            try {
              const port = await getAppletDevPort(appIdFromAppletHash(maybeCachedInfo.appletHash));
              if (port) maybeCachedInfo.appletDevPort = port;
            } catch {
              // ignore — fall back to non-dev URL
            }
          }
          return maybeCachedInfo;
        }

        const dnaHash = wal.hrl[0];

        try {
          const location = await toPromise(mossStore.hrlLocations.get(dnaHash)!.get(wal.hrl[1])!);
          if (!location) return undefined;
          const assetInfo = await toPromise(mossStore.assetInfo.get(stringifyWal(wal)));

          if (!assetInfo) return undefined;

          const assetAndAppletInfo: AssetLocationAndInfo = {
            appletHash: location.dnaLocation.appletHash,
            assetInfo,
          };

          // Same dev-port injection on the fresh-fetch path.
          if (mossStore.isAppletDev) {
            try {
              const port = await getAppletDevPort(
                appIdFromAppletHash(assetAndAppletInfo.appletHash),
              );
              if (port) assetAndAppletInfo.appletDevPort = port;
            } catch {
              // ignore
            }
          }

          mossStore.mossCache.assetInfo.set(assetAndAppletInfo, wal);

          return assetAndAppletInfo;
        } catch (e) {
          console.warn(
            `Failed to get assetInfo for hrl ${wal.hrl.map((hash) =>
              encodeHashToBase64(hash),
            )} with context ${wal.context}: ${e}`,
          );
          return undefined;
        }
      },
      /**
       * Non-WeaveServices extension used by `<wal-embed>` to disambiguate between
       * "asset lookup failed because the owning Tool isn't installed locally" and
       * "asset lookup failed because the entry hasn't gossiped in yet". The embed
       * needs this to suppress the Activate-this-Tool prompt right after the user
       * activates a Tool: the applet is now installed but DHT sync may not have
       * caught up, so the embed should fall back to the generic "Asset not found"
       * message instead of looping the user back to the Activate flow.
       */
      isAppletInstalled: async (appletHashB64: string): Promise<boolean> => {
        try {
          const appletHash = decodeHashFromBase64(appletHashB64);
          return await toPromise(mossStore.isInstalled.get(appletHash)!);
        } catch (e) {
          console.warn('[isAppletInstalled] lookup failed:', e);
          return false;
        }
      },
      userSelectAsset: () => {
        throw new Error('userSelectWal is not supported in headless WeaveServices.');
      },
      userSelectAssetRelationTag: () => {
        throw new Error('userSelectAssetRelationTag is not supported in headless WeaveServices.');
      },
      assetToPocket: async (wal: WAL) => {
        mossStore.walToPocket(wal);
      },
      dragAsset: async (wal: WAL) => {
        mossStore.dragWal(wal);
      },
      addTagsToAsset: (_wal: WAL, _tags: string[]) => {
        throw new Error('addTagsToAsset is not supported in headless WeaveServices.');
      },
      removeTagsFromAsset: (_wal: WAL, _tags: string[]) => {
        throw new Error('removeTagsFromAsset is not supported in headless WeaveServices.');
      },
      addAssetRelation: (_srcWal: WAL, _dstWal: WAL, _tags?: string[]) => {
        throw new Error('removeTagsFromAsset is not supported in headless WeaveServices.');
      },
      removeAssetRelation: (_relationHash: EntryHash) => {
        throw new Error('removeAssetRelation is not supported in headless WeaveServices.');
      },
      addTagsToAssetRelation: (_relationHash: EntryHash, _tags: string[]) => {
        throw new Error('addTagsToAssetRelation is not supported in headless WeaveServices.');
      },
      removeTagsFromAssetRelation: (_relationHash: EntryHash, _tags: string[]) => {
        throw new Error('removeTagsFromAssetRelation is not supported in headless WeaveServices.');
      },
      getAllAssetRelationTags: (_) => {
        throw new Error('getAllAssetRelationTags is not supported in headless WeaveServices.');
      },
      assetStore: (_wal: WAL) => {
        throw new Error('assetStore is not supported in headless WeaveServices.');
      },
    } as any,
    async requestClose() {
      throw new Error('Close request is not supported in the headless WeaveClient.');
    },
    async toolInstaller(
      appletHash: AppletHash,
      groupHash?: DnaHash,
    ): Promise<AgentPubKey | undefined> {
      if (!groupHash) {
        console.warn('tool installer: missing groupHash argument');
        return undefined;
      }
      const groupStore = await mossStore.groupStore(groupHash);
      if (!groupStore) {
        console.warn(
          'tool installer: Failed to find groupStore for ' + encodeHashToBase64(groupHash),
        );
        return undefined;
      }
      const appletRecord = await groupStore.groupClient.getPublicApplet(appletHash);
      if (!appletRecord) {
        console.warn(
          'tool installer: Failed to find appletRecord for ' + encodeHashToBase64(appletHash),
        );
        return undefined;
      }
      return appletRecord.action.header.author;
    },
    async groupProfile(groupHash: DnaHash): Promise<GroupProfile | undefined> {
      const groupStore = await mossStore.groupStore(groupHash);
      if (groupStore) {
        const groupProfile = await toPromise(groupStore.groupProfile);
        return groupProfile;
      }
      return undefined;
    },
    async appletInfo(appletHash: AppletHash) {
      // TODO not caching is more efficient here
      // const maybeCachedInfo = mossStore.mossCache.appletInfo.value(appletHash);
      // if (maybeCachedInfo) return maybeCachedInfo;

      let appletStore: AppletStore | undefined;
      try {
        appletStore = await toPromise(mossStore.appletStores.get(appletHash)!);
      } catch (e) {
        console.warn(
          'No appletInfo found for applet with id ',
          encodeHashToBase64(appletHash),
          ': ',
          e,
        );
      }
      if (!appletStore) return undefined;
      const groupsForApplet = await toPromise(mossStore.groupsForApplet.get(appletHash)!);
      const icon = await toPromise(mossStore.appletLogo.get(appletHash)!);

      return {
        appletBundleId: toolCompatibilityIdFromDistInfoString(appletStore.applet.distribution_info),
        appletName: appletStore.applet.custom_name,
        appletIcon: icon!,
        groupsHashes: Array.from(groupsForApplet.keys()),
      };
    },
    async notifyFrame(_notifications: Array<FrameNotification>) {
      throw new Error('notify is not implemented on headless WeaveServices.');
    },
    openAppletMain: async () => {},
    openCrossGroupMain: async () => {},
    openAsset: async () => {},
    async userSelectScreen() {
      throw new Error('userSelectScreen is not supported in headless WeaveServices.');
    },
    async myAccountabilitiesPerGroup() {
      throw new Error('myAccountabilitiesPerGroup is not supported in headless WeaveServices.');
    },
    async appletParticipants() {
      throw new Error('appletParticipants is not supported in headless WeaveServices.');
    },
    sendRemoteSignal(_) {
      throw new Error('sendRemoteSignal is not supported in headless WeaveServices.');
    },
    createCloneCell(_) {
      throw new Error('createCloneCell is not supported in headless WeaveServices.');
    },
    enableCloneCell(_) {
      throw new Error('enableCloneCell is not supported in headless WeaveServices.');
    },
    disableCloneCell(_) {
      throw new Error('disableCloneCell is not supported in headless WeaveServices.');
    },
    semTrees: {
      registerDefinitions: () => {
        throw new Error('semTrees is not supported in headless WeaveServices.');
      },
      publishTree: () => {
        throw new Error('semTrees is not supported in headless WeaveServices.');
      },
      subscribeByPattern: () => {
        throw new Error('semTrees is not supported in headless WeaveServices.');
      },
      unsubscribe: () => {
        throw new Error('semTrees is not supported in headless WeaveServices.');
      },
      onSemTreeData: () => {
        throw new Error('semTrees is not supported in headless WeaveServices.');
      },
    },
  };
}

export async function handleAppletIframeMessage(
  mossStore: MossStore,
  openViews: AppOpenViews,
  source: IframeKind,
  message: AppletToParentRequest,
  eventSource: MessageEventSource | null | 'wal-window',
  /**
   * webContents id of the BrowserWindow that originated the request
   * when it arrived via the WAL-window relay. Undefined for messages
   * coming directly from a main-window iframe. Used to attach native
   * dialogs to the correct window.
   */
  senderWebContentsId?: number,
) {
  assertValidRequest(message);

  const weaveServices = buildHeadlessWeaveClient(mossStore);

  switch (message.type) {
    case 'get-iframe-config':
      if (source.type === 'cross-group') {
        const applets = await toPromise(mossStore.appletsForToolId.get(source.toolCompatibilityId));
        const config: IframeConfig = {
          type: 'cross-group',
          appPort: mossStore.conductorInfo.app_port,
          mainUiOrigin: window.location.origin,
          weaveProtocolVersion: mossStore.conductorInfo.weave_protocol_version,
          mossVersion: mossStore.conductorInfo.moss_version,
          locale: getLocale(),
          applets,
          zomeCallLogging: window.__ZOME_CALL_LOGGING_ENABLED__,
          audioCaptureAvailable: mossStore.persistedStore.audioSourcesEnabled.value(),
        };
        mossStore.iframeStore.registerCrossGroupIframe(source.toolCompatibilityId, {
          id: message.id,
          subType: message.subType,
          source: eventSource,
        });
        return config;
      } else {
        const appletHash = source.appletHash;
        const isInstalled = await toPromise(mossStore.isInstalled.get(appletHash)!);
        const appletStore = await toPromise(mossStore.appletStores.get(appletHash)!);
        if (!isInstalled) {
          const iframeConfig: IframeConfig = {
            type: 'not-installed',
            appletName: appletStore.applet.custom_name,
          };
          return iframeConfig;
        }

        const groupsStores = await toPromise(mossStore.groupsForApplet.get(appletHash)!);

        const groupProfiles = await Promise.all(
          Array.from(groupsStores.values()).map((store) => toPromise(store!.groupProfile)),
        );

        const filteredGroupProfiles = groupProfiles.filter(
          (profile) => !!profile,
        ) as GroupProfile[];

        // TODO: change this when personas and profiles is integrated
        const groupStore = Array.from(groupsStores.values())[0];
        const config: IframeConfig = {
          type: 'applet',
          appletHash,
          mainUiOrigin: window.location.origin,
          authenticationToken: appletStore.authenticationToken,
          appPort: mossStore.conductorInfo.app_port,
          weaveProtocolVersion: mossStore.conductorInfo.weave_protocol_version,
          mossVersion: mossStore.conductorInfo.moss_version,
          locale: getLocale(),
          profilesLocation: {
            authenticationToken: groupStore!.groupClient.authenticationToken,
            profilesRoleName: 'group',
          },
          groupProfiles: filteredGroupProfiles,
          groupHash: source.groupHash, // Use the groupHash from the iframe source if any
          zomeCallLogging: window.__ZOME_CALL_LOGGING_ENABLED__,
          audioCaptureAvailable: mossStore.persistedStore.audioSourcesEnabled.value(),
        };

        mossStore.iframeStore.registerAppletIframe(encodeHashToBase64(source.appletHash), {
          id: message.id,
          subType: message.subType,
          source: eventSource,
        });

        return config;
      }
    case 'unregister-iframe':
      if (source.type === 'cross-group') {
        mossStore.iframeStore.unregisterCrossGroupIframe(source.toolCompatibilityId, message.id);
        releaseGrantsFor(message.id);
        break;
      } else {
        mossStore.iframeStore.unregisterAppletIframe(
          encodeHashToBase64(source.appletHash),
          message.id,
        );
        releaseGrantsFor(message.id);
        void getAsrRendererBridge().closeSessionsForIframe(message.id);
        break;
      }
    // ── Local ASR (whisper.cpp via Moss main) ────────────────────
    // Open / push / close are forwarded directly to the main IPC
    // handlers in src/main/asr/ipcHandlers.ts. The renderer-side
    // bridge tracks sessionId → appletId so that the 'asr-event' IPC
    // pushed back from main can be routed to the applet that opened
    // the session, and so push/close can be refused for sessions the
    // calling applet does not own.
    case 'asr-capabilities': {
      const caps = await window.electronAPI.asrCapabilities();
      // Fold the renderer-side global enable switch into `available`,
      // so a tool that calls `capabilities()` gets one authoritative
      // answer for "can I call openSession right now?". Other fields
      // (model, languages, latencyTier) still reflect what IS configured,
      // useful for UX that wants to tell the user "enable Transcription in
      // Moss settings to use transcription."
      if (!mossStore.persistedStore.localAiEnabled.value()) {
        return { asr: { ...caps.asr, available: false } };
      }
      return caps;
    }
    case 'asr-warm-up': {
      // Warming loads the model on the tool's behalf. Consent is never asked
      // here, only read: a tool earns the right to warm up by having opened a
      // session the user approved, so an idle tool cannot keep the model
      // resident on a machine whose user never agreed to transcription.
      if (source.type !== 'applet') {
        throw new Error('Local ASR is only available from applet iframes');
      }
      const refusal = warmUpRefusal({
        transcriptionEnabled: mossStore.persistedStore.localAiEnabled.value(),
        consent: mossStore.persistedStore.appletAsrConsent.value(
          encodeHashToBase64(source.appletHash),
        ),
      });
      if (refusal) throw new Error(refusal);
      await window.electronAPI.asrWarmUp();
      return undefined;
    }
    case 'asr-status': {
      if (!mossStore.persistedStore.localAiEnabled.value()) {
        return { status: 'idle' };
      }
      return { status: await window.electronAPI.asrStatus() };
    }
    case 'asr-open-session': {
      // Gate order: global Transcription switch first, then per-tool consent.
      // Capability checks (`capabilities()`) are intentionally not gated —
      // advertising what Moss can do is not the same as giving a tool
      // permission to actually use it.
      if (!mossStore.persistedStore.localAiEnabled.value()) {
        throw new Error('Transcription is disabled in Moss settings');
      }
      if (source.type !== 'applet') {
        throw new Error('Local ASR is only available from applet iframes');
      }
      const appletId = encodeHashToBase64(source.appletHash);
      let decision = mossStore.persistedStore.appletAsrConsent.value(appletId);
      if (decision === undefined) {
        const appletName = await resolveAppletName(mossStore, source.appletHash);
        // Native dialog — the main process attaches it to the
        // BrowserWindow that initiated the request (a WAL window if
        // the call came from one). That way it isn't hidden behind
        // whatever the user is actually looking at.
        decision = await window.electronAPI.asrRequestConsent({
          appletName,
          senderWebContentsId,
        });
        mossStore.persistedStore.appletAsrConsent.set(decision, appletId);
      }
      if (decision === 'denied') {
        throw new Error('Local ASR access denied by user');
      }
      const result = await window.electronAPI.asrOpenSession(message.opts ?? {});
      // Register the session with its applet, for event routing and
      // ownership checks, and with the view that opened it, so the
      // session is released when that iframe or WAL window goes away
      // even if the tool never calls close().
      const origin: SessionOrigin =
        eventSource === 'wal-window'
          ? { walWebContentsId: senderWebContentsId }
          : { iframeId: mossStore.iframeStore.findIframeIdBySource(eventSource) };
      getAsrRendererBridge().registerSession(result.sessionId, appletId, origin);
      return result;
    }
    case 'asr-push-audio': {
      assertAsrSessionOwner(source, message.sessionId);
      await window.electronAPI.asrPushAudio({
        sessionId: message.sessionId,
        pcm: message.pcm,
        endOfUtterance: message.endOfUtterance,
      });
      return undefined;
    }
    case 'asr-close-session': {
      assertAsrSessionOwner(source, message.sessionId);
      await window.electronAPI.asrCloseSession({ sessionId: message.sessionId });
      getAsrRendererBridge().unregisterSession(message.sessionId);
      return undefined;
    }
    case 'get-record-info': {
      const location = await toPromise(
        mossStore.hrlLocations.get(message.hrl[0])!.get(message.hrl[1])!,
      );
      if (!location || !location.entryDefLocation) throw new Error('Record not found');

      const recordInfo: RecordInfo = {
        roleName: location.dnaLocation.roleName,
        integrityZomeName: location.entryDefLocation.integrity_zome,
        entryType: location.entryDefLocation.entry_def,
      };
      return recordInfo;
    }
    case 'open-view':
      switch (message.request.type) {
        case 'applet-main':
          return openViews.openAppletMain(message.request.appletHash, message.request.wal);
        case 'cross-group-main':
          return openViews.openCrossGroupMain(message.request.appletBundleId);
        case 'asset':
          if (message.request.mode === 'window') {
            return openWalInWindow(message.request.wal, mossStore);
          }

          return openViews.openAsset(message.request.wal, message.request.mode);
      }
    case 'user-select-screen':
      return selectScreenOrWindow();
    case 'user-select-screen-area':
      return selectScreenArea();
    case 'request-audio-sources': {
      const iframeKey = mossStore.iframeStore.findIframeIdBySource(eventSource);
      let toolName: string;
      if (source.type === 'applet') {
        const appletStore = await toPromise(mossStore.appletStores.get(source.appletHash)!);
        toolName = appletStore?.applet.custom_name ?? encodeHashToBase64(source.appletHash);
      } else {
        toolName = source.toolCompatibilityId;
      }
      const outcome = await audioSourceGrantsClient.request({ iframeKey, toolName });
      return audioSourceReply(outcome);
    }
    case 'toggle-pocket':
      return openViews.toggleClipboard();
    case 'notify-frame': {
      if (!message.notifications) {
        throw new Error(
          `Got notification message without notifications attribute: ${JSON.stringify(message)}`,
        );
      }
      // We are currently storing notifications by appletId. In case of notifications received
      // from a cross-group view the appletId is not defined. Supporting notifications from
      // cross-group view would add an additional layer of complexity of distinguishing between
      // notifications at Tool class level or notifications for a specific applet instance
      // that would also need to be represented in the Weave API with correspondingly
      // different WeaveAPI endpoints for applet instance view vs. cross-group views
      if (source.type === 'cross-group') {
        throw new Error(
          'Received notification from cross-group view. This is currently not supported.',
        );
      }
      const appletHash = source.appletHash;
      const appletId = encodeHashToBase64(appletHash);
      const appletStore = await toPromise(mossStore.appletStores.get(appletHash)!);

      const mainWindowFocused = await window.electronAPI.isMainWindowFocused();

      // If the applet that the notification is coming from is already open, and the Moss main window
      // itself is also open, don't do anything
      const dashboardMode = get(mossStore.dashboardState());

      const ignoreNotification =
        dashboardMode.viewType === 'group' &&
        dashboardMode.appletHash &&
        encodeHashToBase64(dashboardMode.appletHash) === encodeHashToBase64(appletHash) &&
        mainWindowFocused;

      // Validate notifications to ensure not to corrupt localStorage
      const notifications: Array<FrameNotification> = message.notifications;
      validateNotifications(notifications);

      // Use the unified notification handler
      await mossStore.handleNotification({ type: 'applet', appletId, appletHash }, notifications, {
        persist: true,
        showInFeed: true,
        updateUnreadCount: !ignoreNotification,
        sendOSNotification: !mainWindowFocused,
        playSound: !ignoreNotification,
        sourceName: appletStore?.applet.custom_name,
      });
      return;
    }
    case 'get-applet-info': {
      const result = await weaveServices.appletInfo(message.appletHash);
      if (!result) {
        let callerDesc: string;
        if (source.type === 'applet') {
          let callerName = encodeHashToBase64(source.appletHash);
          try {
            const callerStore = await toPromise(mossStore.appletStores.get(source.appletHash)!);
            callerName = `"${callerStore.applet.custom_name}" (${callerName})`;
          } catch (_) {
            /* use hash only */
          }
          callerDesc = callerName;
        } else {
          let toolName = source.toolCompatibilityId;
          try {
            const assetInfos = await window.electronAPI.getAllAppAssetsInfos();
            for (const [, [info]] of Object.entries(assetInfos)) {
              if (
                info.distributionInfo.type === 'web2-tool-list' &&
                info.distributionInfo.info.toolCompatibilityId === source.toolCompatibilityId
              ) {
                toolName = `"${info.distributionInfo.info.toolName}" (${source.toolCompatibilityId})`;
                break;
              }
            }
          } catch (_) {
            /* use id only */
          }
          callerDesc = `cross-group view ${toolName}`;
        }
        console.warn(
          `get-applet-info: no info for ${encodeHashToBase64(message.appletHash)}, requested by ${callerDesc}`,
        );
      }
      return result;
    }
    case 'get-bootstrap-urls': {
      return weaveServices.bootstrapUrls(message.groupHash);
    }
    case 'get-tool-installer': {
      if (source.type === 'cross-group') {
        throw new Error('Tool installer not defined for cross-group views.');
      }
      console.debug('get-tool-installer: ', message, source);
      const groupHash = message.groupHash ? message.groupHash : source.groupHash;
      if (!groupHash) throw new Error('No groupHash provided for get-tool-installer.');
      const groupStores = await toPromise(mossStore.groupsForApplet.get(message.appletHash)!);
      if (groupStores.size === 0)
        throw new Error('No group store found for applet (get-tool-installer).');
      const groupStore = groupStores.get(groupHash);
      if (!groupStore)
        throw new Error('Requested group store not found for applet (get-tool-installer).');
      const appletRecord = await groupStore.groupClient.getPublicApplet(message.appletHash);
      if (!appletRecord) {
        console.warn(
          'get-tool-installer: Failed to find appletRecord for ' +
            encodeHashToBase64(message.appletHash),
        );
        return undefined;
      }
      return appletRecord.action.header.author;
    }
    case 'get-group-profile':
      return weaveServices.groupProfile(message.groupHash);
    case 'get-global-asset-info':
      let assetInfo = await weaveServices.assets.assetInfo(message.wal);
      if (assetInfo && mossStore.isAppletDev) {
        const appletDevPort = await getAppletDevPort(appIdFromAppletHash(assetInfo.appletHash));
        if (appletDevPort) {
          assetInfo.appletDevPort = appletDevPort;
        }
      }
      return assetInfo;
    case 'my-accountabilities-per-group': {
      if (source.type === 'cross-group') {
        throw new Error('Group Accountabilities not defined for cross-group views.');
      }
      const appletHash = source.appletHash;
      const groupStores = await toPromise(mossStore.groupsForApplet.get(appletHash)!);
      if (groupStores.size === 0) throw new Error('No group store found for applet.');
      const accountabilitiesPerGroup: [DnaHash, MossAccountability[]][] = [];
      await Promise.all(
        Array.from(groupStores.values()).map(async (store) => {
          const accs = await toPromise(store!.myAccountabilities);
          const mossAccountabilities = accs.map((acc: Accountability) => {
            // Convert 'Accountability' (Zome-defined) to 'MossAccountability' (UI-defined)
            switch (acc.type) {
              case 'Member':
                return { role: MossRole.Member, startDate: 0 };
              case 'Progenitor':
                return { role: MossRole.Progenitor, startDate: 0 };
              case 'Steward':
                return { role: MossRole.Steward, startDate: 0 };
            }
          });
          accountabilitiesPerGroup.push([store!.groupDnaHash, mossAccountabilities]);
        }),
      );
      return accountabilitiesPerGroup;
      // if (accountabilitiesPerGroup.length === 0) {
      //   return { type: 'Member' };
      // }
      //
      // if (accountabilitiesPerGroup.length > 1)
      //   return {
      //     type: 'Ambiguous',
      //   };
      //
      // switch (accountabilitiesPerGroup[0].type) {
      //   case 'Member':
      //     return {
      //       type: 'Member',
      //     };
      //   case 'Progenitor':
      //     return {
      //       type: 'Steward',
      //     };
      //   case 'Steward': {
      //     const expiry = accountabilitiesPerGroup[0].content.permission.expiry;
      //     return {
      //       type: 'Steward',
      //       expiry: expiry ? expiry / 1000 : undefined,
      //     };
      //   }
      //}
    }
    case 'applet-participants': {
      if (source.type === 'cross-group') {
        throw new Error('Applet participants are not defined for cross-group view.');
      }
      const appletHash = source.appletHash;
      const groupStores = await toPromise(mossStore.groupsForApplet.get(appletHash)!);
      if (groupStores.size === 0) throw new Error('No group store found for applet.');

      // TODO: Think through in case multiple groups are supposed to be possible again
      // for the same applet.
      const groupStore = Array.from(groupStores.values())[0];
      const appletAgents = await groupStore!.groupClient.getJoinedAppletAgents(appletHash);
      return appletAgents.map((appletAgent) => appletAgent.applet_pubkey);
    }
    case 'sign-zome-call': {
      // Scope signing to the requesting iframe's real identity (derived from its
      // origin, above). An applet may sign for its own cells; a cross-group view
      // may sign for any applet of the tool it aggregates. The host refuses
      // anything else, so the group app token an applet holds cannot be used to
      // drive the group/custom_views/foyer/assets zomes.
      const callerAppletIds =
        source.type === 'applet'
          ? [encodeHashToBase64(source.appletHash)]
          : Object.keys(
              await toPromise(mossStore.appletsForToolId.get(source.toolCompatibilityId)),
            );
      return signZomeCallApplet(message.request, callerAppletIds);
    }
    case 'log-zome-call':
      mossStore.logZomeCall({
        info: {
          fnName: message.info.fnName,
          durationMs: message.info.durationMs,
          installedAppId: message.info.installedAppId,
        },
        subType: source.subType,
      });
      break;
    case 'creatable-result':
      if (!message.dialogId) throw new Error("Message is missing the 'dialogId' property.");
      if (!message.result) throw new Error("Message is missing the 'result' property.");
      mossStore.setCreatableDialogResult(message.dialogId, message.result);
      break;
    case 'update-creatable-types':
      if (source.type === 'cross-group') {
        throw new Error('update-creatable-types may not be called from cross-group iframes.');
      }
      // TODO validate message content
      mossStore.updateCreatableTypes(encodeHashToBase64(source.appletHash), message.value);
      break;
    case 'get-applet-iframe-script':
      return getAppletIframeScript();
    case 'request-close':
      // Only supported in external windows
      return;
    case 'send-remote-signal': {
      if (source.type === 'cross-group') {
        throw new Error(
          'Sending remote signals via WeaveClient from cross-group view is currently not supported.',
        );
      }
      const appletHash = source.appletHash;
      const groupStores = await toPromise(mossStore.groupsForApplet.get(appletHash)!);
      const remoteSignalPayload: GroupRemoteSignal = {
        type: 'applet-signal',
        appletId: encodeHashToBase64(appletHash),
        payload: message.payload,
      };
      // For every group store, get current online peers and send a remote signal to them;
      await Promise.all(
        Array.from(groupStores.values()).map(async (store) => {
          const peerStatuses = get(store!.peerStatuses());
          if (peerStatuses) {
            let peersToSendSignal = Object.entries(peerStatuses)
              .filter(
                ([pubkeyB64, status]) =>
                  status.status !== 'offline' &&
                  pubkeyB64 !== encodeHashToBase64(store!.groupClient.myPubKey),
              )
              .map(([pubkeyB64, _]) => decodeHashFromBase64(pubkeyB64));

            if (message.toAgents) {
              const toAgents = message.toAgents.map((a) => encodeHashToBase64(a));
              peersToSendSignal = peersToSendSignal.filter((agent) =>
                toAgents.includes(encodeHashToBase64(agent)),
              );
            }

            await store!.groupClient.remoteSignalArbitrary(remoteSignalPayload, peersToSendSignal);
          }
        }),
      );
      break;
    }
    case 'create-clone-cell': {
      if (source.type === 'cross-group') {
        throw new Error(
          'Creating a clone cell from within cross-group view is currently not supported.',
        );
      }
      const appletHash = source.appletHash;
      const groupStores = await toPromise(mossStore.groupsForApplet.get(appletHash)!);
      if (groupStores.size === 0) throw new Error('No group store found.');
      // Install the clone in the group
      const [appletClient, _] = await mossStore.getAppClient(appIdFromAppletHash(appletHash));
      const clonedCell = await withSigningScopeRefresh(
        () => appletClient.createCloneCell(message.req),
        () => window.electronAPI.refreshAppletSigningScope(),
      );
      // Register the clone in the group dna(s) if it's supposed to be public
      if (message.publicToGroupMembers) {
        await Promise.all(
          Array.from(groupStores.values()).map(async (groupStore) => {
            await groupStore!.groupClient.joinClonedCell({
              applet_hash: appletHash,
              dna_hash: clonedCell.cell_id[0],
              role_name: message.req.role_name,
              network_seed: message.req.modifiers.network_seed,
              properties: message.req.modifiers.properties,
            });
          }),
        );
      }
      return clonedCell;
    }
    case 'enable-clone-cell': {
      if (source.type === 'cross-group') {
        throw new Error(
          'Enabling a clone cell from within cross-group view is currently not supported.',
        );
      }
      const appletHash = source.appletHash;
      const [appletClient, _] = await mossStore.getAppClient(appIdFromAppletHash(appletHash));
      const clonedCell = await withSigningScopeRefresh(
        () => appletClient.enableCloneCell(message.req),
        () => window.electronAPI.refreshAppletSigningScope(),
      );
      return clonedCell;
    }
    case 'disable-clone-cell': {
      if (source.type === 'cross-group') {
        throw new Error(
          'Disabling a clone cell from within cross-group view is currently not supported.',
        );
      }
      const appletHash = source.appletHash;
      const [appletClient, _] = await mossStore.getAppClient(appIdFromAppletHash(appletHash));
      return withSigningScopeRefresh(
        () => appletClient.disableCloneCell(message.req),
        () => window.electronAPI.refreshAppletSigningScope(),
      );
    }
    /**
     * Asset related messages
     */
    case 'asset-to-pocket':
      mossStore.walToPocket(message.wal);
      break;
    case 'drag-asset':
      mossStore.dragWal(message.wal);
      break;
    case 'user-select-asset':
      let groupDnaHash: DnaHash | undefined;
      if (message.from === 'create' && source.type === 'applet') {
        const groupStores = await toPromise(mossStore.groupsForApplet.get(source.appletHash)!);
        console.log('groupstores: ', groupStores);
        groupDnaHash = Array.from(groupStores.keys())[0];
        console.log('groupDnaHash: ', groupDnaHash);
      }
      return openViews.userSelectWal(message.from, groupDnaHash);
    case 'user-select-asset-relation-tag':
      return openViews.userSelectAssetRelationTag();
    case 'add-tags-to-asset': {
      if (source.type === 'cross-group') {
        throw new Error(
          'Adding tags to an asset from within cross-group view is currently not supported.',
        );
      }
      // We want to make sure that
      const hrl = message.wal.hrl;
      const hrlLocation = await toPromise(mossStore.hrlLocations.get(hrl[0])!.get(hrl[1])!);
      if (!hrlLocation) throw new Error('Failed to resolve WAL.');
      // Only allow adding to assets from the same applet
      if (
        encodeHashToBase64(hrlLocation.dnaLocation.appletHash) !==
        encodeHashToBase64(source.appletHash)
      )
        throw new Error('Cannot add tags to an asset that belongs to another Tool.');
      // Add tags to all group stores that the asset belongs to
      const groupStores = await toPromise(
        mossStore.groupsForApplet.get(hrlLocation.dnaLocation.appletHash)!,
      );
      if (groupStores.size === 0) {
        throw new Error('No associated group found for the provided WAL.');
      }
      return Promise.all(
        Array.from(groupStores.values()).map((groupStore) =>
          groupStore!.assetsClient.addTagsToAsset(message.wal, message.tags),
        ),
      );
    }
    case 'remove-tags-from-asset': {
      if (source.type === 'cross-group') {
        throw new Error(
          'Removing tags to an asset from within cross-group view is currently not supported.',
        );
      }
      const hrl = message.wal.hrl;
      const hrlLocation = await toPromise(mossStore.hrlLocations.get(hrl[0])!.get(hrl[1])!);
      if (!hrlLocation) throw new Error('Failed to resolve WAL.');
      // Only allow removing to assets from the same applet
      if (
        encodeHashToBase64(hrlLocation.dnaLocation.appletHash) !==
        encodeHashToBase64(source.appletHash)
      )
        throw new Error('Cannot remove tags from an asset that belongs to another Tool.');
      // Add tags to all group stores that the asset belongs to
      const groupStores = await toPromise(
        mossStore.groupsForApplet.get(hrlLocation.dnaLocation.appletHash)!,
      );
      if (groupStores.size === 0) {
        throw new Error('No associated group found for the provided WAL.');
      }
      return Promise.all(
        Array.from(groupStores.values()).map((groupStore) =>
          groupStore!.assetsClient.removeTagsFromAsset(message.wal, message.tags),
        ),
      );
    }
    case 'add-asset-relation': {
      if (source.type === 'cross-group') {
        throw new Error(
          'Adding an asset relation from within cross-group view is currently not supported.',
        );
      }
      const hrl = message.srcWal.hrl;
      const hrlLocation = await toPromise(mossStore.hrlLocations.get(hrl[0])!.get(hrl[1])!);
      if (!hrlLocation) throw new Error('Failed to resolve WAL.');
      // Only allow removing to assets from the same applet
      if (
        encodeHashToBase64(hrlLocation.dnaLocation.appletHash) !==
        encodeHashToBase64(source.appletHash)
      )
        throw new Error('Cannot relation to an asset that belongs to another Tool.');
      // Add tags to all group stores that the asset belongs to
      const groupStores = await toPromise(
        mossStore.groupsForApplet.get(hrlLocation.dnaLocation.appletHash)!,
      );
      if (groupStores.size === 0) {
        throw new Error('No associated group found for the provided WAL.');
      }
      return Promise.all(
        Array.from(groupStores.values()).map((groupStore) =>
          groupStore!.assetsClient.addAssetRelation(message.srcWal, message.dstWal),
        ),
      );
    }
    case 'remove-asset-relation': {
      if (source.type === 'cross-group') {
        throw new Error(
          'Removing an asset relation from within cross-group view is currently not supported.',
        );
      }
      // Note: We assume here that the asset relation that gets removed lives inside the
      // Tool that requests the removal. If that's not the case it fails. And it probably
      // shouldn't be allowed to remove an asset relation belonging to another Tool anyway
      const groupStores = await toPromise(mossStore.groupsForApplet.get(source.appletHash)!);
      if (groupStores.size === 0) {
        throw new Error('No associated group found for the provided WAL.');
      }
      console.log('### removing asset relation');
      return Promise.all(
        Array.from(groupStores.values()).map((groupStore) =>
          groupStore!.assetsClient.removeAssetRelation(message.relationHash),
        ),
      );
    }
    case 'add-tags-to-asset-relation': {
      if (source.type === 'cross-group') {
        throw new Error(
          'Adding tags to an asset relation from within cross-group view is currently not supported.',
        );
      }
      console.log('@appletHost: GOT add-tags-to-asset-relation message. ');

      const groupStores = await toPromise(mossStore.groupsForApplet.get(source.appletHash)!);
      if (groupStores.size === 0) {
        throw new Error('No associated group found for the provided WAL.');
      }
      return Promise.all(
        Array.from(groupStores.values()).map((groupStore) =>
          groupStore!.assetsClient.addTagsToAssetRelation(message.relationHash, message.tags),
        ),
      );
    }
    case 'remove-tags-from-asset-relation': {
      if (source.type === 'cross-group') {
        throw new Error(
          'Removing tags from an asset relation from within cross-group view is currently not supported.',
        );
      }
      console.log('@appletHost: GOT remove-tags-from-asset-relation message. ');
      const groupStores = await toPromise(mossStore.groupsForApplet.get(source.appletHash)!);
      if (groupStores.size === 0) {
        throw new Error('No associated group found for the provided WAL.');
      }
      return Promise.all(
        Array.from(groupStores.values()).map((groupStore) => {
          console.log('@appletHost: REMOVING TAGS FROM ASSET RELATION: ', message.tags);
          groupStore!.assetsClient.removeTagsFromAssetRelation(message.relationHash, message.tags);
        }),
      );
    }
    case 'get-all-asset-relation-tags': {
      if (source.type === 'cross-group') {
        throw new Error(
          'Getting asset relation tags from within cross-group view is currently not supported.',
        );
      }
      // Get all tags across all groups
      let groupStores: GroupStore[];
      if (message.crossGroup) {
        const groupStoresMap = await toPromise(mossStore.groupStores);
        groupStores = Array.from(groupStoresMap.values());
      } else {
        const groupStoresMap = await toPromise(mossStore.groupsForApplet.get(source.appletHash)!);
        groupStores = Array.from(groupStoresMap.values()).filter(
          (store): store is GroupStore => store !== undefined,
        );
        if (groupStores.length === 0) {
          throw new Error('No associated group found for the provided WAL.');
        }
      }
      const tags: string[] = [];
      await Promise.all(
        Array.from(groupStores.values()).map(async (store) => {
          const relationTags = await toPromise(store.allAssetRelationTags);
          tags.push(...relationTags);
        }),
      );
      return Array.from(new Set(tags.sort((a, b) => a.localeCompare(b))));
    }
    case 'subscribe-to-asset-store': {
      if (source.type === 'cross-group') {
        throw new Error(
          'Subscribing to an asset store from within cross-group view is currently not supported.',
        );
      }
      const hrl = message.wal.hrl;
      const hrlLocation = await toPromise(mossStore.hrlLocations.get(hrl[0])!.get(hrl[1])!);
      if (!hrlLocation) throw new Error('Failed to resolve WAL.');
      const groupStore = await getFirstGroupStoreForHrl(mossStore, hrlLocation);
      if (!groupStore) {
        throw new Error(
          'Failed to unsubscribe from Asset store: No associated group store found for the provided WAL.',
        );
      }
      groupStore.subscribeToAssetStore(message.wal, [encodeHashToBase64(source.appletHash)]);
      return;
    }
    case 'unsubscribe-from-asset-store': {
      if (source.type === 'cross-group') {
        throw new Error(
          'Unsubscribing from an asset store from within cross-group view is currently not supported.',
        );
      }
      const hrl = message.wal.hrl;
      const hrlLocation = await toPromise(mossStore.hrlLocations.get(hrl[0])!.get(hrl[1])!);
      if (!hrlLocation) throw new Error('Failed to resolve WAL.');
      const groupStore = await getFirstGroupStoreForHrl(mossStore, hrlLocation);
      if (!groupStore) {
        throw new Error(
          'Failed to unsubscribe from Asset store: No associated group store found for the provided WAL.',
        );
      }
      groupStore.unsubscribeFromAssetStore(message.wal, encodeHashToBase64(source.appletHash));
      return;
    }
    case 'semtree-register-definitions': {
      if (source.type === 'cross-group') {
        throw new Error('Semantic tree registration from cross-group view is not supported.');
      }
      mossStore.semTreeStore.registerDefinitions(message.defs);
      return;
    }
    case 'semtree-publish': {
      if (source.type === 'cross-group') {
        throw new Error('Semantic tree publishing from cross-group view is not supported.');
      }
      const appletId = encodeHashToBase64(source.appletHash);
      mossStore.semTreeStore.publish(appletId, message.tree, message.topic);
      return;
    }
    case 'semtree-subscribe': {
      if (source.type === 'cross-group') {
        throw new Error('Semantic tree subscription from cross-group view is not supported.');
      }
      const appletId = encodeHashToBase64(source.appletHash);
      return mossStore.semTreeStore.subscribe(appletId, message.patternStr, message.topic);
    }
    case 'semtree-unsubscribe': {
      mossStore.semTreeStore.unsubscribe(message.subscriptionId);
      return;
    }
    case 'ready':
      // The iframe reports readiness once its ParentToApplet handlers are
      // registered, so the host can avoid posting into a window that is unable
      // to answer yet.
      if (eventSource) {
        if (source.type === 'cross-group') {
          mossStore.iframeStore.markCrossGroupIframeReady(source.toolCompatibilityId, eventSource);
        } else {
          mossStore.iframeStore.markAppletIframeReady(
            encodeHashToBase64(source.appletHash),
            eventSource,
          );
        }
      }
      return;
    case 'search':
      // Declared in AppletToParentRequest but not sent by any current applet, so
      // the host has no handler for it. Kept as an explicit case so the
      // exhaustiveness guard holds; wire a real handler here if an applet starts
      // sending one.
      throw Error(`Got unsupported message type: '${message.type}'`);
    default:
      // Exhaustiveness guard: every AppletToParentRequest variant must have a
      // case above, so a new variant makes `message` non-`never` here and fails
      // the build.
      return assertNever(message);
  }
}

function assertNever(message: never): never {
  throw Error(`Got unsupported message type: '${(message as AppletToParentRequest).type}'`);
}

export class AppletHost {
  appletId: AppletId;

  constructor(
    public source: MessageEventSource,
    appletId: AppletId,
    public readiness: IframeReadiness,
  ) {
    this.appletId = appletId;
  }

  async getAppletAssetInfo(wal: WAL, recordInfo?: RecordInfo): Promise<AssetInfo | undefined> {
    return this.postMessage({
      type: 'get-applet-asset-info',
      wal,
      recordInfo,
    });
  }

  /**
   * Asks the Tool for at most `limit` search hits, each with at most `maxMatchesPerHit` matches. The answer comes from the Tool, so pass it
   * through `sanitizeSearchEntries` before use.
   */
  searchAssets(filter: string, limit: number, maxMatchesPerHit: number): Promise<unknown> {
    return this.postMessage<unknown>({
      type: 'search-assets',
      filter,
      limit,
      maxMatchesPerHit,
    });
  }

  /**
   * Tells whether the Tool implements exportData and importData. The answer is only final once
   * the Tool has connected its WeaveClient, because the iframe reports ready with default
   * services before that.
   */
  dataMigrationSupport(): Promise<DataMigrationSupport> {
    return requestDataMigrationSupport((message, timeoutMs) =>
      this.postMessage(message, timeoutMs),
    );
  }

  /**
   * Asks the Tool to export its data. Call `dataMigrationSupport()` first: a Tool without
   * exportData rejects with a plain error message, not a typed error.
   */
  exportData(): Promise<ToolDataExport> {
    return requestExportData((message, timeoutMs) => this.postMessage(message, timeoutMs));
  }

  /**
   * Hands exported data to the Tool for import. Call `dataMigrationSupport()` first: a Tool
   * without importData rejects with a plain error message, not a typed error.
   */
  importData(data: ToolDataExport): Promise<ToolDataImportResult> {
    return requestImportData((message, timeoutMs) => this.postMessage(message, timeoutMs), data);
  }

  peerStatusUpdate(payload: PeerStatusUpdate) {
    return this.postMessage({
      type: 'peer-status-update',
      payload,
    });
  }

  async postMessage<T>(message: ParentToAppletMessage, timeoutMs = 20000) {
    return new Promise<T>((resolve, reject) => {
      const { port1, port2 } = new MessageChannel();

      const timeout = setTimeout(() => {
        port1.close();
        reject(
          new Error(hostTimeoutMessage(message.type, this.appletId, timeoutMs, this.readiness)),
        );
      }, timeoutMs);

      this.source.postMessage(message, { targetOrigin: '*', transfer: [port2] });

      port1.onmessage = (m) => {
        clearTimeout(timeout);
        port1.close();
        if (m.data.type === 'success') {
          resolve(m.data.result);
        } else if (m.data.type === 'error') {
          reject(m.data.error);
        }
      };
    });
  }
}

async function getFirstGroupStoreForHrl(
  mossStore: MossStore,
  hrlLocation: HrlLocation,
): Promise<GroupStore | undefined> {
  const groupsForApplet = await toPromise(
    mossStore.groupsForApplet.get(hrlLocation.dnaLocation.appletHash)!,
  );
  if (groupsForApplet.size === 0) {
    return undefined;
  }
  return Array.from(groupsForApplet.values())[0];
}

/**
 * Only the applet that opened an ASR session may push audio to it or
 * close it; session ids are opaque strings that any iframe could guess
 * or observe, so ownership is checked here rather than trusted.
 */
function assertAsrSessionOwner(source: IframeKind, sessionId: string): void {
  const owner = getAsrRendererBridge().appletIdForSession(sessionId);
  if (
    source.type !== 'applet' ||
    owner === undefined ||
    owner !== encodeHashToBase64(source.appletHash)
  ) {
    throw new Error('ASR session not owned by this applet');
  }
}
