import {
  Action,
  ActionHash,
  AgentPubKey,
  AgentPubKeyB64,
  DnaHash,
  Duration,
  EntryHash,
  Signature,
  Timestamp,
} from '@holochain/client';
import { AppletId, ThemeDefinition, WAL } from '@theweave/api';
import { ToolTransferMessage } from '@theweave/moss-types';

export interface RelatedGroup {
  group_profile: GroupProfile;
  network_seed: string;
  group_dna_hash: DnaHash;
}

export type StewardPermission = {
  /**
   * ActionHash of the StewardPermission based on which this permission has been issued
   */
  permission_hash?: ActionHash;
  for_agent: AgentPubKey;
  expiry?: number;
};

export type StewardPermissionClaim = {
  /**
   * Action hash of the steward permission
   */
  permission_hash: ActionHash;
  permission: StewardPermission;
};

export type Accountability =
  | {
      type: 'Progenitor';
    }
  | {
      type: 'Steward';
      content: StewardPermissionClaim;
    }
  | {
      type: 'Member';
    };

export type GroupProfile = {
  /**
   * ActionHash of the StewardPermission based on which the profile has been created/edited
   */
  permission_hash?: ActionHash;
  name: string;
  icon_src: string;
  meta_data?: string;
};

export const GROUP_DESCRIPTION_NAME = 'description';
export const GROUP_APPLETS_META_DATA_NAME = 'APPLETS_META_DATA';
export const GROUP_DASHBOARD_NAME = 'dashboard';
export const GROUP_THEME_NAME = 'theme';

export const GROUP_THEME_SHELF_NAME = 'theme-shelf';

/**
 * The themes that the group offers to its members besides its own theme.
 * Each change writes the whole list, and the latest entry wins.
 */
export type GroupThemeShelf = {
  schemaVersion: 1;
  /** When the list was written, in milliseconds. It makes each list a new entry. */
  savedAt: number;
  themes: { source: string; definition: ThemeDefinition }[];
};

/**
 * What a steward selected as the group's theme. `theme` holds the whole
 * definition, so that members draw it without the curation file it came from.
 * `null` means that the group has no theme of its own.
 */
export type GroupThemeChoice = {
  schemaVersion: 1;
  /** When the choice was made, in milliseconds. It makes each choice a new entry. */
  savedAt: number;
  theme: {
    /** The curation file that offered the theme, or the host's own name for its built-in ones. */
    source: string;
    definition: ThemeDefinition;
  } | null;
};

/**
 * A single tile placed on the group home dashboard. The discriminated union
 * lets stewards mix live WAL embeds with simple content blocks.
 */
export type DashboardTile =
  | {
      kind: 'wal-embed';
      wal: string;
      /**
       * Base64-encoded EntryHash of the applet that owns the WAL's asset, captured
       * at tile-creation time. Lets the embed render a "Tool not activated" message
       * with a working Activate button when the local agent has not yet joined the
       * owning applet — otherwise the bare WAL lookup fails and the tile shows a
       * generic "Asset not found" string. Optional for backwards compatibility with
       * tiles created before this field existed.
       */
      srcAppletHash?: string;
      /**
       * Base64-encoded DnaHash of the group whose registry holds the source applet.
       * Combined with `srcAppletHash`, identifies the exact activate target for the
       * embed's Activate button. Optional for backwards compatibility.
       */
      srcGroupDnaHash?: string;
    }
  | { kind: 'markdown'; source: string }
  | { kind: 'image'; src: string; alt?: string }
  | { kind: 'iframe'; src: string };

/**
 * Layout coordinates use Gridstack's 12-column grid model (`w`/`h` are in
 * grid units, not pixels). `id` is a stable client-side identifier so the
 * grid can re-associate tiles with DOM nodes across renders.
 *
 * `fixed` (default false) marks a tile as a pinned-size element: when true
 * the tile cannot be moved or resized in edit mode and other tiles flow
 * around it. Use for "anchor" content (a logo, a fixed-aspect image) where
 * resizing changes meaning.
 */
export type DashboardTileEntry = {
  id: string;
  layout: { x: number; y: number; w: number; h: number };
  tile: DashboardTile;
  fixed?: boolean;
  /**
   * Optional accent background for the tile. When unset, the tile uses the
   * default (white) background. Otherwise stored as a stable key (e.g.
   * 'green', 'blue') that the renderer maps to a CSS color so the palette
   * can evolve without re-encoding existing entries.
   */
  color?: string;
  /**
   * When true the tile grows to fill the visible vertical space of the
   * dashboard. Only meaningful for a tile with no other tiles below it in its
   * column span (otherwise growing would push them down indefinitely). The
   * renderer recomputes `layout.h` from the available height and re-applies on
   * resize, since a gridstack grid has no native "fill remaining height".
   */
  fillHeight?: boolean;
};

/**
 * Current on-chain shape version for {@link GroupDashboard}. Bump whenever the
 * persisted tile/dashboard shape changes in a non-additive way, and migrate in
 * {@link GroupClient.getGroupDashboard}. Entries written before versioning was
 * introduced have no `schemaVersion` and are treated as version 1.
 */
export const GROUP_DASHBOARD_SCHEMA_VERSION = 2;

export type GroupDashboard = {
  /**
   * Shape version of this dashboard entry. Absent on entries written before
   * versioning existed — readers treat `undefined` as version 1.
   */
  schemaVersion?: number;
  tiles: DashboardTileEntry[];
  updatedAt: number;
  /**
   * Whether the group's foyer (chat) panel is shown. Optional per group.
   * `undefined` is treated as enabled so existing groups keep their foyer.
   */
  foyerEnabled?: boolean;
};

export type GroupMetaData = {
  permission_hash?: ActionHash;
  name: string;
  data: string;
};

/**
 * Metadata about Applets. For example to use as a means to indicate which Applets
 * should be joined by default by a new group member or to indicate which Applets
 * should be installed by an always-online node
 */
export type GroupAppletsMetaData = Record<AppletId, AppletMetaData>;

export type AppletMetaData = {
  tags: string[];
  /**
   * The name that the group's stewards gave the Tool. It replaces the
   * `custom_name` of the Applet entry for display, because that entry is
   * immutable and its hash is the Tool's identity.
   */
  name?: string;
};

// These tags are used and depended upon in different places. Only change if you know what
// you're doing
export const ALWAYS_ONLINE_TAG = 'always-online';
export const DEFAULT_APPLET_TAG = 'default';

export type Applet = {
  /**
   * ActionHash of the StewardPermission based on which the Applet entry has been created
   */
  permission_hash?: ActionHash;
  /**
   * name of the applet instance as chosen by the person adding it to the group
   */
  custom_name: string;
  description: string;
  subtitle: string;
  sha256_happ: string;
  sha256_ui: string | undefined;
  sha256_webhapp: string | undefined;
  distribution_info: string;
  network_seed: string | undefined;
  properties: Record<string, Uint8Array>; // Segmented by RoleId
  meta_data?: string;
};

export type AppletEntryPrivate = {
  public_entry_hash: EntryHash;
  applet: Applet;
  applet_pubkey: AgentPubKey;
};

export type JoinAppletInput = {
  applet: Applet;
  joining_pubkey: AgentPubKey;
};

export type AppletAgent = {
  group_pubkey: AgentPubKey;
  applet_pubkey: AgentPubKey;
};

/**
 * The group DNA properties. Omit `join_policy` and `allow_delegated_invites`
 * when they have their default values, so open groups keep the same DNA hash.
 */
export type GroupDnaProperties = {
  progenitor: AgentPubKeyB64 | null;
  join_policy?: JoinGate;
  allow_delegated_invites?: boolean;
};

export type SignalPayloadGroup = {
  type: 'Arbitrary';
  /**
   * Arbitrary string content but should be parseable to type GroupRemoteSignal
   */
  content: Uint8Array;
};

export type SignalPayloadPeerStatus =
  | {
      type: 'Ping';
      from_agent: AgentPubKey;
      status: string;
      tz_utc_offset: number;
    }
  | {
      type: 'Pong';
      from_agent: AgentPubKey;
      status: string;
      tz_utc_offset: number;
    };

/**
 * Assets dna
 */

export type SignalPayloadAssets =
  | {
      type: 'AssetTagsAdded';
      wal: WAL;
      tags: string[];
    }
  | {
      type: 'AssetTagsRemoved';
      wal: WAL;
      tags: string[];
    }
  | {
      type: 'AssetRelationCreated';
      relation: AssetRelationWithTags;
    }
  | {
      type: 'AssetRelationRemoved';
      relation: AssetRelationAndHash;
    }
  | {
      type: 'RelationTagsAdded';
      relation_hash: EntryHash;
      src_wal: WAL;
      dst_wal: WAL;
      tags: string[];
    }
  | {
      type: 'RelationTagsRemoved';
      relation_hash: EntryHash;
      src_wal: WAL;
      dst_wal: WAL;
      tags: string[];
    };

export type AssetRelation = {
  src_wal: WAL;
  dst_wal: WAL;
};

export type AssetRelationAndHash = {
  src_wal: WAL;
  dst_wal: WAL;
  relation_hash: EntryHash;
  created_at: number;
};

export type AssetRelationWithTags = {
  src_wal: WAL;
  dst_wal: WAL;
  tags: string[];
  relation_hash: EntryHash;
  created_at: number;
};

export type RelateAssetsInput = {
  src_wal: WAL;
  dst_wal: WAL;
  tags: string[];
};

export type AppletClonedCell = {
  applet_hash: EntryHash;
  dna_hash: DnaHash;
  role_name: string;
  network_seed?: string;
  /**
   * Any yaml serializable properties
   */
  properties?: unknown;
};

export type TagsToAssetInput = {
  wal: WAL;
  tags: string[];
};

export type RemoveTagsFromAssetRelationInput = {
  relation_hash: EntryHash;
  tags: string[];
};

export type RelationsForWal = {
  wal: WAL;
  tags: string[];
  linked_to: AssetRelationWithTags[];
  linked_from: AssetRelationWithTags[];
};

export type GroupRemoteSignal =
  | {
      type: 'assets-signal';
      content: SignalPayloadAssets;
    }
  | {
      type: 'applet-signal';
      appletId: AppletId;
      payload: Uint8Array;
    }
  | {
      type: 'tool-transfer';
      payload: ToolTransferMessage;
    }
  | {
      type: 'file-transfer';
      payload: FileTransferMessage;
    };

/**
 * Moves a file that one member offered to another member who accepted it.
 * `transferId` is chosen by the receiver and ties the replies to one download.
 */
export type FileTransferMessage =
  | {
      kind: 'chunk-request';
      transferId: string;
      fileId: string;
      from: AgentPubKey;
      index: number;
    }
  | { kind: 'chunk'; transferId: string; index: number; bytes: Uint8Array }
  | { kind: 'unavailable'; transferId: string };

/**
 * A gate that decides who may join a group. Mirrors `JoinGate` in the group
 * integrity zome. Gates compose through `AnyOf` and `AllOf`.
 */
export type JoinGate =
  | { type: 'Progenitor' }
  | { type: 'Steward' }
  | { type: 'External'; content: { keys: AgentPubKeyB64[]; threshold: number } }
  | { type: 'AllowList'; content: { agents: AgentPubKeyB64[] } }
  | { type: 'AnyOf'; content: JoinGate[] }
  | { type: 'AllOf'; content: JoinGate[] };

/**
 * A signed `StewardPermission` create record. A chain of these, from a steward
 * back to a permission the progenitor issued, proves steward standing.
 */
export type StewardCredential = {
  action: Action;
  signature: Signature;
  permission: StewardPermission;
};

/** A signer's approval of a one-time invite key. */
export type Delegation = {
  invite_key: AgentPubKey;
  delegation_signature: Signature;
};

/** One signer's approval of a joining agent. */
export type JoinSignature = {
  signer: AgentPubKey;
  /** Empty when the signer claims no steward standing. */
  steward_credential: StewardCredential[];
  signature: Signature;
  delegation: Delegation | null;
};

/** What a signer returns for an offline invite link. */
export type InviteDelegation = {
  signer: AgentPubKey;
  steward_credential: StewardCredential[];
  delegation: Delegation;
};

/** The membrane proof a joining agent presents, msgpack-encoded at install. */
export type GroupMembraneProof = {
  signatures: JoinSignature[];
  /** Proves the joining agent itself is a steward. Lets the first stewards join. */
  own_steward_credential?: StewardCredential[];
};
