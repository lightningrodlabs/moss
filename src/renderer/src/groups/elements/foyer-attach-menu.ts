import { consume } from '@lit/context';
import { css, html, LitElement } from 'lit';
import { customElement, query } from 'lit/decorators.js';
import { localized, msg } from '@lit/localize';
import { wrapPathInSvg } from '@holochain-open-dev/elements';
import { mdiMicrophone, mdiPaperclip, mdiPlus, mdiStop } from '@mdi/js';

import '@shoelace-style/shoelace/dist/components/dropdown/dropdown.js';
import '@shoelace-style/shoelace/dist/components/icon/icon.js';
import '@shoelace-style/shoelace/dist/components/menu/menu.js';
import '@shoelace-style/shoelace/dist/components/menu-item/menu-item.js';
import '@shoelace-style/shoelace/dist/components/spinner/spinner.js';
import '@shoelace-style/shoelace/dist/components/tooltip/tooltip.js';

import { DictationController } from '../../asr/dictation-controller.js';
import { mossStoreContext } from '../../context.js';
import type { MossStore } from '../../moss-store.js';
import { mossStyles } from '../../shared-styles.js';
import { servicesState } from '../../services/services-state.js';

/** Fired once per final transcript segment; `detail` is the trimmed text. */
export const DICTATION_TEXT_EVENT = 'dictation-text';
/** Fired when the user chose a file to offer. */
export const FILE_CHOSEN_EVENT = 'file-chosen';

declare global {
  interface HTMLElementEventMap {
    [DICTATION_TEXT_EVENT]: CustomEvent<string>;
    [FILE_CHOSEN_EVENT]: CustomEvent<File>;
  }
}

/**
 * What a message can get besides typed text. While a dictation runs, the menu
 * button is its stop button, so ending it takes one click.
 */
@localized()
@customElement('foyer-attach-menu')
export class FoyerAttachMenu extends LitElement {
  @consume({ context: mossStoreContext, subscribe: true })
  mossStore!: MossStore;

  @query('#file-input')
  private _fileInput!: HTMLInputElement;

  private _dictation = new DictationController(
    this,
    () => servicesState().isEnabled('asr'),
    (text) => this.dispatchEvent(new CustomEvent(DICTATION_TEXT_EVENT, { detail: text })),
  );

  private _onSelect(e: CustomEvent<{ item: { value: string } }>) {
    if (e.detail.item.value === 'file') this._fileInput.click();
    else this._dictation.toggle();
  }

  private _onFileChosen() {
    const file = this._fileInput.files?.[0];
    // Choosing the same file again must fire `change` again.
    this._fileInput.value = '';
    if (file) this.dispatchEvent(new CustomEvent(FILE_CHOSEN_EVENT, { detail: file }));
  }

  private _renderDictationButton() {
    // After stop, the last audio is still being transcribed; its text
    // lands in the input when this state ends.
    const finishing = this._dictation.state === 'stopping';
    const label = finishing ? msg('Finishing transcription') : msg('Stop dictation');
    return html`
      <sl-tooltip content=${label}>
        <button
          class="moss-button menu-button ${finishing ? 'finishing' : 'listening'}"
          aria-label=${label}
          ?disabled=${finishing}
          @click=${() => this._dictation.toggle()}
        >
          ${finishing
            ? html`<sl-spinner></sl-spinner>`
            : html`<sl-icon .src=${wrapPathInSvg(mdiStop)}></sl-icon>`}
        </button>
      </sl-tooltip>
    `;
  }

  private _renderMenu() {
    return html`
      <sl-dropdown placement="top-end" hoist>
        <button slot="trigger" class="moss-button menu-button" aria-label=${msg('Add to message')}>
          <sl-icon .src=${wrapPathInSvg(mdiPlus)}></sl-icon>
        </button>
        <sl-menu @sl-select=${(e: CustomEvent) => this._onSelect(e)}>
          <sl-menu-item value="file">
            <sl-icon slot="prefix" .src=${wrapPathInSvg(mdiPaperclip)}></sl-icon>
            ${msg('Send file')}
          </sl-menu-item>
          ${this._dictation.available
            ? html`
                <sl-menu-item value="dictate">
                  <sl-icon slot="prefix" .src=${wrapPathInSvg(mdiMicrophone)}></sl-icon>
                  ${msg('Dictate a message')}
                </sl-menu-item>
              `
            : ''}
        </sl-menu>
      </sl-dropdown>
    `;
  }

  render() {
    return html`
      ${this._dictation.state === 'idle' ? this._renderMenu() : this._renderDictationButton()}
      <input id="file-input" type="file" hidden @change=${() => this._onFileChosen()} />
    `;
  }

  static styles = [
    mossStyles,
    css`
      :host {
        display: flex;
      }
      .menu-button {
        height: 40px;
        box-sizing: border-box;
        padding: 0 9px;
        border-radius: 9px;
        font-size: 20px;
        display: flex;
        align-items: center;
      }
      .menu-button.finishing:disabled {
        opacity: 1;
        background: var(--moss-color-button-bg);
      }
      .menu-button sl-spinner {
        font-size: 20px;
        --indicator-color: var(--moss-color-text-on-accent);
        --track-color: transparent;
      }
      .menu-button.listening {
        background: var(--moss-color-danger);
        animation: pulse 1.4s ease-in-out infinite;
      }
      @keyframes pulse {
        50% {
          opacity: 0.6;
        }
      }
    `,
  ];
}
