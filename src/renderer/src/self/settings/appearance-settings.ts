import { customElement, state } from 'lit/decorators.js';
import { css, html, LitElement } from 'lit';
import { localized, msg } from '@lit/localize';
import { notifyError } from '@holochain-open-dev/elements';

import { consume } from '@lit/context';
import '@shoelace-style/shoelace/dist/components/switch/switch.js';
import type SlSwitch from '@shoelace-style/shoelace/dist/components/switch/switch.js';
import { mossStyles } from '../../shared-styles.js';
import { mossStoreContext } from '../../context.js';
import { MossStore } from '../../moss-store.js';
import {
  readThemeChoice,
  readUseGroupThemes,
  saveThemeChoice,
  saveUseGroupThemes,
} from '../../theme/theme-choice.js';
import { builtinThemes, defaultTheme, themeKey, LibraryTheme } from '../../theme/theme-library.js';
import { loadLibraryThemes, withTheme } from '../../theme/load-library-themes.js';
import '../../theme/elements/theme-picker.js';
import type { ThemeSelectedEvent } from '../../theme/elements/theme-picker.js';
import {
  ColorSchemePreference,
  readColorSchemePreference,
  saveColorSchemePreference,
} from '../../theme/color-scheme.js';

/**
 * Settings > Appearance: the color scheme and the theme of Moss.
 */
@localized()
@customElement('moss-appearance-settings')
export class MossAppearanceSettings extends LitElement {
  @state()
  private _preference: ColorSchemePreference = readColorSchemePreference(window.localStorage);

  @consume({ context: mossStoreContext, subscribe: true })
  private _mossStore: MossStore | undefined;

  @state()
  private _theme: LibraryTheme = readThemeChoice(window.localStorage) ?? defaultTheme();

  @state()
  private _themes: LibraryTheme[] = withTheme(builtinThemes(), this._theme);

  @state()
  private _useGroupThemes = readUseGroupThemes(window.localStorage);

  async firstUpdated() {
    if (!this._mossStore) return;
    try {
      this._themes = await loadLibraryThemes(this._mossStore, this._theme);
    } catch (e) {
      console.warn('Failed to load the theme library:', e);
    }
  }

  private selectTheme(theme: LibraryTheme | undefined) {
    this._theme = theme ?? defaultTheme();
    saveThemeChoice(this._theme);
  }

  private setUseGroupThemes(use: boolean) {
    this._useGroupThemes = use;
    saveUseGroupThemes(use);
  }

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

        <div class="title" style="margin-top: 32px;">${msg('Theme')}</div>
        <moss-theme-picker
          .themes=${this._themes}
          .selected=${themeKey(this._theme)}
          @theme-selected=${(e: ThemeSelectedEvent) => this.selectTheme(e.detail.theme)}
        ></moss-theme-picker>
        <div class="hint">
          ${msg(
            'A theme that has only light or only dark colors applies in that color scheme. In the other one, Moss uses its default colors.',
          )}
        </div>
        <sl-switch
          style="margin-top: 20px;"
          ?checked=${this._useGroupThemes}
          @sl-change=${(e: Event) => this.setUseGroupThemes((e.target as SlSwitch).checked)}
        >
          ${msg('Show each group in the theme its stewards selected')}
        </sl-switch>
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
