import { customElement, property, state } from 'lit/decorators.js';
import { css, html, LitElement, PropertyValues } from 'lit';
import { consume } from '@lit/context';
import { localized, msg, str } from '@lit/localize';
import { sharedStyles } from '@holochain-open-dev/elements';

import '@holochain-open-dev/elements/dist/elements/display-error.js';
import '@shoelace-style/shoelace/dist/components/skeleton/skeleton.js';
import '@shoelace-style/shoelace/dist/components/menu/menu.js';
import '@shoelace-style/shoelace/dist/components/menu-item/menu-item.js';
import '@shoelace-style/shoelace/dist/components/dropdown/dropdown.js';
import '@shoelace-style/shoelace/dist/components/input/input.js';
import '@shoelace-style/shoelace/dist/components/tooltip/tooltip.js';

import '../../applets/elements/applet-title.js';

import { AssetLocationAndInfo, GroupProfile, WAL, WeaveClient, WeaveServices } from '@theweave/api';
import { DnaHash } from '@holochain/client';
import { MossSearchHit, walToOpen } from '../../search/search-hits.js';
import { getAppletsInfosAndGroupsProfiles, weaveClientContext } from '@theweave/elements';

/**
 * @element search-entry
 * @fires entry-selected - Fired when the user selects some entry. Detail will have this shape: { hrl, context }
 */
@localized()
@customElement('search-result-element')
export class SearchResultElement extends LitElement {
  /** Form field properties */

  @consume({ context: weaveClientContext, subscribe: true })
  @property()
  weaveClient!: WeaveClient | WeaveServices;

  @property({ attribute: false })
  hit!: MossSearchHit;

  @state()
  _assetInfo: AssetLocationAndInfo | undefined;

  @state()
  _groupProfiles: ReadonlyMap<DnaHash, GroupProfile> | undefined;

  @state()
  _loading = true;

  updated(changedProperties: PropertyValues<this>) {
    if (changedProperties.has('hit')) void this.loadHit(this.hit);
  }

  /**
   * Fills the row for `hit`. The name and icon come from the hit when the Tool sent them,
   * and from a request to the Tool otherwise.
   */
  async loadHit(hit: MossSearchHit) {
    this._groupProfiles = undefined;
    this._assetInfo = hit.assetInfo
      ? { appletHash: hit.appletHash, assetInfo: hit.assetInfo }
      : undefined;
    this._loading = !this._assetInfo;
    if (!this._assetInfo) {
      const assetInfo = await this.weaveClient.assets.assetInfo(hit.wal);
      if (this.hit !== hit) return;
      this._assetInfo = assetInfo;
      this._loading = false;
    }
    const { groupsProfiles } = await getAppletsInfosAndGroupsProfiles(
      this.weaveClient as WeaveClient,
      [hit.appletHash],
    );
    if (this.hit !== hit) return;
    this._groupProfiles = groupsProfiles;
  }

  /** Shows the first match of the hit and how many more matches the item has. */
  renderSnippet() {
    const match = this.hit.matches?.[0];
    if (!match) return html``;
    const more = (this.hit.matchCount ?? 1) - 1;
    const { snippet, label } = match;
    return html`
      <div class="row snippet">
        <span class="snippet-text"
          >${label
            ? html`<span class="snippet-label">${label}</span>`
            : html``}${snippet.before}<span class="snippet-match">${snippet.match}</span
          >${snippet.after}</span
        >
        ${more > 0 ? html`<span class="snippet-more">${msg(str`+${more} more`)}</span>` : html``}
      </div>
    `;
  }

  onCopyToClipboard(wal: WAL) {
    this.dispatchEvent(
      new CustomEvent('wal-to-pocket', {
        detail: {
          wal,
        },
        bubbles: true,
        composed: true,
      }),
    );
  }

  render() {
    return html`
      <sl-menu-item style="flex: 1;" .wal=${this.hit.wal} .openWal=${walToOpen(this.hit)}>
        ${this._assetInfo
          ? html`
              <sl-icon
                slot="prefix"
                .src=${this._assetInfo.assetInfo.icon_src}
                style="margin-right: 16px"
              ></sl-icon>

              <div class="row" style="align-items: center; flex: 1;">
                <div class="column result-text">
                  <span class="result-name">${this._assetInfo.assetInfo.name}</span>
                  ${this.renderSnippet()}
                </div>
                ${this._assetInfo
                  ? html`
                      <span class="placeholder">&nbsp;${msg('in')}&nbsp;</span>
                      <applet-title
                        style="font-weight: bold;"
                        .appletHash=${this._assetInfo.appletHash}
                      ></applet-title>
                    `
                  : html``}
                ${this._groupProfiles
                  ? html`
                      <span class="placeholder">&nbsp;${msg('of')}&nbsp;</span>
                      ${Array.from(this._groupProfiles.values()).map(
                        (profile) => html`
                          <sl-tooltip content="${profile.name}" hoist position="top">
                            <img
                              .src=${profile.icon_src}
                              alt=${`Group icon of group ${profile.name}`}
                              style="height: 24px; width: 24px; margin-right: 4px; border-radius: 50%" />
                            <sl-tooltip> </sl-tooltip
                          ></sl-tooltip>
                        `,
                      )}
                    `
                  : html``}
              </div>
            `
          : this._loading
            ? html`<span style="flex: 1;">${msg('loading...')}</span>`
            : html`<span style="flex: 1;">[${msg('unknown asset')}]</span>`}
        <div
          slot="suffix"
          tabindex="0"
          @click=${(e) => {
            e.stopPropagation();
            this.onCopyToClipboard(this.hit.wal);
          }}
          @keypress=${(e: KeyboardEvent) => {
            if (e.key === 'Enter') {
              e.stopPropagation();
              this.onCopyToClipboard(this.hit.wal);
            }
          }}
        >
          <sl-tooltip content="${msg('Add to Pocket')}" m placement="right" hoist>
            <div class="row center-content to-clipboard">
              <img src="add-to-pocket.svg" style="height: 26px;" />
            </div>
          </sl-tooltip>
        </div>
      </sl-menu-item>
    `;
  }

  static get styles() {
    return [
      sharedStyles,
      css`
        :host {
          display: flex;
        }

        sl-menu-item {
          min-width: 0;
        }

        sl-menu-item::part(label) {
          min-width: 0;
          overflow: hidden;
        }

        .result-text {
          flex: 1;
          min-width: 0;
        }

        .result-name,
        .snippet-text {
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
        }

        .snippet {
          font-size: 0.8em;
          opacity: 0.7;
        }

        .snippet-text {
          min-width: 0;
        }

        .snippet-label {
          font-style: italic;
          margin-right: 6px;
        }

        .snippet-match {
          font-weight: bold;
        }

        .snippet-more {
          flex: none;
          margin-left: 8px;
          white-space: nowrap;
        }

        .to-clipboard {
          background: #2eb2d7; /* color-check-ignore: a fixed light button */
          color: #151a11; /* color-check-ignore: a fixed light button */
          border-radius: 5px;
          box-shadow: 0 0 3px black; /* color-check-ignore: shadow */
        }

        .to-clipboard:hover {
          background: #7fd3eb; /* color-check-ignore: a fixed light button */
        }
      `,
    ];
  }
}
