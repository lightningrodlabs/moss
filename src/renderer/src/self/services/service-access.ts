import { html, LitElement } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { localized, msg, str } from '@lit/localize';
import '@shoelace-style/shoelace/dist/components/button/button.js';

import {
  SERVICES_STATE_CHANGED,
  servicesState,
  type ServiceGrantView,
} from '../../services/services-state.js';
import { mossStyles } from '../../shared-styles.js';
import { serviceStyles } from './service-styles.js';
import { accessRows } from './access-rows.js';

/** A service page's Tool access list: each decision the person stored for a tool, with revoke. */
@localized()
@customElement('moss-service-access')
export class MossServiceAccess extends LitElement {
  @property() serviceId = '';
  /** What the list says when no tool has a stored decision. */
  @property() emptyText = '';
  /** Names a grant's scope for people, e.g. a group's name for its id. */
  @property({ attribute: false }) scopeLabel: (scope: string) => string = (scope) => scope;

  @state() private grants: ServiceGrantView[] = [];

  private onStateChanged = () => {
    this.grants = servicesState().current().grants;
  };

  connectedCallback(): void {
    super.connectedCallback();
    this.onStateChanged();
    window.addEventListener(SERVICES_STATE_CHANGED, this.onStateChanged);
  }

  disconnectedCallback(): void {
    super.disconnectedCallback();
    window.removeEventListener(SERVICES_STATE_CHANGED, this.onStateChanged);
  }

  private renderGrant(g: ServiceGrantView) {
    const scope = g.scope ? html` · ${this.scopeLabel(g.scope)}` : '';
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

  render() {
    const rows = accessRows(this.serviceId, this.grants);
    if (rows.length === 0) {
      return html`<p class="service-empty">${this.emptyText || msg('No tool has asked yet.')}</p>`;
    }
    return html`<div class="service-listbox">${rows.map((g) => this.renderGrant(g))}</div>`;
  }

  static styles = [mossStyles, serviceStyles];
}
