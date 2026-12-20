import { css, html, LitElement, nothing, svg } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import type { PropertyValues } from 'lit';
import { consume } from '@lit/context';
import { localized, msg, str } from '@lit/localize';
import {
  AssetLocationAndInfo,
  WAL,
  WeaveClient,
  WeaveServices,
  weaveUrlFromWal,
} from '@theweave/api';
import '@shoelace-style/shoelace/dist/components/tooltip/tooltip.js';
import { weaveClientContext } from '../context.js';

/** A cube for an asset, with the plus of the add-to-pocket icon, drawn in the button's text color. */
const addAssetIcon = svg`<svg
  class="add-icon"
  viewBox="-116 -74 730 730"
  fill="none"
  stroke="currentColor"
  stroke-width="40"
  stroke-linejoin="round"
  aria-hidden="true"
>
  <path d="M296 457L222 500L24 385V155L222 40L420 155V360" stroke-linecap="round" />
  <path d="M24 155L222 270L420 155M222 270V500" />
  <path d="M470 430V630M370 530H570" stroke-width="44" stroke-linecap="round" />
</svg>`;

type LinkInfo = AssetLocationAndInfo & { toolName?: string; toolIcon?: string };

/** Asset info by WAL URL, shared by every strip so chips do not ask Moss again on each render. */
const infoCache = new Map<string, Promise<LinkInfo | undefined>>();

/** The WALs with `wal` added at the end, or the same array if it already holds `wal`. */
export function addWal(wals: WAL[], wal: WAL): WAL[] {
  const url = weaveUrlFromWal(wal);
  return wals.some((w) => weaveUrlFromWal(w) === url) ? wals : [...wals, wal];
}

/** The WALs with `wal` put back at `index`, or at the end if the list got shorter. */
export function restoreWal(wals: WAL[], wal: WAL, index: number): WAL[] {
  const url = weaveUrlFromWal(wal);
  if (wals.some((w) => weaveUrlFromWal(w) === url)) return wals;
  const next = [...wals];
  next.splice(Math.min(index, next.length), 0, wal);
  return next;
}

/**
 * A row of assets attached to something in a Tool, such as a board or a card, with a button
 * that adds one through the Moss asset picker. The Tool keeps the list: the element shows
 * `wals` and fires `wals-change` with the new list when the user adds, removes or restores
 * an asset.
 *
 * Styling from outside: the colors follow the host theme (`--weave-color-*`). A Tool can set
 * its own on the element, `wal-strip { --wal-strip-surface: #222 }`, with
 * `--wal-strip-border`, `-surface`, `-chip`, `-hover`, `-text` and `-icon` (the add button).
 * Everything else can be reached with `::part()`.
 *
 * @fires wals-change - detail: { wals: WAL[] }
 * @csspart strip - the row, which is a tray with a border when the strip is editable
 * @csspart chip - one asset
 * @csspart add - the add button
 * @csspart more - the +N button
 * @csspart remove - the remove button on an asset
 * @csspart popover - the list behind +N
 * @csspart toast - the undo message
 */
@localized()
@customElement('wal-strip')
export class WalStrip extends LitElement {
  @consume({ context: weaveClientContext, subscribe: true })
  @property({ attribute: false })
  weaveClient!: WeaveClient | WeaveServices;

  /** The assets to show. */
  @property({ attribute: false })
  wals: WAL[] = [];

  /** Assets that Moss manages, shown read-only after the others. */
  @property({ attribute: false })
  boundTo: WAL[] = [];

  /** Shows the add button and the remove buttons. */
  @property({ type: Boolean })
  editable = false;

  /** What the assets are on, for wording such as "Remove from board". */
  @property()
  place = 'board';

  /** Where the add button sits. New assets go at the end of the list either way. */
  @property({ attribute: 'add-at' })
  addAt: 'start' | 'end' = 'start';

  /** How many assets to show before the rest go into a "+N" list. */
  @property({ type: Number, attribute: 'max-visible' })
  maxVisible = Infinity;

  @property()
  size: 'small' | 'medium' = 'medium';

  /**
   * Set when the strip fills a wide space. Its assets then wrap onto more lines, and an
   * empty strip keeps its width instead of shrinking to a round button.
   */
  @property({ type: Boolean, reflect: true })
  wide = false;

  @state() private _info: Record<string, LinkInfo | null | undefined> = {};
  @state() private _openErrors: Record<string, string> = {};
  @state() private _highlighted: string | undefined;
  @state() private _removed: { wal: WAL; index: number } | undefined;
  @state() private _showAll = false;

  private _removedTimer: ReturnType<typeof setTimeout> | undefined;

  private _onWindowClick = (e: MouseEvent) => {
    if (this._showAll && !e.composedPath().includes(this)) this._showAll = false;
  };

  connectedCallback() {
    super.connectedCallback();
    window.addEventListener('click', this._onWindowClick);
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    window.removeEventListener('click', this._onWindowClick);
    clearTimeout(this._removedTimer);
  }

  willUpdate(changed: PropertyValues<this>) {
    if (changed.has('wals') || changed.has('boundTo') || changed.has('weaveClient')) {
      if (this.weaveClient) [...this.wals, ...this.boundTo].forEach((wal) => this._load(wal));
    }
  }

  private _load(wal: WAL) {
    const url = weaveUrlFromWal(wal);
    if (url in this._info) return;
    this._info = { ...this._info, [url]: undefined };
    let info = infoCache.get(url);
    if (!info) {
      info = (async () => {
        const location = await this.weaveClient.assets.assetInfo(wal);
        if (!location) return undefined;
        const tool = await this.weaveClient.appletInfo(location.appletHash).catch(() => undefined);
        return { ...location, toolName: tool?.appletName, toolIcon: tool?.appletIcon };
      })().catch(() => undefined);
      infoCache.set(url, info);
    }
    info.then((i) => (this._info = { ...this._info, [url]: i ?? null }));
  }

  private _change(wals: WAL[]) {
    this.dispatchEvent(
      new CustomEvent('wals-change', { detail: { wals }, bubbles: true, composed: true }),
    );
  }

  private async _open(wal: WAL) {
    this._showAll = false;
    try {
      await this.weaveClient.openAsset(wal);
    } catch (e) {
      this._openErrors = { ...this._openErrors, [weaveUrlFromWal(wal)]: `${e}` };
    }
  }

  private async _add() {
    const wal = await this.weaveClient.assets.userSelectAsset();
    if (!wal) return;
    const next = addWal(this.wals, wal);
    if (next === this.wals) {
      const url = weaveUrlFromWal(wal);
      this._highlighted = url;
      setTimeout(() => {
        if (this._highlighted === url) this._highlighted = undefined;
      }, 1500);
      return;
    }
    this._change(next);
  }

  private _remove(index: number) {
    const wal = this.wals[index];
    this._change(this.wals.filter((_, i) => i !== index));
    this._removed = { wal, index };
    clearTimeout(this._removedTimer);
    this._removedTimer = setTimeout(() => (this._removed = undefined), 6000);
  }

  private _undo() {
    if (!this._removed) return;
    this._change(restoreWal(this.wals, this._removed.wal, this._removed.index));
    this._removed = undefined;
    clearTimeout(this._removedTimer);
  }

  private _tip(url: string, info: LinkInfo | null | undefined) {
    if (info === null)
      return html`<span
        >${msg(
          'This item cannot be found. It may have been deleted, or its tool is not installed.',
        )}</span
      >`;
    if (!info) return html`<span>…</span>`;
    const error = this._openErrors[url];
    return html`<span class="tip-name">${info.assetInfo.name}</span>
      ${info.toolName
        ? html`<span class="tip-tool"
            >${info.toolIcon ? html`<img src=${info.toolIcon} alt="" />` : nothing}${info.toolName}</span
          >`
        : nothing}
      ${error ? html`<span class="tip-error">${msg(str`Could not open it: ${error}`)}</span>` : nothing}`;
  }

  private _chip(wal: WAL, index: number, removable: boolean, bound: boolean) {
    const url = weaveUrlFromWal(wal);
    const info = this._info[url];
    if (info === undefined) return html`<span class="chip loading">…</span>`;
    return html`<sl-tooltip hoist placement="bottom">
      <div slot="content" class="tip">${this._tip(url, info)}</div>
      <span
        part="chip"
        class="chip ${bound ? 'bound' : ''} ${this._highlighted === url ? 'highlighted' : ''} ${!info ||
        this._openErrors[url]
          ? 'unavailable'
          : ''}"
      >
        <button class="open" ?disabled=${!info} @click=${() => this._open(wal)}>
          ${info
            ? html`<img class="icon" src=${info.assetInfo.icon_src} alt="" /><span class="name"
                  >${info.assetInfo.name}</span
                >`
            : html`<span class="name">${msg('Unavailable')}</span>`}
        </button>
        ${removable
          ? html`<button
              part="remove"
              class="remove"
              title=${msg(str`Remove from ${this.place}`)}
              aria-label=${msg(str`Remove from ${this.place}`)}
              @click=${() => this._remove(index)}
            >
              ×
            </button>`
          : nothing}
      </span>
    </sl-tooltip>`;
  }

  private _addButton(position: 'start' | 'end') {
    if (!this.editable || this.addAt !== position) return nothing;
    return html`<button
      part="add"
      class="chip add ${position}"
      title=${msg('Add asset')}
      aria-label=${msg('Add asset')}
      @click=${() => this._add()}
    >
      ${addAssetIcon}
    </button>`;
  }

  private _popover() {
    if (!this._showAll) return nothing;
    return html`<div class="popover" part="popover">
      ${this.wals.map((wal, index) => {
        const url = weaveUrlFromWal(wal);
        const info = this._info[url];
        return html`<sl-tooltip hoist placement="right">
          <div slot="content" class="tip">${this._tip(url, info)}</div>
          <div class="row ${info ? '' : 'unavailable'}">
            <button class="open" ?disabled=${!info} @click=${() => this._open(wal)}>
              ${info ? html`<img class="icon" src=${info.assetInfo.icon_src} alt="" />` : nothing}
              <span class="name">${info ? info.assetInfo.name : msg('Unavailable')}</span>
            </button>
            ${this.editable
              ? html`<button
                  part="remove"
                  class="remove"
                  title=${msg(str`Remove from ${this.place}`)}
                  aria-label=${msg(str`Remove from ${this.place}`)}
                  @click=${() => this._remove(index)}
                >
                  ×
                </button>`
              : nothing}
          </div>
        </sl-tooltip>`;
      })}
    </div>`;
  }

  render() {
    const visible = this.wals.slice(0, this.maxVisible);
    const hidden = this.wals.length - visible.length;
    const empty = !this.wide && this.wals.length === 0 && this.boundTo.length === 0;
    return html`<div
      part="strip"
      class="strip ${this.size} ${this.editable ? 'tray' : ''} ${empty ? 'empty' : ''} ${this.wide
        ? 'wrap'
        : ''}"
    >
      ${this._addButton('start')}
      ${visible.map((wal, i) => this._chip(wal, i, this.editable, false))}
      ${hidden > 0
        ? html`<button
            part="more"
            class="chip more"
            title=${msg('Show all assets')}
            @click=${(e: Event) => {
              e.stopPropagation();
              this._showAll = !this._showAll;
            }}
          >
            +${hidden}
          </button>`
        : nothing}
      ${this.boundTo.length > 0
        ? html`<span class="divider" title=${msg('Bound to by Moss')}>${msg('Bound to')}</span>`
        : nothing}
      ${this.boundTo.map((wal, i) => this._chip(wal, i, false, true))} ${this._addButton('end')}
      ${this._popover()}
      ${this._removed
        ? html`<div class="toast" part="toast">
            ${msg(str`Removed from ${this.place}`)}
            <button @click=${() => this._undo()}>${msg('Undo')}</button>
          </div>`
        : nothing}
    </div>`;
  }

  static styles = css`
    :host {
      display: block;
      min-width: 0;
      --wal-strip-border: var(--weave-color-border, #565e6d33);
      --wal-strip-surface: var(--weave-color-surface, #ffffffcc);
      --wal-strip-chip: var(--weave-color-surface-sunken, #565e6d14);
      --wal-strip-hover: var(--weave-color-surface-hover, #0000000d);
      --wal-strip-text: var(--weave-color-text, #333);
      --wal-strip-icon: var(--wal-strip-text);
    }
    .strip {
      position: relative;
      display: flex;
      flex-wrap: nowrap;
      align-items: center;
      gap: 4px;
      min-width: 0;
      color: var(--wal-strip-text);
      font-size: 13px;
    }
    .strip.wrap {
      flex-wrap: wrap;
    }
    sl-tooltip {
      display: contents;
    }
    .chip {
      display: inline-flex;
      align-items: center;
      box-sizing: border-box;
      max-width: 180px;
      height: 30px;
      border: 1px solid var(--wal-strip-border);
      border-radius: 15px;
      background: var(--wal-strip-surface);
      overflow: hidden;
    }
    .small .chip {
      height: 22px;
      border-radius: 11px;
      font-size: 11px;
      max-width: 150px;
    }
    .strip:not(.wrap) .chip:not(.add):not(.more) {
      flex-shrink: 1;
      min-width: 30px;
    }
    .strip:not(.wrap) .chip.add,
    .strip:not(.wrap) .chip.more {
      flex-shrink: 0;
    }
    .chip.bound {
      border-style: dashed;
      background: transparent;
    }
    .chip.unavailable {
      opacity: 0.6;
      border-style: dashed;
    }
    .chip.loading {
      padding: 0 8px;
      opacity: 0.6;
    }
    .chip.highlighted {
      animation: flash 1.5s ease;
    }
    @keyframes flash {
      0%,
      60% {
        box-shadow: 0 0 0 3px var(--weave-color-warning, #ffb400b3);
      }
      100% {
        box-shadow: none;
      }
    }

    /* An editable strip is one tray: the add button is its cap, and the assets sit inside. */
    .tray {
      box-sizing: border-box;
      min-height: 30px;
      padding: 2px;
      gap: 3px;
      border: 1px solid var(--wal-strip-border);
      border-radius: 15px;
      background: var(--wal-strip-surface);
    }
    .small.tray {
      min-height: 24px;
      border-radius: 12px;
    }
    .tray .chip {
      height: 24px;
      border-color: transparent;
      border-radius: 12px;
      background: var(--wal-strip-chip);
    }
    .small.tray .chip {
      height: 18px;
      border-radius: 9px;
    }
    .tray .chip.bound,
    .tray .chip.unavailable {
      border-color: var(--wal-strip-border);
      background: transparent;
    }
    .tray .chip.add {
      justify-content: center;
      width: 30px;
      padding: 0;
      background: transparent;
      border-radius: 0;
    }
    .small.tray .chip.add {
      width: 24px;
    }
    .tray .chip.add.start {
      border-right: 1px solid var(--wal-strip-border);
      padding-right: 2px;
    }
    .tray .chip.add.end {
      border-left: 1px solid var(--wal-strip-border);
      padding-left: 2px;
    }
    /* With nothing in it the tray is just the add button, a circle like the pocket button. */
    .tray.empty {
      padding: 0;
    }
    .tray.empty .chip.add {
      width: 28px;
      height: 28px;
      border: none;
      border-radius: 50%;
    }
    .small.tray.empty .chip.add {
      width: 22px;
      height: 22px;
    }

    button {
      font: inherit;
      color: inherit;
      background: none;
      border: none;
      cursor: pointer;
      padding: 0;
    }
    button:disabled {
      cursor: default;
    }
    .open {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      min-width: 0;
      height: 100%;
      padding: 0 8px;
    }
    .open:not(:disabled):hover,
    .more:hover,
    .add:hover {
      background: var(--wal-strip-hover);
    }
    .name {
      overflow: hidden;
      white-space: nowrap;
      text-overflow: ellipsis;
    }
    .icon {
      width: 16px;
      height: 16px;
      flex-shrink: 0;
    }
    .add-icon {
      width: 20px;
      height: 20px;
      color: var(--wal-strip-icon);
    }
    .small .add-icon {
      width: 16px;
      height: 16px;
    }
    .more {
      padding: 0 10px;
    }
    .remove {
      width: 0;
      overflow: hidden;
      opacity: 0.6;
      font-size: 14px;
      line-height: 1;
    }
    .chip:hover .remove,
    .chip:focus-within .remove,
    .row .remove {
      width: auto;
      padding: 0 6px 0 0;
    }
    .remove:hover {
      opacity: 1;
      color: var(--weave-color-danger, #c00);
    }
    .divider {
      margin: 0 2px 0 6px;
      font-size: 11px;
      opacity: 0.7;
    }

    .popover,
    .toast {
      position: absolute;
      top: calc(100% + 6px);
      left: 0;
      z-index: 20;
      background: var(--weave-color-surface-raised, white);
      border-radius: 8px;
      box-shadow: 0 4px 20px var(--weave-color-shadow, #00000026);
    }
    .popover {
      min-width: 220px;
      max-height: 300px;
      overflow-y: auto;
      padding: 4px;
    }
    .row {
      display: flex;
      align-items: center;
      height: 28px;
      border-radius: 6px;
    }
    .row:hover {
      background: var(--wal-strip-hover);
    }
    .row .open {
      flex: 1;
      justify-content: flex-start;
    }
    .row.unavailable {
      opacity: 0.6;
    }
    .toast {
      padding: 6px 10px;
      font-size: 12px;
      white-space: nowrap;
    }
    .toast button {
      margin-left: 6px;
      font-weight: bold;
      color: var(--weave-color-accent, #2a6ad3);
    }

    .tip {
      max-width: 320px;
    }
    .tip-name {
      font-weight: 600;
      overflow-wrap: anywhere;
    }
    .tip-tool {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      margin-left: 8px;
      padding-left: 8px;
      border-left: 1px solid rgba(255, 255, 255, 0.35); /* color-check-ignore: on the fixed dark tooltip */
      vertical-align: middle;
      opacity: 0.85;
    }
    .tip-tool img {
      width: 14px;
      height: 14px;
      border-radius: 3px;
    }
    .tip-error {
      display: block;
      margin-top: 4px;
      color: #ffb4b4; /* color-check-ignore: on the fixed dark tooltip */
    }
  `;
}
