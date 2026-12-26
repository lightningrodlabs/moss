import { customElement, state, query } from 'lit/decorators.js';
import { css, html, LitElement } from 'lit';
import { consume } from '@lit/context';
import { localized, msg } from '@lit/localize';
import { sharedStyles, wrapPathInSvg } from '@holochain-open-dev/elements';

import '@shoelace-style/shoelace/dist/components/input/input.js';
import '@theweave/elements/dist/elements/weave-client-context.js';

import { EntryHash } from '@holochain/client';
import { DnaHash } from '@holochain/client';
import { AppletInfo, AssetLocationAndInfo, GroupProfile, WAL, deStringifyWal } from '@theweave/api';
import { mossStoreContext } from '../../context.js';
import { MossStore, WalInPocket } from '../../moss-store.js';
import { buildHeadlessWeaveClient } from '../../applets/applet-host.js';
import './wal-element.js';
import './wal-created-element.js';
import './pocket-search.js';
import { PocketSearch } from './pocket-search.js';
import { PocketLayout, PocketMode, pocketLayout } from './pocket-layout.js';
import { mdiDelete } from '@mdi/js';
import { mossStyles } from '../../shared-styles.js';
import { MossDialog } from '../../ui/moss-dialog.js';
import '../../ui/moss-dialog.js';

export interface SearchResult {
  hrlsWithInfo: Array<[WAL, AssetLocationAndInfo]>;
  groupsProfiles: ReadonlyMap<DnaHash, GroupProfile>;
  appletsInfos: ReadonlyMap<EntryHash, AppletInfo>;
}

export type { PocketMode };

/**
 * The dialog for finding, saving and picking assets. Its mode decides which of
 * the search field, the Pocket content and the creation entry it shows.
 *
 * @element moss-pocket
 * @fires open-wal - The user chose an asset to open. Detail: { wal }
 * @fires wal-selected - The user picked an asset for a Tool. Detail: { wal }
 * @fires open-wurl - The user entered a weave URL to open. Detail: { wurl }
 */
@localized()
@customElement('moss-pocket')
export class MossPocket extends LitElement {
  @consume({ context: mossStoreContext })
  @state()
  _mossStore!: MossStore;

  @query('#pocket-dialog')
  _dialog!: MossDialog;

  @query('#pocket-search')
  _searchField!: PocketSearch | null;

  @state()
  mode: PocketMode = 'pocket';

  /** The mode of the dialog while it is on screen. */
  get openMode(): PocketMode | undefined {
    return this._dialog?.open ? this.mode : undefined;
  }

  private get _layout(): PocketLayout {
    return pocketLayout(this.mode);
  }

  /** Resolves when the close that hide() started is over. */
  private _hiding: Promise<void> = Promise.resolve();

  @state()
  pocketContent: Array<WalInPocket> = [];

  @state()
  recentlyCreatedContent: Array<string> = [];

  async show(mode: PocketMode) {
    this.loadPocketContent();
    this.recentlyCreatedContent = this._mossStore.persistedStore.recentlyCreated.value().reverse();
    // A dialog that is opened while it still closes ends up closed.
    await this._hiding;
    this.mode = mode;
    // The search field exists only after the render for the new mode.
    await this.updateComplete;
    // The dialog takes the focus while it opens, so the field gets it afterwards.
    await this._dialog.show();
    this._searchField?.focus();
  }

  hide() {
    this._hiding = this._dialog.hide();
  }

  requestCreate() {
    this.dispatchEvent(
      new CustomEvent('open-creatable-palette', {
        bubbles: true,
        composed: true,
      }),
    );
  }

  loadPocketContent() {
    this.pocketContent = this._mossStore.persistedStore.pocket.value();
  }

  clearPocket() {
    this._mossStore.clearPocket();
    this.pocketContent = [];
  }

  removeWalFromPocket(wal: WAL) {
    this._mossStore.removeWalFromPocket(wal);
    this.loadPocketContent();
  }

  handleWalSelected(e: { detail: { wal: WAL }; target: { reset: () => void } }) {
    switch (this._layout.action) {
      case 'open':
        this.dispatchEvent(
          new CustomEvent('open-wal', {
            detail: e.detail,
            bubbles: true,
            composed: true,
          }),
        );
        break;
      case 'select':
        this.dispatchEvent(
          new CustomEvent('wal-selected', {
            detail: e.detail,
            bubbles: true,
            composed: true,
          }),
        );
        break;
    }
    try {
      // if the event target was the search bar
      e.target.reset();
    } catch (e) {
      // ignore
    }
    this.hide();
  }

  handleOpenWurl(e: { detail: { wurl: string }; target: { reset: () => void } }) {
    this.dispatchEvent(
      new CustomEvent('open-wurl', {
        detail: {
          wurl: e.detail.wurl,
        },
        bubbles: true,
        composed: true,
      }),
    );
    try {
      // if the event target was the search bar
      e.target.reset();
    } catch (e) {
      // ignore
    }
    this.hide();
  }

  render() {
    const layout = this._layout;
    const selectTitle = layout.action === 'open' ? msg('Open') : undefined;
    return html`
      <moss-dialog
        id="pocket-dialog"
        width="890px"
        noHeader="true"
        style="${this.mode == 'select-no-create' ? 'z-index: 1000' : ''}"
        @sl-initial-focus=${(e: { preventDefault: () => void }) => {
          if (!this._searchField) return;
          e.preventDefault();
          this._searchField.focus();
        }}
        @sl-hide=${(e: CustomEvent) => {
          // https://github.com/shoelace-style/shoelace/issues/1161
          // prevent sl-hide events from contained elements from bubbling since sl-hide is used to
          // cancel userSelectHrl
          if (e.target !== e.currentTarget) {
            e.stopPropagation();
          }
        }}
      >
        <div slot="content" style="align-items: center; position: relative; padding-bottom: 30px;">
          ${layout.pocketContent && this.pocketContent.length > 0
            ? html`
                <div style="position: absolute; bottom: -10px; left: -10px; ">
                  <sl-button
                    class="clear-pocket"
                    variant="text"
                    size="small"
                    @click=${() => this.clearPocket()}
                    ><sl-icon slot="prefix" .src=${wrapPathInSvg(mdiDelete)}></sl-icon> Clear
                    Pocket</sl-button
                  >
                </div>
              `
            : ``}
          ${layout.title
            ? html`<div style="font-size: 25px; margin-bottom: 30px;">${msg('Select Asset:')}</div>`
            : html``}
          ${layout.shortcut
            ? html`<div
                class="shortcut-hint"
                style="position: absolute; bottom: -10px; right: -10px; color: var(--sl-color-secondary-950);"
              >
                <span
                  style="background: var(--moss-color-surface-muted); padding: 2px 5px; border-radius: 4px; color: var(--moss-color-text);"
                  >${layout.shortcut}</span
                >
                ${this.mode === 'search' ? msg('to search') : msg('to open the Pocket')}
              </div>`
            : html``}
          ${layout.search
            ? html`
                <weave-client-context .weaveClient=${buildHeadlessWeaveClient(this._mossStore)}>
                  <pocket-search
                    id="pocket-search"
                    field-label=""
                    .mode=${layout.action}
                    .hitsToPocket=${layout.hitsToPocket}
                    @entry-selected=${(e) => this.handleWalSelected(e)}
                    @open-wurl=${(e) => this.handleOpenWurl(e)}
                  ></pocket-search>
                </weave-client-context>
              `
            : html``}
          ${layout.createNew
            ? html`
                <sl-button
                  variant="primary"
                  style="margin-top: 10px;"
                  @click=${() => this.requestCreate()}
                >
                  <div class="row" style="align-items: center;">
                    <img src="magic-wand.svg" style="height: 20px; margin-right: 4px;" />
                    <div>${msg('Create New')}</div>
                  </div>
                </sl-button>
              `
            : html``}
          ${layout.recentlyCreated && this.recentlyCreatedContent.length > 0
            ? html`
                <div
                  class="row recently-created"
                  style="font-size: 25px; margin-top: 30px; align-items: center;"
                >
                  <img
                    src="magic-wand.svg"
                    style="height: 45px; margin-right: 10px; margin-bottom: 10px;"
                  />
                  ${msg('Recently created:')}
                </div>
                <div class="row" style="margin-top: 30px; flex-wrap: wrap;">
                  ${this.recentlyCreatedContent.length > 0
                    ? this.recentlyCreatedContent.map(
                        (walStringified) => html`
                          <wal-created-element
                            .wal=${deStringifyWal(walStringified)}
                            .selectTitle=${selectTitle}
                            @added-to-pocket=${() => this.loadPocketContent()}
                            @wal-selected=${(e) => this.handleWalSelected(e)}
                            style="margin: 0 7px 7px 0;"
                          ></wal-created-element>
                        `,
                      )
                    : html`${msg(
                        'Nothing in your pocket. Watch out for pocket icons to add things to your pocket.',
                      )}`}
                </div>
              `
            : html``}
          ${layout.pocketContent
            ? html` <div
                  class="row pocket-content"
                  style="font-size: 25px; margin-top: 30px; align-items: center;"
                >
                  <img src="pocket_black.png" style="height: 38px; margin-right: 10px;" />
                  ${msg('In Your Pocket:')}
                </div>
                <div class="row" style="margin-top: 30px; flex-wrap: wrap;">
                  ${this.pocketContent.length > 0
                    ? this.pocketContent
                        .sort((wal_a, wal_b) => wal_b.addedAt - wal_a.addedAt)
                        .map(
                          (walInPocket) => html`
                            <wal-element
                              .wal=${deStringifyWal(walInPocket.wal)}
                              .selectTitle=${selectTitle}
                              @wal-removed=${() => this.loadPocketContent()}
                              @wal-selected=${(e) => this.handleWalSelected(e)}
                              style="margin: 0 7px 7px 0;"
                            ></wal-element>
                          `,
                        )
                    : html`${msg(
                        'Nothing in your pocket. Watch out for pocket icons to add things to your pocket.',
                      )}`}
                </div>`
            : html``}
        </div>
      </moss-dialog>
    `;
  }

  static get styles() {
    return [
      mossStyles,
      sharedStyles,
      css`
        :host-context(html[data-moss-color-scheme='dark']) img[src='pocket_black.png'] {
          filter: invert(1);
        }

        :host {
          display: flex;
        }

        sl-button.clear-pocket::part(base) {
          color: var(--sl-color-primary-600);
        }

        sl-button.clear-pocket::part(base):hover {
          color: var(--sl-color-primary-900);
        }
      `,
    ];
  }
}
