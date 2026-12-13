import { css, html, LitElement } from 'lit';
import { customElement, state } from 'lit/decorators.js';
import { consume } from '@lit/context';
import { localized, msg } from '@lit/localize';
import { notifyError } from '@holochain-open-dev/elements';
import { StoreSubscriber } from '@holochain-open-dev/stores';

import { mossStyles } from '../../../shared-styles.js';
import { GroupStore } from '../../group-store.js';
import { groupStoreContext } from '../../context.js';
import { amIPrivileged, myStewardPermissionHash } from '../../accountability-utils.js';
import { themeKey, LibraryTheme } from '../../../theme/theme-library.js';
import { withTheme } from '../../../theme/load-library-themes.js';
import { sameTheme } from '../../../theme/theme-authoring.js';
import { followThemeChoices, readMyThemes } from '../../../theme/theme-choice.js';
import '../../../theme/elements/theme-picker.js';
import type { ThemeSelectedEvent } from '../../../theme/elements/theme-picker.js';

/**
 * Group settings: the theme the group is drawn in for its members. Stewards
 * select it from My Themes. The group stores the whole theme, so members do
 * not need to have it.
 */
@localized()
@customElement('group-theme-settings')
export class GroupThemeSettings extends LitElement {
  @consume({ context: groupStoreContext, subscribe: true })
  private _groupStore!: GroupStore;

  private _groupTheme = new StoreSubscriber(
    this,
    () => this._groupStore.groupTheme,
    () => [this._groupStore],
  );

  private _myAccountabilities = new StoreSubscriber(
    this,
    () => this._groupStore.myAccountabilities,
    () => [this._groupStore],
  );

  @state()
  private _myThemes: LibraryTheme[] = [];

  @state()
  private _saving = false;

  private _stopFollowingThemes: (() => void) | undefined;

  connectedCallback() {
    super.connectedCallback();
    this._stopFollowingThemes = followThemeChoices(() => {
      this._myThemes = readMyThemes(window.localStorage);
    });
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    this._stopFollowingThemes?.();
  }

  private currentTheme(): LibraryTheme | undefined {
    return this._groupTheme.value.status === 'complete' ? this._groupTheme.value.value : undefined;
  }

  private canChange(): boolean {
    return (
      this._myAccountabilities.value.status === 'complete' &&
      amIPrivileged(this._myAccountabilities.value.value)
    );
  }

  private async selectTheme(theme: LibraryTheme | undefined) {
    if (this._saving || this._myAccountabilities.value.status !== 'complete') return;
    const current = this.currentTheme();
    if (sameTheme(theme, current)) return;
    this._saving = true;
    try {
      await this._groupStore.groupClient.setGroupTheme(
        myStewardPermissionHash(this._myAccountabilities.value.value),
        theme ?? null,
      );
      await this._groupStore.groupTheme.reload();
    } catch (e) {
      console.error('Failed to save the group theme:', e);
      notifyError(msg('Failed to change the group theme.'));
    }
    this._saving = false;
  }

  render() {
    const current = this.currentTheme();
    return html`
      <div class="column">
        <div class="title">${msg('Group theme')}</div>
        <moss-theme-picker
          .themes=${withTheme(this._myThemes, current)}
          .selected=${current ? themeKey(current) : undefined}
          none-label=${msg('No group theme')}
          ?disabled=${!this.canChange() || this._saving}
          @theme-selected=${(e: ThemeSelectedEvent) => this.selectTheme(e.detail.theme)}
        ></moss-theme-picker>
        <div class="hint">
          ${this.canChange()
            ? msg(
                'Members see this group and its Tools in the theme you select here, from My Themes. The Library has more themes to add. A member can turn group themes off in Settings.',
              )
            : msg('Only stewards can change the group theme.')}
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
        margin-top: 12px;
        font-size: 12px;
        opacity: 0.6;
      }
    `,
  ];
}
