import { html, LitElement } from 'lit';
import { customElement, state } from 'lit/decorators.js';
import { notifyError } from '@holochain-open-dev/elements';
import { localized, msg, str } from '@lit/localize';
import '@shoelace-style/shoelace/dist/components/switch/switch.js';
import '@shoelace-style/shoelace/dist/components/button/button.js';

import { isServiceDescription, type ServiceDescription } from '@theweave/api';

import {
  SERVICES_STATE_CHANGED,
  servicesState,
  type ServiceGrantView,
} from '../../../services/services-state.js';
import { mossServices } from '../../../services/singletons.js';
import { mossStyles } from '../../../shared-styles.js';
import { serviceStyles } from './service-styles.js';

/**
 * Every host service with its switch, and every decision the person made
 * for a tool, with revoke. Services with their own sub-tab show the same
 * switch there; this pane is the one place that lists them all.
 */
@localized()
@customElement('moss-permissions-settings')
export class MossPermissionsSettings extends LitElement {
  @state() private services: ServiceDescription[] = [];
  @state() private grants: ServiceGrantView[] = [];
  @state() private error: string | undefined;

  private onStateChanged = () => void this.refresh();

  connectedCallback(): void {
    super.connectedCallback();
    window.addEventListener(SERVICES_STATE_CHANGED, this.onStateChanged);
    void this.refresh();
  }

  disconnectedCallback(): void {
    super.disconnectedCallback();
    window.removeEventListener(SERVICES_STATE_CHANGED, this.onStateChanged);
  }

  private async refresh(): Promise<void> {
    try {
      const reply = await mossServices().call('*', 'describe');
      this.services = Array.isArray(reply) ? reply.filter(isServiceDescription) : [];
      this.grants = servicesState().current().grants;
      this.error = undefined;
    } catch (e) {
      this.error = (e as Error).message;
    }
  }

  private where(service: ServiceDescription): string {
    return service.egress === 'remote'
      ? msg('Sends data to the web hosts that you allow')
      : msg('Works on this device only');
  }

  private renderGrant(g: ServiceGrantView) {
    const scope = g.scope ? html` · ${g.scope}` : '';
    const hosts = g.destinations.length > 0 ? html` · ${g.destinations.join(', ')}` : '';
    return html`
      <div class="service-line">
        <span class="service-line-name">${g.callerName}${scope}</span>
        <span class="service-line-meta"
          >${g.decision === 'granted' ? msg('Allowed') : msg('Denied')}${hosts}</span
        >
        <sl-button
          size="small"
          variant="default"
          aria-label=${msg(str`Revoke ${g.callerName}`)}
          @click=${() => void servicesState().revoke(g.service, g.callerKey, g.scope)}
        >
          ${msg('Revoke')}
        </sl-button>
      </div>
    `;
  }

  private renderService(service: ServiceDescription) {
    const grants = this.grants.filter((g) => g.service === service.id);
    return html`
      <section>
        <div class="row service-heading">
          <h3>${serviceLabel(service)}</h3>
          <sl-switch
            ?checked=${service.enabled}
            @sl-change=${(e: Event) =>
              servicesState()
                .setEnabled(service.id, (e.target as HTMLInputElement).checked)
                .catch(() => notifyError(msg('Failed to change the setting.')))}
          >
            ${service.enabled ? msg('Enabled') : msg('Disabled')}
          </sl-switch>
        </div>
        <p class="service-note">${this.where(service)}</p>
        ${grants.length === 0
          ? html`<p class="service-empty">${msg('No tool has asked yet.')}</p>`
          : html`<div class="service-listbox">${grants.map((g) => this.renderGrant(g))}</div>`}
      </section>
    `;
  }

  render() {
    if (this.error) return html`<div class="service-error">${this.error}</div>`;
    return html`<div class="column service-pane">
      ${this.services.map((s) => this.renderService(s))}
    </div>`;
  }

  static styles = [mossStyles, serviceStyles];
}

/** The service's name in the person's language; main sends it in English. */
function serviceLabel(service: ServiceDescription): string {
  switch (service.id) {
    case 'asr':
      return msg('Transcription');
    case 'audio-sources':
      return msg('Audio Sources');
    case 'membrane':
      return msg('Membrane');
    default:
      return service.name;
  }
}
