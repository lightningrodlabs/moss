import { css, html, LitElement } from 'lit';
import { customElement, property, query, state } from 'lit/decorators.js';
import { localized, msg, str } from '@lit/localize';
import '@shoelace-style/shoelace/dist/components/avatar/avatar.js';
import '@shoelace-style/shoelace/dist/components/button/button.js';

import { resizeAndExportImg } from '../utils.js';
import { FormField, FormFieldController, notifyError } from '@holochain-open-dev/elements';
import { mossStyles } from '../shared-styles.js';
import { editIcon, plusIcon, rebootIcon, trashIcon } from './icons.js';

@localized()
@customElement('moss-select-avatar-fancy')
export class MossSelectAvatarFancy extends LitElement implements FormField {
  @property({ attribute: 'name' })
  name: string = 'avatar';

  @property()
  required: boolean = false;

  @property()
  shape: 'circle' | 'square' | 'rounded' = 'circle';

  @property()
  disabled: boolean = false;

  @property()
  defaultImgs: string[] | undefined;

  @property()
  label: string = msg('Avatar');

  @property({ type: Boolean })
  showLabel = false;

  @property()
  tooltipText = msg('Choose Avatar');

  @query('#avatar-file-picker')
  private _avatarFilePicker!: HTMLInputElement;

  @query('#error-input')
  private _errorInput!: HTMLInputElement;

  @state()
  value: string | undefined;

  _controller = new FormFieldController(this);

  reportValidity() {
    const invalid = this.required !== false && !this.value;
    if (invalid) {
      this._errorInput.setCustomValidity(msg(str`${this.label} is required`));
      this._errorInput.reportValidity();
    }

    return !invalid;
  }

  firstUpdated() {
    // If default images are passed, choose a random one to start with
    if (this.defaultImgs) this.reset();
  }

  reset() {
    if (this.defaultImgs) {
      // Randomly select one of the default images
      const randomIndex = Math.floor(Math.random() * this.defaultImgs.length);
      this.value = this.defaultImgs[randomIndex];
      this.dispatchEvent(
        new CustomEvent('avatar-selected', {
          composed: true,
          bubbles: true,
          detail: {
            avatar: this.value,
          },
        }),
      );
    } else {
      this.value = undefined;
    }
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

  renderAvatar() {
    if (this.value)
      return html`
        <img
          class="image-picker-img"
          alt=${this.label ? this.label : 'image picker'}
          src=${this.value}
        />
        <div class="overlay column center-content" @click=${() => this._avatarFilePicker.click()}>
          ${editIcon(20)}
        </div>
      `;
    else
      return html` <div class="column" style="align-items: center;">
        <button
          class="image-picker-button"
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
        ${this.showLabel
          ? html`
              <span style="font-size: var(--sl-input-label-font-size-medium); margin-bottom: 4px"
                >${this.label}${this.required !== false ? ' *' : ''}</span
              >
            `
          : html``}
        <div style="position: relative; margin: 0; padding: 0; height: 82px;">
          <sl-tooltip placement="bottom" content=${this.tooltipText}>
            ${this.renderAvatar()}
          </sl-tooltip>
          <div class="column center-content" style="position: absolute; right: -28px; bottom: 2px;">
            <!-- <sl-tooltip content=${msg('Clear')}>
            <button class="icon-btn grey" style="margin-bottom: 4px;">${trashIcon()}</button>
          </sl-tooltip> -->
            <sl-tooltip content=${msg('random image')} placement="right">
              <button class="icon-btn" @click=${() => this.reset()}>${rebootIcon()}</button>
            </sl-tooltip>
          </div>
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
        border-radius: 12px;
        height: 80px;
        width: 80px;
        cursor: pointer;
        border: 1px solid var(--moss-color-text-subtle);
        background-color: var(--moss-color-surface-hover);
      }

      .image-picker-img {
        border-radius: 12px;
        height: 80px;
        width: 80px;
        cursor: pointer;
        border: 1px solid transparent;
      }

      .overlay {
        position: absolute;
        top: 0;
        border-radius: 12px;
        height: 82px;
        width: 82px;
        cursor: pointer;
        background: transparent;
        color: transparent;
      }

      .overlay:hover {
        background: color-mix(in srgb, var(--moss-color-button-bg) 66%, transparent);
        color: var(--moss-color-text-on-accent);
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
    `,
  ];
}
