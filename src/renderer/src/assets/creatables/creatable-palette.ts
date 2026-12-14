import { customElement, state, query } from 'lit/decorators.js';
import { css, html, LitElement } from 'lit';
import { consume } from '@lit/context';
import { localized, msg, str } from '@lit/localize';
import { notify, notifyError, sharedStyles } from '@holochain-open-dev/elements';
import { v4 as uuidv4 } from 'uuid';

import '@shoelace-style/shoelace/dist/components/input/input.js';
import '@theweave/elements/dist/elements/weave-client-context.js';

import { decodeHashFromBase64, encodeHashToBase64 } from '@holochain/client';
import { DnaHash } from '@holochain/client';
import { CreatableResult, WAL } from '@theweave/api';
import { mossStoreContext } from '../../context.js';
import { MossStore } from '../../moss-store.js';
import './group-applets-creatables.js';
import '../pocket/wal-element.js';
import '../pocket/pocket-search.js';
import './creatable-view.js';
import '../../app/navigation/group-applets-row.js';
import '../../groups/elements/group-selector.js';

import { StoreSubscriber } from '@holochain-open-dev/stores';
import { mossStyles } from '../../shared-styles.js';
import { MossDialog } from '../../ui/moss-dialog.js';
import '../../ui/moss-dialog.js';
import { CreatableInfo } from './creatable-view.js';


/** */
@localized()
@customElement('creatable-palette')
export class CreatablePalette extends LitElement {
  @consume({ context: mossStoreContext })
  @state()
  _mossStore!: MossStore;

  @query('#creatable-dialog')
  _dialog!: MossDialog;

  @query('#creatable-view-dialog')
  _creatableViewDialog!: MossDialog | null;

  _groupsProfiles = new StoreSubscriber(
    this,
    () => this._mossStore.allGroupsProfiles,
    () => [this._mossStore],
  );

  @state()
  groupDnaHash: DnaHash | undefined;

  @state()
  _showCreatableView: CreatableInfo | undefined;

  @state()
  _activeDialogId: string | undefined;

  show(groupDnaHash: DnaHash | undefined) {
    this.groupDnaHash = groupDnaHash;
    this._dialog.show();
  }

  hide() {
    this._dialog.hide();
  }

  creatableWidth(width: string | undefined) {
    switch (width) {
      case 'medium':
        return '600px';
      case 'large':
        return '800px';
      default:
        return '31rem';
    }
  }

  creatableHeight(height: string | undefined) {
    switch (height) {
      case 'medium':
        return 'height: 400px;';
      case 'large':
        return 'height: 600px;';
      default:
        return '';
    }
  }

  async handleCreatableResponse(e: CustomEvent) {
    const creatableResult: CreatableResult = e.detail;
    if (this._creatableViewDialog) this._creatableViewDialog.hide();
    switch (creatableResult.type) {
      case 'error':
        notifyError(
          msg(
            str`Failed to create new ${this._showCreatableView?.creatable.label}: ${creatableResult.error}`,
          ),
        );
        console.error(
          'Failed to create new ',
          this._showCreatableView?.creatable.label,
          ': ',
          creatableResult.error,
        );
        this._activeDialogId = undefined;
        this._showCreatableView = undefined;
        return;
      case 'cancel':
        this._activeDialogId = undefined;
        this._showCreatableView = undefined;
        return;
      case 'success':
        this._mossStore.walToRecentlyCreated(creatableResult.wal);
        notify(msg(str`New ${this._showCreatableView?.creatable.label} created.`));
        this._mossStore.clearCreatableDialogResult(this._activeDialogId);
        this.dispatchEvent(
          new CustomEvent('open-wal', {
            detail: { wal: creatableResult.wal },
            bubbles: true,
            composed: true,
          }),
        );
        this._activeDialogId = undefined;
        this._showCreatableView = undefined;
        this._dialog.hide();
    }
  }

  async handleCreatableSelected(creatableInfo: CreatableInfo) {
    // Add groupHash to creatableInfo
    this._showCreatableView = {
      ...creatableInfo,
      groupHash: this.groupDnaHash,
    };
    this._activeDialogId = uuidv4();
    setTimeout(() => this._creatableViewDialog!.show());
  }

  walToPocket(wal: WAL) {
    console.log('Adding wal to clipboard: ', wal);
    this._mossStore.walToPocket(wal);
  }

  renderCreatables() {
    if (!this.groupDnaHash) return html`${msg('No group selected.')}`;
    return html`
      <group-context
        .groupDnaHash=${this.groupDnaHash}
        .debug=${true}
        style="display: flex; flex: 1;"
      >
        <group-applets-creatables
          @creatable-selected=${(e: { detail: CreatableInfo }) => {
            this.handleCreatableSelected(e.detail);
          }}
        ></group-applets-creatables>
      </group-context>
    `;
  }

  render() {
    return html`
      <moss-dialog
        id="creatable-dialog"
        width="890px"
        headerAlign="center"
      >
          <div slot="header">
            <img
              class="magic-wand"
              src="magic-wand.svg"
              style="width: 30px; height: 30px; margin-top: -3px; margin-right: 6px;"
              />
            <span>${msg('Create New Asset')}</span>
          </div>
        <div slot="content" class="column" style="align-items: center; position: relative;">
          <div class="row flex-1 items-center" style="width: 650px;">
            <span style="display: flex; flex: 1;"></span>
            <group-selector .groupDnaHashB64=${this.groupDnaHash ? encodeHashToBase64(this.groupDnaHash) : undefined}
              @group-selected=${(e) => {
                this.groupDnaHash = decodeHashFromBase64(e.detail);
              }}
            ></group-selector>
          </div>
          ${this.renderCreatables()}
          ${
            this._showCreatableView
              ? html`
                  <moss-dialog
                    id="creatable-view-dialog"
                    width=${this.creatableWidth(this._showCreatableView.creatable.width)}
                    contentPadding="24px 32px"
                    @sl-hide=${() => {
                      this._showCreatableView = undefined;
                    }}
                  >
                    <span slot="header"
                      >${msg('Create New')} ${this._showCreatableView.creatable.label}</span
                    >
                    <creatable-view
                      slot="content"
                      style="${this.creatableHeight(this._showCreatableView.creatable.height)}"
                      .creatableInfo=${this._showCreatableView}
                      .groupHash=${this._showCreatableView.groupHash}
                      .dialogId=${this._activeDialogId}
                      @creatable-response-received=${(e) => this.handleCreatableResponse(e)}
                    ></creatable-view>
                  </moss-dialog>
                `
              : html``
          }
      </moss-dialog>
    `;
  }

  static get styles() {
    return [
      mossStyles,
      sharedStyles,
      css`
        :host {
          display: flex;
        }

        /* The wand is white: dark on the light dialog, white on the dark one. */
        .magic-wand {
          filter: invert(100%);
        }
        :host-context(html[data-moss-color-scheme='dark']) .magic-wand {
          filter: none;
        }

        .creatable-item {
          border-radius: 5px;
          padding: 5px;
        }

        .creatable-item:hover {
          background: var(--sl-color-primary-200);
        }
      `,
    ];
  }
}
