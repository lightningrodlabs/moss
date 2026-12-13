import { customElement, state } from 'lit/decorators.js';
import { css, html, LitElement } from 'lit';
import { localized, msg } from '@lit/localize';
import { notifyError } from '@holochain-open-dev/elements';

import '@shoelace-style/shoelace/dist/components/switch/switch.js';
import type SlSwitch from '@shoelace-style/shoelace/dist/components/switch/switch.js';
import { mossStyles } from '../../shared-styles.js';
import {
  followThemeChoices,
  readMyThemes,
  readThemeChoice,
  readUseGroupThemes,
  saveThemeChoice,
  saveUseGroupThemes,
} from '../../theme/theme-choice.js';
import { defaultTheme, themeKey, LibraryTheme } from '../../theme/theme-library.js';
import { withTheme } from '../../theme/load-library-themes.js';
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

  @state()
  private _theme: LibraryTheme = readThemeChoice(window.localStorage) ?? defaultTheme();

  /** My Themes, with the theme in use if the user took it off the list. */
  @state()
  private _themes: LibraryTheme[] = [];

  @state()
  private _useGroupThemes = readUseGroupThemes(window.localStorage);

  private _stopFollowingThemes: (() => void) | undefined;

  connectedCallback() {
    super.connectedCallback();
    this._stopFollowingThemes = followThemeChoices(() => {
      this._themes = withTheme(readMyThemes(window.localStorage), this._theme);
    });
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    this._stopFollowingThemes?.();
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
            'The Library has more themes to add. A theme that has only light or only dark colors applies in that color scheme. In the other one, Moss uses its default colors.',
          )}
        </div>
        <sl-switch
          style="margin-top: 20px;"
          ?checked=${this._useGroupThemes}
          @sl-change=${(e: Event) => this.setUseGroupThemes((e.target as SlSwitch).checked)}
        >
          ${msg('Show each group in its default theme')}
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
      /* The thumb of the switch is taller than its row, and must stay inside the scrolling area. */
      sl-switch {
        margin-bottom: 4px;
      }
    `,
  ];
}
