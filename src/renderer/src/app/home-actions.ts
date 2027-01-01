import { LitElement, css, html, type TemplateResult } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { localized, msg } from '@lit/localize';
import { wrapPathInSvg } from '@holochain-open-dev/elements';
import { mdiCog, mdiPuzzle } from '@mdi/js';

import '@shoelace-style/shoelace/dist/components/icon/icon.js';
import '@shoelace-style/shoelace/dist/components/tooltip/tooltip.js';

import { mossStyles } from '../shared-styles.js';
import { appStoreIcon } from '../ui/icons.js';
import { badgeText } from './design-feedback/thread-view.js';

/** The action a home-page corner button asks the dashboard to perform. */
export type HomeAction = 'open-library' | 'open-services' | 'open-settings';

/** The icon that stands for an action wherever Moss offers it. */
export function homeActionIcon(action: HomeAction): TemplateResult {
  switch (action) {
    case 'open-library':
      return appStoreIcon(16);
    case 'open-services':
      return html`<sl-icon .src=${wrapPathInSvg(mdiPuzzle)}></sl-icon>`;
    case 'open-settings':
      return html`<sl-icon .src=${wrapPathInSvg(mdiCog)}></sl-icon>`;
  }
}

/** Detail of a HomeAction event. */
export type HomeActionDetail = { origin: HTMLElement };

/**
 * The Library, Services and Settings buttons in the top right corner of the
 * Moss home page. Each button dispatches a bubbling, composed event named after
 * its HomeAction; the dashboard owns the views and dialogs they open.
 */
@localized()
@customElement('home-actions')
export class HomeActions extends LitElement {
  /** Unread design-feedback replies, shown as a badge on Settings. */
  @property({ type: Number })
  feedbackUnread = 0;

  /** True while a tool captures audio, shown as a recording light on Services. */
  @property({ type: Boolean })
  captureLive = false;

  /** Sends the action, with the clicked button as `origin` for the opening animation. */
  private emit(action: HomeAction, e: Event) {
    this.dispatchEvent(
      new CustomEvent<HomeActionDetail>(action, {
        detail: { origin: e.currentTarget as HTMLElement },
        bubbles: true,
        composed: true,
      }),
    );
  }

  render() {
    return html`
      <div class="row items-center actions">
        <sl-tooltip .content=${msg('Library')} placement="bottom" hoist>
          <button
            class="moss-button-icon"
            aria-label=${msg('Library')}
            @click=${(e: Event) => this.emit('open-library', e)}
          >
            ${homeActionIcon('open-library')}
          </button>
        </sl-tooltip>
        <sl-tooltip
          .content=${this.captureLive
            ? msg('Services: a tool is capturing audio')
            : msg('Services')}
          placement="bottom"
          hoist
        >
          <button
            class="moss-button-icon badge-anchor"
            aria-label=${msg('Services')}
            @click=${(e: Event) => this.emit('open-services', e)}
          >
            ${homeActionIcon('open-services')}
            ${this.captureLive ? html`<div class="capture-live-dot"></div>` : html``}
          </button>
        </sl-tooltip>
        <sl-tooltip .content=${msg('Settings')} placement="bottom" hoist>
          <button
            class="moss-button-icon badge-anchor"
            aria-label=${msg('Settings')}
            @click=${(e: Event) => this.emit('open-settings', e)}
          >
            ${homeActionIcon('open-settings')}
            ${this.feedbackUnread > 0
              ? html`<div
                  class="row center-content feedback-unread-dot ${this.feedbackUnread > 9
                    ? 'padded'
                    : ''}"
                >
                  ${badgeText(this.feedbackUnread)}
                </div>`
              : html``}
          </button>
        </sl-tooltip>
      </div>
    `;
  }

  static styles = [
    mossStyles,
    css`
      .actions {
        gap: 8px;
      }

      /* Translucent enough that the dark corner of the home photo shows through. */
      .moss-button-icon {
        /* Matches the height of the Feedback button in the opposite corner. */
        box-sizing: border-box;
        width: 33px;
        height: 33px;
        padding: 6px;
        font-size: 20px;
        background: color-mix(in srgb, var(--moss-color-button-bg) 35%, transparent);
      }

      .moss-button-icon:hover {
        background: color-mix(in srgb, var(--moss-color-button-bg) 60%, transparent);
      }

      /* The dark scheme's pale buttons need the Feedback button's 60% to keep
         their dark icons readable against the night photo. */
      :host-context(html[data-moss-color-scheme='dark']) .moss-button-icon {
        background: color-mix(in srgb, var(--moss-color-button-bg) 60%, transparent);
      }

      :host-context(html[data-moss-color-scheme='dark']) .moss-button-icon:hover {
        background: color-mix(in srgb, var(--moss-color-button-bg) 80%, transparent);
      }

      .badge-anchor {
        position: relative;
      }

      .feedback-unread-dot {
        position: absolute;
        top: -6px;
        right: -8px;
        font-weight: bold;
        background: var(--moss-color-accent);
        border-radius: 4px;
        height: 16px;
        min-width: 18px;
        color: var(--moss-color-text-on-accent);
        font-size: 12px;
      }

      .feedback-unread-dot.padded {
        padding: 0 4px;
      }

      .capture-live-dot {
        position: absolute;
        top: -2px;
        right: -2px;
        width: 8px;
        height: 8px;
        border-radius: 50%;
        background: var(--moss-color-danger);
      }
    `,
  ];
}
