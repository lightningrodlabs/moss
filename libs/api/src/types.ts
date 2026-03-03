import { ProfilesClient } from '@holochain-open-dev/profiles';
import { Readable } from '@holochain-open-dev/stores';
import {
  AppClient,
  ActionHash,
  EntryHash,
  DnaHash,
  EntryHashB64,
  ActionHashB64,
  DnaHashB64,
  CallZomeRequest,
  AppAuthenticationToken,
  AgentPubKeyB64,
  AgentPubKey,
  CreateCloneCellRequest,
  DisableCloneCellRequest,
  EnableCloneCellRequest,
  InstalledAppId,
  TransportStats,
} from '@holochain/client';
import { Type } from '@sinclair/typebox';
import type { DataMigrationMessage } from './data-migration.js';
import type { SearchAssetsMessage } from './search.js';

export type AppletHash = EntryHash;
export type AppletId = EntryHashB64;

/**
 * Hash of HoloHash length but all zeroes
 */
export type NullHash = Uint8Array;

export type Hrl = [DnaHash, ActionHash | EntryHash];
export type HrlB64 = [DnaHashB64, ActionHashB64 | EntryHashB64];

export type OpenAssetMode = 'side' | 'window';

/**
 * String of the format weave-<protocol version>://, e.g. weave-0.16://
 */
export type WeaveUrl = string;

export type WeaveLocation =
  | {
      type: 'group';
      dnaHash: DnaHash;
    }
  | {
      type: 'applet';
      appletHash: AppletHash;
    }
  | {
      type: 'asset';
      wal: WAL;
    }
  | {
      type: 'invitation';
      // network seed and membrane proofs
      secret: string;
    };

// Weave Asset Locator - an HRL with context
// Use case: Image we want to point to a specific section of a document
// The document action hash would be the Hrl, and the context could be { section: "Second Paragraph" }
export type WAL = {
  hrl: Hrl;
  context?: any;
};

export type AssetInfo = {
  name: string;
  icon_src: string;
};

export type GroupProfile = {
  name: string;
  icon_src: string;
  meta_data?: string;
};

export type FrameNotification = {
  /**
   * Title of the message.
   */
  title: string;
  /**
   * content of the notification
   */
  body: string;
  /**
   * type of notification, in a chat app e.g. "message" or "mention"
   */
  notification_type: string;
  /**
   * Icon for the message type.
   */
  icon_src: string | undefined;
  /**
   * urgency level "low" only shows up in Activity Feed(s)
   * urgency level "medium" shows up as a dot in the system tray icon
   * urgency level "high" additionally triggers an OS notification
   */
  urgency: 'low' | 'medium' | 'high';
  /**
   * Timestamp **in milliseconds** of when the event that the notification is about
   * has occured.
   * Ideally the timestamp of the DHT Action associated to the notification.
   * It may be displayed by Moss in notification feeds and will be used to determine
   * whether an event is "fresh" or has occurred while the user was offline.
   * In the latter case, Moss will not show an OS notification for
   * that notification on startup of Moss.
   */
  timestamp: number;

  aboutWal?: WAL;

  fromAgent?: AgentPubKey;

  forAgents?: AgentPubKey[];

  // /**
  //  * If not provided, Moss resets the notification count (used for
  //  * dots on applet icons and similar) for this message automatically when
  //  * the user opens the applet (default). Otherwise, the applet is assumed
  //  * to take care of clearing the notification count for this message via
  //  * use of resetNotificationCount() and based on applet-internal logic.
  //  * If handled improperly by the applet, this can lead to accumulation
  //  * of notifications and Moss will delete stale notifications after
  //  * a certain time period.
  //  */
  // customCountReset?: NotificationId;
};

export type NotificationId = string;

export type NotificationCount = {
  low: number;
  medium: number;
  high: number;
};

export interface OpenViews {
  openAppletMain(appletHash: EntryHash, wal?: WAL): void;
  openWal(wal: WAL): void;
  openCrossGroupMain(toolCompatibilityId: string): void;
}

export type AssetLocationAndInfo = {
  appletHash: AppletHash;
  assetInfo: AssetInfo;
  /**
   * Only set if Moss is run in applet development mode and the applet is running in hot-reloading mode
   */
  appletDevPort?: number;
};

export type AppletInfo = {
  appletBundleId: string;
  appletName: string;
  appletIcon: string;
  groupsHashes: Array<DnaHash>;
};

export type AppletClients = {
  appletClient: AppClient;
  profilesClient: ProfilesClient;
};

export type AppletView =
  | { type: 'main'; wal?: WAL }
  | {
      type: 'asset';
      /**
       * If the WAL points to a Record (AnyDhtHash) recordInfo will be defined, if the WAL
       * points to a DNA (i.e. null hash for the AnyDhtHash) then recordInfo is not defined
       */
      recordInfo?: RecordInfo;
      wal: WAL;
    }
  | {
      type: 'creatable';
      name: CreatableName;
      /**
       * To be called after the creatable has been successfully created. Will close the creatable view.
       * @param wal
       * @returns
       */
      resolve: (wal: WAL) => Promise<void>;
      /**
       * To be called if creation fails due to an error
       * @param error
       * @returns
       */
      reject: (error: any) => Promise<void>;
      /**
       * To be called if user cancels the creation
       */
      cancel: () => Promise<void>;
    };

export type CrossGroupView = {
  type: 'main';
};

export type CreatableType = {
  /**
   * The label for the creatable that's displayed in Moss to open the creatable view
   */
  label: string;
  icon_src: string;
  width?: 'small' | 'medium' | 'large';
  height?: 'small' | 'medium' | 'large';
};

/**
 * The name that's being used in RenderInfo to tell which creatable should be rendered
 */
export type CreatableName = string;

export type CreatableResult =
  | {
      type: 'success';
      wal: WAL;
    }
  | {
      type: 'cancel';
    }
  | {
      type: 'error';
      error: any;
    };

/**
 * Indicates where/how an applet view is being rendered by Moss. Lets an applet
 * adapt its behavior to the surface it is shown on — e.g. avoid eagerly joining
 * a room when merely embedded inline in a dashboard.
 *
 * - 'main':     the applet's main view (full applet UI)
 * - 'embedded': an asset embedded inline (e.g. a dashboard tile / attachment)
 * - 'side':     the side-panel asset viewer
 * - 'window':   a dedicated standalone window
 */
export type RenderLocation = 'main' | 'embedded' | 'side' | 'window';

export type RenderInfo =
  | {
      type: 'applet-view';
      view: AppletView;
      appletClient: AppClient;
      profilesClient: ProfilesClient;
      peerStatusStore: ReadonlyPeerStatusStore;
      appletHash: AppletHash;
      /**
       * Non-exhaustive array of profiles of the groups the given applet is shared with.
       * Note that an applet may be shared with other groups beyond the ones returned
       * by this array if the applet has been federated with groups that the agent
       * of the given Moss instance is not part of.
       */
      groupProfiles: GroupProfile[];
      groupHash: DnaHash | null;
      /**
       * Where/how this view is being rendered by Moss, if known. Undefined when
       * the Moss host predates the Weave protocol version that introduced it.
       */
      renderLocation?: RenderLocation;
    }
  | {
      type: 'cross-group-view';
      view: CrossGroupView;
      applets: ReadonlyMap<EntryHash, AppletClients>;
    };

export type RenderView =
  | {
      type: 'applet-view';
      view: AppletView;
    }
  | {
      type: 'cross-group-view';
      view: CrossGroupView;
    };

export type ParentToAppletMessage =
  | DataMigrationMessage
  | SearchAssetsMessage
  | {
      type: 'get-applet-asset-info';
      wal: WAL;
      recordInfo?: RecordInfo;
    }
  | {
      type: 'search';
      filter: string;
    }
  | {
      type: 'peer-status-update';
      payload: PeerStatusUpdate;
    }
  | {
      type: 'network-stats-update';
      payload: TransportStats;
    }
  | {
      type: 'on-before-unload';
    }
  | {
      type: 'asset-store-update';
      /**
       * We can save ourselves one unnecessary stringification step
       * by sending it as stringified
       */
      walStringified: string;
      value: AsyncStatus<AssetStoreContent>;
    }
  | {
      type: 'remote-signal-received';
      payload: Uint8Array;
    }
  | {
      type: 'locale-change';
      locale: string;
    }
  // ── Local ASR (sessionId-routed events from main → applet iframe) ──
  | {
      type: 'asr-event';
      event:
        | (AsrFinalEvent & { sessionId: string; eventType: 'final' })
        | { sessionId: string; eventType: 'error'; error: string };
    }
  | {
      type: 'semtree-data';
      data: SemTreeDataEvent;
    };

export type IframeKind =
  | {
      type: 'applet';
      appletHash: AppletHash; // Only required in dev mode when iframe origin is localhost
      groupHash: DnaHash | null; // The group DNA hash that this iframe belongs to if specified
      subType: string;
    }
  | {
      type: 'cross-group';
      toolCompatibilityId: string; // Only required in dev mode when iframe origin is localhost
      subType: string;
    };

export type AppletToParentMessage = {
  request: AppletToParentRequest;
  source: IframeKind;
};

export type ZomeCallLogInfo = {
  fnName: string;
  installedAppId: InstalledAppId;
  durationMs: number;
};

export type AppletToParentRequest =
  | {
      type: 'ready';
    }
  | {
      // This one is used by initializeHotReload() and is the only one that
      // affects the API exposed to tool devs
      //
      // It's also used as a means to register the iframe in order for Moss
      // to be able to send messages to it
      type: 'get-iframe-config';
      id: string;
      subType: 'main' | 'asset' | 'creatable';
    }
  | {
      type: 'unregister-iframe';
      id: string;
    }
  | {
      type: 'get-record-info';
      hrl: Hrl;
    }
  | {
      type: 'sign-zome-call';
      request: CallZomeRequest;
    }
  | {
      type: 'log-zome-call';
      info: ZomeCallLogInfo;
    }
  | {
      type: 'open-view';
      request: OpenViewRequest;
    }
  | {
      type: 'search';
      filter: string;
    }
  | {
      type: 'notify-frame';
      notifications: Array<FrameNotification>;
    }
  | {
      type: 'get-applet-info';
      appletHash: AppletHash;
    }
  | {
      type: 'get-tool-installer';
      appletHash: AppletHash;
      groupHash: DnaHash | undefined;
    }
  | {
      type: 'get-bootstrap-urls';
      groupHash: DnaHash | undefined;
    }
  | {
      type: 'get-group-profile';
      groupHash: DnaHash;
    }
  | {
      type: 'my-accountabilities-per-group';
    }
  | {
      type: 'applet-participants';
    }
  | {
      type: 'user-select-screen';
    }
  | {
      /** Reply: a `ScreenSelection`. Rejects when the user cancels. */
      type: 'user-select-screen-area';
    }
  | {
      /**
       * Ask the host for audio playing on the user's machine. The host shows its
       * own picker. Reply: an `AudioSourceRequestReply`; a grant has a
       * MessagePort of 20 ms mono 48 kHz Int16 frames transferred alongside.
       */
      type: 'request-audio-sources';
    }
  | {
      type: 'toggle-pocket';
    }
  | {
      type: 'update-creatable-types';
      value: Record<CreatableName, CreatableType>;
    }
  | {
      type: 'creatable-result';
      result: CreatableResult;
      /**
       * The id of the dialog this result is coming from
       */
      dialogId: string;
    }
  | {
      type: 'get-applet-iframe-script';
    }
  | {
      type: 'request-close';
    }
  | {
      type: 'send-remote-signal';
      payload: Uint8Array;
      toAgents?: AgentPubKey[];
    }
  | {
      type: 'create-clone-cell';
      req: CreateCloneCellRequest;
      publicToGroupMembers: boolean;
    }
  | {
      type: 'disable-clone-cell';
      req: DisableCloneCellRequest;
    }
  | {
      type: 'enable-clone-cell';
      req: EnableCloneCellRequest;
    }
  /**
   * Asset related requests
   */
  | {
      type: 'asset-to-pocket';
      wal: WAL;
    }
  | {
      type: 'user-select-asset';
      from?: 'search' | 'pocket' | 'create' | 'pocket-no-create';
    }
  | {
      type: 'user-select-asset-relation-tag';
    }
  | {
      type: 'get-global-asset-info';
      wal: WAL;
    }
  | {
      type: 'drag-asset';
      wal: WAL;
    }
  | {
      type: 'add-tags-to-asset';
      wal: WAL;
      tags: string[];
    }
  | {
      type: 'remove-tags-from-asset';
      wal: WAL;
      tags: string[];
    }
  | {
      type: 'add-asset-relation';
      srcWal: WAL;
      dstWal: WAL;
      tags?: string[];
    }
  | {
      type: 'remove-asset-relation';
      relationHash: EntryHash;
    }
  | {
      type: 'add-tags-to-asset-relation';
      relationHash: EntryHash;
      tags: string[];
    }
  | {
      type: 'remove-tags-from-asset-relation';
      relationHash: EntryHash;
      tags: string[];
    }
  | {
      type: 'get-all-asset-relation-tags';
      crossGroup?: boolean;
    }
  | {
      type: 'subscribe-to-asset-store';
      wal: WAL;
    }
  | {
      type: 'unsubscribe-from-asset-store';
      wal: WAL;
    }
  // ── Local ASR (whisper.cpp sidecar via WeaveClient.localModels.asr) ──
  | {
      type: 'asr-capabilities';
    }
  | {
      type: 'asr-warm-up';
    }
  | {
      type: 'asr-status';
    }
  | {
      type: 'asr-open-session';
      opts?: AsrSessionOptions;
    }
  | {
      type: 'asr-push-audio';
      sessionId: string;
      /** PCM16 mono bytes (Int16Array.buffer view), little-endian. */
      pcm: Uint8Array;
      endOfUtterance?: boolean;
    }
  | {
      type: 'asr-close-session';
      sessionId: string;
    }
  /**
   * Semantic tree requests
   */
  | {
      type: 'semtree-register-definitions';
      defs: SemTableDefsJSON;
    }
  | {
      type: 'semtree-publish';
      tree: import('ceptr-js').SemNodeJSON;
      topic?: string;
    }
  | {
      type: 'semtree-subscribe';
      patternStr: string;
      topic?: string;
    }
  | {
      type: 'semtree-unsubscribe';
      subscriptionId: string;
    };

export interface AsrSessionOptions {
  /** ISO 639-1 code, or omit for auto-detect. */
  language?: string;
  /** Sample rate of pushed PCM. Defaults to 16000. */
  sampleRate?: number;
  channels?: 1 | 2;
  /** Force-flush threshold for unbounded pushes. Default 30_000 ms. */
  maxBufferMs?: number;
  /**
   * Enable Moss-side silence-based VAD. When true (default), the
   * session commits an utterance whenever it sees `vadSilenceMs` of
   * continuous silence after at least one speech chunk. When false,
   * only `endOfUtterance` on `pushAudio` and `maxBufferMs` trigger
   * commits — caller is fully in control.
   *
   * While VAD is on and no speech has been detected yet, Moss keeps
   * only a short pre-roll of audio (about two seconds) and never sends
   * pure silence to the model. Tools whose audio may sit below
   * `vadSilenceRms` (very quiet voices, heavily attenuated input) and
   * that segment utterances themselves should set `vad: false` so
   * every pushed sample reaches the model.
   */
  vad?: boolean;
  /**
   * Silence threshold as RMS in normalized [-1, 1]. Audio chunks with
   * RMS below this are treated as silence. Default 0.01 — typical
   * room noise sits 0.001–0.005, normal speech sits 0.05–0.3. Bump
   * higher in noisy environments; lower for quiet voices.
   */
  vadSilenceRms?: number;
  /**
   * How much continuous post-speech silence (ms) triggers a commit.
   * Default 500 — roughly the inter-sentence pause in conversational
   * English. Lower for more, smaller finals (better for long
   * continuous speech where whisper drops content in long decode
   * windows); raise to coalesce into larger utterances.
   */
  vadSilenceMs?: number;
}

/**
 * Introspection result for `WeaveClient.localModels.capabilities()`.
 * Tools call this once before deciding whether to offer transcription-
 * dependent UI. The shape is intentionally small; richer telemetry
 * (benchmark numbers, memory footprint) can slot in later without
 * breaking changes.
 */
export interface LocalModelCapabilities {
  asr: LocalAsrCapabilities;
}

export interface LocalAsrCapabilities {
  /**
   * True when the host has a model configured. False means the applet
   * should not attempt `openSession()` — it will reject. Note that
   * `weaveClient.localModels` may itself be undefined when the applet
   * lacks the permission; this field only flips false when the host is
   * present but unconfigured.
   */
  available: boolean;
  /** ISO 639-1 codes the loaded model can transcribe. */
  languages: string[];
  /**
   * True if the runtime emits partials mid-utterance. v1 is false —
   * whisper.cpp is batch; Moss presents a streaming-shaped session by
   * emitting one final per VAD-committed utterance.
   */
  streaming: boolean;
  /** Tool-facing model identifier, for telemetry / UI only. Moss is authoritative. */
  model: string;
  /**
   * Rough perf tier on this user's hardware + model combo. Tools use
   * this to decide whether to offer latency-sensitive features (live
   * captions) or only offline use (post-hoc transcript). Not a
   * benchmark — configured per Moss install, defaults to 'ok'.
   */
  latencyTier: 'fast' | 'ok' | 'slow';
}

/** Whether the host's speech model is down, coming up, or serving. */
export type AsrHostStatus = 'idle' | 'starting' | 'ready';

export interface AsrFinalEvent {
  text: string;
  /** ms from session start */
  tStart: number;
  tEnd: number;
  confidence?: number;
  lang?: string;
}

export type OpenViewRequest =
  | {
      type: 'applet-main';
      appletHash: EntryHash;
      wal?: WAL;
    }
  | {
      type: 'cross-group-main';
      appletBundleId: string;
    }
  | {
      type: 'asset';
      wal: WAL;
      mode?: OpenAssetMode;
    };

export type IframeConfig =
  | {
      type: 'applet';
      appPort: number;
      /**
       * The origin of the main Moss UI. Used to validate iframe message origins.
       */
      mainUiOrigin: string;
      appletHash: EntryHash;
      authenticationToken: AppAuthenticationToken;
      weaveProtocolVersion: string;
      mossVersion: string;
      /**
       * The current UI locale (e.g. 'en', 'de', 'fr', 'es')
       */
      locale: string;
      profilesLocation: ProfilesLocation;
      groupProfiles: GroupProfile[];
      groupHash: DnaHash | null;
      zomeCallLogging: boolean;
      /**
       * The host's Audio Sources service is switched on, read at iframe load.
       * The applet iframe exposes `captureAudioSources` only when true. The
       * capture backend is not probed here; a host that cannot capture
       * refuses the request itself.
       */
      audioCaptureAvailable: boolean;
    }
  | {
      type: 'cross-group';
      appPort: number;
      /**
       * The origin of the main Moss UI. Used to validate iframe message origins.
       */
      mainUiOrigin: string;
      weaveProtocolVersion: string;
      mossVersion: string;
      /**
       * The current UI locale (e.g. 'en', 'de', 'fr', 'es')
       */
      locale: string;
      applets: Record<EntryHashB64, [AppAuthenticationToken, ProfilesLocation]>;
      zomeCallLogging: boolean;
      /**
       * The host's Audio Sources service is switched on, read at iframe load.
       * The applet iframe exposes `captureAudioSources` only when true. The
       * capture backend is not probed here; a host that cannot capture
       * refuses the request itself.
       */
      audioCaptureAvailable: boolean;
    }
  | {
      type: 'not-installed';
      appletName: string;
    };

export type ProfilesLocation = {
  authenticationToken: AppAuthenticationToken;
  profilesRoleName: string;
};

export type RecordInfo = {
  roleName: string;
  integrityZomeName: string;
  entryType: string;
};

/**
 *
 * Events
 *
 */

export type UnsubscribeFunction = () => void;

export type PeerStatus = {
  lastSeen: number;
  status: string;
  /**
   * Timezone offset from UTC, in minutes
   */
  tzUtcOffset?: number;
};

export type PeerStatusUpdate = Record<AgentPubKeyB64, PeerStatus>;

export type ReadonlyPeerStatusStore = Readable<Record<AgentPubKeyB64, PeerStatus>>;

/**
 * An accountability is when an agent holds a role in a specific time period.
 * A role is a set of privileges and has a fixed term/mandate duration.
 * A privilege lets an agent perform a certain action.
 */

/** */
export enum MossPrivilege {
  ArchiveTool,
  AddTool,
  MakeSteward,
  ChangeGroupProperties,
}

export type GroupRole = {
  name: string;
  defaultMandateDuration: number; // in ms since Unix epoch time ; 0 == forever
  privileges: MossPrivilege[];
};

/** MossRole is a typed Enum of GroupRoles */
export const MossRole = {
  Member: { name: 'Member', mandateDuration: 0, privileges: [] },
  Steward: {
    name: 'Steward',
    mandateDuration: 0,
    privileges: [
      MossPrivilege.AddTool,
      MossPrivilege.ChangeGroupProperties,
      MossPrivilege.MakeSteward,
    ],
  },
  Progenitor: {
    name: 'Progenitor',
    mandateDuration: 0,
    privileges: [
      MossPrivilege.AddTool,
      MossPrivilege.ChangeGroupProperties,
      MossPrivilege.ArchiveTool,
      MossPrivilege.MakeSteward,
    ],
  },
} as const;
export type MossRole = (typeof MossRole)[keyof typeof MossRole];

export type MossAccountability = {
  role: MossRole;
  startDate: number; // in ms since Unix epoch time
  duration?: number; // use role's defaultMandateDuration if not specified
  // expiry() // = startDate + mandateDuration
};

export type WalRelationAndTags = {
  relationHash: EntryHash;
  /**
   * Timestamp of when the asset relation to this WAL has been created
   */
  createdAt: number;
  wal: WAL;
  tags: string[];
};

export type AssetStoreContent = {
  linkedTo: WalRelationAndTags[];
  linkedFrom: WalRelationAndTags[];
  tags: string[];
};

export type AsyncStatus<T> =
  | {
      status: 'pending';
    }
  | {
      status: 'complete';
      value: T;
    }
  | {
      status: 'error';
      error: any;
    };

export type AssetStore = Readable<AsyncStatus<AssetStoreContent>>;

/**
 * A rectangle within a captured screen frame, in fractions of the whole frame
 * of the source. Fractions do not depend on the device pixel ratio or on the
 * capture resolution: multiply by the frame's width and height to get pixels.
 * `x + width` and `y + height` are 1 or less.
 */
export interface ShareArea {
  /** Left edge, fraction of the frame width, 0..1. */
  x: number;
  /** Top edge, fraction of the frame height, 0..1. */
  y: number;
  /** Fraction of the frame width, 0..1. */
  width: number;
  /** Fraction of the frame height, 0..1. */
  height: number;
}

/** The result of `WeaveClient.userSelectScreenArea`. */
export interface ScreenSelection {
  /** A desktop capture source id, as `userSelectScreen` returns it. */
  sourceId: string;
  /** The part of the source to share; `null` for the whole source. */
  area: ShareArea | null;
}

/**
 *
 * Semantic Tree types
 *
 */

export type { SemNodeJSON } from 'ceptr-js';

/** Serializable form of SemTable definitions for cross-iframe transport. */
export interface SemTableDefsJSON {
  symbols: Array<{ label: string; structureLabel: string }>;
  structures: Array<{ label: string; partLabels: string[] }>;
}

/** Event delivered to a subscriber when a published tree matches their semtrex pattern. */
export interface SemTreeDataEvent {
  subscriptionId: string;
  tree: import('ceptr-js').SemNodeJSON;
  defs: SemTableDefsJSON;
  sourceAppletId: string;
  topic?: string;
}
