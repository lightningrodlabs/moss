import { css, html, LitElement } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { localized, msg, str } from '@lit/localize';
import { StoreSubscriber } from '@holochain-open-dev/stores';
import { consume } from '@lit/context';

import '@shoelace-style/shoelace/dist/components/icon-button/icon-button.js';
import '@shoelace-style/shoelace/dist/components/tooltip/tooltip.js';
import '@shoelace-style/shoelace/dist/components/alert/alert.js';
import '@shoelace-style/shoelace/dist/components/icon/icon.js';

import { WAL, weaveUrlFromWal } from '@theweave/api';

import { mossStyles } from '../../shared-styles.js';
import { mossStoreContext } from '../../context.js';
import { MossStore } from '../../moss-store.js';
import { mdiShareVariantOutline } from '@mdi/js';
import { notify, wrapPathInSvg } from '@holochain-open-dev/elements';
import { stringifyWal } from '@theweave/api';
import { walDisplayState } from './wal-state.js';

@localized()
@customElement('wal-element')
export class WalElement extends LitElement {
  @consume({ context: mossStoreContext })
  @state()
  _mossStore!: MossStore;

  @property()
  wal!: WAL;

  @property()
  selectTitle: string | undefined;

  // async copyHrl() {
  //   const url = `https://theweave.social/wal?weave-0.16://hrl/${encodeHashToBase64(
  //     this.hrl[0]
  //   )}/${encodeHashToBase64(this.hrl[1])}`;
  //   await navigator.clipboard.writeText(url);

  //   notify(msg("Link copied to the clipboard."));
  // }

  assetInfo = new StoreSubscriber(
    this,
    () => this._mossStore.assetInfo.get(stringifyWal(this.wal)),
    () => [this.wal],
  );

  handleClick() {
    this.dispatchEvent(
      new CustomEvent('wal-selected', {
        detail: {
          wal: this.wal,
        },
      }),
    );
  }

  renderShareAndRemoveBtns() {
    return html`
              <sl-tooltip .content=${msg('Copy URL')}>
            <div
              class="row share"
              tabindex="0"
              @click=${async () => {
                const weaveUrl = weaveUrlFromWal(this.wal, false);
                await navigator.clipboard.writeText(weaveUrl);
                notify(msg('URL copied.'));
              }}
              @keypress=${async (e: KeyboardEvent) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  const weaveUrl = weaveUrlFromWal(this.wal, false);
                  await navigator.clipboard.writeText(weaveUrl);
                  notify(msg('URL copied.'));
                }
              }}
            >
                <sl-icon .src=${wrapPathInSvg(mdiShareVariantOutline)}><sl-icon>
            </div>
          </sl-tooltip>

          <sl-tooltip .content=${msg('Remove from Pocket')}>
            <div
              class="row clear"
              tabindex="0"
              @click=${() => {
                this._mossStore.removeWalFromPocket(this.wal);
                this.dispatchEvent(new CustomEvent('wal-removed', {}));
              }}
              @keypress=${async (e: KeyboardEvent) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  this._mossStore.removeWalFromPocket(this.wal);
                  this.dispatchEvent(new CustomEvent('wal-removed', {}));
                }
              }}
            >
              X
            </div>
          </sl-tooltip>
    `;
  }

  renderUnavailable(text: string, tooltip: string) {
    return html` <div class="row element" title=${weaveUrlFromWal(this.wal)}>
      <sl-tooltip .content=${tooltip}>
        <div
          class="row disabled"
          style="align-items: center; padding: 0; margin: 0; cursor: default; opacity: 0.5;"
          tabindex="0"
        >
          <div class="row title-container">${text}</div>
        </div>
      </sl-tooltip>
      ${this.renderShareAndRemoveBtns()}
    </div>`;
  }

  /** The error behind the current asset info status, with its stack. */
  private rawError(): unknown {
    const status = this.assetInfo.value;
    return status.status === 'error' ? status.error : undefined;
  }

  render() {
    const state = walDisplayState(this.assetInfo.value);
    switch (state.kind) {
      case 'loading':
        return html` <div class="row element" title=${weaveUrlFromWal(this.wal)}>
          <sl-tooltip .content=${msg('Loading...')}>
            <div
              class="row disabled"
              style="align-items: center; padding: 0; margin: 0; margin-left: 3px;cursor: default; opacity: 0.5;"
              tabindex="0"
            >
              <div class="row title-container">${msg('Loading...')}</div>
            </div>
          </sl-tooltip>
          ${this.renderShareAndRemoveBtns()}
        </div>`;
      case 'tool-disabled':
        return this.renderUnavailable(
          msg('Tool is disabled'),
          msg('Enable the Tool to see this item.'),
        );
      case 'tool-unavailable':
        return this.renderUnavailable(
          msg('Tool is not open'),
          msg("Open the Tool's group to see this item."),
        );
      case 'tool-not-responding':
        console.error('Tool did not respond with asset info for WAL element: ', this.rawError());
        return this.renderUnavailable(msg('Tool is not responding'), state.detail);
      case 'not-found':
        return this.renderUnavailable(
          msg('Item not found'),
          msg('The Tool does not know this item. It may not have synchronized yet.'),
        );
      case 'error':
        console.error('Failed to get asset info for WAL element: ', this.rawError());
        return this.renderUnavailable(msg('Error'), state.detail);
      case 'ready':
        return html`
          <div class="row element" title=${weaveUrlFromWal(this.wal)}>
            <sl-tooltip .content=${this.selectTitle ?? msg('Select')}>
              <div
                class="row open"
                style="align-items: center; padding: 0; margin: 0;"
                tabindex="0"
                @click=${() => this.handleClick()}
                @keypress.enter=${() => this.handleClick()}
              >
                <div class="row icon-container">
                  <sl-icon
                    style="height: 30px; width: 30px; border-radius: 5px 0 0 5px;"
                    .src=${state.iconSrc}
                    alt=${msg(str`${state.name} entry type icon`)}
                  ></sl-icon>
                </div>
                <div class="row title-container">${state.name}</div>
              </div>
            </sl-tooltip>
            ${this.renderShareAndRemoveBtns()}
          </div>
        `;
    }
  }

  static styles = [
    mossStyles,
    css`
      .element {
        flex: 1;
        align-items: center;
        background: var(--moss-color-surface-sunken);
        color: var(--moss-color-text);
        border-radius: 8px;
        box-shadow: 0 0 5px black; /* color-check-ignore: shadow */
        cursor: pointer;
      }

      .icon-container {
        width: 40px;
        align-items: center;
        justify-content: center;
      }

      .title-container {
        padding: 0 15px 0 5px;
        /* background: #dbdbdb; */
        align-items: center;
        height: 40px;
        flex: 1;
        font-size: 18px;
      }

      .disabled {
        border-radius: 8px 0 0 8px;
      }

      .open {
        border-radius: 8px 0 0 8px;
      }

      .open:hover {
        background: var(--moss-color-surface-hover);
      }

      /* The share and clear buttons stay light in both schemes, so their marks stay dark. */
      .share,
      .clear {
        color: #151a11; /* color-check-ignore: on fixed light buttons */
      }

      .share {
        background: #a1f374; /* color-check-ignore: a fixed light button */
        align-items: center;
        justify-content: center;
        height: 40px;
        font-weight: bold;
        width: 40px;
        cursor: pointer;
      }

      .share:hover {
        background: #c8ffaa; /* color-check-ignore: a fixed light button */
      }

      .clear {
        background: #ffdbdb; /* color-check-ignore: a fixed light button */
        align-items: center;
        justify-content: center;
        height: 40px;
        font-weight: bold;
        width: 40px;
        border-radius: 0 8px 8px 0;
        cursor: pointer;
      }
      .clear:hover {
        background: #eaabab; /* color-check-ignore: a fixed light button */
      }
    `,
  ];
}
