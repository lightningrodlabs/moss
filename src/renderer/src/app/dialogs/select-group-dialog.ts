import { DnaHashB64, encodeHashToBase64 } from '@holochain/client';
import { consume } from '@lit/context';
import { localized, msg } from '@lit/localize';
import { css, html, LitElement } from 'lit';
import { customElement, query, state } from 'lit/decorators.js';
import { StoreSubscriber } from '@holochain-open-dev/stores';

import '@holochain-open-dev/elements/dist/elements/display-error.js';
import '../../ui/moss-dialog.js';
import '@shoelace-style/shoelace/dist/components/alert/alert.js';
import '@shoelace-style/shoelace/dist/components/select/select.js';
import '@shoelace-style/shoelace/dist/components/option/option.js';
import '@shoelace-style/shoelace/dist/components/button/button.js';
import '@shoelace-style/shoelace/dist/components/spinner/spinner.js';
import SlSelect from '@shoelace-style/shoelace/dist/components/select/select.js';
import { MossDialog } from '../../ui/moss-dialog.js';

import { mossStoreContext } from '../../context.js';
import { MossStore } from '../../moss-store.js';
import { mossStyles } from '../../shared-styles.js';

@localized()
@customElement('select-group-dialog')
export class SelectGroupDialog extends LitElement {
  @consume({ context: mossStoreContext })
  _mossStore!: MossStore;

  _groups = new StoreSubscriber(
    this,
    () => this._mossStore.allGroupsProfiles,
    () => [this._mossStore],
  );

  show() {
    this._selectedGroupDnaHash = undefined;
    if (this._groupSelector) {
      this._groupSelector.value = '';
    }
    this._dialog.show();
  }

  hide() {
    this._selectedGroupDnaHash = undefined;
    if (this._groupSelector) {
      this._groupSelector.value = '';
    }
    this._dialog.hide();
  }

  @state()
  _selectedGroupDnaHash: DnaHashB64 | undefined;

  @query('#group-selector')
  _groupSelector!: SlSelect;

  @query('#dialog')
  _dialog!: MossDialog;

  renderDialogContent() {
    switch (this._groups.value.status) {
      case 'pending':
        return html`<div class="row center-content" style="flex: 1">
          <sl-spinner style="font-size: 2rem"></sl-spinner>
        </div>`;
      case 'complete':
        const groups = Array.from(this._groups.value.value.entries());

        if (groups.length === 0) {
          return html`<div class="no-groups-note">
            ${msg('You need to create or join a Group before you can install Tools.')}
          </div>`;
        }

        let customGroupOrder = this._mossStore.persistedStore.groupOrder.value();

        return html`
          <sl-select
            id="group-selector"
            .placeholder=${msg('Select Group')}
            name="groupDnaHash"
            style="margin-top: 16px; margin-bottom: 20px;"
            @sl-input=${() => {
              this._selectedGroupDnaHash = this._groupSelector.value as string | undefined;
            }}
            placement="bottom"
            hoist
            required
          >
            ${groups
              .sort(
                ([a_hash, _a], [b_hash, _b]) =>
                  customGroupOrder!.indexOf(encodeHashToBase64(a_hash)) -
                  customGroupOrder!.indexOf(encodeHashToBase64(b_hash)),
              )
              .map(
                ([groupDnaHash, groupProfile]) => html`
                  <sl-option .value=${encodeHashToBase64(groupDnaHash)}>
                    <img
                      slot="prefix"
                      .src=${groupProfile?.icon_src}
                      alt="${groupProfile?.name}"
                      style="height: 16px; width: 16px"
                    />${groupProfile?.name}</sl-option
                  >
                `,
              )}
          </sl-select>
        `;

      case 'error':
        return html`<display-error
          .headline=${msg('Error fetching your groups')}
          .error=${this._groups.value.error}
        ></display-error>`;
    }
  }

  render() {
    return html`<moss-dialog id="dialog" width="480px" contentPadding="32px 40px">
      <span slot="header">${msg('Select Group')}</span>
      <div slot="content">${msg('Select the Group to which to add an instance of this Tool:')}</div>
      <div slot="content" class="column" style="margin-top: 10px;">
        ${this.renderDialogContent()}
        <sl-button
          ?disabled=${!this._selectedGroupDnaHash}
          variant="primary"
          @click=${() => {
            this.dispatchEvent(
              new CustomEvent('installation-group-selected', {
                detail: this._selectedGroupDnaHash,
                bubbles: true,
                composed: true,
              }),
            );
          }}
          @keyup=${(e: KeyboardEvent) => {
            if (e.key === 'Enter' || e.code === '32') {
              this.dispatchEvent(
                new CustomEvent('installation-group-selected', {
                  detail: this._selectedGroupDnaHash,
                  bubbles: true,
                  composed: true,
                }),
              );
            }
          }}
          >Next</sl-button
        >
      </div>
    </moss-dialog>`;
  }

  static styles = [
    mossStyles,
    css`
      .no-groups-note {
        font-weight: 600;
        font-size: 13px;
        line-height: 16px;
        text-align: center;
        padding: 4px 8px;
      }
    `,
  ];
}
