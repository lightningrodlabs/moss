import { css, html, LitElement, nothing } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { localized, msg, str } from '@lit/localize';
import { encodeHashToBase64 } from '@holochain/client';
import { notifyError } from '@holochain-open-dev/elements';
import { toPromise } from '@holochain-open-dev/stores';
import '@shoelace-style/shoelace/dist/components/divider/divider.js';
import '@shoelace-style/shoelace/dist/components/dropdown/dropdown.js';
import '@shoelace-style/shoelace/dist/components/menu/menu.js';
import '@shoelace-style/shoelace/dist/components/menu-item/menu-item.js';
import '@shoelace-style/shoelace/dist/components/menu-label/menu-label.js';

import { mossStyles } from '../../shared-styles.js';
import { myStewardPermissionHash } from '../../groups/accountability-utils.js';
import type { LoadedGroupThemes } from '../load-group-themes.js';
import { cloneTheme, isUserTheme } from '../theme-authoring.js';
import { shareTargets } from '../theme-catalog.js';
import { addMyTheme } from '../theme-choice.js';
import { exportMossTheme, exportTokens } from '../theme-file.js';
import { themeSchemes, type LibraryTheme } from '../theme-library.js';
import {
  MAX_SHELF_THEMES,
  parseThemeShelf,
  shelfWith,
  shelfWithout,
  storedShelf,
} from '../theme-shelf.js';
import { editTheme } from './theme-editor.js';
import { downloadThemeFile } from './theme-files.js';

const SHARE = 'share:';

/**
 * The menu of a theme card in the Library, with everything that the user can
 * do with the theme besides adding it to My Themes or removing it: edit,
 * clone, export, and share with a group. A group that has the theme is
 * checked, and a click on it stops the sharing. Fires `theme-shared` after
 * each write to a group, so that the owner reads the groups again.
 */
@localized()
@customElement('moss-theme-menu')
export class MossThemeMenu extends LitElement {
  @property({ attribute: false })
  theme: LibraryTheme | undefined;

  @property({ attribute: false })
  groups: LoadedGroupThemes[] = [];

  @state()
  private _saving = false;

  private clone(theme: LibraryTheme) {
    const copy = cloneTheme(theme, msg(str`Copy of ${theme.definition.name}`));
    if (!addMyTheme(copy)) notifyError(msg('The theme was not saved.'));
  }

  /**
   * Shares the theme with a group, or stops that. The change goes onto the
   * shelf that the network holds now, because each write replaces the whole
   * shelf and another member may have written since this device last read it.
   */
  private async toggleShare(theme: LibraryTheme, group: LoadedGroupThemes, share: boolean) {
    if (this._saving) return;
    this._saving = true;
    try {
      const { store, groupDnaHash } = group;
      const client = store.groupClient;
      const stored = parseThemeShelf(await client.getGroupThemeShelf(false), groupDnaHash);
      const changed = share
        ? shelfWith(stored, theme, groupDnaHash, encodeHashToBase64(client.myPubKey))
        : shelfWithout(stored, theme);
      if (!changed) {
        notifyError(
          msg(str`The group can share ${MAX_SHELF_THEMES} themes at most. Remove one first.`),
        );
        return;
      }
      await client.setGroupThemeShelf(
        myStewardPermissionHash(await toPromise(store.myAccountabilities)),
        storedShelf(changed),
      );
    } catch (e) {
      console.error('Failed to write the theme shelf of the group:', e);
      notifyError(msg('Failed to change the themes of the group.'));
    } finally {
      // What the Library shows next is the stored shelf, also after a failed write.
      await group.store.groupThemeShelf.reload();
      this._saving = false;
      this.dispatchEvent(new CustomEvent('theme-shared', { bubbles: true, composed: true }));
    }
  }

  private select(theme: LibraryTheme, value: string) {
    if (value === 'edit') editTheme(theme);
    else if (value === 'clone') this.clone(theme);
    else if (value === 'export') downloadThemeFile(exportMossTheme(theme));
    else if (value === 'light' || value === 'dark') downloadThemeFile(exportTokens(theme, value));
    else if (value.startsWith(SHARE)) {
      const hash = value.slice(SHARE.length);
      const group = this.groups.find((other) => other.groupDnaHash === hash);
      const target = shareTargets(theme, this.groups).find((t) => t.group.groupDnaHash === hash);
      if (group && target) void this.toggleShare(theme, group, !target.shared);
    }
  }

  render() {
    const theme = this.theme;
    if (!theme) return nothing;
    const targets = shareTargets(theme, this.groups);
    return html`<sl-dropdown hoist>
      <button
        slot="trigger"
        type="button"
        class="moss-button-secondary"
        ?disabled=${this._saving}
        aria-label=${msg(str`More actions for ${theme.definition.name}`)}
      >
        ${msg('More')}
      </button>
      <sl-menu @sl-select=${(e: CustomEvent) => this.select(theme, e.detail.item.value as string)}>
        ${isUserTheme(theme)
          ? html`<sl-menu-item value="edit">${msg('Edit')}</sl-menu-item>`
          : nothing}
        <sl-menu-item value="clone">${msg('Clone')}</sl-menu-item>
        <sl-divider></sl-divider>
        <sl-menu-label>${msg('Export')}</sl-menu-label>
        <sl-menu-item value="export">${msg('Moss theme file')}</sl-menu-item>
        ${themeSchemes(theme.definition).map(
          (scheme) =>
            html`<sl-menu-item value=${scheme}>
              ${scheme === 'dark' ? msg('Design tokens, dark') : msg('Design tokens, light')}
            </sl-menu-item>`,
        )}
        ${targets.length > 0
          ? html`<sl-divider></sl-divider>
              <sl-menu-label>${msg('Share with a group')}</sl-menu-label>
              ${targets.map(
                ({ group, shared }) =>
                  html`<sl-menu-item
                    type="checkbox"
                    value=${SHARE + group.groupDnaHash}
                    ?checked=${shared}
                  >
                    ${group.name}
                  </sl-menu-item>`,
              )}`
          : nothing}
      </sl-menu>
    </sl-dropdown>`;
  }

  static styles = [
    mossStyles,
    css`
      :host {
        display: flex;
      }
      sl-dropdown {
        flex: 1;
        display: flex;
      }
      button.moss-button-secondary {
        flex: 1;
        font-size: 14px;
        padding: 8px 12px;
        text-align: center;
      }
    `,
  ];
}
