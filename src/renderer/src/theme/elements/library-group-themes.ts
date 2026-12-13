import { css, html, LitElement, nothing } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { consume } from '@lit/context';
import { localized, msg, str } from '@lit/localize';
import { encodeHashToBase64 } from '@holochain/client';
import { notify, notifyError } from '@holochain-open-dev/elements';
import { StoreSubscriber } from '@holochain-open-dev/stores';
import '@shoelace-style/shoelace/dist/components/dropdown/dropdown.js';
import '@shoelace-style/shoelace/dist/components/menu/menu.js';
import '@shoelace-style/shoelace/dist/components/menu-item/menu-item.js';

import { mossStyles } from '../../shared-styles.js';
import { mossStoreContext } from '../../context.js';
import type { MossStore } from '../../moss-store.js';
import type { GroupStore } from '../../groups/group-store.js';
import { amIPrivileged, myStewardPermissionHash } from '../../groups/accountability-utils.js';
import { canAddFromGroup, themeFromGroup } from '../theme-authoring.js';
import { addMyTheme } from '../theme-choice.js';
import { isDefaultTheme, themeKey, type LibraryTheme } from '../theme-library.js';
import {
  MAX_SHELF_THEMES,
  onShelf,
  parseThemeShelf,
  shelfWith,
  shelfWithout,
} from '../theme-shelf.js';
import { renderThemeCard, themeCardStyles } from './theme-card.js';
import { themeSampleStyles } from './theme-sample.js';

/**
 * The themes of one group in the Library: its group theme and its shelf. Any
 * member can add one to My Themes. A member who can write group data can put
 * one of My Themes on the shelf and take a theme off it.
 */
@localized()
@customElement('moss-group-theme-shelf')
export class MossGroupThemeShelf extends LitElement {
  @property({ attribute: false })
  groupStore!: GroupStore;

  @property()
  groupName = '';

  @property({ attribute: false })
  myThemes: LibraryTheme[] = [];

  private _groupTheme = new StoreSubscriber(
    this,
    () => this.groupStore.groupTheme,
    () => [this.groupStore],
  );

  private _shelf = new StoreSubscriber(
    this,
    () => this.groupStore.groupThemeShelf,
    () => [this.groupStore],
  );

  private _myAccountabilities = new StoreSubscriber(
    this,
    () => this.groupStore.myAccountabilities,
    () => [this.groupStore],
  );

  @state()
  private _saving = false;

  private groupHash(): string {
    return encodeHashToBase64(this.groupStore.groupDnaHash);
  }

  private canWrite(): boolean {
    return (
      this._myAccountabilities.value.status === 'complete' &&
      amIPrivileged(this._myAccountabilities.value.value)
    );
  }

  /**
   * Writes a changed shelf. The change goes onto the list that the network
   * holds now, because each write replaces the whole list and another member
   * may have written since this device last read it.
   */
  private async writeShelf(change: (shelf: LibraryTheme[]) => LibraryTheme[] | undefined) {
    if (this._saving || this._myAccountabilities.value.status !== 'complete') return;
    this._saving = true;
    try {
      const client = this.groupStore.groupClient;
      const stored = parseThemeShelf(await client.getGroupThemeShelf(false), this.groupHash());
      const changed = change(stored);
      if (!changed) {
        notifyError(
          msg(str`The group can share ${MAX_SHELF_THEMES} themes at most. Remove one first.`),
        );
        return;
      }
      await client.setGroupThemeShelf(
        myStewardPermissionHash(this._myAccountabilities.value.value),
        changed,
      );
    } catch (e) {
      console.error('Failed to write the theme shelf of the group:', e);
      notifyError(msg('Failed to change the themes of the group.'));
    } finally {
      // The list on screen is the stored one, also after a failed write.
      await this.groupStore.groupThemeShelf.reload();
      this._saving = false;
    }
  }

  private addToMine(theme: LibraryTheme) {
    if (addMyTheme(theme)) notify(msg(str`"${theme.definition.name}" is in My Themes.`));
    else notifyError(msg('The theme was not saved.'));
  }

  private renderAdd(theme: LibraryTheme) {
    if (!canAddFromGroup(this.myThemes, theme)) return nothing;
    return html`<button
      type="button"
      class="moss-button"
      aria-label=${msg(str`Add ${theme.definition.name} to My Themes`)}
      @click=${() => this.addToMine(theme)}
    >
      ${msg('Add')}
    </button>`;
  }

  private renderShare(shelf: LibraryTheme[]) {
    const hash = this.groupHash();
    const offered = this.myThemes.filter(
      (theme) => !isDefaultTheme(theme) && !onShelf(shelf, theme, hash),
    );
    if (!this.canWrite() || offered.length === 0) return nothing;
    return html`<sl-dropdown hoist class="share">
      <button slot="trigger" type="button" class="moss-button-secondary" ?disabled=${this._saving}>
        ${msg(str`Share a theme with ${this.groupName}`)}
      </button>
      <sl-menu
        @sl-select=${(e: CustomEvent) => {
          const theme = offered.find((other) => themeKey(other) === e.detail.item.value);
          if (theme) void this.writeShelf((stored) => shelfWith(stored, theme, hash));
        }}
      >
        ${offered.map(
          (theme) =>
            html`<sl-menu-item value=${themeKey(theme)}>${theme.definition.name}</sl-menu-item>`,
        )}
      </sl-menu>
    </sl-dropdown>`;
  }

  render() {
    const groupTheme =
      this._groupTheme.value.status === 'complete' ? this._groupTheme.value.value : undefined;
    const shelf = this._shelf.value.status === 'complete' ? this._shelf.value.value : [];
    if (!groupTheme && shelf.length === 0 && !this.canWrite()) return nothing;
    const ofGroup = groupTheme && themeFromGroup(groupTheme, this.groupHash());
    const content = (theme: LibraryTheme) => JSON.stringify(theme.definition);
    return html`<div class="column">
      <div class="title">${msg(str`Themes of ${this.groupName}`)}</div>
      ${this.renderShare(shelf)}
      <div class="themes">
        ${ofGroup ? renderThemeCard(ofGroup, msg('Group theme'), this.renderAdd(ofGroup)) : nothing}
        ${shelf
          .filter((theme) => !ofGroup || content(theme) !== content(ofGroup))
          .map((theme) =>
            renderThemeCard(
              theme,
              msg('Shared in the group'),
              html`${this.renderAdd(theme)}
              ${this.canWrite()
                ? html`<button
                    type="button"
                    class="moss-button-secondary"
                    ?disabled=${this._saving}
                    aria-label=${msg(
                      str`Remove ${theme.definition.name} from the themes of ${this.groupName}`,
                    )}
                    @click=${() => this.writeShelf((stored) => shelfWithout(stored, theme))}
                  >
                    ${msg('Remove')}
                  </button>`
                : nothing}`,
            ),
          )}
      </div>
    </div>`;
  }

  static styles = [
    mossStyles,
    themeSampleStyles,
    themeCardStyles,
    css`
      :host {
        display: block;
      }
      .share {
        align-self: flex-start;
        margin: 8px 0 16px 0;
      }
      .share button {
        font-size: 14px;
        padding: 8px 12px;
      }
      .themes:not(:empty) {
        margin-top: 8px;
      }
    `,
  ];
}

/** A section of the Library for each group of the user that has themes, or that the user can give themes. */
@localized()
@customElement('moss-library-group-themes')
export class MossLibraryGroupThemes extends LitElement {
  @consume({ context: mossStoreContext, subscribe: true })
  private _mossStore!: MossStore;

  @property({ attribute: false })
  myThemes: LibraryTheme[] = [];

  private _groupStores = new StoreSubscriber(
    this,
    () => this._mossStore.groupStores,
    () => [this._mossStore],
  );

  private _profiles = new StoreSubscriber(
    this,
    () => this._mossStore.allGroupsProfiles,
    () => [this._mossStore],
  );

  render() {
    if (this._groupStores.value.status !== 'complete') return nothing;
    const profiles =
      this._profiles.value.status === 'complete' ? this._profiles.value.value : undefined;
    return html`${Array.from(this._groupStores.value.value.entries()).map(
      ([hash, store]) =>
        html`<moss-group-theme-shelf
          .groupStore=${store}
          .groupName=${profiles?.get(hash)?.name ?? msg('a group')}
          .myThemes=${this.myThemes}
        ></moss-group-theme-shelf>`,
    )}`;
  }
}
