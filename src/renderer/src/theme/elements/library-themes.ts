import { css, html, LitElement } from 'lit';
import { customElement, state } from 'lit/decorators.js';
import { consume } from '@lit/context';
import { localized, msg, str } from '@lit/localize';

import { notify, notifyError } from '@holochain-open-dev/elements';
import type { ColorScheme } from '@theweave/api';

import { mossStyles } from '../../shared-styles.js';
import { mossStoreContext } from '../../context.js';
import { MossStore } from '../../moss-store.js';
import { addMyTheme, followThemeChoices, readMyThemes, removeMyTheme } from '../theme-choice.js';
import {
  isDefaultTheme,
  themeKey,
  themeSchemes,
  type LibraryTheme,
  type ThemeCurator,
} from '../theme-library.js';
import { cloneTheme, isFromGroup, isUserTheme, myThemeActions } from '../theme-authoring.js';
import { dialogMessagebox } from '../../electron-api.js';
import { editTheme } from './theme-editor.js';
import { loadLibraryThemes } from '../load-library-themes.js';
import { importThemeFile } from '../theme-file.js';
import { importErrorMessage, rolesFoundMessage, type PickedThemeFile } from './theme-files.js';
import { renderContrastWarning, renderThemeSamples, themeSampleStyles } from './theme-sample.js';

/**
 * The Themes section of the Library: My Themes, and every theme on offer with
 * a button that adds it to My Themes or takes it off again. Any theme can be
 * cloned into a theme of the user.
 */
@localized()
@customElement('moss-library-themes')
export class MossLibraryThemes extends LitElement {
  @consume({ context: mossStoreContext, subscribe: true })
  private _mossStore: MossStore | undefined;

  /** Undefined until the curation files answered or failed. */
  @state()
  private _themes: LibraryTheme[] | undefined;

  @state()
  private _myThemes: LibraryTheme[] = [];

  /** The curator of each curation file that answered, by the URL of the file. */
  @state()
  private _curators: Record<string, ThemeCurator> = {};

  private _stopFollowing: (() => void) | undefined;

  connectedCallback() {
    super.connectedCallback();
    this._stopFollowing = followThemeChoices(() => {
      this._myThemes = readMyThemes(window.localStorage);
    });
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    this._stopFollowing?.();
  }

  async firstUpdated() {
    try {
      const offer = this._mossStore
        ? await loadLibraryThemes(this._mossStore)
        : { themes: [], curators: {} };
      this._curators = offer.curators;
      this._themes = offer.themes;
    } catch (e) {
      console.warn('Failed to load the themes of the Library:', e);
      this._themes = [];
    }
  }

  /**
   * Where a theme comes from. For a theme of a curation file it is the
   * curator, with a link to the curator's website, as in the details of a Tool.
   */
  private renderSource(theme: LibraryTheme) {
    if (isDefaultTheme(theme)) return msg('Moss');
    if (isUserTheme(theme)) return msg('Made by you');
    if (isFromGroup(theme)) return msg('From a group');
    const curator = this._curators[theme.source];
    if (curator) {
      return html`${msg('curator:')}
      ${curator.website ? html`<a href=${curator.website}>${curator.name}</a>` : curator.name}`;
    }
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

  private cloneAsMine(theme: LibraryTheme) {
    const copy = cloneTheme(theme, msg(str`Copy of ${theme.definition.name}`));
    if (!addMyTheme(copy)) notifyError(msg('The theme was not saved.'));
  }

  /** Makes a theme of the user from a file. Asks for the scheme of a token file that does not name it. */
  private async importFile(file: PickedThemeFile) {
    let result = importThemeFile(file.text, file.name);
    if (!result.ok && result.error === 'no-scheme') {
      const answer = await dialogMessagebox({
        message: msg('Are the colors of this file for light mode or for dark mode?'),
        type: 'question',
        buttons: [msg('Cancel'), msg('Light'), msg('Dark')],
      });
      if (answer.response === 0) return;
      const scheme: ColorScheme = answer.response === 2 ? 'dark' : 'light';
      result = importThemeFile(file.text, file.name, scheme);
    }
    if (!result.ok) {
      notifyError(importErrorMessage(result.error));
      return;
    }
    if (!addMyTheme(result.theme)) {
      notifyError(msg('The theme was not saved.'));
      return;
    }
    const added = msg(str`"${result.theme.definition.name}" is in My Themes.`);
    notify(result.scheme ? `${added} ${rolesFoundMessage(result)}` : added);
  }

  private async removeFromMine(theme: LibraryTheme) {
    if (myThemeActions(theme).askBeforeRemove) {
      const confirmation = await dialogMessagebox({
        message: msg(
          str`Remove "${theme.definition.name}"? You made this theme, and My Themes has the only copy.`,
        ),
        type: 'warning',
        buttons: [msg('Cancel'), msg('Remove')],
      });
      if (confirmation.response === 0) return;
    }
    removeMyTheme(theme);
  }

  private renderCloneButton(theme: LibraryTheme) {
    return html`<button
      type="button"
      class="moss-button-secondary"
      aria-label=${msg(str`Clone ${theme.definition.name}`)}
      @click=${() => this.cloneAsMine(theme)}
    >
      ${msg('Clone')}
    </button>`;
  }

  private renderRemoveButton(theme: LibraryTheme) {
    return html`<button
      type="button"
      class="moss-button-secondary"
      aria-label=${msg(str`Remove ${theme.definition.name} from My Themes`)}
      @click=${() => this.removeFromMine(theme)}
    >
      ${msg('Remove')}
    </button>`;
  }

  private renderCard(theme: LibraryTheme, buttons: unknown) {
    return html`<div class="theme column">
      ${renderThemeSamples(theme)}
      <div class="name">${theme.definition.name} ${renderContrastWarning(theme)}</div>
      <div class="description">${theme.definition.description ?? ''}</div>
      <div class="details">${this.schemesLabel(theme)} · ${this.renderSource(theme)}</div>
      <div class="buttons">${buttons}</div>
    </div>`;
  }

  private renderMyTheme(theme: LibraryTheme) {
    return this.renderCard(
      theme,
      html`${isUserTheme(theme)
          ? html`<button
              type="button"
              class="moss-button"
              aria-label=${msg(str`Edit ${theme.definition.name}`)}
              @click=${() => editTheme(theme)}
            >
              ${msg('Edit')}
            </button>`
          : html``}
        ${this.renderCloneButton(theme)}
        <moss-theme-export .theme=${theme}></moss-theme-export>
        ${myThemeActions(theme).remove ? this.renderRemoveButton(theme) : html``}`,
    );
  }

  private renderOfferedTheme(theme: LibraryTheme) {
    const mine = this._myThemes.some((other) => themeKey(other) === themeKey(theme));
    return this.renderCard(
      theme,
      html`${mine
        ? this.renderRemoveButton(theme)
        : html`<button
            type="button"
            class="moss-button"
            aria-label=${msg(str`Add ${theme.definition.name} to My Themes`)}
            @click=${() => addMyTheme(theme)}
          >
            ${msg('Add')}
          </button>`}
      ${this.renderCloneButton(theme)}`,
    );
  }

  render() {
    return html`<div class="column">
      <div class="title">${msg('My Themes')}</div>
      <div class="hint">
        ${msg(
          'You can select these themes in Settings > Appearance, and as a steward in the settings of a group. Clone a theme to make one of your own.',
        )}
      </div>
      <moss-theme-import
        .label=${msg('Import theme')}
        @theme-file-picked=${(e: CustomEvent<PickedThemeFile>) => this.importFile(e.detail)}
      ></moss-theme-import>
      <div class="themes" id="my-themes">
        ${this._myThemes.map((theme) => this.renderMyTheme(theme))}
      </div>
      <div class="title">${msg('Themes to add')}</div>
      ${this._themes?.length === 0
        ? html`<div class="hint">
            ${msg(
              'No themes could be loaded. Themes come from the sources of the Library, which need a network connection.',
            )}
          </div>`
        : html`<div class="themes" id="offered-themes">
            ${(this._themes ?? []).map((theme) => this.renderOfferedTheme(theme))}
          </div>`}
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
      .title {
        margin-top: 16px;
        font-size: 18px;
        font-weight: 600;
      }
      .buttons {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
      }
      .buttons button,
      .buttons moss-theme-export {
        flex: 1;
      }
      moss-theme-import {
        align-self: flex-start;
        margin-bottom: 16px;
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
      .details a {
        color: inherit;
      }
      .details {
        margin: 8px 0 12px 0;
        font-size: 12px;
        color: var(--moss-color-text-muted);
      }
    `,
  ];
}
