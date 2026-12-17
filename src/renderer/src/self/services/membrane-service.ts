// The Membrane page of the Services dialog: publishing from a group to a web
// gateway, and reading back what the public sends to that gateway.
//   - Setup: the gateway targets, each bound to one Moss group. Targets are
//     read-only here; in dev mode they come from MOSS_MEMBRANE_TARGETS.
//   - Tool access: the tools the person allowed or denied, per target, with
//     revoke.

import { css, html, LitElement } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { localized, msg } from '@lit/localize';
import type { ServiceDescription } from '@theweave/api';

import { mossStyles } from '../../shared-styles.js';
import { serviceStyles } from './service-styles.js';
import { registrySwitch, renderServicePage } from './service-page.js';
import './service-access.js';

type TargetView = Awaited<ReturnType<typeof window.electronAPI.membraneTargetsList>>[number];

@localized()
@customElement('moss-membrane-service')
export class MossMembraneService extends LitElement {
  /** The registry's description of the service, with its switch. */
  @property({ attribute: false }) description: ServiceDescription | undefined;

  @state() private targets: TargetView[] = [];
  @state() private error: string | undefined;

  connectedCallback(): void {
    super.connectedCallback();
    void this.refresh();
  }

  private async refresh(): Promise<void> {
    try {
      this.targets = await window.electronAPI.membraneTargetsList();
      this.error = undefined;
    } catch (e) {
      this.error = (e as Error).message;
    }
  }

  private renderSetup() {
    if (this.error) return html`<div class="service-error">${this.error}</div>`;
    if (this.targets.length === 0) {
      return html`<p class="service-empty">${msg('No gateway is set up.')}</p>`;
    }
    return html`<div class="service-listbox">
      ${this.targets.map(
        (t) =>
          html`<div class="service-line">
            <span class="service-line-name">${t.name}</span>
            <span class="service-line-meta">${t.gatewayUrl}</span>
          </div>`,
      )}
    </div>`;
  }

  render() {
    return renderServicePage({
      title: msg('Membrane'),
      switch: registrySwitch(this.description),
      note: msg(
        'Tools in a group can publish to a web gateway that you set up for that group, and read what the public sends to it. Moss contacts only the gateways listed under Setup, and only for tools you allow.',
      ),
      setup: this.renderSetup(),
      access: html`<moss-service-access serviceId="membrane"></moss-service-access>`,
    });
  }

  static styles = [
    mossStyles,
    serviceStyles,
    css`
      :host {
        display: flex;
      }
    `,
  ];
}
