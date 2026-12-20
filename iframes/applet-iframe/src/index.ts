import { ProfilesClient } from '@holochain-open-dev/profiles';
import { parseHrl } from '@holochain-open-dev/utils';
import {
  AgentPubKey,
  AgentPubKeyB64,
  AppAuthenticationToken,
  AppClient,
  CallZomeRequest,
  CallZomeRequestSigned,
  CreateCloneCellRequest,
  DisableCloneCellRequest,
  EnableCloneCellRequest,
  EntryHash,
  EntryHashMap,
  HoloHashMap,
  decodeHashFromBase64,
  encodeHashToBase64,
  TransportStats,
  DnaHash,
} from '@holochain/client';
import { decode } from '@msgpack/msgpack';
import { toUint8Array } from 'js-base64';
import {
  applyUiHintsToDocument,
  mergeUiHints,
  readUiHints,
  subscribeUiHints,
  LOCALE_CHANGE_EVENT,
  UI_HINTS_CHANGE_EVENT,
  UiHints,
  UiHintsCallback,
  UiHintsChange,
  WeaveServices,
  IframeConfig,
  Hrl,
  WAL,
  FrameNotification,
  RenderView,
  RenderInfo,
  RenderLocation,
  AppletToParentMessage,
  ParentToAppletMessage,
  AppletHash,
  AppletServices,
  handleDataMigrationMessage,
  handleSearchAssetsMessage,
  OpenAssetMode,
  CreatableName,
  CreatableType,
  RecordInfo,
  NULL_HASH,
  PeerStatusUpdate,
  PeerStatus,
  ReadonlyPeerStatusStore,
  AppletToParentRequest,
  AppletId,
  AssetStoreContent,
  stringifyWal,
  IframeKind,
  createAudioSourceCapture,
  deliveryFromAudioSourceReply,
  CaptureAudioSourcesOptions,
  AudioSourceCapture,
  AudioSourceRequestReply,
  AsrIncomingEvent,
  AsrSession,
  AsrSessionOptions,
  AsrTransport,
  LocalModelCapabilities,
  LocalModelsApi,
  fetchAsrCapabilities,
  fetchAsrStatus,
  openAsrSession,
  warmUpAsr,
} from '@theweave/api';
import { AsyncStatus, readable } from '@holochain-open-dev/stores';
import { createAppWebsocket, instrumentZomeCallLogging, toOriginalCaseB64 } from '@theweave/utils';

type CallbackWithId = {
  id: number;
  callback: () => any;
};

declare global {
  interface Window {
    __WEAVE_API__: WeaveServices;
    __WEAVE_APPLET_SERVICES__: AppletServices;
    __WEAVE_RENDER_INFO__: RenderInfo;
    __WEAVE_IFRAME_KIND__: IframeKind;
    __WEAVE_PROTOCOL_VERSION__: string;
    __MOSS_VERSION__: string;
    __WEAVE_LOCALE__: string;
    __WEAVE_UI_HINTS__?: UiHints;
    __WEAVE_ON_BEFORE_UNLOAD_CALLBACKS__: Array<CallbackWithId> | undefined;
    __ZOME_CALL_LOGGING_ENABLED__: boolean;
  }

  interface WindowEventMap {
    'peer-status-update': CustomEvent<PeerStatusUpdate>;
    'network-stats-update': CustomEvent<TransportStats>;
    'asset-store-update': CustomEvent<{
      type: 'asset-store-update';
      walStringified: string;
      value: AsyncStatus<AssetStoreContent>;
    }>;
    'remote-signal-received': CustomEvent<Uint8Array>;
    'locale-change': CustomEvent<string>;
    'ui-hints-change': CustomEvent<UiHintsChange>;
    'asr-event': CustomEvent<AsrIncomingEvent>;
  }
}

/**
 * Cache of asset stores keyed by stringified WAL. Each entry's readable is
 * shared by all callers of weaveApi.assets.assetStore(wal) for that WAL; the
 * entry is evicted when the last subscriber detaches so a fresh one will be
 * created on the next call.
 */
const assetStoreCache = new Map<
  string,
  ReturnType<typeof readable<AsyncStatus<AssetStoreContent>>>
>();

/**
 * The `captureAudioSources` entry of `weaveApi`. Attached only once the
 * iframe config reports `audioCaptureAvailable`, which reads the host's Audio
 * Sources switch at iframe load. The host's capture backend is first touched
 * by the request itself, so a host that cannot capture answers that request
 * with a refusal the Tool can tell from a user cancel. Attached before
 * `applet-iframe-ready`, which is what `WeaveClient.connect` waits for.
 */
const captureAudioSources = async (
  opts?: CaptureAudioSourcesOptions,
): Promise<AudioSourceCapture | null> => {
  const { result, ports } = await postMessageWithPorts({ type: 'request-audio-sources' });
  const delivery = deliveryFromAudioSourceReply(result as AudioSourceRequestReply, ports);
  if (!delivery) return null;
  return createAudioSourceCapture(delivery, opts);
};

/** All weaveApi functions shoot an event to parent */
const weaveApi: WeaveServices = {
  bootstrapUrls: (groupHash?: DnaHash) =>
    postMessage({
      type: 'get-bootstrap-urls',
      groupHash,
    }),
  assets: {
    assetInfo: (wal: WAL) =>
      postMessage({
        type: 'get-global-asset-info',
        wal,
      }),
    assetToPocket: (wal: WAL) =>
      postMessage({
        type: 'asset-to-pocket',
        wal,
      }),
    dragAsset: (wal: WAL) =>
      postMessage({
        type: 'drag-asset',
        wal,
      }),
    userSelectAsset: (from?: 'search' | 'pocket' | 'create' | 'pocket-no-create') =>
      postMessage({
        type: 'user-select-asset',
        from,
      }),
    userSelectAssetRelationTag: () =>
      postMessage({
        type: 'user-select-asset-relation-tag',
      }),
    addTagsToAsset: (wal, tags) =>
      postMessage({
        type: 'add-tags-to-asset',
        wal,
        tags,
      }),
    removeTagsFromAsset: (wal, tags) =>
      postMessage({
        type: 'remove-tags-from-asset',
        wal,
        tags,
      }),
    addAssetRelation: (srcWal, dstWal, tags) =>
      postMessage({
        type: 'add-asset-relation',
        srcWal,
        dstWal,
        tags,
      }),
    removeAssetRelation: (relationHash) =>
      postMessage({
        type: 'remove-asset-relation',
        relationHash,
      }),
    addTagsToAssetRelation: (relationHash, tags) =>
      postMessage({
        type: 'add-tags-to-asset-relation',
        relationHash,
        tags,
      }),
    removeTagsFromAssetRelation: (relationHash, tags) =>
      postMessage({
        type: 'remove-tags-from-asset-relation',
        relationHash,
        tags,
      }),
    getAllAssetRelationTags: (crossGroup) =>
      postMessage({
        type: 'get-all-asset-relation-tags',
        crossGroup,
      }),
    assetStore: (wal) => {
      // Share one readable per WAL so repeated calls (e.g. from components that
      // recreate the store on each render) don't each open their own host
      // subscription. start/stop fire only on the 0↔1 subscriber transition,
      // so subscribe/unsubscribe to the host happen at most once per WAL until
      // every consumer has detached.
      const walKey = stringifyWal(wal);
      const cached = assetStoreCache.get(walKey);
      if (cached) return cached;

      const store = readable<AsyncStatus<AssetStoreContent>>({ status: 'pending' }, (set) => {
        const listener = (
          e: CustomEvent<{
            type: 'asset-store-update';
            walStringified: string;
            value: AsyncStatus<AssetStoreContent>;
          }>,
        ) => {
          if (walKey === e.detail.walStringified) {
            set(e.detail.value);
          }
        };
        window.addEventListener('asset-store-update', listener);
        setTimeout(async () => {
          await postMessage({
            type: 'subscribe-to-asset-store',
            wal,
          });
        });
        return () => {
          window.removeEventListener('asset-store-update', listener);
          assetStoreCache.delete(walKey);
          setTimeout(async () => {
            await postMessage({
              type: 'unsubscribe-from-asset-store',
              wal,
            });
          });
        };
      });
      assetStoreCache.set(walKey, store);
      return store;
    },
  },

  mossVersion: () => {
    return window.__MOSS_VERSION__;
  },

  getUiHints: () => readUiHints(window),

  onUiHintsChange: (callback: UiHintsCallback) => subscribeUiHints(window, callback),

  getLocale: () => readUiHints(window).locale,

  onLocaleChange: (callback: (locale: string) => any) => {
    const listener = (e: CustomEvent<string>) => callback(e.detail);
    window.addEventListener('locale-change', listener);
    return () => window.removeEventListener('locale-change', listener);
  },

  onPeerStatusUpdate: (callback: (payload: PeerStatusUpdate) => any) => {
    const listener = (e: CustomEvent<PeerStatusUpdate>) => callback(e.detail);
    window.addEventListener('peer-status-update', listener);
    return () => window.removeEventListener('peer-status-update', listener);
  },

  onNetworkStatsUpdate: (callback: (payload: TransportStats) => any) => {
    const listener = (e: CustomEvent<TransportStats>) => callback(e.detail);
    window.addEventListener('network-stats-update', listener);
    return () => window.removeEventListener('network-stats-update', listener);
  },

  onBeforeUnload: (callback: () => void) => {
    // registers a callback on the window object that will be called before
    // the iframe gets unloaded
    const existingCallbacks = window.__WEAVE_ON_BEFORE_UNLOAD_CALLBACKS__ || [];
    let newCallbackId = 0;
    const existingCallbackIds = existingCallbacks.map((callbackWithId) => callbackWithId.id);
    if (existingCallbackIds && existingCallbackIds.length > 0) {
      // every new callback gets a new id in increasing manner
      const highestId = existingCallbackIds.sort((a, b) => b - a)[0];
      newCallbackId = highestId + 1;
    }

    existingCallbacks.push({ id: newCallbackId, callback });

    window.__WEAVE_ON_BEFORE_UNLOAD_CALLBACKS__ = existingCallbacks;

    const unlisten = () => {
      const allCallbacks = window.__WEAVE_ON_BEFORE_UNLOAD_CALLBACKS__ || [];
      window.__WEAVE_ON_BEFORE_UNLOAD_CALLBACKS__ = allCallbacks.filter(
        (callbackWithId) => callbackWithId.id !== newCallbackId,
      );
    };

    // We return an unlistener function which removes the callback from the list of callbacks
    return unlisten;
  },

  openAppletMain: async (appletHash: EntryHash, wal?: WAL): Promise<void> =>
    postMessage({
      type: 'open-view',
      request: {
        type: 'applet-main',
        appletHash,
        wal,
      },
    }),

  openCrossGroupMain: (toolCompatibilityId: string): Promise<void> =>
    postMessage({
      type: 'open-view',
      request: {
        type: 'cross-group-main',
        appletBundleId: toolCompatibilityId,
      },
    }),

  openAsset: (wal: WAL, mode?: OpenAssetMode): Promise<void> =>
    postMessage({
      type: 'open-view',
      request: {
        type: 'asset',
        wal,
        mode,
      },
    }),

  toolInstaller: (appletHash, groupHash) =>
    postMessage({
      type: 'get-tool-installer',
      appletHash,
      groupHash,
    }),

  groupProfile: (groupHash) =>
    postMessage({
      type: 'get-group-profile',
      groupHash,
    }),

  appletInfo: (appletHash) =>
    postMessage({
      type: 'get-applet-info',
      appletHash,
    }),

  notifyFrame: (notifications: Array<FrameNotification>) =>
    postMessage({
      type: 'notify-frame',
      notifications,
    }),

  userSelectScreen: () =>
    postMessage({
      type: 'user-select-screen',
    }),

  userSelectScreenArea: () =>
    postMessage({
      type: 'user-select-screen-area',
    }),

  requestClose: () =>
    postMessage({
      type: 'request-close',
    }),

  setShownApplets: (appletHashes: AppletHash[] | undefined) =>
    postMessage({
      type: 'set-shown-applets',
      appletHashes,
    }),

  myAccountabilitiesPerGroup: () =>
    postMessage({
      type: 'my-accountabilities-per-group',
    }),

  appletParticipants: () =>
    postMessage({
      type: 'applet-participants',
    }),

  sendRemoteSignal: (payload: Uint8Array, toAgents?: AgentPubKey[]) =>
    postMessage({
      type: 'send-remote-signal',
      payload,
      toAgents,
    }),

  onRemoteSignal: (callback: (payload: Uint8Array) => any) => {
    const listener = (e: CustomEvent<Uint8Array>) => callback(e.detail);
    window.addEventListener('remote-signal-received', listener);
    return () => window.removeEventListener('remote-signal-received', listener);
  },

  createCloneCell: (req: CreateCloneCellRequest, publicToGroupMembers: boolean) =>
    postMessage({
      type: 'create-clone-cell',
      req,
      publicToGroupMembers,
    }),

  enableCloneCell: (req: EnableCloneCellRequest) =>
    postMessage({
      type: 'enable-clone-cell',
      req,
    }),

  disableCloneCell: (req: DisableCloneCellRequest) =>
    postMessage({
      type: 'disable-clone-cell',
      req,
    }),

  // Local on-device models. Backed by Moss main process's ASR broker
  // via postMessage → renderer → IPC. See libs/api/src/asr.ts for the
  // session shape; the transport here is just a thin adapter from
  // AsrTransport to applet-iframe's postMessage + window CustomEvents.
  localModels: ((): LocalModelsApi => {
    const transport: AsrTransport = {
      send: (request) => postMessage(request),
      subscribe: (callback) => {
        const listener = (e: CustomEvent<AsrIncomingEvent>) => callback(e.detail);
        window.addEventListener('asr-event', listener as EventListener);
        return () => window.removeEventListener('asr-event', listener as EventListener);
      },
    };
    return {
      capabilities: (): Promise<LocalModelCapabilities> => fetchAsrCapabilities(transport),
      asr: {
        openSession: (opts?: AsrSessionOptions): Promise<AsrSession> =>
          openAsrSession(transport, opts),
        warmUp: (): Promise<void> => warmUpAsr(transport),
        status: () => fetchAsrStatus(transport),
      },
    };
  })(),
};

(async () => {
  window.__WEAVE_IFRAME_KIND__ = readIframeKind();
  window.__WEAVE_API__ = weaveApi;
  window.__WEAVE_APPLET_SERVICES__ = new AppletServices();

  const view = await getRenderView();

  if (!view) {
    throw new Error('RenderView undefined.');
  }

  const iframeId = Math.random().toString(36).substring(2);

  window.addEventListener('beforeunload', () => {
    postMessage({ type: 'unregister-iframe', id: iframeId });
  });

  const iframeConfig: IframeConfig = await postMessage({
    type: 'get-iframe-config',
    id: iframeId,
    subType: view.view.type,
  });

  if (iframeConfig.type === 'not-installed') {
    renderNotInstalled(iframeConfig.appletName);
    return;
  }

  window.__ZOME_CALL_LOGGING_ENABLED__ = iframeConfig.zomeCallLogging;
  if (iframeConfig.audioCaptureAvailable) weaveApi.captureAudioSources = captureAudioSources;

  // Message handler for ParentToApplet messages.
  // This one is registered early here for any type of iframe
  // to be able to respond in case of page refreshes in short time intervals.
  // Otherwise, the message handler may not be registered in time
  // when the on-before-unload message is sent to the iframe and Moss
  // is waiting for a response and will never get one.
  window.addEventListener('message', async (m: MessageEvent<ParentToAppletMessage>) => {
    if (!isFromTopWindow(m)) return;
    // Validate the origin of the message to make sure it comes from the Moss main UI
    if (m.origin !== iframeConfig.mainUiOrigin) {
      console.warn('Got message from invalid origin: ', m.origin);
      return;
    }
    try {
      const result = await handleParentMessageAppletView(m.data);
      // Send the result if truthy, indicating that the message was actually handled.
      // Otherwise, the `handleParentMessageGeneral` message handler will be ignored.
      if (result && m.ports.length > 0) {
        m.ports[0].postMessage({ type: 'success', result });
      }
    } catch (e) {
      console.error('postMessage Failed\nError:', e, '\nMessage: ', m);
      m.ports[0]?.postMessage({ type: 'error', error: (e as any).message });
    }
  });

  window.__WEAVE_PROTOCOL_VERSION__ = iframeConfig.weaveProtocolVersion;
  window.__MOSS_VERSION__ = iframeConfig.mossVersion;
  const uiHints: UiHints =
    iframeConfig.type !== 'not-installed' ? iframeConfig.uiHints : { locale: 'en' };
  window.__WEAVE_UI_HINTS__ = uiHints;
  // Tools built against an API that predates UI hints read the locale here.
  window.__WEAVE_LOCALE__ = uiHints.locale;
  applyUiHintsToDocument(document.documentElement, uiHints);

  // Event listener for clipboard.
  window.addEventListener('keydown', async (zEvent) => {
    if (zEvent.altKey && zEvent.key === 's') {
      // case sensitive
      await postMessage({ type: 'toggle-pocket' });
    }
  });

  /** Applet-view specific setup */
  if (view.type === 'applet-view') {
    if (iframeConfig.type !== 'applet') throw new Error('Bad iframe config');

    const [profilesClient, appletClient] = await Promise.all([
      setupProfilesClient(
        iframeConfig.appPort,
        iframeConfig.profilesLocation.authenticationToken,
        iframeConfig.profilesLocation.profilesRoleName,
      ),
      setupAppletClient(iframeConfig.appPort, iframeConfig.authenticationToken),
    ]);

    if (window.__WEAVE_IFRAME_KIND__.type !== 'applet')
      throw new Error(
        'Failed to initialize iframe: Iframe origin does not match iframe kind from query string.',
      );

    const appletHash = window.__WEAVE_IFRAME_KIND__.appletHash;

    // Message handler for ParentToApplet messages
    window.addEventListener('message', async (m: MessageEvent<ParentToAppletMessage>) => {
      if (!isFromTopWindow(m)) return;
      // Validate the origin of the message to make sure it comes from the Moss main UI
      if (m.origin !== iframeConfig.mainUiOrigin) {
        console.warn('Got message from invalid origin: ', m.origin);
        return;
      }
      try {
        const result = await handleParentMessageGeneral(appletClient, appletHash, m.data);
        // Messages sent from MossStore.postMessageToAppletIframes() won't have
        // a port attached here, only the ones sent from AppletHost
        m.ports[0]?.postMessage({ type: 'success', result });
      } catch (e) {
        console.error(
          'Failed to send postMessage to applet ',
          encodeHashToBase64(appletHash),
          '.\nError:',
          e,
          '\nMessage: ',
          m,
        );
        m.ports[0]?.postMessage({ type: 'error', error: (e as any).message });
      }
    });

    const peerStatusStore: ReadonlyPeerStatusStore = readable<Record<AgentPubKeyB64, PeerStatus>>(
      {},
      (set) => {
        window.addEventListener('peer-status-update', (e: CustomEvent<PeerStatusUpdate>) => {
          set(e.detail);
        });
      },
    );

    window.__WEAVE_RENDER_INFO__ = {
      type: 'applet-view',
      view: view.view,
      appletClient,
      profilesClient,
      peerStatusStore,
      appletHash,
      groupProfiles: iframeConfig.groupProfiles,
      groupHash: iframeConfig.groupHash,
      renderLocation: getRenderLocation(),
    };

    window.addEventListener('weave-client-connected', async () => {
      // Once the WeaveClient of the applet has connected, we can update stuff from the AppletServices
      let creatables: Record<CreatableName, CreatableType> = {};
      creatables = window.__WEAVE_APPLET_SERVICES__.creatables;
      // validate that it
      if (!creatables) {
        console.warn(
          `Creatables undefined. The AppletServices passed to the WeaveClient may contain an invalid 'creatables' property.`,
        );
        creatables = {};
      }

      await postMessage({
        type: 'update-creatable-types',
        value: creatables,
      });
    });
  } else if (view.type === 'cross-group-view') {
    const applets: EntryHashMap<{
      appletClient: AppClient;
      profilesClient: ProfilesClient;
    }> = new HoloHashMap();

    if (iframeConfig.type !== 'cross-group') throw new Error('Bad iframe config');

    await Promise.all(
      Object.entries(iframeConfig.applets).map(
        async ([appletId, [token, { authenticationToken, profilesRoleName }]]) => {
          const [appletClient, profilesClient] = await Promise.all([
            setupAppletClient(iframeConfig.appPort, token),
            setupProfilesClient(iframeConfig.appPort, authenticationToken, profilesRoleName),
          ]);
          applets.set(decodeHashFromBase64(appletId), {
            appletClient,
            profilesClient,
          });
        },
      ),
    );

    window.__WEAVE_RENDER_INFO__ = {
      type: 'cross-group-view',
      view: view.view,
      applets,
    };
  } else {
    throw new Error('Bad RenderView type.');
  }

  // Report to the host that this iframe is now able to answer ParentToApplet
  // messages. window.postMessage does not queue for listeners that do not exist
  // yet, so anything the host sends before this point is discarded silently.
  await postMessage({ type: 'ready' });

  window.dispatchEvent(new CustomEvent('applet-iframe-ready'));
})();

// async function fetchLocalStorage() {
//   // override localStorage methods and fetch localStorage for this applet from main window
//   overrideLocalStorage();
//   const appletLocalStorage: Record<string, string> = await postMessage({
//     type: 'get-localStorage',
//   });
//   Object.keys(appletLocalStorage).forEach((key) =>
//     window.localStorage.setItem(key, appletLocalStorage[key]),
//   );
// }

/* Handle ParentToAppletMessage for applet-view */
const handleParentMessageAppletView = async (message: ParentToAppletMessage) => {
  switch (message.type) {
    case 'on-before-unload':
      const allCallbacks = window.__WEAVE_ON_BEFORE_UNLOAD_CALLBACKS__ || [];
      await Promise.all(
        allCallbacks.map(async (callbackWithId) => await callbackWithId.callback()),
      );
      // return 1 to indicate that the message has been handled.
      return 1;
    case 'ui-hints-change': {
      const change = mergeUiHints(readUiHints(window), message.hints);
      if (change.changed.length > 0) {
        window.__WEAVE_UI_HINTS__ = change.hints;
        applyUiHintsToDocument(document.documentElement, change.hints);
        window.dispatchEvent(new CustomEvent(UI_HINTS_CHANGE_EVENT, { detail: change }));
        // Tools built against an API that predates UI hints follow the locale
        // through its own global and event.
        if (change.changed.includes('locale')) {
          window.__WEAVE_LOCALE__ = change.hints.locale;
          window.dispatchEvent(
            new CustomEvent(LOCALE_CHANGE_EVENT, { detail: change.hints.locale }),
          );
        }
      }
      // return 1 to indicate that the message has been handled.
      return 1;
    }
    default:
      // return 0 to indicate that the message has not been handled.
      return 0;
  }
};

/* Handle ParentToAppletMessage */
const handleParentMessageGeneral = async (
  appletClient: AppClient,
  appletHash: AppletHash,
  message: ParentToAppletMessage,
) => {
  switch (message.type) {
    case 'get-applet-asset-info':
      return window.__WEAVE_APPLET_SERVICES__.getAssetInfo(
        appletClient,
        message.wal,
        message.recordInfo,
      );
    case 'search':
      return window.__WEAVE_APPLET_SERVICES__.search(
        appletClient,
        appletHash,
        window.__WEAVE_API__,
        message.filter,
      );
    case 'search-assets':
      return handleSearchAssetsMessage(
        window.__WEAVE_APPLET_SERVICES__,
        appletClient,
        appletHash,
        window.__WEAVE_API__,
        message,
      );
    case 'peer-status-update':
      window.dispatchEvent(
        new CustomEvent('peer-status-update', {
          detail: message.payload,
        }),
      );
      break;
    case 'network-stats-update':
      window.dispatchEvent(
        new CustomEvent('network-stats-update', {
          detail: message.payload,
        }),
      );
      break;
    case 'asset-store-update':
      window.dispatchEvent(
        new CustomEvent('asset-store-update', {
          detail: message,
        }),
      );
      break;
    case 'asr-event':
      // Re-emit as a window CustomEvent. The AsrSession instance(s)
      // listen for this and filter by sessionId.
      window.dispatchEvent(
        new CustomEvent('asr-event', {
          detail: message.event,
        }),
      );
      break;
    case 'remote-signal-received': {
      window.dispatchEvent(
        new CustomEvent('remote-signal-received', {
          detail: message.payload,
        }),
      );
      break;
    }
    case 'on-before-unload': {
      // This case is handled in handleParentMessageAppletView
      return;
    }
    case 'ui-hints-change': {
      // This case is handled in handleParentMessageAppletView
      return;
    }
    case 'data-migration-support':
    case 'export-data':
    case 'import-data':
      return handleDataMigrationMessage(
        window.__WEAVE_APPLET_SERVICES__,
        appletClient,
        appletHash,
        message,
      );
    default:
      throw new Error(
        `Unknown ParentToAppletMessage type: '${(message as any).type}'. Message: ${message}`,
      );
  }
};

/**
 * Sends a request to the host and resolves with the reply and any ports the
 * host transferred alongside it. Every request goes through here; only
 * `request-audio-sources` carries a port today.
 */
async function postMessageWithPorts(
  request: AppletToParentRequest,
): Promise<{ result: any; ports: readonly MessagePort[] }> {
  return new Promise((resolve, reject) => {
    const channel = new MessageChannel();

    const message: AppletToParentMessage = {
      request,
      source: window.__WEAVE_IFRAME_KIND__,
    };

    // eslint-disable-next-line no-restricted-globals
    try {
      top!.postMessage(message, '*', [channel.port2]);
    } catch (e: any) {
      // let couldNotBeClonedError = false;
      if (e.toString) {
        // couldNotBeClonedError = e.toString().includes('could not be cloned');
        console.error(
          'Invalid iframe message format. Please check the format of the payload of your request. Your request:',
          request,
          '\n\nError:\n',
          e,
        );
      } else {
        console.error('Failed to send postMessage to Moss: ', e);
      }
    }

    channel.port1.onmessage = (m) => {
      if (m.data.type === 'success') {
        resolve({ result: m.data.result, ports: m.ports });
      } else if (m.data.type === 'error') {
        reject(m.data.error);
      }
    };
  });
}

/** Send a message to Parent */
async function postMessage(request: AppletToParentRequest): Promise<any> {
  return (await postMessageWithPorts(request)).result;
}

async function setupAppClient(appPort: number, token: AppAuthenticationToken) {
  const appletClient = await createAppWebsocket({
    url: new URL(`ws://127.0.0.1:${appPort}`),
    token,
    callZomeTransform: {
      input: async (request) => {
        if ('signature' in request) return request;
        return signZomeCall(request);
      },
      output: (o) => decode(o as any),
    },
  });

  const installedAppId = (await appletClient.appInfo()).installed_app_id;

  appletClient.createCloneCell = (_) => {
    throw new Error('Please use the createCloneCell method on the WeaveClient instead.');
  };

  if (window.__ZOME_CALL_LOGGING_ENABLED__) {
    // ZOME_CALL_LOGGING (this comment is just for the purpose of code searchability)
    instrumentZomeCallLogging(appletClient, ({ fnName, durationMs }) => {
      postMessage({
        type: 'log-zome-call',
        info: { installedAppId, fnName, durationMs },
      });
    });
  }

  return appletClient;
}

async function setupAppletClient(
  appPort: number,
  token: AppAuthenticationToken,
): Promise<AppClient> {
  return setupAppClient(appPort, token);
}

async function setupProfilesClient(
  appPort: number,
  token: AppAuthenticationToken,
  roleName: string,
) {
  const client = await setupAppClient(appPort, token);

  return new ProfilesClient(client, roleName);
}

async function signZomeCall(request: CallZomeRequest): Promise<CallZomeRequestSigned> {
  return postMessage({ type: 'sign-zome-call', request });
}

function readIframeKind(): IframeKind {
  const viewTypeRegex = /view-type=(.*?)(?:[&#]|$)/;
  const groupHashRegex = /group-hash=(.*?)(?:[&#]|$)/;
  const href = window.location.href;
  if (window.origin.startsWith('applet://')) {
    const urlWithoutProtocol = window.origin.split('://')[1].split('/')[0];
    const lowercaseB64IdWithPercent = urlWithoutProtocol.split('?')[0].split('.')[0];
    const lowercaseB64Id = lowercaseB64IdWithPercent.replace(/%24/g, '$');

    // Extract groupHash from query string if present
    const groupHashMatch = href.match(groupHashRegex);
    const groupHash = groupHashMatch ? decodeHashFromBase64(groupHashMatch[1]) : null;

    return {
      type: 'applet',
      appletHash: decodeHashFromBase64(toOriginalCaseB64(lowercaseB64Id)),
      groupHash,
      subType: href.match(viewTypeRegex)![1],
    };
  } else if (window.origin.startsWith('cross-group://')) {
    const urlWithoutProtocol = window.origin.split('://')[1].split('/')[0];
    const lowercaseB64IdWithPercent = urlWithoutProtocol.split('?')[0].split('.')[0];
    const lowercaseB64Id = lowercaseB64IdWithPercent.replace(/%24/g, '$');
    return {
      type: 'cross-group',
      toolCompatibilityId: toOriginalCaseB64(lowercaseB64Id),
      subType: href.match(viewTypeRegex)![1],
    };
  } else if (window.origin.startsWith('http://localhost')) {
    // In dev mode, the iframe kind will be appended at the end
    const encodedIframeKind = window.location.href.split('#')[1];
    const iframeKind = decode(toUint8Array(encodedIframeKind)) as IframeKind;
    // TODO: assert iframeKind is of correct type.
    return iframeKind;
  }
  throw new Error(`Failed to read iframe kind. Invalid origin: ${window.origin}`);
}

// function readAppletId(): AppletId {
//   if (window.origin.startsWith('applet://')) {
//     const urlWithoutProtocol = window.origin.split('://')[1].split('/')[0];
//     const lowercaseB64IdWithPercent = urlWithoutProtocol.split('?')[0].split('.')[0];
//     const lowercaseB64Id = lowercaseB64IdWithPercent.replace(/%24/g, '$');
//     return toOriginalCaseB64(lowercaseB64Id);
//   }
//   // In dev mode, the applet hash will be appended at the end
//   const lowercaseB64IdWithPercent = window.location.href.split('#')[1];
//   const lowercaseB64Id = lowercaseB64IdWithPercent.replace(/%24/g, '$');
//   return toOriginalCaseB64(lowercaseB64Id);
// }

async function getRenderView(): Promise<RenderView | undefined> {
  if (window.location.search.length === 0) return undefined;
  const queryString = window.location.search.slice(1);
  return queryStringToRenderView(queryString);
}

/**
 * Read the render location stamped into the query string by Moss. Parsed
 * key-based (not positionally) so it is robust to the order of other params.
 * Returns undefined if absent or not a recognized value.
 */
function getRenderLocation(): RenderLocation | undefined {
  const value = new URLSearchParams(window.location.search).get('view-location');
  if (value === 'main' || value === 'embedded' || value === 'side' || value === 'window') {
    return value;
  }
  return undefined;
}

async function queryStringToRenderView(s: string): Promise<RenderView> {
  const args = s.split('&');

  const view = args[0].split('=')[1] as 'applet-view' | 'cross-group-view';
  let viewType: string | undefined;
  let hrl: Hrl | undefined;
  let context: any | undefined;
  let creatableName: string | undefined;
  let dialogId: string | undefined;

  if (args[1]) {
    viewType = args[1].split('=')[1];
  }

  if (args[2] && args[2].split('=')[0] === 'hrl') {
    hrl = parseHrl(args[2].split('=')[1]);
  }
  if (args[3] && args[3].split('=')[0] === 'context') {
    context = decode(toUint8Array(args[3].split('=')[1]));
  }
  if (args[2] && args[2].split('=')[0] === 'creatable') {
    creatableName = args[2].split('=')[1];
    if (args[3] && args[3].split('=')[0] === 'id') {
      dialogId = args[3].split('=')[1];
    }
  }

  switch (viewType) {
    case undefined:
      throw new Error('view is undefined');
    case 'main':
      if (view !== 'applet-view' && view !== 'cross-group-view') {
        throw new Error(`invalid query string: ${s}.`);
      }
      const wal = hrl ? { hrl, context } : undefined;
      return {
        type: view,
        view: {
          type: 'main',
          wal,
        },
      };
    case 'asset':
      if (!hrl) throw new Error(`Invalid query string: ${s}. Missing hrl parameter.`);
      if (view !== 'applet-view') throw new Error(`Invalid query string: ${s}.`);
      if (encodeHashToBase64(hrl[1]) === encodeHashToBase64(NULL_HASH)) {
        return {
          type: view,
          view: {
            type: 'asset',
            wal: { hrl, context },
          },
        };
      }
      const recordInfo: RecordInfo = await postMessage({
        type: 'get-record-info',
        hrl,
      });
      return {
        type: view,
        view: {
          type: 'asset',
          wal: { hrl, context },
          recordInfo: {
            roleName: recordInfo.roleName,
            integrityZomeName: recordInfo.integrityZomeName,
            entryType: recordInfo.entryType,
          },
        },
      };
    case 'creatable':
      if (!creatableName)
        throw new Error(`Invalid query string: ${s}. Missing creatable parameter.`);
      if (!dialogId) throw new Error(`Invalid query string: ${s}. Missing parameter 'id'.`);
      if (view !== 'applet-view') throw new Error(`Invalid query string: ${s}.`);
      return {
        type: view,
        view: {
          type: 'creatable',
          name: creatableName,
          resolve: (wal: WAL) =>
            postMessage({
              type: 'creatable-result',
              result: { type: 'success', wal },
              dialogId: dialogId!,
            }),
          reject: (error: any) =>
            postMessage({
              type: 'creatable-result',
              result: { type: 'error', error },
              dialogId: dialogId!,
            }),
          cancel: () =>
            postMessage({
              type: 'creatable-result',
              result: { type: 'cancel' },
              dialogId: dialogId!,
            }),
        },
      };

    default:
      throw new Error(`Invalid query string: ${s}`);
  }
}

// function overrideLocalStorage(): void {
//   const _setItem = Storage.prototype.setItem;
//   Storage.prototype.setItem = function (key, value): void {
//     if (this === window.localStorage) {
//       setTimeout(async () =>
//         postMessage({
//           type: 'localStorage.setItem',
//           key,
//           value,
//         }),
//       );
//     }
//     _setItem.apply(this, [key, value]);
//   };

//   const _removeItem = Storage.prototype.removeItem;
//   Storage.prototype.removeItem = function (key): void {
//     if (this === window.localStorage) {
//       setTimeout(async () =>
//         postMessage({
//           type: 'localStorage.removeItem',
//           key,
//         }),
//       );
//     }
//     _removeItem.apply(this, [key]);
//   };

//   const _clear = Storage.prototype.clear;
//   Storage.prototype.clear = function (): void {
//     if (this === window.localStorage) {
//       setTimeout(async () =>
//         postMessage({
//           type: 'localStorage.clear',
//         }),
//       );
//     }
//     _clear.apply(this, []);
//   };
// }

function renderNotInstalled(appletName: string) {
  document.body.innerHTML = `<div
    style="flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center"
  >
    <span>You don't have the applet ${appletName} installed.</span>
    <span>Install it from the group's home, and refresh this view.</span>
  </div>`;
}

/**
 * Moss sends to a Tool frame from the top window: the main window or a WAL window, which
 * post to the frame directly even when it is nested, as in an embedded asset view. Messages
 * from anywhere else, such as frames inside the Tool, are not for this script and are
 * ignored without a warning. Svelte 3, for example, measures elements with an iframe that
 * posts to its parent on every resize.
 */
function isFromTopWindow(m: MessageEvent): boolean {
  return m.source === window.top;
}
