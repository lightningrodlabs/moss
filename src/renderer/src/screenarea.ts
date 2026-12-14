import { LitElement, css, html } from 'lit';
import { customElement, state } from 'lit/decorators.js';
import { localized, msg } from '@lit/localize';
import { mossStyles } from './shared-styles';
import { followCachedTheme } from './theme/theme-colors-cache.js';

followCachedTheme();

type Rect = { x: number; y: number; width: number; height: number };

type ScreenAreaApi = {
  overlayInfo: () => Promise<{ minSideDip: number }>;
  /** Resolves false when the main process rejects the area as too small. */
  share: (drag: Rect) => Promise<boolean>;
  cancel: () => Promise<void>;
};

const api = (): ScreenAreaApi => (window as unknown as { electronAPI: ScreenAreaApi }).electronAPI;

/**
 * Full-display transparent overlay on which the user drags the portion of the
 * screen to share. Coordinates are the window's CSS pixels, which are DIP.
 */
@localized()
@customElement('screen-area-overlay')
export class ScreenAreaOverlay extends LitElement {
  @state() private rect: Rect | null = null;
  @state() private dragging = false;
  @state() private minSide = 64;

  private start: { x: number; y: number } | null = null;

  private onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape') this.cancel();
    else if (e.key === 'Enter' && this.big()) this.share();
  };

  async connectedCallback() {
    super.connectedCallback();
    window.addEventListener('keydown', this.onKeyDown);
    this.minSide = (await api().overlayInfo()).minSideDip;
  }

  disconnectedCallback() {
    window.removeEventListener('keydown', this.onKeyDown);
    super.disconnectedCallback();
  }

  private big(): boolean {
    return !!this.rect && this.rect.width >= this.minSide && this.rect.height >= this.minSide;
  }

  private pointerDown(e: PointerEvent) {
    if (e.button !== 0) return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    this.start = { x: e.clientX, y: e.clientY };
    this.rect = { x: e.clientX, y: e.clientY, width: 0, height: 0 };
    this.dragging = true;
  }

  private pointerMove(e: PointerEvent) {
    if (!this.dragging || !this.start) return;
    const x = Math.max(0, Math.min(e.clientX, window.innerWidth));
    const y = Math.max(0, Math.min(e.clientY, window.innerHeight));
    this.rect = {
      x: Math.min(this.start.x, x),
      y: Math.min(this.start.y, y),
      width: Math.abs(x - this.start.x),
      height: Math.abs(y - this.start.y),
    };
  }

  private pointerUp() {
    this.dragging = false;
    this.start = null;
    if (!this.big()) this.rect = null;
  }

  private async share() {
    if (!this.rect || !(await api().share(this.rect))) this.rect = null;
  }

  private cancel() {
    api().cancel();
  }

  private renderToolbar() {
    if (!this.rect || this.dragging) return '';
    const top = Math.min(this.rect.y + this.rect.height + 12, window.innerHeight - 64);
    const left = Math.max(8, Math.min(this.rect.x, window.innerWidth - 260));
    return html`
      <div
        class="toolbar"
        style="top: ${top}px; left: ${left}px;"
        @pointerdown=${(e: PointerEvent) => e.stopPropagation()}
      >
        <button class="moss-button" @click=${() => this.share()}>${msg('Share')}</button>
        <button class="moss-button" @click=${() => this.cancel()}>${msg('Cancel')}</button>
      </div>
    `;
  }

  render() {
    const r = this.rect;
    return html`
      <div
        class="surface ${r ? '' : 'dim'}"
        @pointerdown=${this.pointerDown}
        @pointermove=${this.pointerMove}
        @pointerup=${this.pointerUp}
      >
        ${r
          ? html`<div
              class="selection"
              style="left: ${r.x}px; top: ${r.y}px; width: ${r.width}px; height: ${r.height}px;"
            ></div>`
          : ''}
      </div>
      ${r
        ? ''
        : html`<div class="hint">
            ${msg('Drag to select the area to share. Press Escape to cancel.')}
          </div>`}
      ${this.renderToolbar()}
    `;
  }

  static styles = [
    mossStyles,
    css`
      :host {
        display: block;
        position: fixed;
        inset: 0;
      }
      .surface {
        position: absolute;
        inset: 0;
        overflow: hidden;
        cursor: crosshair;
        user-select: none;
      }
      .surface.dim {
        background: rgba(0, 0, 0, 0.35); /* color-check-ignore: drawn over the screen */
      }
      .selection {
        position: absolute;
        box-shadow: 0 0 0 100000px rgba(0, 0, 0, 0.35); /* color-check-ignore: drawn over the screen */
        outline: 2px solid #1cb4ef; /* color-check-ignore: drawn over the screen */
        pointer-events: none;
      }
      .hint {
        position: absolute;
        top: 40%;
        left: 50%;
        transform: translateX(-50%);
        padding: 16px 24px;
        border-radius: 12px;
        background: rgba(0, 0, 0, 0.75); /* color-check-ignore: drawn over the screen */
        color: white; /* color-check-ignore: drawn over the screen */
        font-size: 20px;
        pointer-events: none;
      }
      .toolbar {
        position: absolute;
        display: flex;
        gap: 8px;
      }
    `,
  ];
}
