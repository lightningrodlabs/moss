import { AgentPubKeyB64, DnaHash, DnaHashB64, encodeHashToBase64 } from '@holochain/client';
import { AppletId, FrameNotification } from '@theweave/api';
import { AppletNotificationSettings, GlobalNotificationSoundSettings } from './applets/types';
import { destringifyAndDecode, encodeAndStringify } from './utils';
import { WalInPocket } from './moss-store';
import { Profile } from '@holochain-open-dev/profiles';
import type { FoyerHistoryStorage } from './groups/foyer-history';
import { foyerImageStore } from './groups/foyer-image-store';
import {
  foyerHistoryStorage,
  foyerRetentionDays,
  removeExpiredFoyerHistories,
  removeFoyerHistory,
  setFoyerRetentionDays,
} from './groups/foyer-history-storage';
import { DEFAULT_NOTIFICATION_SOUND_SETTINGS } from './services/notification-audio';

/**
 * Event name dispatched on `window` whenever the appletAsrConsent
 * store mutates. UI that reads the consent list should listen for it
 * instead of polling.
 */
export const APPLET_ASR_CONSENT_CHANGED_EVENT = 'applet-asr-consent-changed';

function emitAsrConsentChanged(): void {
  // Guarded for non-DOM test environments.
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(APPLET_ASR_CONSENT_CHANGED_EVENT));
  }
}

/**
 * Event name dispatched on `window` whenever the Transcription switch
 * (`localAiEnabled`) changes. UI that shows transcription controls
 * listens for it to show or hide them.
 */
export const LOCAL_AI_ENABLED_CHANGED_EVENT = 'local-ai-enabled-changed';

/**
 * A store that's persisted.
 */
export class PersistedStore {
  private store: KeyValueStore;

  constructor(store?: KeyValueStore) {
    this.store = store ? store : new LocalStorageStore();
  }

  /**
   * User's preferred locale for the UI (e.g. 'en', 'de', 'fr', 'es')
   */
  locale: SubStore<string, string, []> = {
    value: () => {
      const locale = this.store.getItem<string>('locale');
      return locale ? locale : 'en';
    },
    set: (value) => {
      this.store.setItem<string>('locale', value);
    },
  };

  /**
   * Whether design feedback mode is enabled (shows feedback icon overlay)
   */
  designFeedbackMode: SubStore<boolean, boolean, []> = {
    value: () => {
      const enabled = this.store.getItem<boolean>('designFeedbackMode');
      return enabled ? enabled : false;
    },
    set: (value) => {
      this.store.setItem<boolean>('designFeedbackMode', value);
    },
  };

  /**
   * GitHub username the user last attached to design feedback, so the field is
   * prefilled next time. Empty when they chose not to give one.
   */
  feedbackGithubHandle: SubStore<string, string, []> = {
    value: () => {
      const handle = this.store.getItem<string>('feedbackGithubHandle');
      return handle ? handle : '';
    },
    set: (value) => {
      this.store.setItem<string>('feedbackGithubHandle', value);
    },
  };

  /**
   * Whether Tools may ask for audio playing on this machine. A kill switch: each
   * request still opens the picker, which is the actual consent.
   */
  audioSourcesEnabled: SubStore<boolean, boolean, []> = {
    value: () => {
      const enabled = this.store.getItem<boolean>('audioSourcesEnabled');
      return enabled === undefined ? true : enabled;
    },
    set: (value) => {
      this.store.setItem<boolean>('audioSourcesEnabled', value);
    },
  };

  /**
   * Whether the applet sidebar is in collapsed mode or not
   */
  appletSidebarCollapsed: SubStore<boolean, boolean, []> = {
    value: () => {
      const appletSidebarCollapsed = this.store.getItem<boolean>('appletSidebarCollapsed');
      return appletSidebarCollapsed ? appletSidebarCollapsed : false;
    },
    set: (value) => {
      this.store.setItem<boolean>('appletSidebarCollapsed', value);
    },
  };

  /**
   * Array of Moss versions that have been declined
   */
  declinedMossUpdates: SubStore<string[], string[], []> = {
    value: () => {
      const declinedUpdates = this.store.getItem<string[]>('declinedMossUpdates');
      return declinedUpdates ? declinedUpdates : [];
    },
    set: (value) => {
      this.store.setItem<string[]>('declinedMossUpdates', value);
    },
  };

  personas: SubStore<Profile[], Profile[], []> = {
    value: () => {
      const personas = this.store.getItem<Profile[]>('personas');
      return personas ? personas : [];
    },
    set: (value) => {
      this.store.setItem<Profile[]>('personas', value);
    },
  };

  pocket: SubStore<WalInPocket[], WalInPocket[], []> = {
    value: () => {
      const pocketContent = this.store.getItem<Array<WalInPocket>>('pocket');
      return pocketContent ? pocketContent : [];
    },
    set: (value) => {
      this.store.setItem<WalInPocket[]>('pocket', value);
    },
  };

  recentlyCreated: SubStore<string[], string[], []> = {
    value: () => {
      const recentlyCreatedContent = this.store.getItem<Array<string>>('recentlyCreated');
      return recentlyCreatedContent ? recentlyCreatedContent : [];
    },
    set: (value) => {
      this.store.setItem<string[]>('recentlyCreated', value);
    },
  };

  groupOrder: SubStore<DnaHashB64[], DnaHashB64[], []> = {
    value: () => {
      const groupOrder = this.store.getItem<Array<DnaHashB64>>('customGroupOrder');
      return groupOrder ? groupOrder : [];
    },
    set: (value) => this.store.setItem<Array<DnaHashB64>>('customGroupOrder', value),
  };

  groupAppletOrder: SubStore<AppletId[], AppletId[], [DnaHashB64]> = {
    value: (groupId: DnaHashB64) => {
      const appletOrder = this.store.getItem<AppletId[]>(`groupAppletOrder#${groupId}`);
      return appletOrder ? appletOrder : [];
    },
    set: (value, groupId: DnaHashB64) => this.store.setItem(`groupAppletOrder#${groupId}`, value),
  };

  ignoredApplets: SubStore<AppletId[], AppletId[], [DnaHashB64]> = {
    value: (groupDnaHashB64: DnaHashB64) => {
      const ignoredApplets = this.store.getItem<AppletId[]>(`ignoredApplets#${groupDnaHashB64}`);
      return ignoredApplets ? ignoredApplets : [];
    },
    set: (value, groupDnaHashB64: DnaHashB64) =>
      this.store.setItem(`ignoredApplets#${groupDnaHashB64}`, value),
  };

  hiddenAgents: SubStore<AgentPubKeyB64[], AgentPubKeyB64[], [DnaHashB64]> = {
    value: (groupDnaHashB64: DnaHashB64) => {
      const hidden = this.store.getItem<AgentPubKeyB64[]>(`hiddenAgents#${groupDnaHashB64}`);
      return hidden ? hidden : [];
    },
    set: (value: AgentPubKeyB64[], groupDnaHashB64: DnaHashB64) =>
      this.store.setItem(`hiddenAgents#${groupDnaHashB64}`, value),
  };

  // We don't need this anymore currently
  // appletLocalStorage: SubStore<Record<string, string>, Record<string, string>, [AppletId]> = {
  //   value: (appletId: AppletId) => {
  //     const appletLocalStorage = this.store.getItem<Record<string, string>>(
  //       `appletLocalStorage#${appletId}`,
  //     );
  //     return appletLocalStorage ? appletLocalStorage : {};
  //   },
  //   set: (value, appletId: AppletId) => this.store.setItem(`appletLocalStorage#${appletId}`, value),
  // };

  appletNotificationsUnread: SubStore<
    Array<FrameNotification>,
    Array<FrameNotification>,
    [AppletId]
  > = {
    value: (appletId: AppletId) => {
      const unreadNotifications = this.store.getItem<Array<FrameNotification>>(
        `appletNotificationsUnread#${appletId}`,
      );
      return unreadNotifications ? unreadNotifications : [];
    },
    set: (value, appletId: AppletId) =>
      this.store.setItem(`appletNotificationsUnread#${appletId}`, value),
  };

  getAppletsWithUnreadNotifications = (): AppletId[] => {
    const appletIds: AppletId[] = [];
    this.store.keys().forEach((key) => {
      if (key.includes('appletNotificationsUnread#')) {
        const appletId = key.slice(26);
        appletIds.push(appletId);
      }
    });
    return appletIds;
  };

  appletNotifications: SubStore<
    Array<FrameNotification>,
    Array<FrameNotification>,
    [AppletId, number]
  > = {
    value: (appletId: AppletId, daysSinceEpoch: number) => {
      const notifications = this.store.getItem<Array<FrameNotification>>(
        `appletNotifications#${daysSinceEpoch}#${appletId}`,
      );
      return notifications ? notifications : [];
    },
    set: (value: Array<FrameNotification>, appletId: AppletId, daysSinceEpoch: number) =>
      this.store.setItem(`appletNotifications#${daysSinceEpoch}#${appletId}`, value),
  };

  appletNotificationSettings: SubStore<
    AppletNotificationSettings,
    AppletNotificationSettings,
    [AppletId]
  > = {
    value: (appletId: AppletId) => {
      const appletNotificationSettings = this.store.getItem<AppletNotificationSettings>(
        `appletNotificationSettings#${appletId}`,
      );
      return appletNotificationSettings
        ? appletNotificationSettings
        : {
            applet: {
              allowOSNotification: true,
              showInSystray: true,
              showInGroupSidebar: true,
              showInAppletSidebar: true,
              showInFeed: true,
            },
            notificationTypes: {},
          };
    },
    set: (value: AppletNotificationSettings, appletId: AppletId) =>
      this.store.setItem(`appletNotificationSettings#${appletId}`, value),
  };

  /**
   * Global notification sound settings
   */
  notificationSoundSettings: SubStore<
    GlobalNotificationSoundSettings,
    GlobalNotificationSoundSettings,
    []
  > = {
    value: () => {
      const settings = this.store.getItem<GlobalNotificationSoundSettings>(
        'notificationSoundSettings',
      );
      return settings ?? DEFAULT_NOTIFICATION_SOUND_SETTINGS;
    },
    set: (value: GlobalNotificationSoundSettings) => {
      this.store.setItem('notificationSoundSettings', value);
    },
  };

  /**
   * Section read states for notification sections.
   * Tracks when each section was last viewed and how many items it had at that time.
   */
  sectionReadStates: SubStore<SectionReadStates, SectionReadStates, []> = {
    value: () => {
      const states = this.store.getItem<SectionReadStates>('sectionReadStates');
      return states ?? {};
    },
    set: (value: SectionReadStates) => {
      this.store.setItem('sectionReadStates', value);
    },
  };

  /**
   * Foyer panel width per group (in pixels). Default is 320.
   */
  foyerWidth: SubStore<number, number, [DnaHashB64]> = {
    value: (groupDnaHashB64: DnaHashB64) => {
      const width = this.store.getItem<number>(`foyerWidth#${groupDnaHashB64}`);
      return width ?? 320;
    },
    set: (value: number, groupDnaHashB64: DnaHashB64) => {
      this.store.setItem(`foyerWidth#${groupDnaHashB64}`, value);
    },
  };

  /**
   * Recent foyer messages of a group, kept for a limited time.
   */
  foyerHistory(groupDnaHashB64: DnaHashB64): FoyerHistoryStorage {
    return foyerHistoryStorage(this.store, foyerImageStore(), groupDnaHashB64);
  }

  /**
   * How many days the foyer messages of a group stay on this computer.
   */
  foyerRetentionDays: SubStore<number, number, [DnaHashB64]> = {
    value: (groupDnaHashB64) => foyerRetentionDays(this.store, groupDnaHashB64),
    set: (value, groupDnaHashB64) => setFoyerRetentionDays(this.store, groupDnaHashB64, value),
  };

  removeFoyerHistory(groupDnaHashB64: DnaHashB64) {
    removeFoyerHistory(this.store, foyerImageStore(), groupDnaHashB64);
  }

  removeExpiredFoyerHistories() {
    removeExpiredFoyerHistories(this.store, foyerImageStore());
  }

  /**
   * Global on/off for the Moss-hosted local AI (ASR today, more later).
   * Defaults off so nothing model-related runs until the user opts in
   * from Settings → Local AI. While this is false, ASR openSession
   * rejects immediately and tools never see a consent prompt.
   */
  localAiEnabled: SubStore<boolean, boolean, []> = {
    value: () => this.store.getItem<boolean>('localAiEnabled') ?? false,
    set: (value: boolean) => {
      this.store.setItem('localAiEnabled', value);
      // Guarded for non-DOM test environments.
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent(LOCAL_AI_ENABLED_CHANGED_EVENT));
      }
    },
  };

  /**
   * Per-applet consent for Moss-hosted local ASR. Value is 'granted' or
   * 'denied' for a decided applet; undefined means no decision has been
   * recorded — the next `openSession()` call from that applet triggers
   * the first-use consent prompt.
   *
   * Mutations fire a window 'applet-asr-consent-changed' CustomEvent so
   * any open UI (the Local AI settings pane) can refresh without
   * polling. Tabs / windows on the same origin all see it.
   */
  appletAsrConsent: SubStore<'granted' | 'denied' | undefined, 'granted' | 'denied', [AppletId]> = {
    value: (appletId: AppletId) =>
      this.store.getItem<'granted' | 'denied'>(`appletAsrConsent#${appletId}`),
    set: (value: 'granted' | 'denied', appletId: AppletId) => {
      this.store.setItem(`appletAsrConsent#${appletId}`, value);
      emitAsrConsentChanged();
    },
  };

  /** Forget a prior consent decision so the next openSession prompts again. */
  revokeAppletAsrConsent(appletId: AppletId): void {
    this.store.removeItem(`appletAsrConsent#${appletId}`);
    emitAsrConsentChanged();
  }

  /** Every decided applet and the recorded decision. Used by the settings pane. */
  listAppletAsrConsents(): Array<{ appletId: AppletId; value: 'granted' | 'denied' }> {
    const prefix = 'appletAsrConsent#';
    const out: Array<{ appletId: AppletId; value: 'granted' | 'denied' }> = [];
    for (const key of this.store.keys()) {
      if (!key.startsWith(prefix)) continue;
      const value = this.store.getItem<'granted' | 'denied'>(key);
      if (value === 'granted' || value === 'denied') {
        out.push({ appletId: key.slice(prefix.length) as AppletId, value });
      }
    }
    return out;
  }

  /**
   * When disabling all applets of a group the applets that were already disabled
   * get stored here in order to not re-enable them again if the groups gets
   * re-enabled
   */
  disabledGroupApplets: SubStore<
    Array<AppletId> | undefined,
    Array<AppletId> | undefined,
    [DnaHash]
  > = {
    value: (groupDnaHash: DnaHash) => {
      const disabledApplets = this.store.getItem<Array<AppletId>>(
        `disabledGroupApplets#${encodeHashToBase64(groupDnaHash)}`,
      );
      return disabledApplets;
    },
    set: (value: Array<AppletId> | undefined, groupDnaHash: DnaHash) => {
      const key = `disabledGroupApplets#${encodeHashToBase64(groupDnaHash)}`;
      if (value) {
        this.store.setItem(key, value);
      } else {
        this.store.removeItem(key);
      }
    },
  };
}

export interface SubStore<T, U, V extends any[]> {
  value: (...args: V) => T;
  set: (value: U, ...args: V) => void;
}

export class LocalStorageStore implements KeyValueStore {
  getItem = <T>(key: string): T | undefined => {
    return getLocalStorageItem<T>(key);
  };

  setItem = <T>(key: string, value: T) => {
    setLocalStorageItem(key, value);
  };

  removeItem = (key: string) => {
    window.localStorage.removeItem(key);
  };

  clear = () => {
    window.localStorage.clear();
  };

  keys = () => {
    return Object.keys(localStorage);
  };
}

export interface KeyValueStore {
  getItem: <T>(key: string) => T | undefined;
  setItem: <T>(key: string, value: T) => void;
  clear: () => void;
  removeItem: (key: string) => any;
  keys: () => string[];
}

export function getLocalStorageItem<T>(key: string): T | undefined {
  const item: string | null = window.localStorage.getItem(key);
  return item ? destringifyAndDecode<T>(item) : undefined;
}

export function setLocalStorageItem<T>(key: string, value: T): void {
  window.localStorage.setItem(key, encodeAndStringify(value));
}

/**
 * Per-section state: when viewed and count at that time
 */
export type SectionReadState = {
  section: string;
  lastViewedCount: number;
  lastViewedAt: number;
};

/**
 * Section read states stored in localStorage
 */
export type SectionReadStates = Record<string, SectionReadState>;
