import { hashProperty } from '@holochain-open-dev/elements';
import { DnaHash, EntryHash } from '@holochain/client';
import { localized } from '@lit/localize';
import { css, html, LitElement } from 'lit';
import { customElement, property } from 'lit/decorators.js';

import '@shoelace-style/shoelace/dist/components/spinner/spinner.js';
import '@holochain-open-dev/elements/dist/elements/display-error.js';
import { AppletView, IframeKind, RenderLocation, RenderView } from '@theweave/api';

import { mossStyles } from '../../shared-styles.js';
import './view-frame.js';
@localized()
@customElement('applet-view')
export class AppletViewEl extends LitElement {
  @property(hashProperty('applet-hash'))
  appletHash!: EntryHash;

  @property(hashProperty('group-hash'))
  groupHash: DnaHash | undefined;

  @property()
  view!: AppletView;

  @property()
  hostColor: string | undefined;

  @property()
  reloading = false;

  /** Where this view is being rendered, forwarded to the applet as renderInfo.renderLocation. */
  @property()
  location: RenderLocation | undefined;

  hostStyle() {
    if (this.hostColor) {
      return html`
        <style>
          :host {
            background: ${this.hostColor};
          }
        </style>
      `;
    }
    return html``;
  }

  render() {
    const renderView: RenderView = {
      type: 'applet-view',
      view: this.view,
    };
    const iframeKind: IframeKind = {
      type: 'applet',
      appletHash: this.appletHash,
      groupHash: this.groupHash ?? null,
      subType: this.view.type,
    };
    return html`
      ${this.hostStyle()}
      <view-frame
        .renderView=${renderView}
        .iframeKind=${iframeKind}
        .reloading=${this.reloading}
        .location=${this.location}
        class="elevated"
        style="flex: 1;"
      ></view-frame>
    `;
  }

  static styles = [
    css`
      :host {
        display: flex;
        min-width: 0;
        border-radius: 5px 0 0 0;
      }

      .elevated {
        border-radius: 5px;
        filter: drop-shadow(0px 2px 4px rgba(0, 0, 0, 0.5)); /* color-check-ignore: shadow */
        overflow: hidden;
      }
    `,
    mossStyles,
  ];
}
