import { css, html, LitElement } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { localized, msg } from '@lit/localize';
import { StoreSubscriber } from '@holochain-open-dev/stores';
import type { AgentPubKey } from '@holochain/client';

import { mossStyles } from '../../shared-styles.js';
import type { FileDownloads } from '../file-transfer/file-downloads.js';
import type { FileOffer } from '../foyer-attachment.js';
import { fileSize } from './file-size.js';

import './file-name.js';

/**
 * A file that a member offers. Nothing is transferred before the reader
 * accepts it.
 */
@localized()
@customElement('foyer-file-offer')
export class FoyerFileOffer extends LitElement {
  @property({ attribute: false })
  offer!: FileOffer;

  @property({ attribute: false })
  sender!: AgentPubKey;

  @property({ attribute: false })
  downloads!: FileDownloads;

  @property({ type: Boolean })
  isMine = false;

  /** For an own offer: whether others can still get the file. */
  @property({ type: Boolean })
  isShared = false;

  @property({ type: Boolean })
  senderOnline = false;

  private _download = new StoreSubscriber(
    this,
    () => this.downloads.state(this.sender, this.offer),
    () => [this.downloads, this.sender, this.offer],
  );

  private async _accept() {
    const { offer } = this;
    const blob = await this.downloads.accept(this.sender, offer);
    if (blob) save(blob, offer.name);
  }

  private _renderAccept(label: string) {
    return html`
      <button class="moss-button" ?disabled=${!this.senderOnline} @click=${() => this._accept()}>
        ${label}
      </button>
    `;
  }

  private _renderStatus() {
    const size = fileSize(this.offer.size);
    const status = (text: string) => html`<div class="status">${size} · ${text}</div>`;
    if (this.isMine) {
      return status(this.isShared ? msg('Available while Moss is open') : msg('No longer shared'));
    }
    const download = this._download.value;
    switch (download.state) {
      case 'downloading': {
        const percent = Math.floor((100 * download.done) / download.total);
        return html`
          <div class="progress-row">
            <progress max=${download.total} .value=${download.done}></progress>
            <span class="status">${percent}%</span>
          </div>
          <button
            class="moss-button"
            @click=${() => this.downloads.cancel(this.sender, this.offer)}
          >
            ${msg('Cancel')}
          </button>
        `;
      }
      case 'done':
        return html`
          ${status(msg('Received'))}
          <button class="moss-button" @click=${() => save(download.blob, this.offer.name)}>
            ${msg('Save')}
          </button>
        `;
      case 'failed':
        if (download.reason === 'unavailable') return status(msg('No longer available'));
        return html`
          ${status(this.senderOnline ? msg('Interrupted') : msg('Sender is offline'))}
          ${this._renderAccept(msg('Retry'))}
        `;
      case 'offered':
        return html`
          ${this.senderOnline
            ? html`<div class="status">${size}</div>`
            : status(msg('Sender is offline'))}
          ${this._renderAccept(msg('Accept'))}
        `;
    }
  }

  render() {
    return html`
      <file-name .name=${this.offer.name}></file-name>
      ${this._renderStatus()}
    `;
  }

  static styles = [
    mossStyles,
    css`
      :host {
        display: flex;
        flex-direction: column;
        gap: 4px;
        box-sizing: border-box;
        width: 220px;
        max-width: 100%;
        padding: 8px;
        margin: 4px 0;
        border-radius: 8px;
        font-size: 14px;
        background: var(--moss-color-surface-sunken);
        color: var(--moss-color-text);
      }
      .status {
        font-size: 12px;
        color: var(--moss-color-text-muted);
      }
      .progress-row {
        display: flex;
        align-items: center;
        gap: 6px;
      }
      progress {
        flex: 1;
        min-width: 0;
        accent-color: var(--moss-color-accent);
      }
      .moss-button {
        align-self: flex-start;
        padding: 4px 10px;
        border-radius: 8px;
        font-size: 13px;
      }
    `,
  ];
}

/** Moss only saves the file; opening it is up to the user. */
function save(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  // The download reads the URL after the click returns.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
