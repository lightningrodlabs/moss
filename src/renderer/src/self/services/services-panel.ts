import { css, html, LitElement } from 'lit';
import { customElement, state } from 'lit/decorators.js';
import { localized, msg } from '@lit/localize';

import { isServiceDescription, type ServiceDescription } from '@theweave/api';

import { SERVICES_STATE_CHANGED } from '../../services/services-state.js';
import { mossServices } from '../../services/singletons.js';
import { mossStyles } from '../../shared-styles.js';
import { serviceStyles } from './service-styles.js';
import { LOCAL_NETWORK_ID, serviceNav, type ServiceNavEntry } from './service-nav.js';
import { LOCAL_NETWORK_CHANGED } from './local-network-service.js';
import './transcription-service.js';
import './audio-sources-service.js';
import './relay-service.js';
import './membrane-service.js';
import './local-network-service.js';

/**
 * The body of the Services dialog: every service Moss offers on this device
 * in a list on the left, each with whether it is on, and the selected
 * service's page on the right. Each page has the same parts, so the person
 * finds a service's switch, setup, tool access and activity in one place.
 */
@localized()
@customElement('moss-services-panel')
export class MossServicesPanel extends LitElement {
  @state() private services: ServiceDescription[] = [];
  @state() private lanEnabled: boolean | undefined;
  @state() private selected = 'asr';
  @state() private error: string | undefined;

  private onStateChanged = () => void this.refresh();

  constructor() {
    super();
    this.addEventListener(LOCAL_NETWORK_CHANGED, (e) => {
      this.lanEnabled = (e as CustomEvent<boolean>).detail;
    });
  }

  connectedCallback(): void {
    super.connectedCallback();
    window.addEventListener(SERVICES_STATE_CHANGED, this.onStateChanged);
    void this.reload();
  }

  /** Reads the services and the Local Network choice again, for a dialog that opens again. */
  async reload(): Promise<void> {
    await Promise.all([
      this.refresh(),
      window.electronAPI
        .getLanDiscovery()
        .then((info) => (this.lanEnabled = info.saved))
        .catch(() => undefined),
    ]);
  }

  disconnectedCallback(): void {
    super.disconnectedCallback();
    window.removeEventListener(SERVICES_STATE_CHANGED, this.onStateChanged);
  }

  /** Opens the dialog on one service's page. */
  select(id: string): void {
    this.selected = id;
  }

  private async refresh(): Promise<void> {
    try {
      const reply = await mossServices().call('*', 'describe');
      this.services = Array.isArray(reply) ? reply.filter(isServiceDescription) : [];
      this.error = undefined;
    } catch (e) {
      this.error = (e as Error).message;
    }
  }

  private label(id: string): string {
    switch (id) {
      case 'asr':
        return msg('Transcription');
      case 'audio-sources':
        return msg('Audio Sources');
      case 'relay':
        return msg('Relay');
      case 'membrane':
        return msg('Membrane');
      case LOCAL_NETWORK_ID:
        return msg('Local Network');
      default:
        return this.services.find((s) => s.id === id)?.name ?? id;
    }
  }

  private renderNavItem(entry: ServiceNavEntry) {
    const selected = entry.id === this.selected;
    return html`
      <button
        class="service-nav-item ${selected ? 'selected' : ''}"
        aria-current=${selected ? 'page' : 'false'}
        @click=${() => (this.selected = entry.id)}
      >
        <span class="service-dot ${entry.enabled ? 'on' : ''}"></span>
        <span class="service-nav-label">${this.label(entry.id)}</span>
        <span class="service-nav-state">${entry.enabled ? msg('On') : msg('Off')}</span>
      </button>
    `;
  }

  private renderPage() {
    const description = this.services.find((s) => s.id === this.selected);
    switch (this.selected) {
      case 'asr':
        return html`<moss-transcription-service
          .description=${description}
        ></moss-transcription-service>`;
      case 'audio-sources':
        return html`<moss-audio-sources-service
          .description=${description}
        ></moss-audio-sources-service>`;
      case 'relay':
        return html`<moss-relay-service .description=${description}></moss-relay-service>`;
      case 'membrane':
        return html`<moss-membrane-service .description=${description}></moss-membrane-service>`;
      case LOCAL_NETWORK_ID:
        return html`<moss-local-network-service></moss-local-network-service>`;
      default:
        return html`<p class="service-empty">${msg('This service has no page yet.')}</p>`;
    }
  }

  render() {
    return html`
      <div class="row services-layout">
        <nav class="column service-nav" aria-label=${msg('Services')}>
          ${serviceNav(this.services, this.lanEnabled).map((e) => this.renderNavItem(e))}
        </nav>
        <div class="column service-page">
          ${this.error ? html`<div class="service-error">${this.error}</div>` : this.renderPage()}
        </div>
      </div>
    `;
  }

  static styles = [
    mossStyles,
    serviceStyles,
    css`
      /*
       * A fixed height, so the dialog keeps its size and place when the
       * person switches pages; a long page scrolls inside it.
       */
      .services-layout {
        gap: 24px;
        align-items: stretch;
        height: min(600px, 70vh);
      }

      .service-nav {
        flex: 0 0 200px;
        overflow-y: auto;
        gap: 2px;
      }

      /* The shared tab look from styles/controls.ts, with the accent bar on the left. */
      .service-nav-item {
        all: unset;
        display: flex;
        align-items: center;
        gap: 10px;
        height: 38px;
        padding: 0 12px;
        cursor: pointer;
        border-left: 2px solid transparent;
        white-space: nowrap;
      }

      .service-nav-item:focus-visible {
        background: var(--moss-color-accent-subtle);
      }

      .service-nav-item:hover,
      .service-nav-item.selected {
        color: var(--moss-color-accent);
        border-left: 2px solid var(--moss-color-accent);
      }

      .service-nav-label {
        flex: 1;
      }

      .service-nav-state {
        font-size: 12px;
        opacity: 0.6;
      }

      .service-dot {
        width: 8px;
        height: 8px;
        border-radius: 50%;
        background: var(--moss-color-border-strong);
      }

      .service-dot.on {
        background: var(--moss-color-success);
      }

      .service-page {
        flex: 1;
        min-width: 0;
        overflow-y: auto;
      }
    `,
  ];
}
