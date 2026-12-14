import { customElement, state, property } from 'lit/decorators.js';
import { css, html, LitElement } from 'lit';
import { consume } from '@lit/context';
import { localized } from '@lit/localize';
import { sharedStyles } from '@holochain-open-dev/elements';

import '@shoelace-style/shoelace/dist/components/input/input.js';
import '@theweave/elements/dist/elements/weave-client-context.js';

import { DnaHash } from '@holochain/client';
import { AppletHash, CreatableName, CreatableType } from '@theweave/api';

import { mossStoreContext } from '../../context.js';
import { MossStore } from '../../moss-store.js';
import '../pocket/wal-element.js';
import '../pocket/pocket-search.js';
import { Unsubscriber } from '@holochain-open-dev/stores';

export type CreatableInfo = {
  appletHash: AppletHash;
  creatableName: CreatableName;
  creatable: CreatableType;
  groupHash: DnaHash | undefined;
};

/** */
@localized()
@customElement('creatable-view')
export class CreatableView extends LitElement {
  @consume({ context: mossStoreContext })
  @state()
  _mossStore!: MossStore;

  @property()
  dialogId!: string;

  @property()
  creatableInfo!: CreatableInfo;

  @property()
  groupHash: DnaHash | undefined;

  @state()
  _unsubscribe: Unsubscriber | undefined;

  updateStoreSubscriber() {
    if (this._unsubscribe) this._unsubscribe();
    this._unsubscribe = this._mossStore.creatableDialogResult(this.dialogId).subscribe((value) => {
      if (value) {
        this.dispatchEvent(
          new CustomEvent('creatable-response-received', {
            detail: value,
            composed: true,
          }),
        );
      }
    });
  }

  disconnectedCallback(): void {
    if (this._unsubscribe) this._unsubscribe();
  }

  render() {
    this.updateStoreSubscriber();
    return html`
      <applet-view
        style="flex: 1"
        .appletHash=${this.creatableInfo.appletHash}
        .groupHash=${this.groupHash}
        .view=${{
          type: 'creatable',
          creatableName: this.creatableInfo.creatableName,
          dialogId: this.dialogId,
          // resolve and reject functions are not relevant for the query string
        }}
      >
      </applet-view>
    `;
  }

  static get styles() {
    return [
      sharedStyles,
      css`
        :host {
          display: flex;
        }
      `,
    ];
  }
}
