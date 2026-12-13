import { css, html, LitElement, nothing } from 'lit';
import { customElement, state } from 'lit/decorators.js';
import { consume } from '@lit/context';
import { localized, msg, str } from '@lit/localize';

import { notify, notifyError } from '@holochain-open-dev/elements';
import type { ColorScheme } from '@theweave/api';
import { encodeHashToBase64 } from '@holochain/client';

import { mossStyles } from '../../shared-styles.js';
import { mossStoreContext } from '../../context.js';
import { MossStore } from '../../moss-store.js';
import { addMyTheme, followThemeChoices, readMyThemes, removeMyTheme } from '../theme-choice.js';
import { isDefaultTheme, type LibraryTheme, type ThemeCurator } from '../theme-library.js';
import { cloneTheme, isFromGroup, isUserTheme, myThemeActions } from '../theme-authoring.js';
import { dialogMessagebox } from '../../electron-api.js';
import { editTheme } from './theme-editor.js';
import { loadLibraryThemes } from '../load-library-themes.js';
import { importThemeFile } from '../theme-file.js';
import { importErrorMessage, rolesFoundMessage, type PickedThemeFile } from './theme-files.js';
import { themeSampleStyles } from './theme-sample.js';
import { renderThemeCard, renderThemeUses, SHARED_BY_ME, themeCardStyles } from './theme-card.js';
import './theme-share.js';
import { loadGroupThemes, type LoadedGroupThemes } from '../load-group-themes.js';
import { shareTargets, themeCatalog, type CatalogCard } from '../theme-catalog.js';

/**
 * The Themes section of the Library: My Themes, and every other theme that a
 * curation file or a group of the user offers. Each theme shows once, and its
 * card names the groups that use it. Any theme can be cloned into a theme of
 * the user.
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

  /** The themes of each group of the user. */
  @state()
  private _groups: LoadedGroupThemes[] = [];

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

  private async loadGroups() {
    if (!this._mossStore) return;
    try {
      this._groups = await loadGroupThemes(this._mossStore);
    } catch (e) {
      console.warn('Failed to load the themes of the groups:', e);
    }
  }

  async firstUpdated() {
    void this.loadGroups();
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
  private renderSource({ theme, uses }: CatalogCard) {
    if (isDefaultTheme(theme)) return msg('Moss');
    if (isUserTheme(theme)) return msg('Made by you');
    if (isFromGroup(theme)) return uses.length > 0 ? nothing : msg('From a group');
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

  private renderUses(card: CatalogCard) {
    const me = (group: LoadedGroupThemes) => encodeHashToBase64(group.store.groupClient.myPubKey);
    return renderThemeUses(card.uses, (use) => {
      const group = this._groups.find((other) => other.groupDnaHash === use.groupDnaHash);
      if (use.type !== 'shared' || !use.sharedBy || !group) return undefined;
      return use.sharedBy === me(group) ? SHARED_BY_ME : group.nicknames[use.sharedBy];
    });
  }

  private renderShareButton(theme: LibraryTheme) {
    // An element that shows nothing would still take the room of a button in the row.
    if (shareTargets(theme, this._groups).length === 0) return nothing;
    return html`<moss-theme-share
      .theme=${theme}
      .groups=${this._groups}
      @theme-shared=${() => this.loadGroups()}
    ></moss-theme-share>`;
  }

  private renderMyTheme(card: CatalogCard) {
    const { theme } = card;
    return renderThemeCard(
      theme,
      this.renderSource(card),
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
        ${this.renderShareButton(theme)}
        ${myThemeActions(theme).remove ? this.renderRemoveButton(theme) : html``}`,
      this.renderUses(card),
    );
  }

  private renderOfferedTheme(card: CatalogCard) {
    const { theme } = card;
    return renderThemeCard(
      theme,
      this.renderSource(card),
      html`<button
          type="button"
          class="moss-button"
          aria-label=${msg(str`Add ${theme.definition.name} to My Themes`)}
          @click=${() => addMyTheme(theme)}
        >
          ${msg('Add')}
        </button>
        ${this.renderCloneButton(theme)} ${this.renderShareButton(theme)}`,
      this.renderUses(card),
    );
  }

  render() {
    const catalog = themeCatalog(this._myThemes, this._themes ?? [], this._groups);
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
        ${catalog.mine.map((card) => this.renderMyTheme(card))}
      </div>
      <div class="title">${msg('Themes to add')}</div>
      ${this._themes?.length === 0 && catalog.toAdd.length === 0
        ? html`<div class="hint">
            ${msg(
              'No themes could be loaded. Themes come from the sources of the Library, which need a network connection.',
            )}
          </div>`
        : html`<div class="themes" id="offered-themes">
            ${catalog.toAdd.map((card) => this.renderOfferedTheme(card))}
          </div>`}
    </div>`;
  }

  static styles = [
    mossStyles,
    themeSampleStyles,
    themeCardStyles,
    css`
      :host {
        display: block;
        padding: 0 20px 20px 20px;
        color: var(--moss-color-text);
      }
      moss-theme-import {
        align-self: flex-start;
        margin-bottom: 16px;
      }
    `,
  ];
}
