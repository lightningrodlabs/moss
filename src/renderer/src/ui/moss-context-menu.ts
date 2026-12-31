import { css, html, LitElement, nothing, type TemplateResult } from 'lit';
import { customElement, state } from 'lit/decorators.js';

import { mossStyles } from '../shared-styles.js';

export type ContextMenuItem = {
  label: string;
  icon?: TemplateResult;
  /** Marks a destructive action. */
  danger?: boolean;
  onSelect: () => void;
};

type OpenMenu = { items: ContextMenuItem[]; x: number; y: number };

/**
 * A menu shown at the pointer. The owner renders one instance and calls
 * `show()` from its `contextmenu` handler.
 *
 * @element moss-context-menu
 */
@customElement('moss-context-menu')
export class MossContextMenu extends LitElement {
  @state()
  private _menu: OpenMenu | undefined;

  private _removeListeners: (() => void) | undefined;

  /** Shows `items` with the top left corner of the menu at the viewport position. */
  show(items: ContextMenuItem[], position: { x: number; y: number }) {
    this.hide();
    if (items.length === 0) return;
    const menu = { items, ...position };
    this._menu = menu;
    // The event that opens the menu still has to reach the window. Listening
    // only after that keeps it from closing the menu at once.
    setTimeout(() => {
      if (this._menu === menu) this.closeOnOutsideInput();
    }, 0);
  }

  hide() {
    this._menu = undefined;
    this._removeListeners?.();
    this._removeListeners = undefined;
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    this.hide();
  }

  private closeOnOutsideInput() {
    const listeners = new AbortController();
    const { signal } = listeners;
    const close = () => this.hide();
    window.addEventListener('click', close, { signal });
    // The capture phase runs before the handler that may open this menu again.
    window.addEventListener('contextmenu', close, { signal, capture: true });
    // A click into a Tool's iframe reaches this window only as a loss of focus.
    window.addEventListener('blur', close, { signal });
    window.addEventListener(
      'keydown',
      (e) => {
        if (e.key === 'Escape') close();
      },
      { signal },
    );
    this._removeListeners = () => listeners.abort();
  }

  render() {
    if (!this._menu) return nothing;
    const { items, x, y } = this._menu;
    return html`
      <div class="context-menu" role="menu" style="left: ${x}px; top: ${y}px;">
        ${items.map(
          (item) => html`
            <button
              class="context-menu-item ${item.danger ? 'danger' : ''}"
              role="menuitem"
              @click=${() => {
                this.hide();
                item.onSelect();
              }}
            >
              ${item.icon
                ? html`<span class="icon" aria-hidden="true">${item.icon}</span>`
                : nothing}
              ${item.label}
            </button>
          `,
        )}
      </div>
    `;
  }

  static styles = [
    mossStyles,
    css`
      :host {
        display: contents;
      }

      .context-menu {
        position: fixed;
        z-index: 10000;
        background: var(--moss-color-surface-raised);
        color: var(--moss-color-text);
        border: 1px solid var(--moss-color-border);
        border-radius: 6px;
        box-shadow: 0 2px 8px var(--moss-color-shadow);
        padding: 4px 0;
      }

      .context-menu-item {
        display: flex;
        align-items: center;
        gap: 8px;
        width: 100%;
        padding: 6px 16px;
        border: none;
        background: none;
        color: inherit;
        text-align: left;
        cursor: pointer;
        font-size: 13px;
        white-space: nowrap;
      }

      .icon {
        display: flex;
        align-items: center;
        justify-content: center;
        width: 16px;
        height: 16px;
        font-size: 16px;
      }

      .context-menu-item:hover,
      .context-menu-item:focus-visible {
        background: var(--moss-color-surface-hover);
      }

      .context-menu-item.danger {
        color: var(--sl-color-danger-600);
      }
    `,
  ];
}
