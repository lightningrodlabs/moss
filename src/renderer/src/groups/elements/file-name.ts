import { css, html, LitElement } from 'lit';
import { customElement, property } from 'lit/decorators.js';

const TAIL_LENGTH = 10;

/**
 * A file name on one line. A long name loses its middle, because its end
 * tells what kind of file it is.
 */
@customElement('file-name')
export class FileName extends LitElement {
  @property()
  name = '';

  render() {
    const characters = Array.from(this.name);
    const split = Math.max(0, characters.length - TAIL_LENGTH);
    return html`<span class="head">${characters.slice(0, split).join('')}</span
      ><span class="tail">${characters.slice(split).join('')}</span>`;
  }

  static styles = css`
    :host {
      display: flex;
      min-width: 0;
      font-weight: 600;
      white-space: pre;
    }
    .head {
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .tail {
      flex-shrink: 0;
    }
  `;
}
