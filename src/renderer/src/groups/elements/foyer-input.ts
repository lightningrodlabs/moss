import { css, html, LitElement } from 'lit';
import { customElement, property, query, state } from 'lit/decorators.js';
import { decodeHashFromBase64 } from '@holochain/client';
import { localized, msg, str } from '@lit/localize';
import { notifyError, sharedStyles, wrapPathInSvg } from '@holochain-open-dev/elements';
import { mdiClose } from '@mdi/js';

import '@shoelace-style/shoelace/dist/components/icon/icon.js';
import '@shoelace-style/shoelace/dist/components/textarea/textarea.js';
import '@shoelace-style/shoelace/dist/components/tooltip/tooltip.js';
import SlTextarea from '@shoelace-style/shoelace/dist/components/textarea/textarea.js';

import { mossStyles } from '../../shared-styles.js';
import { cleanFileName, type ImageAttachment, MAX_FILE_BYTES } from '../foyer-attachment.js';
import { MAX_MESSAGE_CHARACTERS } from '../foyer-payload.js';
import './file-name.js';
import { fileSize } from './file-size.js';
import './foyer-attach-menu.js';
import { type FoyerDraft, giveBack } from './foyer-draft.js';
import { inputKeyAction } from './foyer-input-keys.js';
import { scaleImage } from './scale-image.js';
import { sendIcon } from '../../ui/icons.js';
import { appendTranscript } from '../../asr/dictation.js';
import {
  insertMention,
  mentionCandidates,
  type MentionMember,
  mentionQuery,
} from './foyer-mentions.js';

/** The row where a user writes a message. It knows nothing about the network. */
@localized()
@customElement('foyer-input')
export class FoyerInput extends LitElement {
  @query('#msg-input')
  private _msgInput!: SlTextarea;

  /** The members that can be mentioned. */
  @property({ attribute: false })
  members: MentionMember[] = [];

  /** Sends a draft, and resolves with what could not be sent. */
  @property({ attribute: false })
  send!: (draft: FoyerDraft) => Promise<FoyerDraft | undefined>;

  @state()
  private _text = '';

  /** A pasted image that waits for Send. */
  @state()
  private _image: ImageAttachment | undefined;

  /** A chosen file that waits for Send. A message carries an image or a file, not both. */
  @state()
  private _file: File | undefined;

  /** The mention being typed, if any: where its `@` is and what follows it. */
  @state()
  private _mention: { start: number; query: string } | undefined;

  @state()
  private _selectedCandidate = 0;

  /** The `@` whose popup the user closed with Escape. */
  private _dismissedMention: number | undefined;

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

  private get _isTooLong(): boolean {
    return this._text.length > MAX_MESSAGE_CHARACTERS;
  }

  private get _canSend(): boolean {
    if (this._isTooLong) return false;
    return this._text.trim() !== '' || !!this._image || !!this._file;
  }

  private async _send() {
    if (!this._canSend) return;
    const sending = this.send({ text: this._text, image: this._image, file: this._file });
    this._setText('');
    this._mention = undefined;
    this._dismissedMention = undefined;
    this._image = undefined;
    this._file = undefined;
    this.focusInput();
    const unsent = await sending;
    if (!unsent) return;
    const kept = giveBack(unsent, { text: this._text, image: this._image, file: this._file });
    this._setText(kept.text);
    this._image = kept.image;
    this._file = kept.file;
  }

  private _chooseFile(file: File) {
    if (file.size > MAX_FILE_BYTES) {
      notifyError(msg('Files can be at most 100 MB'));
      return;
    }
    this._file = file;
    this._image = undefined;
    this.focusInput();
  }

  private async _onPaste(e: ClipboardEvent) {
    // Office programs put a picture of copied text next to the text itself.
    if (e.clipboardData?.getData('text/plain')) return;
    const image = Array.from(e.clipboardData?.files ?? []).find((f) => f.type.startsWith('image/'));
    if (!image) return;
    e.preventDefault();
    try {
      this._image = await scaleImage(image);
      this._file = undefined;
    } catch (error) {
      console.warn('Failed to read the pasted image:', error);
      notifyError(msg('This image cannot be read'));
    }
  }

  private get _textarea(): HTMLTextAreaElement | null {
    return this._msgInput?.shadowRoot?.querySelector('textarea') ?? null;
  }

  private get _candidates(): MentionMember[] {
    return this._mention ? mentionCandidates(this._mention.query, this.members) : [];
  }

  private _updateMention() {
    const mention = mentionQuery(this._msgInput.value, this._textarea?.selectionStart ?? 0);
    if (mention?.start !== this._dismissedMention) this._dismissedMention = undefined;
    if (mention?.start !== this._mention?.start || mention?.query !== this._mention?.query) {
      this._selectedCandidate = 0;
    }
    this._mention = this._dismissedMention === undefined ? mention : undefined;
  }

  private async _pickMention(member: MentionMember) {
    const textarea = this._textarea;
    if (!this._mention || !textarea) return;
    const { text, caret } = insertMention(
      this._msgInput.value,
      textarea.selectionStart,
      this._mention.start,
      member.nickname,
    );
    this._mention = undefined;
    this._setText(text);
    await this._msgInput.updateComplete;
    this.focusInput();
    textarea.setSelectionRange(caret, caret);
  }

  private _onKeydown(e: KeyboardEvent) {
    const candidates = this._candidates;
    const action = inputKeyAction(e, candidates.length > 0);
    if (!action) return;
    e.preventDefault();
    e.stopPropagation();
    const selected = Math.min(this._selectedCandidate, candidates.length - 1);
    switch (action) {
      case 'send':
        void this._send();
        break;
      case 'pick':
        void this._pickMention(candidates[selected]);
        break;
      case 'next':
        this._selectedCandidate = (selected + 1) % candidates.length;
        break;
      case 'previous':
        this._selectedCandidate = (selected + candidates.length - 1) % candidates.length;
        break;
      case 'dismiss':
        this._dismissedMention = this._mention?.start;
        this._mention = undefined;
        break;
    }
  }

  private _renderMentionPopup() {
    const candidates = this._candidates;
    if (candidates.length === 0) return html``;
    const selected = Math.min(this._selectedCandidate, candidates.length - 1);
    return html`
      <div class="mention-popup" role="listbox" aria-label=${msg('Mention a member')}>
        ${candidates.map(
          (member, i) => html`
            <div
              class="mention-option ${i === selected ? 'selected' : ''}"
              role="option"
              aria-selected=${i === selected ? 'true' : 'false'}
              @mousedown=${(e: MouseEvent) => {
                // Keep the focus, and with it the caret, in the text.
                e.preventDefault();
                void this._pickMention(member);
              }}
            >
              <agent-avatar
                disable-copy=${true}
                .size=${20}
                .agentPubKey=${decodeHashFromBase64(member.agent)}
              ></agent-avatar>
              <span class="mention-name">${member.nickname}</span>
            </div>
          `,
        )}
      </div>
      <div class="visually-hidden" aria-live="polite">${candidates[selected].nickname}</div>
    `;
  }

  private _renderAttachment() {
    if (!this._image && !this._file) return html``;
    return html`
      <div class="attachment">
        ${this._image
          ? html`<img src=${this._image.dataUrl} alt=${msg('Pasted image')} />`
          : html`
              <div class="file">
                <file-name .name=${cleanFileName(this._file!.name)}></file-name>
                <span class="file-size">${fileSize(this._file!.size)}</span>
              </div>
            `}
        <sl-tooltip content=${msg('Remove')}>
          <button
            class="moss-button remove-attachment"
            aria-label=${msg('Remove')}
            @click=${() => {
              this._image = undefined;
              this._file = undefined;
              this.focusInput();
            }}
          >
            <sl-icon .src=${wrapPathInSvg(mdiClose)}></sl-icon>
          </button>
        </sl-tooltip>
      </div>
    `;
  }

  private _renderTooLong() {
    return html`
      <div class=${this._isTooLong ? 'too-long' : 'visually-hidden'} role="status">
        ${this._isTooLong
          ? msg(
              str`A message can have at most ${MAX_MESSAGE_CHARACTERS} characters. Send longer text as a file.`,
            )
          : ''}
      </div>
    `;
  }

  render() {
    return html`
      ${this._renderMentionPopup()} ${this._renderAttachment()} ${this._renderTooLong()}
      <div class="send-controls">
        <sl-textarea
          id="msg-input"
          class="msg-input"
          rows="1"
          resize="auto"
          @sl-input=${() => {
            this._text = this._msgInput.value;
            this._updateMention();
          }}
          @keyup=${(e: KeyboardEvent) => {
            if (e.key.startsWith('Arrow') || e.key === 'Home' || e.key === 'End') {
              this._updateMention();
            }
          }}
          @click=${() => this._updateMention()}
          @paste=${(e: ClipboardEvent) => this._onPaste(e)}
          @sl-blur=${() => {
            this._mention = undefined;
          }}
          @keydown=${(e: KeyboardEvent) => this._onKeydown(e)}
          placeholder=${msg('my message')}
        ></sl-textarea>
        <div class="send-buttons ${this._stackButtons ? 'stacked' : ''}">
          <foyer-attach-menu
            @file-chosen=${(e: CustomEvent<File>) => this._chooseFile(e.detail)}
            @dictation-text=${(e: CustomEvent<string>) =>
              // Dictated text goes into the input for the user to edit and send.
              this._setText(appendTranscript(this._msgInput.value, e.detail))}
          ></foyer-attach-menu>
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
      .mention-popup {
        position: absolute;
        bottom: 100%;
        left: 5px;
        right: 5px;
        z-index: 2;
        max-height: 240px;
        overflow-y: auto;
        border-radius: 8px;
        padding: 4px;
        background: var(--moss-color-surface-raised);
        color: var(--moss-color-text);
        box-shadow: 0 4px 12px var(--moss-color-shadow);
      }
      .mention-option {
        display: flex;
        align-items: center;
        gap: 8px;
        padding: 4px 6px;
        border-radius: 6px;
        cursor: pointer;
      }
      .mention-option.selected,
      .mention-option:hover {
        background: var(--moss-color-surface-hover);
      }
      .mention-name {
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .visually-hidden {
        position: absolute;
        width: 1px;
        height: 1px;
        overflow: hidden;
        clip-path: inset(50%);
      }
      .attachment {
        display: flex;
        align-items: flex-start;
        gap: 6px;
        padding: 5px 5px 0;
      }
      .file {
        display: flex;
        gap: 8px;
        min-width: 0;
        padding: 6px 8px;
        border-radius: 8px;
        font-size: 14px;
        background: var(--moss-color-surface);
        color: var(--moss-color-text);
      }
      .file-size {
        flex-shrink: 0;
        color: var(--moss-color-text-muted);
      }
      .attachment img {
        height: 64px;
        max-width: 70%;
        object-fit: contain;
        border-radius: 6px;
      }
      .remove-attachment {
        display: flex;
        padding: 4px;
        border-radius: 50%;
        font-size: 14px;
      }
      .too-long {
        padding: 5px 10px 0;
        font-size: 12px;
        color: var(--moss-color-text);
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
      /* A placeholder that wraps would make the empty input two lines tall. */
      .msg-input::part(textarea)::placeholder {
        white-space: nowrap;
      }
      .send-button {
        padding: 0 11px;
        border-radius: 9px;
        flex-shrink: 0;
      }
    `,
  ];
}
