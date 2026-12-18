// The steward's form on the Relay page: the broker a group's members use
// when a call cannot connect directly. It holds the typed values and says
// which field keeps them from being saved; the page does the writing.

import { css, html, LitElement, nothing } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { localized, msg } from '@lit/localize';
import type { RelayConfig } from '@theweave/turn-broker-client';
import '@shoelace-style/shoelace/dist/components/input/input.js';

import { mossStyles } from '../../shared-styles.js';
import {
  configToForm,
  formToConfig,
  relayFormProblem,
  type RelayForm,
} from './relay-form-state.js';

/** Fired with the config to save, or null to remove the group's relay. */
export const RELAY_SAVE = 'relay-save';
export const RELAY_CANCEL = 'relay-cancel';

@localized()
@customElement('moss-relay-steward-form')
export class MossRelayStewardForm extends LitElement {
  /** The group's current record, which fills the form. */
  @property({ attribute: false }) config: RelayConfig | undefined;
  @property({ type: Boolean }) allowLocalHttp = false;
  @property({ type: Boolean }) busy = false;

  @state() private form: RelayForm = configToForm(undefined);
  @state() private tried = false;

  connectedCallback(): void {
    super.connectedCallback();
    this.form = configToForm(this.config);
  }

  private problemText(): string | undefined {
    switch (relayFormProblem(this.form, this.allowLocalHttp)) {
      case 'url':
        return msg('Enter a broker address that starts with https://.');
      case 'group':
        return msg('Enter the group ID.');
      case 'token':
        return msg('Enter the access token.');
      default:
        return undefined;
    }
  }

  private emit(name: string, detail?: RelayConfig | null) {
    this.dispatchEvent(new CustomEvent(name, { detail, bubbles: true, composed: true }));
  }

  private save() {
    this.tried = true;
    if (relayFormProblem(this.form, this.allowLocalHttp)) return;
    this.emit(RELAY_SAVE, formToConfig(this.form));
  }

  private field(key: keyof RelayForm, label: string, type: 'text' | 'password' = 'text') {
    return html`<sl-input
      class="moss-input"
      .label=${label}
      type=${type}
      ?password-toggle=${type === 'password'}
      .value=${this.form[key]}
      @sl-input=${(e: Event) => {
        this.form = { ...this.form, [key]: (e.target as HTMLInputElement).value };
      }}
    ></sl-input>`;
  }

  render() {
    const problem = this.tried ? this.problemText() : undefined;
    return html`
      <div class="column relay-form">
        ${this.field('brokerUrl', msg('Broker address'))} ${this.field('groupId', msg('Group ID'))}
        ${this.field('token', msg('Access token'), 'password')} ${this.field('label', msg('Name'))}
        ${problem ? html`<div class="service-error" role="alert">${problem}</div>` : nothing}
        <div class="row relay-form-buttons">
          <button class="moss-button" ?disabled=${this.busy} @click=${() => this.save()}>
            ${msg('Save')}
          </button>
          ${this.config
            ? html`<button
                class="moss-button-secondary"
                ?disabled=${this.busy}
                @click=${() => this.emit(RELAY_SAVE, null)}
              >
                ${msg('Remove relay')}
              </button>`
            : nothing}
          <button
            class="moss-button-secondary"
            ?disabled=${this.busy}
            @click=${() => this.emit(RELAY_CANCEL)}
          >
            ${msg('Cancel')}
          </button>
        </div>
      </div>
    `;
  }

  static styles = [
    mossStyles,
    css`
      .relay-form {
        gap: 8px;
        padding: 8px 10px 12px;
      }

      .relay-form-buttons {
        gap: 8px;
        margin-top: 4px;
      }

      .service-error {
        color: var(--moss-color-danger);
        font-size: 13px;
      }
    `,
  ];
}
