// The renderer's read cache of the person's service switches and grants.
// Main owns them (src/main/services). The cache is filled by one synchronous
// read at first use and kept current by `services-state-changed`, so UI code
// can read a switch without waiting.

export interface ServiceGrantView {
  service: string;
  callerKey: string;
  callerName: string;
  scope: string;
  decision: 'granted' | 'denied';
  destinations: string[];
  decidedAt: number;
}

export interface ServicesStateView {
  enabled: Record<string, boolean>;
  grants: ServiceGrantView[];
}

/** Dispatched on `window` after every change of the cached state. */
export const SERVICES_STATE_CHANGED = 'services-state-changed';

export interface ServicesStateBindings {
  readSync(): ServicesStateView;
  onChanged(listener: (state: ServicesStateView) => void): void;
  setEnabled(service: string, enabled: boolean): Promise<void>;
  revoke(service: string, callerKey: string, scope?: string): Promise<void>;
  notify(): void;
}

export class ServicesStateCache {
  private state: ServicesStateView | undefined;
  private subscribed = false;

  constructor(private readonly b: ServicesStateBindings) {}

  current(): ServicesStateView {
    if (!this.subscribed) {
      this.subscribed = true;
      this.b.onChanged((state) => {
        this.state = state;
        this.b.notify();
      });
    }
    if (!this.state) this.state = this.b.readSync();
    return this.state;
  }

  isEnabled(service: string): boolean {
    return this.current().enabled[service] === true;
  }

  /**
   * Sets the switch. The cache changes at once, so a read right after the
   * toggle sees it; main's broadcast then confirms or corrects it.
   */
  async setEnabled(service: string, enabled: boolean): Promise<void> {
    const state = this.current();
    this.state = { ...state, enabled: { ...state.enabled, [service]: enabled } };
    this.b.notify();
    try {
      await this.b.setEnabled(service, enabled);
    } catch (e) {
      // Main did not take the change: show main's state again.
      this.state = this.b.readSync();
      this.b.notify();
      throw e;
    }
  }

  decision(service: string, callerKey: string, scope = ''): 'granted' | 'denied' | undefined {
    return this.current().grants.find(
      (g) => g.service === service && g.callerKey === callerKey && g.scope === scope,
    )?.decision;
  }

  grants(service: string): ServiceGrantView[] {
    return this.current().grants.filter((g) => g.service === service);
  }

  revoke(service: string, callerKey: string, scope?: string): Promise<void> {
    return this.b.revoke(service, callerKey, scope);
  }
}

let cache: ServicesStateCache | undefined;

/** The window's cache, bound to the preload's `electronAPI`. */
export function servicesState(): ServicesStateCache {
  if (!cache) {
    cache = new ServicesStateCache({
      readSync: () => window.electronAPI.servicesStateSync(),
      onChanged: (listener) => window.electronAPI.onServicesStateChanged((_e, s) => listener(s)),
      setEnabled: (service, enabled) => window.electronAPI.servicesSetEnabled(service, enabled),
      revoke: (service, key, scope) => window.electronAPI.servicesRevoke(service, key, scope),
      notify: () => window.dispatchEvent(new CustomEvent(SERVICES_STATE_CHANGED)),
    });
  }
  return cache;
}
