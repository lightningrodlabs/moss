import { css, html, LitElement, nothing } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { localized, msg } from '@lit/localize';

import { mossStyles } from '../shared-styles.js';
import { closeIcon } from './icons.js';
import { clampPanelPosition, type Point } from './floating-panel-position.js';

/**
 * A panel that floats over the window and does not block it, for a tool that
 * the user works with while the rest of Moss stays in use. The header drags
 * the panel. The panel does not close itself: the owner hears `panel-close`
 * and decides.
 *
 * @element moss-floating-panel
 * @slot - The body. It scrolls if it is taller than the panel.
 * @slot footer - The actions, below the body.
 * @fires panel-close - the user asked to close the panel, by the button or with Escape
 */
@localized()
@customElement('moss-floating-panel')
export class MossFloatingPanel extends LitElement {
  @property({ type: Boolean, reflect: true })
  open = false;

  /** The title in the header, and the accessible name of the panel. */
  @property()
  label = '';

  /** Where the panel is, from the top left of the window. Undefined until first shown. */
  @state()
  private _position: Point | undefined;

  private _dragOffset: Point | undefined;

  private readonly _onResize = () => this.keepInWindow();

  connectedCallback() {
    super.connectedCallback();
    window.addEventListener('resize', this._onResize);
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    window.removeEventListener('resize', this._onResize);
  }

  protected updated(changed: Map<string, unknown>) {
    if (changed.has('open') && this.open) {
      if (!this._position) this._position = this.startPosition();
      this.keepInWindow();
    }
  }

  private panel(): HTMLElement | null {
    return this.shadowRoot?.querySelector<HTMLElement>('.panel') ?? null;
  }

  /** At the right edge of the window, below the top, so that it covers little of what it edits. */
  private startPosition(): Point {
    const width = this.panel()?.offsetWidth ?? 0;
    return { x: window.innerWidth - width - 24, y: 72 };
  }

  private keepInWindow() {
    const panel = this.panel();
    if (!panel || !this._position) return;
    const next = clampPanelPosition(
      this._position,
      { width: panel.offsetWidth, height: panel.offsetHeight },
      { width: window.innerWidth, height: window.innerHeight },
    );
    if (next.x !== this._position.x || next.y !== this._position.y) this._position = next;
  }

  private startDrag(e: PointerEvent) {
    if (e.button !== 0 || !this._position) return;
    // A press on the close button must not start a drag.
    if ((e.target as HTMLElement).closest('button')) return;
    this._dragOffset = { x: e.clientX - this._position.x, y: e.clientY - this._position.y };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  }

  private drag(e: PointerEvent) {
    if (!this._dragOffset) return;
    this._position = { x: e.clientX - this._dragOffset.x, y: e.clientY - this._dragOffset.y };
    this.keepInWindow();
  }

  private endDrag() {
    this._dragOffset = undefined;
  }

  private requestClose() {
    this.dispatchEvent(new CustomEvent('panel-close', { bubbles: true, composed: true }));
  }

  render() {
    if (!this.open) return nothing;
    const { x, y } = this._position ?? { x: 0, y: 0 };
    return html`<div
      class="panel column"
      role="dialog"
      aria-modal="false"
      aria-label=${this.label}
      style="left: ${x}px; top: ${y}px;"
      @keydown=${(e: KeyboardEvent) => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          this.requestClose();
        }
      }}
    >
      <div
        class="header row"
        @pointerdown=${(e: PointerEvent) => this.startDrag(e)}
        @pointermove=${(e: PointerEvent) => this.drag(e)}
        @pointerup=${() => this.endDrag()}
        @pointercancel=${() => this.endDrag()}
      >
        <span class="label">${this.label}</span>
        <button
          class="moss-dialog-close-button"
          aria-label=${msg('Close')}
          @click=${() => this.requestClose()}
        >
          ${closeIcon(20)}
        </button>
      </div>
      <div class="body"><slot></slot></div>
      <div class="footer"><slot name="footer"></slot></div>
    </div>`;
  }

  static styles = [
    mossStyles,
    css`
      .panel {
        position: fixed;
        z-index: 750;
        width: var(--panel-width, 360px);
        max-width: calc(100vw - 16px);
        max-height: calc(100vh - 16px);
        border-radius: 16px;
        border: 1px solid var(--moss-color-border);
        background: var(--moss-color-surface);
        color: var(--moss-color-text);
        box-shadow: 0 8px 32px var(--moss-color-shadow);
      }
      .header {
        align-items: center;
        justify-content: space-between;
        padding: 12px 12px 12px 16px;
        cursor: move;
        user-select: none;
        touch-action: none;
        border-bottom: 1px solid var(--moss-color-border);
      }
      .label {
        font-size: 16px;
        font-weight: 600;
      }
      .body {
        flex: 1;
        min-height: 0;
        overflow-y: auto;
        padding: 12px 16px;
      }
      .footer {
        padding: 0 16px 12px 16px;
      }
    `,
  ];
}
