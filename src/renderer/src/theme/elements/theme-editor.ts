import { css, html, LitElement, nothing } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { consume } from '@lit/context';
import { localized, msg, str } from '@lit/localize';
import { decodeHashFromBase64, type DnaHashB64 } from '@holochain/client';
import { notifyError } from '@holochain-open-dev/elements';
import { toPromise } from '@holochain-open-dev/stores';
import type { ColorScheme } from '@theweave/api';
import '@shoelace-style/shoelace/dist/components/color-picker/color-picker.js';
import '@shoelace-style/shoelace/dist/components/input/input.js';

import { mossStyles } from '../../shared-styles.js';
import { mossStoreContext } from '../../context.js';
import type { MossStore } from '../../moss-store.js';
import { dialogMessagebox } from '../../electron-api.js';
import '../../ui/moss-floating-panel.js';
import { currentColorScheme } from '../color-scheme.js';
import { isUserTheme, renameTheme } from '../theme-authoring.js';
import {
  addMyTheme,
  applyMossTheme,
  followThemeChoices,
  readMyThemes,
  readUseGroupThemes,
} from '../theme-choice.js';
import { setThemeDraft, type PreviewPlace } from '../theme-draft.js';
import { checkedForSave, roleColor, setRoleColor } from '../theme-edit.js';
import {
  editedScheme,
  isDirty,
  placeAfterNavigation,
  previewPlaces,
  startEditing,
  type EditorState,
} from '../theme-editor-state.js';
import { defaultTheme, themeKey, type LibraryTheme } from '../theme-library.js';
import { ROLE_GROUPS, roleGroupLabel, rolePurpose } from './theme-roles.js';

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

  @state()
  private _openGroupHasTheme = false;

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
    if (this._editing) setThemeDraft(undefined);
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
    if (this._editing) this._scheme = editedScheme(this._editing.draft, scheme);
  }

  private async readOpenGroupTheme() {
    const openGroup = this.openGroup;
    let hasTheme = false;
    if (openGroup && this._mossStore) {
      try {
        const groupStore = await this._mossStore.groupStore(decodeHashFromBase64(openGroup));
        hasTheme = !!(groupStore && (await toPromise(groupStore.groupTheme)));
      } catch (e) {
        console.warn('Failed to read the group theme:', e);
      }
    }
    if (openGroup === this.openGroup) this._openGroupHasTheme = hasTheme;
  }

  private async open(theme: LibraryTheme) {
    if (this._editing && !(await this.mayDiscard())) return;
    this._editing = startEditing(theme);
    this._scheme = editedScheme(theme, currentColorScheme());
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
    setThemeDraft(undefined);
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

  private renderRole(draft: LibraryTheme, role: string) {
    const color = roleColor(draft, this._scheme, role);
    return html`<div class="role row">
      <div class="column role-text">
        <span class="role-name">${role}</span>
        <span class="role-purpose">
          ${color.alias ? msg(str`Same as ${color.alias}`) : rolePurpose(role)}
        </span>
      </div>
      <sl-color-picker
        hoist
        size="small"
        format="hex"
        opacity
        no-format-toggle
        label=${role}
        data-role=${role}
        .value=${color.hex ?? '#808080'}
        @sl-input=${(e: Event) =>
          this.setDraft(
            setRoleColor(draft, this._scheme, role, (e.target as HTMLInputElement).value),
          )}
      ></sl-color-picker>
    </div>`;
  }

  private renderPreviewPlace(state: EditorState) {
    const places = previewPlaces({
      openGroup: this.openGroup,
      useGroupThemes: readUseGroupThemes(window.localStorage),
      openGroupHasTheme: this._openGroupHasTheme,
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
        ${this.renderPreviewPlace(state)}
        <span class="note">
          ${this._scheme === 'dark'
            ? msg('These are the colors of the dark scheme.')
            : msg('These are the colors of the light scheme.')}
        </span>
        ${ROLE_GROUPS.map(
          (group) =>
            html`<div class="group-title">${roleGroupLabel(group.id)}</div>
              ${group.roles.map((role) => this.renderRole(draft, role))}`,
        )}
      </div>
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

  static styles = [
    mossStyles,
    css`
      sl-input {
        margin-bottom: 10px;
      }
      .field {
        margin: 4px 0 10px 0;
        gap: 6px;
      }
      .field-label {
        font-size: 14px;
      }
      .note {
        font-size: 12px;
        color: var(--moss-color-text-muted);
      }
      .group-title {
        margin: 14px 0 4px 0;
        font-size: 13px;
        font-weight: 600;
      }
      .role {
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        min-height: 44px;
      }
      .role-text {
        min-width: 0;
      }
      .role-name {
        font-family: monospace;
        font-size: 13px;
      }
      .role-purpose {
        font-size: 12px;
        color: var(--moss-color-text-muted);
      }
      .actions {
        justify-content: flex-end;
        gap: 8px;
        padding-top: 10px;
        border-top: 1px solid var(--moss-color-border);
      }
      .actions button {
        font-size: 14px;
        padding: 8px 16px;
      }
    `,
  ];
}
