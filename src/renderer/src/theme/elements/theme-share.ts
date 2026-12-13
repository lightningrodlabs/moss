import { css, html, LitElement, nothing } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { localized, msg, str } from '@lit/localize';
import { encodeHashToBase64 } from '@holochain/client';
import { notifyError } from '@holochain-open-dev/elements';
import { toPromise } from '@holochain-open-dev/stores';
import '@shoelace-style/shoelace/dist/components/dropdown/dropdown.js';
import '@shoelace-style/shoelace/dist/components/menu/menu.js';
import '@shoelace-style/shoelace/dist/components/menu-item/menu-item.js';

import { mossStyles } from '../../shared-styles.js';
import { myStewardPermissionHash } from '../../groups/accountability-utils.js';
import type { LoadedGroupThemes } from '../load-group-themes.js';
import { shareTargets } from '../theme-catalog.js';
import type { LibraryTheme } from '../theme-library.js';
import {
  MAX_SHELF_THEMES,
  parseThemeShelf,
  shelfWith,
  shelfWithout,
  storedShelf,
} from '../theme-shelf.js';

/**
 * A button with a menu of the groups that the user can share a theme with.
 * A group that has the theme is checked, and a click on it stops the sharing.
 * Fires `theme-shared` after each write, so that the owner reads the groups again.
 */
@localized()
@customElement('moss-theme-share')
export class MossThemeShare extends LitElement {
  @property({ attribute: false })
  theme: LibraryTheme | undefined;

  @property({ attribute: false })
  groups: LoadedGroupThemes[] = [];

  @state()
  private _saving = false;

  /**
   * Shares the theme with a group, or stops that. The change goes onto the
   * shelf that the network holds now, because each write replaces the whole
   * shelf and another member may have written since this device last read it.
   */
  private async toggle(group: LoadedGroupThemes, share: boolean) {
    const theme = this.theme;
    if (!theme || this._saving) return;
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

  render() {
    const targets = this.theme ? shareTargets(this.theme, this.groups) : [];
    if (!this.theme || targets.length === 0) return nothing;
    return html`<sl-dropdown hoist>
      <button
        slot="trigger"
        type="button"
        class="moss-button-secondary"
        ?disabled=${this._saving}
        aria-label=${msg(str`Share ${this.theme.definition.name} with a group`)}
      >
        ${msg('Share')}
      </button>
      <sl-menu
        @sl-select=${(e: CustomEvent) => {
          const target = targets.find((t) => t.group.groupDnaHash === e.detail.item.value);
          const group = this.groups.find((g) => g.groupDnaHash === target?.group.groupDnaHash);
          if (target && group) void this.toggle(group, !target.shared);
        }}
      >
        ${targets.map(
          ({ group, shared }) =>
            html`<sl-menu-item type="checkbox" value=${group.groupDnaHash} ?checked=${shared}>
              ${group.name}
            </sl-menu-item>`,
        )}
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
