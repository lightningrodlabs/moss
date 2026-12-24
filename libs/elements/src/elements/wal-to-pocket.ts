import { css, html, LitElement, svg } from 'lit';
import { customElement, property } from 'lit/decorators.js';

import { consume } from '@lit/context';
import { localized, msg } from '@lit/localize';

import '@shoelace-style/shoelace/dist/components/button/button.js';
import '@shoelace-style/shoelace/dist/components/icon/icon.js';
import '@shoelace-style/shoelace/dist/components/skeleton/skeleton.js';
import '@shoelace-style/shoelace/dist/components/tag/tag.js';
import '@shoelace-style/shoelace/dist/components/tooltip/tooltip.js';
import '@holochain-open-dev/elements/dist/elements/display-error.js';

import { weaveClientContext } from '../context.js';
import { WAL } from '@theweave/api';
import { WeaveClient, WeaveServices } from '@theweave/api';
import { sharedStyles } from '@holochain-open-dev/elements';

/**
 * The Moss pocket with a small plus sign at the bottom right, drawn in the color of the button's
 * text. The view box is centered on the visual weight of the drawing, not on its outline.
 */
const addToPocketIcon = svg`<svg
  class="icon"
  viewBox="-116 -74 730 730"
  fill="none"
  stroke="currentColor"
  stroke-width="40"
  stroke-linejoin="round"
  aria-hidden="true"
>
  <path d="M90 175V15H255L355 115V175M255 15V115H355" />
  <path d="M430 345V175H15V480L222 585L296 548" stroke-linecap="round" />
  <path d="M15 262H430" stroke-dasharray="40 34" />
  <path d="M470 430V630M370 530H570" stroke-width="44" stroke-linecap="round" />
</svg>`;

/**
 * A button that puts a WAL into the Moss pocket.
 *
 * `size` matches the height of a Shoelace button of the same size: `small`, `medium` or `large`.
 * Without it the button keeps its own size. The part `button` and the custom property
 * `--wal-to-pocket-shadow` let a Tool restyle it, for example `--wal-to-pocket-shadow: none`.
 */
@localized()
@customElement('wal-to-pocket')
export class WalToPocket extends LitElement {
  @property()
  wal!: WAL;

  @property({ reflect: true })
  size: 'small' | 'medium' | 'large' | undefined;

  /** The accessible name and the tooltip. */
  @property()
  label: string | undefined;

  /**
   * Draws the tooltip above the page, so that a container that clips or scrolls its content
   * (a menu, a list) does not cut it off or grow a scrollbar for it.
   */
  @property({ type: Boolean })
  hoist = false;

  @consume({ context: weaveClientContext, subscribe: true })
  weaveClient!: WeaveClient | WeaveServices;

  async walToPocket() {
    await this.weaveClient.assets.assetToPocket(this.wal);
  }

  render() {
    const label = this.label ?? msg('Add to Pocket');
    return html`
      <sl-tooltip content=${label} ?hoist=${this.hoist}>
        <button
          type="button"
          part="button"
          class="row btn"
          aria-label=${label}
          @click=${() => this.walToPocket()}
        >
          ${addToPocketIcon}
        </button>
      </sl-tooltip>
    `;
  }

  static styles = [
    sharedStyles,
    css`
      /* .container {
        --bg-color: var(--bg-color);
        --bg-color-hover: var(--bg-color-hover);
      } */
      :host {
        display: inline-block;
      }

      .btn {
        align-items: center;
        justify-content: center;
        box-sizing: border-box;
        margin: 0;
        font: inherit;
        background: var(--bg-color, var(--weave-color-surface, white));
        color: var(--icon-color, var(--weave-color-text, inherit));
        padding: 7px;
        border: 1px solid var(--weave-color-border-strong, transparent);
        border-radius: 50%;
        box-shadow: var(--wal-to-pocket-shadow, 1px 1px 3px #6b6b6b); /* color-check-ignore: shadow */
        cursor: pointer;
      }

      .btn:focus-visible {
        outline: var(--sl-focus-ring, 2px solid var(--weave-color-accent, currentColor));
        outline-offset: var(--sl-focus-ring-offset, 1px);
      }

      /* A sized button is as tall as a Shoelace button of that size, and its icon fills about half. */
      :host([size]) .btn {
        width: var(--size);
        height: var(--size);
        padding: 0;
      }
      :host([size]) .icon {
        width: calc(var(--size) * var(--icon-scale, 0.6));
        height: calc(var(--size) * var(--icon-scale, 0.6));
      }
      :host([size='small']) {
        --size: var(--sl-input-height-small, 1.875rem);
      }
      :host([size='medium']) {
        --size: var(--sl-input-height-medium, 2.5rem);
        /* A larger icon share keeps the icon in proportion at this size. */
        --icon-scale: 0.65;
      }
      :host([size='large']) {
        --size: var(--sl-input-height-large, 3.125rem);
      }

      .icon {
        display: block;
        width: 1.4em;
        height: 1.4em;
      }

      .btn:hover {
        background: var(--bg-color-hover, var(--weave-color-surface-hover, #e4e4e4));
      }
    `,
  ];
}
