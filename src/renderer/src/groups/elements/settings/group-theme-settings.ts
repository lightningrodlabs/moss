import { css, html, LitElement } from 'lit';
import { customElement, state } from 'lit/decorators.js';
import { consume } from '@lit/context';
import { localized, msg, str } from '@lit/localize';
import { encodeHashToBase64 } from '@holochain/client';
import { notify, notifyError } from '@holochain-open-dev/elements';
import { StoreSubscriber } from '@holochain-open-dev/stores';

import { mossStyles } from '../../../shared-styles.js';
import { GroupStore } from '../../group-store.js';
import { groupStoreContext } from '../../context.js';
import { amIPrivileged, myStewardPermissionHash } from '../../accountability-utils.js';
import { LibraryTheme, themeKey } from '../../../theme/theme-library.js';
import { withTheme } from '../../../theme/load-library-themes.js';
import {
  canAddFromGroup,
  sameTheme,
  selectedCardKey,
  themeFromGroup,
} from '../../../theme/theme-authoring.js';
import {
  addMyTheme,
  followThemeChoices,
  readMyThemes,
  saveGroupThemeChoice,
} from '../../../theme/theme-choice.js';
import { readGroupThemeChoice } from '../../../theme/group-theme-choice.js';
import '../../../theme/elements/theme-picker.js';
import type { ThemeSelectedEvent } from '../../../theme/elements/theme-picker.js';

/**
 * Group settings: the theme this member sees the group in, in one list. The
 * first card follows the default of the group, and a badge marks the theme
 * that is the default. A steward can make their own choice the default. The
 * group stores the whole theme, so members do not need to have it.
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

  /** The theme this member selected for the group. Undefined: the default of the group. */
  @state()
  private _myChoice: LibraryTheme | undefined;

  @state()
  private _saving = false;

  private _stopFollowingThemes: (() => void) | undefined;

  connectedCallback() {
    super.connectedCallback();
    this._stopFollowingThemes = followThemeChoices(() => {
      this._myThemes = readMyThemes(window.localStorage);
      this._myChoice = readGroupThemeChoice(
        window.localStorage,
        encodeHashToBase64(this._groupStore.groupDnaHash),
      );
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

  /** Any member can keep the theme of the group, for their own use and as a start for a clone. */
  private addToMyThemes(theme: LibraryTheme) {
    const stored = themeFromGroup(theme, encodeHashToBase64(this._groupStore.groupDnaHash));
    if (addMyTheme(stored)) notify(msg(str`"${theme.definition.name}" is in My Themes.`));
    else notifyError(msg('The theme was not saved.'));
  }

  /** A steward makes the theme that they see the group in the default for every member. */
  private async makeDefault(theme: LibraryTheme) {
    await this.selectTheme(theme);
    if (sameTheme(theme, this.currentTheme())) {
      saveGroupThemeChoice(encodeHashToBase64(this._groupStore.groupDnaHash), undefined);
    }
  }

  private renderStewardButtons(current: LibraryTheme | undefined) {
    if (!this.canChange()) return html``;
    const mine = this._myChoice;
    return html`${mine && !sameTheme(mine, current)
      ? html`<button
          type="button"
          class="moss-button-secondary action make-default"
          ?disabled=${this._saving}
          @click=${() => this.makeDefault(mine)}
        >
          ${msg(str`Make "${mine.definition.name}" the group default`)}
        </button>`
      : html``}
    ${current
      ? html`<button
          type="button"
          class="moss-button-secondary action remove-default"
          ?disabled=${this._saving}
          @click=${() => this.selectTheme(undefined)}
        >
          ${msg('Remove the group default')}
        </button>`
      : html``}`;
  }

  render() {
    const current = this.currentTheme();
    const groupDnaHash = encodeHashToBase64(this._groupStore.groupDnaHash);
    const themes = withTheme(withTheme(this._myThemes, current), this._myChoice);
    return html`
      <div class="column">
        <div class="title">${msg('My theme for this group')}</div>
        <moss-theme-picker
          .themes=${themes}
          .selected=${selectedCardKey(themes, this._myChoice)}
          .marked=${current ? themeKey(current) : undefined}
          mark-label=${msg('Default')}
          none-label=${msg('Group default')}
          @theme-selected=${(e: ThemeSelectedEvent) =>
            saveGroupThemeChoice(groupDnaHash, e.detail.theme)}
        ></moss-theme-picker>
        <div class="row actions">
          ${this.renderStewardButtons(current)}
          ${current && canAddFromGroup(this._myThemes, current)
            ? html`<button
                type="button"
                class="moss-button-secondary action add-to-mine"
                @click=${() => this.addToMyThemes(current)}
              >
                ${msg('Add to My Themes')}
              </button>`
            : html``}
        </div>
        <div class="hint">
          ${msg(
            'You see this group and its Tools in the theme you select here. Only you see your choice. It is stored on this device.',
          )}
          ${this.canChange()
            ? msg(
                'As a steward you can make your theme the group default. Members see the default, unless they select another theme for themselves.',
              )
            : msg('Stewards set the group default.')}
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
      .actions {
        flex-wrap: wrap;
        gap: 8px;
        margin-top: 12px;
      }
      .actions:empty {
        display: none;
      }
      .action {
        font-size: 14px;
        padding: 8px 12px;
      }
      .hint {
        margin-top: 12px;
        font-size: 12px;
        opacity: 0.6;
      }
    `,
  ];
}
