import { css, html, LitElement } from 'lit';
import { customElement, property } from 'lit/decorators.js';

import '@shoelace-style/shoelace/dist/components/tooltip/tooltip.js';
import '@shoelace-style/shoelace/dist/components/spinner/spinner.js';
import '../../ui/moss-dialog.js';
import { MossDialog } from '../../ui/moss-dialog.js';

import { mossStyles } from '../../shared-styles.js';

@customElement('loading-dialog')
export class LoadingDialog extends LitElement {
  @property()
  loadingText: string = 'Loading...';

  show() {
    (this.shadowRoot!.getElementById('loading-dialog') as MossDialog).show();
  }

  hide() {
    (this.shadowRoot!.getElementById('loading-dialog') as MossDialog).hide();
  }

  render() {
    return html`
      <moss-dialog
        id="loading-dialog"
        no-close
        .noHeader=${true}
        width="31rem"
        contentPadding="40px 32px"
      >
        <div slot="content" class="column center-content">
          <sl-spinner style="font-size: 30px;"></sl-spinner>
          <div style="margin-top: 30px;">${this.loadingText}</div>
        </div>
      </moss-dialog>
    `;
  }

  static get styles() {
    return [
      mossStyles,
      css`
        :host {
          display: flex;
        }
      `,
    ];
  }
}
