import { html, LitElement, nothing } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { consume } from '@lit/context';
import { localized, msg, str } from '@lit/localize';
import { decodeHashFromBase64, type DnaHashB64 } from '@holochain/client';
import { notify, notifyError, wrapPathInSvg } from '@holochain-open-dev/elements';
import { toPromise } from '@holochain-open-dev/stores';
import type { ColorScheme } from '@theweave/api';
import '@shoelace-style/shoelace/dist/components/color-picker/color-picker.js';
import '@shoelace-style/shoelace/dist/components/input/input.js';
import '@shoelace-style/shoelace/dist/components/details/details.js';
import '@shoelace-style/shoelace/dist/components/icon/icon.js';
import '@shoelace-style/shoelace/dist/components/tooltip/tooltip.js';
import { styleMap } from 'lit/directives/style-map.js';
import { mdiAlert } from '@mdi/js';

import { SHOELACE_ROLES_ATTRIBUTE, shoelaceRoleStyles } from '../shoelace-roles.js';
import { mossStyles } from '../../shared-styles.js';
import { mossStoreContext } from '../../context.js';
import type { MossStore } from '../../moss-store.js';
import { dialogMessagebox } from '../../electron-api.js';
import '../../ui/moss-floating-panel.js';
import { chosenColorScheme, currentColorScheme, setColorSchemeOverride } from '../color-scheme.js';
import { isUserTheme, renameTheme, sameTheme } from '../theme-authoring.js';
import { themeContrastProblems, type ContrastProblem } from '../contrast.js';
import { MOSS_ONLY_ROLES, mossRoleColors } from '../moss-roles.js';
import { amIPrivileged, myStewardPermissionHash } from '../../groups/accountability-utils.js';
import {
  addMyTheme,
  applyMossTheme,
  followThemeChoices,
  readMyThemes,
  readUseGroupThemes,
} from '../theme-choice.js';
import { setThemeDraft, type PreviewPlace } from '../theme-draft.js';
import {
  addScheme,
  checkedForSave,
  clearRole,
  cssToHex,
  removeScheme,
  roleColor,
  setRoleColor,
} from '../theme-edit.js';
import {
  editedScheme,
  isDirty,
  placeAfterNavigation,
  previewPlaces,
  startEditing,
  type EditorState,
} from '../theme-editor-state.js';
import {
  defaultTheme,
  resolveLibraryTheme,
  themeKey,
  themeSchemes,
  type LibraryTheme,
} from '../theme-library.js';
import { themeEditorStyles } from './theme-editor-styles.js';
import { ROLE_GROUPS, roleGroupLabel, rolePurpose } from './theme-roles.js';
import { importTokensInto } from '../theme-file.js';
import { importErrorMessage, rolesFoundMessage, type PickedThemeFile } from './theme-files.js';

/** Fired on the window, with `{ key }` of a theme of the user, to open the editor on it. */
export const EDIT_THEME_EVENT = 'moss-edit-theme';

/** Asks the editor to open on a theme of the user. */
export function editTheme(theme: LibraryTheme) {
  window.dispatchEvent(new CustomEvent(EDIT_THEME_EVENT, { detail: { key: themeKey(theme) } }));
}

/** The least time between two draws of the draft, while the user drags a color. */
const DRAW_INTERVAL_MS = 100;

/**
 * The theme editor: a floating panel with the colors of one theme of the
 * user. Each change shows at once, in the Moss window or in the open group,
 * as a draft that only this window sees. Save writes the theme to My Themes.
 *
 * @element moss-theme-editor
 */
@localized()
@customElement('moss-theme-editor')
export class MossThemeEditor extends LitElement {
  @consume({ context: mossStoreContext, subscribe: true })
  private _mossStore: MossStore | undefined;

  /** The group that the user looks at, if any. A draft can show in its area. */
  @property({ attribute: false })
  openGroup: DnaHashB64 | undefined;

  @state()
  private _editing: EditorState | undefined;

  @state()
  private _scheme: ColorScheme = 'light';

  /** The stored theme of the open group, if it has one. */
  @state()
  private _openGroupTheme: LibraryTheme | undefined;

  /** Whether the user can change the theme of the open group. */
  @state()
  private _canChangeGroupTheme = false;

  @state()
  private _updatingGroup = false;

  private _drawTimer: number | undefined;

  private _stopFollowing: (() => void) | undefined;

  private readonly _onEdit = (e: Event) => {
    const key = (e as CustomEvent<{ key: string }>).detail.key;
    const theme = readMyThemes(window.localStorage).find((other) => themeKey(other) === key);
    if (theme && isUserTheme(theme)) this.open(theme).catch(console.error);
  };

  connectedCallback() {
    super.connectedCallback();
    window.addEventListener(EDIT_THEME_EVENT, this._onEdit);
    this._stopFollowing = followThemeChoices(() => this.pinOwnColors());
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    window.removeEventListener(EDIT_THEME_EVENT, this._onEdit);
    this._stopFollowing?.();
    window.clearTimeout(this._drawTimer);
    if (this._editing) this.stopPreview();
  }

  protected willUpdate(changed: Map<string, unknown>) {
    if (!changed.has('openGroup')) return;
    this.readOpenGroupTheme().catch(console.error);
    if (!this._editing) return;
    const place = placeAfterNavigation(
      this._editing.place,
      this.openGroup,
      readUseGroupThemes(window.localStorage),
    );
    this.setPlace(place);
  }

  /**
   * The panel keeps the Moss default colors, so that a draft with unreadable
   * colors cannot make the editor itself unreadable.
   */
  private pinOwnColors() {
    const scheme = currentColorScheme();
    applyMossTheme(this.style, defaultTheme(), scheme, () => false);
    this.toggleAttribute(SHOELACE_ROLES_ATTRIBUTE, true);
    if (this._editing) this._scheme = editedScheme(this._editing.draft, scheme);
  }

  private async openGroupStore() {
    return this.openGroup && this._mossStore
      ? this._mossStore.groupStore(decodeHashFromBase64(this.openGroup))
      : undefined;
  }

  private async readOpenGroupTheme() {
    const openGroup = this.openGroup;
    let theme: LibraryTheme | undefined;
    let canChange = false;
    try {
      const groupStore = await this.openGroupStore();
      if (groupStore) {
        theme = await toPromise(groupStore.groupTheme);
        canChange = amIPrivileged(await toPromise(groupStore.myAccountabilities));
      }
    } catch (e) {
      console.warn('Failed to read the group theme:', e);
    }
    if (openGroup !== this.openGroup) return;
    this._openGroupTheme = theme;
    this._canChangeGroupTheme = canChange;
  }

  /**
   * Whether the open group draws an older copy of the saved theme. A save
   * changes My Themes only: the group keeps its copy until a steward updates it.
   */
  private groupHasOlderCopy(state: EditorState): boolean {
    const groupTheme = this._openGroupTheme;
    return (
      this._canChangeGroupTheme &&
      !!groupTheme &&
      themeKey(groupTheme) === themeKey(state.saved) &&
      !sameTheme(groupTheme, state.saved)
    );
  }

  private async updateGroupTheme(theme: LibraryTheme) {
    this._updatingGroup = true;
    try {
      const groupStore = await this.openGroupStore();
      if (!groupStore) return;
      const accountabilities = await toPromise(groupStore.myAccountabilities);
      await groupStore.groupClient.setGroupTheme(myStewardPermissionHash(accountabilities), theme);
      await groupStore.groupTheme.reload();
      await this.readOpenGroupTheme();
      notify(msg('The group theme is updated.'));
    } catch (e) {
      console.error('Failed to save the group theme:', e);
      notifyError(msg('Failed to change the group theme.'));
    } finally {
      this._updatingGroup = false;
    }
  }

  private async open(theme: LibraryTheme) {
    if (this._editing && !(await this.mayDiscard())) return;
    this._editing = startEditing(theme);
    this.showScheme(editedScheme(theme, chosenColorScheme()));
    this.drawNow();
  }

  /** Whether the editor can drop its changes: there are none, or the user saved or discarded them. */
  private async mayDiscard(): Promise<boolean> {
    if (!this._editing || !isDirty(this._editing)) return true;
    const answer = await dialogMessagebox({
      message: msg('This theme has changes that are not saved.'),
      type: 'question',
      buttons: [msg('Cancel'), msg('Discard changes'), msg('Save')],
    });
    if (answer.response === 2) return this.save();
    return answer.response === 1;
  }

  private async close() {
    if (!(await this.mayDiscard())) return;
    window.clearTimeout(this._drawTimer);
    this._drawTimer = undefined;
    this._editing = undefined;
    this.stopPreview();
  }

  private stopPreview() {
    setThemeDraft(undefined);
    setColorSchemeOverride(undefined);
  }

  /**
   * Shows the colors of one scheme of the draft, and has Moss draw in that
   * scheme so that each change is in view. The user's own choice of scheme
   * comes back after the editor closes.
   */
  private showScheme(scheme: ColorScheme) {
    this._scheme = scheme;
    setColorSchemeOverride(scheme === chosenColorScheme() ? undefined : scheme);
  }

  private addScheme(scheme: ColorScheme) {
    if (!this._editing) return;
    this.setDraft(addScheme(this._editing.draft, scheme));
    this.showScheme(scheme);
  }

  private removeShownScheme() {
    if (!this._editing) return;
    const draft = removeScheme(this._editing.draft, this._scheme);
    this.setDraft(draft);
    this.showScheme(themeSchemes(draft.definition)[0]);
  }

  private drawNow() {
    window.clearTimeout(this._drawTimer);
    this._drawTimer = undefined;
    if (this._editing) setThemeDraft({ theme: this._editing.draft, place: this._editing.place });
  }

  /** Draws the draft soon, and at most once in the draw interval. */
  private drawSoon() {
    if (this._drawTimer !== undefined) return;
    this._drawTimer = window.setTimeout(() => this.drawNow(), DRAW_INTERVAL_MS);
  }

  private setDraft(draft: LibraryTheme | undefined) {
    if (!draft || !this._editing) return;
    this._editing = { ...this._editing, draft };
    this.drawSoon();
  }

  private setPlace(place: PreviewPlace) {
    if (!this._editing) return;
    this._editing = { ...this._editing, place };
    this.drawNow();
  }

  private revert() {
    if (!this._editing) return;
    this._editing = { ...this._editing, draft: this._editing.saved };
    this.showScheme(editedScheme(this._editing.saved, this._scheme));
    this.drawNow();
  }

  private save(): boolean {
    if (!this._editing) return false;
    const theme = checkedForSave(this._editing.draft);
    if (!theme || !addMyTheme(theme)) {
      notifyError(msg('The theme was not saved.'));
      return false;
    }
    this._editing = { ...this._editing, saved: theme, draft: theme };
    this.drawNow();
    return true;
  }

  /** Puts the role colors of a token file into the shown scheme of the draft. */
  private importTokens(file: PickedThemeFile) {
    if (!this._editing) return;
    const result = importTokensInto(this._editing.draft, this._scheme, file.text);
    if (!result.ok) {
      notifyError(importErrorMessage(result.error));
      return;
    }
    this.setDraft(result.theme);
    notify(rolesFoundMessage(result));
  }

  private renderFiles(draft: LibraryTheme) {
    return html`<div class="row files">
      <moss-theme-import
        .label=${msg('Import tokens')}
        @theme-file-picked=${(e: CustomEvent<PickedThemeFile>) => this.importTokens(e.detail)}
      ></moss-theme-import>
      <moss-theme-export .theme=${draft}></moss-theme-export>
    </div>`;
  }

  private renderContrastMark(problems: ContrastProblem[], role: string) {
    const mine = problems.filter((problem) => problem.text === role);
    if (mine.length === 0) return nothing;
    const text = mine
      .map((problem) =>
        msg(
          str`Hard to read on ${problem.background}: contrast ${problem.ratio}, and ${problem.min} is needed.`,
        ),
      )
      .join(' ');
    return html`<sl-tooltip content=${text}>
      <sl-icon class="contrast-mark" .src=${wrapPathInSvg(mdiAlert)} label=${text}></sl-icon>
    </sl-tooltip>`;
  }

  private renderPicker(draft: LibraryTheme, role: string, hex: string | undefined) {
    return html`<sl-color-picker
      hoist
      size="small"
      format="hex"
      opacity
      no-format-toggle
      label=${role}
      data-role=${role}
      .value=${hex ?? '#808080'}
      @sl-input=${(e: Event) =>
        this.setDraft(
          setRoleColor(draft, this._scheme, role, (e.target as HTMLInputElement).value),
        )}
    ></sl-color-picker>`;
  }

  private renderRole(draft: LibraryTheme, role: string, problems: ContrastProblem[]) {
    const color = roleColor(draft, this._scheme, role);
    return html`<div class="role row">
      <div class="column role-text">
        <span class="role-name">${role} ${this.renderContrastMark(problems, role)}</span>
        <span class="role-purpose">
          ${color.alias ? msg(str`Same as ${color.alias}`) : rolePurpose(role)}
        </span>
      </div>
      ${this.renderPicker(draft, role, color.hex)}
    </div>`;
  }

  /**
   * A role that only Moss uses. With no color of its own in the theme, Moss
   * derives it from the roles of the vocabulary, and the row shows that color.
   */
  private renderMossRole(draft: LibraryTheme, role: string, derived: Record<string, string>) {
    const own = roleColor(draft, this._scheme, role);
    const custom = own.css !== undefined;
    return html`<div class="role row">
      <div class="column role-text">
        <span class="role-name">${role}</span>
        ${custom
          ? html`<button
              type="button"
              class="link"
              data-automatic=${role}
              @click=${() => this.setDraft(clearRole(draft, this._scheme, role))}
            >
              ${msg('Back to automatic')}
            </button>`
          : html`<span class="role-purpose">${msg('Automatic')}</span>`}
      </div>
      ${custom
        ? this.renderPicker(draft, role, own.hex)
        : html`<button
            type="button"
            class="swatch"
            aria-label=${msg(str`Set a color for ${role}`)}
            style=${styleMap({ background: derived[role] })}
            @click=${() =>
              this.setDraft(
                setRoleColor(draft, this._scheme, role, cssToHex(derived[role]) ?? '#808080'),
              )}
          ></button>`}
    </div>`;
  }

  private renderMossRoles(draft: LibraryTheme) {
    const colors = resolveLibraryTheme(draft, this._scheme)?.colors ?? {};
    // Without the theme's own values for these roles, so that the row shows what "automatic" gives.
    const vocabularyOnly = Object.fromEntries(
      Object.entries(colors).filter(([role]) => !MOSS_ONLY_ROLES.includes(role)),
    );
    const derived = mossRoleColors(vocabularyOnly);
    return html`<sl-details class="moss-roles" summary=${msg('More colors for Moss')}>
      <span class="note">
        ${msg(
          'Moss derives these colors from the ones above. A color that you set here applies to Moss only. Tools do not receive it.',
        )}
      </span>
      ${MOSS_ONLY_ROLES.map((role) => this.renderMossRole(draft, role, derived))}
    </sl-details>`;
  }

  private renderSchemes(draft: LibraryTheme) {
    const schemes = themeSchemes(draft.definition);
    const label = (scheme: ColorScheme) => (scheme === 'dark' ? msg('Dark') : msg('Light'));
    const tab = (scheme: ColorScheme) =>
      schemes.includes(scheme)
        ? html`<button
            type="button"
            class="mode ${this._scheme === scheme ? 'selected' : ''}"
            aria-pressed=${this._scheme === scheme ? 'true' : 'false'}
            data-scheme=${scheme}
            @click=${() => this.showScheme(scheme)}
          >
            ${label(scheme)}
          </button>`
        : html`<button
            type="button"
            class="mode"
            data-add-scheme=${scheme}
            @click=${() => this.addScheme(scheme)}
          >
            ${scheme === 'dark' ? msg('Add dark colors') : msg('Add light colors')}
          </button>`;
    return html`<div class="field column">
      <span class="field-label">${msg('Colors for')}</span>
      <div class="row mode-switch">${tab('light')} ${tab('dark')}</div>
      ${schemes.length === 2
        ? html`<button type="button" class="link" @click=${() => this.removeShownScheme()}>
            ${this._scheme === 'dark'
              ? msg('Remove the dark colors')
              : msg('Remove the light colors')}
          </button>`
        : html`<span class="note">
            ${msg(
              'This theme has colors for one scheme. In the other scheme, Moss uses the next theme in line.',
            )}
          </span>`}
    </div>`;
  }

  private renderPreviewPlace(state: EditorState) {
    const places = previewPlaces({
      openGroup: this.openGroup,
      useGroupThemes: readUseGroupThemes(window.localStorage),
      openGroupHasTheme: !!this._openGroupTheme,
    });
    const inGroup = state.place.type === 'group';
    return html`<div class="field column">
      <span class="field-label">${msg('Preview in')}</span>
      <div class="row mode-switch">
        <button
          type="button"
          class="mode ${inGroup ? '' : 'selected'}"
          aria-pressed=${inGroup ? 'false' : 'true'}
          @click=${() => this.setPlace({ type: 'window' })}
        >
          ${msg('Moss')}
        </button>
        <button
          type="button"
          class="mode ${inGroup ? 'selected' : ''}"
          aria-pressed=${inGroup ? 'true' : 'false'}
          ?disabled=${!places.group}
          @click=${() => places.group && this.setPlace(places.group)}
        >
          ${msg('This group')}
        </button>
      </div>
      ${!inGroup && places.windowHidden
        ? html`<span class="note">
            ${msg(
              'This group has its own theme, so the preview does not show here. Select "This group" to see it.',
            )}
          </span>`
        : nothing}
      ${inGroup
        ? html`<span class="note">
            ${msg('Only you see this preview. The group theme does not change.')}
          </span>`
        : nothing}
    </div>`;
  }

  render() {
    const state = this._editing;
    if (!state) return nothing;
    const { draft } = state;
    const dirty = isDirty(state);
    const problems = themeContrastProblems(draft, this._scheme);
    return html`<moss-floating-panel
      open
      label=${msg('Edit theme')}
      @panel-close=${() => this.close()}
    >
      <div class="column">
        <sl-input
          class="moss-input"
          id="theme-name"
          .label=${msg('Name')}
          maxlength="80"
          .value=${draft.definition.name}
          @sl-input=${(e: Event) =>
            this.setDraft(
              renameTheme(
                draft,
                (e.target as HTMLInputElement).value,
                draft.definition.description,
              ),
            )}
        ></sl-input>
        <sl-input
          class="moss-input"
          id="theme-description"
          .label=${msg('Description')}
          .value=${draft.definition.description ?? ''}
          @sl-input=${(e: Event) =>
            this.setDraft(
              renameTheme(draft, draft.definition.name, (e.target as HTMLInputElement).value),
            )}
        ></sl-input>
        ${this.renderPreviewPlace(state)} ${this.renderSchemes(draft)} ${this.renderFiles(draft)}
        ${ROLE_GROUPS.map(
          (group) =>
            html`<div class="group-title">${roleGroupLabel(group.id)}</div>
              ${group.roles.map((role) => this.renderRole(draft, role, problems))}`,
        )}
        ${this.renderMossRoles(draft)}
        ${problems.length > 0
          ? html`<span class="note contrast-count">
              ${msg(str`${problems.length} color pairs are hard to read. You can still save.`)}
            </span>`
          : nothing}
      </div>
      ${!dirty && this.groupHasOlderCopy(state)
        ? html`<div class="column group-update" slot="footer">
            <span class="note">
              ${msg('This group still shows the theme as it was before your changes.')}
            </span>
            <button
              type="button"
              class="moss-button-secondary"
              ?disabled=${this._updatingGroup}
              @click=${() => this.updateGroupTheme(state.saved)}
            >
              ${msg('Update group theme')}
            </button>
          </div>`
        : nothing}
      <div class="row actions" slot="footer">
        <button
          type="button"
          class="moss-button-secondary"
          ?disabled=${!dirty}
          @click=${() => this.revert()}
        >
          ${msg('Revert')}
        </button>
        <button type="button" class="moss-button" ?disabled=${!dirty} @click=${() => this.save()}>
          ${msg('Save')}
        </button>
      </div>
    </moss-floating-panel>`;
  }

  static styles = [mossStyles, shoelaceRoleStyles, themeEditorStyles];
}
