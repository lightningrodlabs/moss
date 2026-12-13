import { css, html, LitElement } from 'lit';
import { customElement, query, state } from 'lit/decorators.js';
import { localized, msg } from '@lit/localize';
import { sharedStyles } from '@holochain-open-dev/elements';

import '@shoelace-style/shoelace/dist/components/textarea/textarea.js';
import '@shoelace-style/shoelace/dist/components/tooltip/tooltip.js';
import SlTextarea from '@shoelace-style/shoelace/dist/components/textarea/textarea.js';

import { mossStyles } from '../../shared-styles.js';
import { sendIcon } from '../../ui/icons.js';
import '../../asr/dictation-button.js';
import { appendTranscript } from '../../asr/dictation.js';

/** What the user wants to send, before it becomes a message. */
export type FoyerDraft = { text: string };

export const FOYER_SEND_EVENT = 'foyer-send';

declare global {
  interface HTMLElementEventMap {
    [FOYER_SEND_EVENT]: CustomEvent<FoyerDraft>;
  }
}

/** The row where a user writes a message. It knows nothing about the network. */
@localized()
@customElement('foyer-input')
export class FoyerInput extends LitElement {
  @query('#msg-input')
  private _msgInput!: SlTextarea;

  @state()
  private _text = '';

  // Once the message wraps past one line, the mic and send buttons stack
  // in a column so the text keeps more width. They go back side by side
  // only when the input is empty, because stacking widens the input and
  // could otherwise unwrap the text and flip the layout back and forth.
  @state()
  private _stackButtons = false;

  private _singleLineInputHeight = 0;

  private _inputResize = new ResizeObserver(() => this._updateButtonStacking());

  private _updateButtonStacking() {
    const height = this._msgInput?.getBoundingClientRect().height ?? 0;
    if (height === 0) return; // hidden; nothing to measure
    if (!this._msgInput.value) {
      this._singleLineInputHeight = height;
      this._stackButtons = false;
    } else if (this._singleLineInputHeight && height > this._singleLineInputHeight + 4) {
      this._stackButtons = true;
    }
  }

  connectedCallback() {
    super.connectedCallback();
    if (this._msgInput) this._inputResize.observe(this._msgInput);
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    this._inputResize.disconnect();
  }

  firstUpdated() {
    this._inputResize.observe(this._msgInput);
  }

  focusInput() {
    this._msgInput.focus();
  }

  private _setText(text: string) {
    this._msgInput.value = text;
    this._text = text;
  }

  private get _canSend(): boolean {
    return this._text.trim() !== '';
  }

  private _send() {
    if (!this._canSend) return;
    this.dispatchEvent(
      new CustomEvent<FoyerDraft>(FOYER_SEND_EVENT, { detail: { text: this._text } }),
    );
    this._setText('');
    this.focusInput();
  }

  private _onKeydown(e: KeyboardEvent) {
    // Enter sends; Shift+Enter starts a new line; Enter that
    // confirms an IME composition belongs to the IME.
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      e.stopPropagation();
      this._send();
    }
  }

  render() {
    return html`
      <div class="send-controls">
        <sl-textarea
          id="msg-input"
          class="msg-input"
          rows="1"
          resize="auto"
          @sl-input=${() => {
            this._text = this._msgInput.value;
          }}
          @keydown=${(e: KeyboardEvent) => this._onKeydown(e)}
          placeholder=${msg('my message')}
        ></sl-textarea>
        <div class="send-buttons ${this._stackButtons ? 'stacked' : ''}">
          <moss-dictation-button
            @dictation-text=${(e: CustomEvent<string>) =>
              // Dictated text goes into the input for the user to edit and send.
              this._setText(appendTranscript(this._msgInput.value, e.detail))}
          ></moss-dictation-button>
          <sl-tooltip content=${msg('Send')}>
            <button
              class="moss-button send-button"
              aria-label=${msg('Send')}
              ?disabled=${!this._canSend}
              @click=${() => this._send()}
            >
              <div class="column center-content" style="padding-top: 2px;">${sendIcon(18)}</div>
            </button>
          </sl-tooltip>
        </div>
      </div>
    `;
  }

  static styles = [
    sharedStyles,
    mossStyles,
    css`
      :host {
        display: block;
        position: relative;
        min-width: 0;
      }
      .send-controls {
        display: flex;
        justify-content: flex-end;
        /* The input grows upward with its text; the buttons stay one line
           tall at the bottom. */
        align-items: flex-end;
        padding: 5px;
        gap: 8px;
      }
      .send-buttons {
        display: flex;
        gap: 8px;
        align-items: flex-end;
        flex-shrink: 0;
      }
      /* One line of the input tall, whether side by side or stacked. */
      .send-buttons moss-dictation-button,
      .send-buttons .send-button {
        height: 40px;
        box-sizing: border-box;
      }
      .send-buttons.stacked {
        flex-direction: column;
        align-items: stretch;
      }
      .msg-input {
        flex: 1;
        min-width: 0;
      }
      .msg-input::part(textarea) {
        max-height: 9em;
        overflow-y: auto;
      }
      .send-button {
        padding: 0 11px;
        border-radius: 9px;
        flex-shrink: 0;
      }
    `,
  ];
}
