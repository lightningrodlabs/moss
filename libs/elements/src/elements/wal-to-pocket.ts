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

import { weaveClientContext } from '../context';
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

@localized()
@customElement('wal-to-pocket')
export class WalToPocket extends LitElement {
  @property()
  wal!: WAL;

  @consume({ context: weaveClientContext, subscribe: true })
  weaveClient!: WeaveClient | WeaveServices;

  async walToPocket() {
    await this.weaveClient.assets.assetToPocket(this.wal);
  }

  render() {
    return html`
      <sl-tooltip content=${msg('Add to Pocket')}>
        <div
          class="row btn"
          tabindex="0"
          @click=${() => this.walToPocket()}
          @keypress=${(e: KeyboardEvent) => {
            if (e.key === 'Enter') {
              this.walToPocket();
            }
          }}
        >
          ${addToPocketIcon}
        </div>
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
      .btn {
        align-items: center;
        justify-content: center;
        background: var(--bg-color, var(--weave-color-surface, white));
        color: var(--icon-color, var(--weave-color-text, inherit));
        padding: 7px;
        border: 1px solid var(--weave-color-border-strong, transparent);
        border-radius: 50%;
        box-shadow: 1px 1px 3px #6b6b6b; /* color-check-ignore: shadow */
        cursor: pointer;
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
