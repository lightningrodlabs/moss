import { css, html, LitElement, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { customElement, query, queryAll, state } from 'lit/decorators.js';

import { mossStyles } from '../shared-styles.js';

export type ContextMenuItem = {
  label: string;
  icon?: TemplateResult;
  /** Marks a destructive action. */
  danger?: boolean;
  onSelect: () => void;
};

type OpenMenu = { items: ContextMenuItem[]; x: number; y: number };

/** The focused element, looked up through nested shadow roots. */
function focusedElement(): HTMLElement | undefined {
  let element = document.activeElement;
  while (element?.shadowRoot?.activeElement) element = element.shadowRoot.activeElement;
  return element instanceof HTMLElement ? element : undefined;
}

/**
 * A menu shown at the pointer. The owner renders one instance and calls
 * `show()` from its `contextmenu` handler.
 *
 * @element moss-context-menu
 */
@customElement('moss-context-menu')
export class MossContextMenu extends LitElement {
  /** The menu that is open. Opening another one closes it. */
  private static _openInstance: MossContextMenu | undefined;

  @state()
  private _menu: OpenMenu | undefined;

  @query('.context-menu')
  private _menuElement!: HTMLElement | null;

  @queryAll('.context-menu-item')
  private _itemElements!: NodeListOf<HTMLButtonElement>;

  private _removeListeners: (() => void) | undefined;

  private _focusedBeforeOpen: HTMLElement | undefined;

  /** Shows `items` with the top left corner of the menu at the viewport position. */
  show(items: ContextMenuItem[], position: { x: number; y: number }) {
    MossContextMenu._openInstance?.hide();
    if (items.length === 0) return;
    MossContextMenu._openInstance = this;
    this._focusedBeforeOpen = focusedElement();
    this._menu = { items, ...position };
    this.closeOnOutsideInput();
  }

  hide() {
    if (MossContextMenu._openInstance === this) MossContextMenu._openInstance = undefined;
    this._menu = undefined;
    this._removeListeners?.();
    this._removeListeners = undefined;
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    this.hide();
  }

  updated(changed: PropertyValues) {
    // The menu itself takes the focus, so that the arrow keys work but no item
    // looks preselected to a pointer user.
    if (changed.has('_menu')) this._menuElement?.focus({ preventScroll: true });
  }

  private handleKeydown(e: KeyboardEvent) {
    const items = Array.from(this._itemElements);
    const current = items.findIndex((item) => item.matches(':focus'));
    const targets: Record<string, number> = {
      ArrowDown: (current + 1) % items.length,
      ArrowUp: current <= 0 ? items.length - 1 : current - 1,
      Home: 0,
      End: items.length - 1,
    };
    const target = targets[e.key];
    if (target === undefined) return;
    e.preventDefault();
    items[target].focus();
  }

  private handleFocusout(e: FocusEvent) {
    const next = e.relatedTarget;
    if (!(next instanceof Node && this._menuElement?.contains(next))) this.hide();
  }

  private closeOnOutsideInput() {
    const listeners = new AbortController();
    const { signal } = listeners;
    const close = () => this.hide();
    // The capture phase also sees clicks whose propagation is stopped further down.
    window.addEventListener(
      'click',
      (e) => {
        if (!e.composedPath().includes(this)) close();
      },
      { signal, capture: true },
    );
    // The capture phase runs before the handler that may open this menu again,
    // and the event that opens the menu is already past it.
    window.addEventListener('contextmenu', close, { signal, capture: true });
    // A click into a Tool's iframe reaches this window only as a loss of focus.
    window.addEventListener('blur', close, { signal });
    window.addEventListener(
      'keydown',
      (e) => {
        if (e.key !== 'Escape') return;
        close();
        this._focusedBeforeOpen?.focus({ preventScroll: true });
      },
      { signal },
    );
    this._removeListeners = () => listeners.abort();
  }

  render() {
    if (!this._menu) return nothing;
    const { items, x, y } = this._menu;
    return html`
      <div
        class="context-menu"
        role="menu"
        tabindex="-1"
        style="left: ${x}px; top: ${y}px;"
        @keydown=${(e: KeyboardEvent) => this.handleKeydown(e)}
        @focusout=${(e: FocusEvent) => this.handleFocusout(e)}
      >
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
        outline: none;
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
        color: var(--moss-color-danger);
      }
    `,
  ];
}
