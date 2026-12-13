import { css, html, LitElement } from 'lit';
import { customElement, state } from 'lit/decorators.js';
import { consume } from '@lit/context';
import { localized, msg, str } from '@lit/localize';

import { mossStyles } from '../../shared-styles.js';
import { mossStoreContext } from '../../context.js';
import { MossStore } from '../../moss-store.js';
import { addMyTheme, followThemeChoices, readMyThemes, removeMyTheme } from '../theme-choice.js';
import {
  BUILTIN_THEME_SOURCE,
  sampleThemes,
  themeKey,
  themeSchemes,
  type LibraryTheme,
} from '../theme-library.js';
import { loadLibraryThemes } from '../load-library-themes.js';
import { renderThemeSamples, themeSampleStyles } from './theme-sample.js';

/**
 * The Themes section of the Library: every theme on offer, with a button
 * that adds it to My Themes or takes it off again.
 */
@localized()
@customElement('moss-library-themes')
export class MossLibraryThemes extends LitElement {
  @consume({ context: mossStoreContext, subscribe: true })
  private _mossStore: MossStore | undefined;

  @state()
  private _themes: LibraryTheme[] = sampleThemes();

  @state()
  private _myThemeKeys = new Set<string>();

  private _stopFollowing: (() => void) | undefined;

  connectedCallback() {
    super.connectedCallback();
    this._stopFollowing = followThemeChoices(() => {
      this._myThemeKeys = new Set(readMyThemes(window.localStorage).map(themeKey));
    });
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    this._stopFollowing?.();
  }

  async firstUpdated() {
    if (!this._mossStore) return;
    try {
      this._themes = await loadLibraryThemes(this._mossStore);
    } catch (e) {
      console.warn('Failed to load the themes of the Library:', e);
    }
  }

  private sourceLabel(theme: LibraryTheme): string {
    if (theme.source === BUILTIN_THEME_SOURCE) return msg('Included with Moss');
    try {
      return new URL(theme.source).hostname;
    } catch {
      return theme.source;
    }
  }

  private schemesLabel(theme: LibraryTheme): string {
    const schemes = themeSchemes(theme.definition);
    if (schemes.length === 2) return msg('Light and dark');
    return schemes[0] === 'light' ? msg('Light only') : msg('Dark only');
  }

  private renderTheme(theme: LibraryTheme) {
    const mine = this._myThemeKeys.has(themeKey(theme));
    return html`<div class="theme column">
      ${renderThemeSamples(theme)}
      <div class="name">${theme.definition.name}</div>
      <div class="description">${theme.definition.description ?? ''}</div>
      <div class="details">${this.schemesLabel(theme)} · ${this.sourceLabel(theme)}</div>
      ${mine
        ? html`<button
            type="button"
            class="moss-button-secondary"
            aria-label=${msg(str`Remove ${theme.definition.name} from My Themes`)}
            @click=${() => removeMyTheme(theme)}
          >
            ${msg('Remove from My Themes')}
          </button>`
        : html`<button
            type="button"
            class="moss-button"
            aria-label=${msg(str`Add ${theme.definition.name} to My Themes`)}
            @click=${() => addMyTheme(theme)}
          >
            ${msg('Add to My Themes')}
          </button>`}
    </div>`;
  }

  render() {
    return html`<div class="column">
      <div class="hint">
        ${msg(
          'Add a theme to My Themes. You can then select it in Settings > Appearance, and as a steward in the settings of a group.',
        )}
      </div>
      <div class="themes">${this._themes.map((theme) => this.renderTheme(theme))}</div>
    </div>`;
  }

  static styles = [
    mossStyles,
    themeSampleStyles,
    css`
      :host {
        display: block;
        padding: 0 20px 20px 20px;
        color: var(--moss-color-text);
      }
      .hint {
        margin: 8px 0 16px 0;
        color: var(--moss-color-text-muted);
      }
      .themes {
        display: flex;
        flex-wrap: wrap;
        gap: 16px;
      }
      .theme {
        width: 240px;
        padding: 12px;
        border-radius: 12px;
        background: var(--moss-color-surface);
        border: 1px solid var(--moss-color-border);
      }
      .samples {
        height: 90px;
      }
      .name {
        margin-top: 10px;
        font-size: 16px;
        font-weight: 600;
      }
      .description {
        margin-top: 4px;
        min-height: 38px;
        font-size: 14px;
      }
      .theme button {
        font-size: 14px;
        padding: 8px 12px;
        text-align: center;
      }
      .details {
        margin: 8px 0 12px 0;
        font-size: 12px;
        color: var(--moss-color-text-muted);
      }
    `,
  ];
}
