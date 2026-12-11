import { customElement, state } from 'lit/decorators.js';
import { css, html, LitElement } from 'lit';
import { localized, msg } from '@lit/localize';
import { notifyError } from '@holochain-open-dev/elements';

import { mossStyles } from '../../shared-styles.js';
import {
  ColorSchemePreference,
  readColorSchemePreference,
  saveColorSchemePreference,
} from '../../theme/color-scheme.js';

/**
 * Settings > Appearance: the color scheme of Moss.
 */
@localized()
@customElement('moss-appearance-settings')
export class MossAppearanceSettings extends LitElement {
  @state()
  private _preference: ColorSchemePreference = readColorSchemePreference(window.localStorage);

  private async select(preference: ColorSchemePreference) {
    this._preference = preference;
    try {
      await saveColorSchemePreference(preference);
    } catch (e) {
      console.error('Failed to save the color scheme:', e);
      notifyError(msg('Failed to change the color scheme.'));
    }
  }

  render() {
    const choice = (preference: ColorSchemePreference, label: string) => html`
      <button
        type="button"
        class="mode ${this._preference === preference ? 'selected' : ''}"
        aria-pressed=${this._preference === preference ? 'true' : 'false'}
        @click=${() => this.select(preference)}
      >
        ${label}
      </button>
    `;
    return html`
      <div class="column flex-1">
        <div class="title">${msg('Color scheme')}</div>
        <div class="row mode-switch" style="align-self: flex-start;">
          ${choice('system', msg('System'))}${choice('light', msg('Light'))}${choice(
            'dark',
            msg('Dark'),
          )}
        </div>
        <div class="hint">
          ${msg('Dark colors are experimental. Most of Moss stays light for now.')}
        </div>
      </div>
    `;
  }

  static styles = [
    mossStyles,
    css`
      .title {
        font-weight: 500;
        margin-bottom: 12px;
      }
      .hint {
        margin-top: 16px;
        opacity: 0.8;
      }
    `,
  ];
}
