import { css, html, LitElement } from 'lit';
import { customElement, property, query, state } from 'lit/decorators.js';
import { localized, msg } from '@lit/localize';
import '@shoelace-style/shoelace/dist/components/avatar/avatar.js';
import '@shoelace-style/shoelace/dist/components/button/button.js';
import '@shoelace-style/shoelace/dist/components/tooltip/tooltip.js';

import { resizeAndExportImg } from '../utils.js';
import { FormField, FormFieldController, notifyError } from '@holochain-open-dev/elements';
import { mossStyles } from '../shared-styles.js';
import { closeIcon, plusIcon } from './icons.js';

@localized()
@customElement('moss-select-avatar')
export class MossSelectAvatar extends LitElement implements FormField {
  @property({ attribute: 'name' })
  name: string = 'avatar';

  @property()
  required: boolean = false;

  /** Show a remove button over the picture on hover, so the user can clear it. */
  @property({ type: Boolean })
  clearable: boolean = false;

  @property()
  shape: 'circle' | 'square' | 'rounded' = 'circle';

  @property()
  disabled: boolean = false;

  @property()
  defaultValue: string | undefined;

  @property()
  label: string = msg('Choose Profile Picture');

  @query('#avatar-file-picker')
  private _avatarFilePicker!: HTMLInputElement;

  @query('#error-input')
  private _errorInput!: HTMLInputElement;

  @state()
  value: string | undefined;

  reset() {
    this.value = this.defaultValue;
  }

  _controller = new FormFieldController(this);

  reportValidity() {
    const invalid = this.required !== false && !this.value;
    if (invalid) {
      this._errorInput.setCustomValidity(msg('Avatar is required'));
      this._errorInput.reportValidity();
    }

    return !invalid;
  }

  onAvatarUploaded() {
    if (this._avatarFilePicker.files && this._avatarFilePicker.files[0]) {
      const reader = new FileReader();
      // Clearing the input lets the user choose the same file again.
      const reportUnreadable = () => {
        this._avatarFilePicker.value = '';
        notifyError(msg('This image cannot be read'));
      };
      reader.onerror = () => {
        console.error('Failed to read the chosen file:', reader.error);
        reportUnreadable();
      };
      reader.onload = (e) => {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onerror = () => {
          console.error('Failed to decode the chosen image.');
          reportUnreadable();
        };
        img.onload = () => {
          try {
            this.value = resizeAndExportImg(img);
          } catch (e) {
            console.error('Failed to resize the chosen image:', e);
            reportUnreadable();
            return;
          }
          this._avatarFilePicker.value = '';
          this.dispatchEvent(
            new CustomEvent('avatar-selected', {
              composed: true,
              bubbles: true,
              detail: {
                avatar: this.value,
              },
            }),
          );
        };
        img.src = e.target?.result as string;
      };
      reader.readAsDataURL(this._avatarFilePicker.files[0]);
    }
  }

  clear() {
    this.value = '';
    this.dispatchEvent(
      new CustomEvent('avatar-selected', {
        composed: true,
        bubbles: true,
        detail: {
          avatar: '',
        },
      }),
    );
  }

  renderAvatar() {
    if (this.value)
      return html`
        <img
          class="image-picker-img ${this.shape === 'rounded' ? 'rounded' : ''}"
          alt=${this.label ? this.label : 'image picker'}
          src=${this.value}
          @click=${() => this._avatarFilePicker.click()}
        />
      `;
    else
      return html` <div class="column" style="align-items: center;">
        <button
          class="image-picker-button ${this.shape === 'rounded' ? 'rounded' : ''}"
          .disabled=${this.disabled}
          @click=${() => this._avatarFilePicker.click()}
        >
          ${plusIcon()}
        </button>
      </div>`;
  }

  render() {
    return html`<input
        type="file"
        id="avatar-file-picker"
        style="display: none"
        @change=${this.onAvatarUploaded}
      />
      <div class="column" style="position: relative; align-items: center">
        <input
          id="error-input"
          style="position: absolute; z-index: -1; left: 50%; top: 30px; height: 0; width: 0"
        />
        <div class="avatar-wrapper">
          <sl-tooltip placement="bottom" content="${this.label}">
            ${this.renderAvatar()}
          </sl-tooltip>
          ${this.clearable && this.value && !this.disabled
            ? html`<sl-tooltip placement="top" content=${msg('Remove picture')}>
                <button
                  class="clear-button"
                  aria-label=${msg('Remove picture')}
                  @click=${() => this.clear()}
                >
                  ${closeIcon(20)}
                </button>
              </sl-tooltip>`
            : ''}
        </div>
      </div>`;
  }

  static styles = [
    mossStyles,
    css`
      .image-picker-button {
        all: unset;
        display: flex;
        align-items: center;
        justify-content: center;
        border-radius: 50%;
        height: 80px;
        width: 80px;
        cursor: pointer;
        border: 1px solid var(--moss-color-text-subtle);
        background-color: var(--moss-color-surface-hover);
      }

      .image-picker-img {
        border-radius: 50%;
        height: 80px;
        width: 80px;
        cursor: pointer;
        border: 1px solid var(--moss-color-text-subtle);
        background-color: color-mix(in srgb, var(--moss-color-button-bg-disabled) 38%, transparent);
      }

      .avatar-wrapper {
        position: relative;
      }

      .clear-button {
        all: unset;
        position: absolute;
        top: 0;
        right: 0;
        display: flex;
        align-items: center;
        justify-content: center;
        width: 20px;
        height: 20px;
        border-radius: 50%;
        cursor: pointer;
        color: var(--moss-color-text);
        background: var(--moss-color-surface-muted);
        border: 1px solid var(--moss-color-text-subtle);
        opacity: 0;
        transition: opacity 0.1s;
      }

      .avatar-wrapper:hover .clear-button,
      .clear-button:focus-visible {
        opacity: 1;
      }

      .icon-btn {
        all: unset;
        display: flex;
        align-items: center;
        justify-content: center;
        border-radius: 4px;
        width: 24px;
        height: 24px;
        cursor: pointer;
        background: var(--moss-color-control-hover);
      }

      .grey {
        background: var(--moss-color-surface-muted);
      }

      .rounded {
        border-radius: 12px;
      }
    `,
  ];
}
