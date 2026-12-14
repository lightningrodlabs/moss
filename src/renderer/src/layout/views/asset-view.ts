import { StoreSubscriber } from '@holochain-open-dev/stores';
import { consume } from '@lit/context';
import { localized, msg } from '@lit/localize';
import { css, html, LitElement } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { notify, notifyError, wrapPathInSvg } from '@holochain-open-dev/elements';
import { mdiHomeImportOutline, mdiOpenInNew, mdiShareVariantOutline } from '@mdi/js';

import '@shoelace-style/shoelace/dist/components/spinner/spinner.js';
import '@holochain-open-dev/elements/dist/elements/display-error.js';
import '@theweave/elements/dist/elements/share-wal.js';
import '@theweave/elements/dist/elements/weave-client-context.js';

import { WAL, weaveUrlFromWal } from '@theweave/api';

import { mossStoreContext } from '../../context.js';
import { DnaLocation, EntryDefLocation } from '../../processes/hrl/locate-hrl.js';
import { mossStyles } from '../../shared-styles.js';
import { MossStore } from '../../moss-store.js';
import './applet-view.js';
import { buildHeadlessWeaveClient } from '../../applets/applet-host.js';
import { CellType } from '@holochain/client';
import { openWalInWindow } from '../../utils.js';

@localized()
@customElement('asset-view')
export class AssetView extends LitElement {
  @consume({ context: mossStoreContext, subscribe: true })
  _mossStore!: MossStore;

  /**
   * REQUIRED. The Hrl of the entry to render
   */
  @property()
  wal!: WAL;

  location = new StoreSubscriber(
    this,
    () => this._mossStore.hrlLocations.get(this.wal.hrl[0])!.get(this.wal.hrl[1])!,
    () => [this.wal],
  );

  jumpToApplet() {
    if (this.location.value.status !== 'complete' || this.location.value.value === undefined) {
      console.error('Asset location not defined (yet).');
      notifyError(msg('Failed to jump to Tool (see console for details).'));
    } else {
      this.dispatchEvent(
        new CustomEvent('jump-to-applet', {
          detail: {
            applet: this.location.value.value.dnaLocation.appletHash,
            wal: this.wal,
          },
          bubbles: true,
          composed: true,
        }),
      );
    }
  }

  async openInWindow() {
    return openWalInWindow(this.wal, this._mossStore);
  }

  async copyWal() {
    await navigator.clipboard.writeText(weaveUrlFromWal(this.wal));

    notify(msg('URL copied to clipboard.'));
  }

  renderGroupView(dnaLocation: DnaLocation, entryTypeLocation?: EntryDefLocation) {
    // Extract the group DNA hash from the appInfo
    const groupCell = dnaLocation.appInfo.cell_info['group']?.find(
      (cellInfo) => cellInfo.type === CellType.Provisioned,
    );
    const groupHash = groupCell?.value.cell_id[0];

    return html`<applet-view
        style="flex: 1"
        .appletHash=${dnaLocation.appletHash}
        .groupHash=${groupHash}
        .hostColor=${'var(--moss-color-surface-sunken)'}
        .location=${'side'}
        .view=${{
          type: 'asset',
          wal: this.wal,
          recordInfo: entryTypeLocation
            ? {
                roleName: dnaLocation.roleName,
                integrityZomeName: entryTypeLocation.integrity_zome,
                entryType: entryTypeLocation.entry_def,
              }
            : undefined,
        }}
      ></applet-view>
      <div id="we-toolbar" class="column toolbar">
        <weave-client-context .weaveClient=${buildHeadlessWeaveClient(this._mossStore)}>
          <sl-tooltip content=${msg('Open in Window')}>
            <div
              class="row btn toolbar-btn"
              style="font-size: 28px"
              tabindex="0"
              @click=${() => this.openInWindow()}
              @keypress=${(e: KeyboardEvent) => {
                if (e.key === 'Enter') {
                  this.openInWindow();
                }
              }}
            >
              <sl-icon .src=${wrapPathInSvg(mdiOpenInNew)}></sl-icon>
            </div>
          </sl-tooltip>
          <sl-tooltip content=${msg('Jump to parent Tool')}>
            <div
              class="row btn toolbar-btn"
              tabindex="0"
              @click=${() => this.jumpToApplet()}
              @keypress=${(e: KeyboardEvent) => {
                if (e.key === 'Enter') {
                  this.jumpToApplet();
                }
              }}
            >
              <sl-icon .src=${wrapPathInSvg(mdiHomeImportOutline)}></sl-icon>
            </div>
          </sl-tooltip>

          <sl-tooltip content=${msg('Add to Pocket')}>
            <div
              class="row btn toolbar-btn"
              tabindex="0"
              @click=${() => this._mossStore.walToPocket(this.wal)}
              @keypress=${(e: KeyboardEvent) => {
                if (e.key === 'Enter') {
                  this._mossStore.walToPocket(this.wal);
                }
              }}
            >
              <div class="pocket-mark"></div>
            </div>
          </sl-tooltip>
          <sl-tooltip .content=${msg('Share')}>
            <div
              class="row btn toolbar-btn"
              tabindex="0"
              @click=${() => this.copyWal()}
              @keypress=${(e: KeyboardEvent) => {
                if (e.key === 'Enter') {
                  this.copyWal();
                }
              }}
            >
              <sl-icon
                .src=${wrapPathInSvg(mdiShareVariantOutline)}
                style="padding-right: 10%;"
              ></sl-icon>
            </div>
          </sl-tooltip>
        </weave-client-context>
      </div> `;
  }

  render() {
    switch (this.location.value.status) {
      case 'pending':
        return html`<div class="row center-content" style="flex: 1">
          <sl-spinner style="font-size: 2rem"></sl-spinner>
        </div>`;
      case 'error':
        return html`<display-error
          .headline=${msg('Error fetching the entry')}
          .error=${this.location.value.error}
        ></display-error>`;
      case 'complete':
        if (this.location.value.value === undefined)
          return html`<span>${msg('Asset not found.')}</span>`;

        return this.renderGroupView(
          this.location.value.value.dnaLocation,
          this.location.value.value.entryDefLocation,
        );
    }
  }

  static styles = [
    css`
      :host {
        display: flex;
        flex: 1;
        min-width: 0;
      }

      .btn {
        align-items: center;
        justify-content: center;
        background: var(--bg-color, var(--moss-color-surface));
        padding: 9px;
        border-radius: 50%;
        box-shadow: 1px 1px 3px #6b6b6b; /* color-check-ignore: shadow */
        cursor: pointer;
      }

      .btn:hover {
        background: var(--bg-color-hover, var(--moss-color-surface-muted));
      }

      .toolbar {
        position: absolute;
        bottom: 30px;
        right: 0;
        padding: 10px;
        border-radius: 20px 0 0 20px;
        background: color-mix(in srgb, var(--moss-color-accent) 30%, transparent);
        box-shadow: 0 0 6px color-mix(in srgb, var(--moss-color-accent) 30%, transparent);
      }

      /* The pocket picture is used as a mask, so the mark takes the color of the button's icons. */
      .pocket-mark {
        height: 35px;
        width: 35px;
        background: currentColor;
        mask: url('pocket_white.png') center / contain no-repeat;
      }

      .toolbar-btn {
        font-size: 36px;
        --bg-color: var(--moss-color-button-bg);
        --bg-color-hover: var(--moss-color-button-bg-hover);
        color: var(--moss-color-text-on-accent);
        --icon-color: var(--moss-color-text-on-accent);
        margin: 3px 0;
        height: 34px;
        width: 34px;
      }
    `,
    mossStyles,
  ];
}
