import { html, LitElement } from 'lit';
import { customElement, query, state } from 'lit/decorators.js';
import { localized, msg } from '@lit/localize';
import { notifyError } from '@holochain-open-dev/elements';
import '@shoelace-style/shoelace/dist/components/button/button.js';

import '../../ui/moss-dialog.js';
import type { MossDialog } from '../../ui/moss-dialog.js';
import { mossStyles } from '../../shared-styles.js';
import { shouldOfferLocalNetwork } from './local-network-offer-state.js';

/**
 * After a join over the local network, offers to turn on Local Network, so
 * the members can keep finding each other on this network when the Moss
 * servers are unreachable. The conductor reads the setting when it starts,
 * so turning it on here takes effect at the next start; relaunching right
 * after a join would interrupt the new group while it is still setting up.
 */
@localized()
@customElement('moss-local-network-offer')
export class MossLocalNetworkOffer extends LitElement {
  @query('moss-dialog')
  private _dialog!: MossDialog;

  @state() private turnedOn = false;
  @state() private saving = false;

  /** Shows the offer when it applies; does nothing otherwise. */
  async offerAfterJoin(viaLocalNetwork: boolean): Promise<void> {
    if (!viaLocalNetwork) return;
    const info = await window.electronAPI.getLanDiscovery().catch(() => undefined);
    if (!shouldOfferLocalNetwork(viaLocalNetwork, info)) return;
    this.turnedOn = false;
    await this.updateComplete;
    void this._dialog.show();
  }

  private async turnOn(): Promise<void> {
    this.saving = true;
    try {
      await window.electronAPI.setLanDiscovery(true);
      this.turnedOn = true;
    } catch (e) {
      notifyError(msg('Failed to change the setting.'));
      console.error(e);
    } finally {
      this.saving = false;
    }
  }

  private renderAsk() {
    return html`
      <p>
        ${msg(
          'You joined over the local network. To keep working with the members of this group on this network when the internet or the Moss servers are unreachable, turn on Local Network.',
        )}
      </p>
      <p style="opacity: 0.7; font-size: 13px;">
        ${msg('While it is on, this device announces itself on the local network.')}
      </p>
      <div class="row" style="justify-content: flex-end; gap: 8px;">
        <sl-button @click=${() => this._dialog.hide()}>${msg('Not now')}</sl-button>
        <sl-button variant="primary" ?loading=${this.saving} @click=${() => void this.turnOn()}
          >${msg('Turn on Local Network')}</sl-button
        >
      </div>
    `;
  }

  private renderDone() {
    return html`
      <p>
        ${msg(
          'Local Network turns on the next time Moss starts. You can relaunch now from Services → Local Network.',
        )}
      </p>
      <div class="row" style="justify-content: flex-end;">
        <sl-button variant="primary" @click=${() => this._dialog.hide()}>${msg('OK')}</sl-button>
      </div>
    `;
  }

  render() {
    return html`
      <moss-dialog width="520px" headerAlign="left">
        <span slot="header">${msg('Keep working without servers?')}</span>
        <div slot="content" class="column" style="gap: 16px;">
          ${this.turnedOn ? this.renderDone() : this.renderAsk()}
        </div>
      </moss-dialog>
    `;
  }

  static styles = [mossStyles];
}
