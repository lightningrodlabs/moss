import { html } from 'lit';
import { msg } from '@lit/localize';
import '@shoelace-style/shoelace/dist/components/button/button.js';

/** Asks the Services settings to show the Permissions tab. Bubbles out of a pane's shadow root. */
export const OPEN_PERMISSIONS_EVENT = 'open-permissions';

/**
 * The heading's right side in a service pane: whether the service is on, and
 * the way to the Permissions tab, the one place where the person switches
 * services and manages what each tool may do.
 */
export function renderServiceStatus(host: HTMLElement, enabled: boolean) {
  return html`
    <span class="service-status">${enabled ? msg('Enabled') : msg('Disabled')}</span>
    <sl-button
      size="small"
      variant="default"
      @click=${() =>
        host.dispatchEvent(
          new CustomEvent(OPEN_PERMISSIONS_EVENT, { bubbles: true, composed: true }),
        )}
      >${msg('Manage in Permissions')}</sl-button
    >
  `;
}
