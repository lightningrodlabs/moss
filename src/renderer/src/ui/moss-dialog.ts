import { css, html, LitElement } from 'lit';
import { query, customElement, property, state } from 'lit/decorators.js';
import { localized } from '@lit/localize';

import '@holochain-open-dev/elements/dist/elements/select-avatar.js';
import '@shoelace-style/shoelace/dist/components/dialog/dialog.js';
import SlDialog from '@shoelace-style/shoelace/dist/components/dialog/dialog.js';
import '@shoelace-style/shoelace/dist/components/input/input.js';
import '@shoelace-style/shoelace/dist/components/button/button.js';
import '@shoelace-style/shoelace/dist/components/radio-group/radio-group.js';
import '@shoelace-style/shoelace/dist/components/radio/radio.js';
import '@shoelace-style/shoelace/dist/components/button/button.js';

import { mossStyles } from '../shared-styles.js';
import { closeIcon } from './icons.js';
import { setAnimation } from '@shoelace-style/shoelace/dist/utilities/animation-registry.js';
import {
  centeredAnimations,
  originAnimations,
  type DialogAnimation,
} from './dialog-origin-animation.js';

/** The part of sl-dialog that runs the close guards. Shoelace marks it private. */
type CloseRequester = { requestClose(source: 'close-button'): void };

/**
 * @element moss-dialog
 *
 * @slot header - The title.
 * @slot content - The body.
 * @slot footer - The actions, aligned to the end.
 */
@localized()
@customElement('moss-dialog')
export class MossDialog extends LitElement {
  /**
   * Reactive open flag. Prefer this over the imperative show()/hide() pair —
   * sl-dialog's show/hide are animated and racing them against Lit re-renders
   * (e.g. reopening a dialog whose content just changed) can leave it in a
   * half-mounted state where its interior buttons no longer fire @click.
   */
  @property({ type: Boolean, reflect: true })
  open = false;

  /** Resolves when the show animation ends. */
  async show() {
    this.setAnimations(centeredAnimations);
    this.open = true;
    await this._dialog?.show();
  }

  /**
   * Shows the dialog growing out of the element that opened it, and closing
   * back into it. Resolves when the show animation ends.
   */
  async showFrom(origin: Element) {
    const viewport = { left: 0, top: 0, width: window.innerWidth, height: window.innerHeight };
    this.setAnimations(originAnimations(origin.getBoundingClientRect(), viewport));
    this.open = true;
    await this._dialog?.show();
  }

  private setAnimations(animations: { show: DialogAnimation; hide: DialogAnimation }) {
    if (!this._dialog) return;
    setAnimation(this._dialog, 'dialog.show', animations.show);
    setAnimation(this._dialog, 'dialog.hide', animations.hide);
  }
  /** Resolves when the hide animation ends, so that the dialog is gone from the screen. */
  async hide() {
    this.open = false;
    await this._dialog?.hide();
  }
  @property()
  width = '';

  @property()
  class = '';

  @property()
  styles = '';

  @property()
  noHeader = false;

  @property()
  headerAlign = 'left';

  /** CSS padding around the header and content; narrow dialogs need less than the default. */
  @property()
  contentPadding = '40px 100px';

  /**
   * The user cannot close the dialog: no close button, and Escape and the
   * overlay do nothing. The code that opened it closes it with hide().
   */
  @property({ type: Boolean, attribute: 'no-close' })
  noClose = false;

  @state()
  private _hasFooter = false;

  /** Private properties */
  @query('#dialog')
  _dialog!: SlDialog;

  render() {
    return html`
      <sl-dialog
        class="defaults moss-dialog ${this.class}"
        id="dialog"
        no-header
        ?open=${this.open}
        @sl-request-close=${(e: CustomEvent) => {
          if (this.noClose && e.target === this._dialog) e.preventDefault();
        }}
        @sl-after-hide=${(e: CustomEvent) => {
          // why: keep the host's `open` property in sync when the dialog is
          // dismissed via the X button, Escape key, or backdrop click —
          // otherwise the parent's reactive state thinks the dialog is still
          // open and a subsequent open call doesn't trigger a re-render.
          if (e.target === this._dialog) this.open = false;
        }}
        style="${this.styles ? `${this.styles};` : ``}${this.width
          ? ` --width: ${this.width};`
          : ''}"
      >
        <div class="column" style="position: relative">
          ${this.noClose
            ? ''
            : html`<button
                class="moss-dialog-close-button"
                style="position: absolute; top: -12px; right: -12px;"
                @click=${() => {
                  // why: the guards of the caller (sl-request-close) apply to the close button too.
                  (this._dialog as unknown as CloseRequester | undefined)?.requestClose(
                    'close-button',
                  );
                }}
              >
                ${closeIcon(24)}
              </button>`}
        </div>
        <div class="column flex-1 dialog-content" style="padding: ${this.contentPadding};">
          ${this.noHeader
            ? ''
            : html`<div class="dialog-title" style="text-align: ${this.headerAlign}; margin-bottom: 20px;"><slot name="header"><slot></div>`}
          <slot name="content"></slot>
          <div class="dialog-footer" ?hidden=${!this._hasFooter}>
            <slot
              name="footer"
              @slotchange=${(e: Event) => {
                this._hasFooter = (e.target as HTMLSlotElement).assignedElements().length > 0;
              }}
            ></slot>
          </div>
        </div>
      </sl-dialog>
    `;
  }

  static styles = [
    mossStyles,
    css`
      .defaults {
        --width: 1024px;
      }
      .profile-detail-popup {
        --width: 400px;
        --height: 446px;
      }
      .gradient::part(panel) {
        background: linear-gradient(
          180deg,
          var(--moss-color-gradient-top) 18.05%,
          var(--moss-color-gradient-bottom) 99.92%
        );
        color: var(--moss-color-text);
      }
      .library-tool-details-dialog::part(panel) {
        margin-top: 130px;
        max-height: calc(100vh - 158px);
        max-width: calc(100vw - 128px);
        width: min(var(--width, 1024px), calc(100vw - 128px));
        display: flex;
        flex-direction: column;
        position: fixed !important;
        left: clamp(
          100px,
          calc(100px + (100vw - 128px - min(var(--width, 1024px), calc(100vw - 128px))) / 2),
          calc(100vw - 28px - min(var(--width, 1024px), calc(100vw - 128px)))
        ) !important;
        transform: none !important;
        right: auto !important;
        margin-left: 0 !important;
      }
      .dialog-footer {
        display: flex;
        justify-content: flex-end;
        gap: 8px;
        margin-top: 24px;
      }
      .dialog-footer[hidden] {
        display: none;
      }
      .dialog-content {
        overflow-y: auto;
        flex: 1;
        min-height: 0;
        overflow-x: hidden;
      }
    `,
  ];
}
