import { css, html, LitElement } from 'lit';
import { customElement, property, query, state } from 'lit/decorators.js';
import { localized, msg } from '@lit/localize';
import { consume } from '@lit/context';
import { ActionHash, EntryHash, encodeHashToBase64 } from '@holochain/client';
import { notify, notifyError } from '@holochain-open-dev/elements';

import '@shoelace-style/shoelace/dist/components/input/input.js';
import '@shoelace-style/shoelace/dist/components/spinner/spinner.js';

import { groupStoreContext } from '../../groups/context.js';
import { GroupStore } from '../../groups/group-store.js';
import { mossStyles } from '../../shared-styles.js';
import '../../ui/moss-dialog.js';
import { MossDialog } from '../../ui/moss-dialog.js';
import { isToolNameTaken, ToolNameTakenError } from '../tool-name.js';

/**
 * Lets a steward give a Tool a new name for the whole group. A blank name
 * restores the name that the Tool was installed with.
 *
 * @element rename-tool-dialog
 */
@localized()
@customElement('rename-tool-dialog')
export class RenameToolDialog extends LitElement {
  @consume({ context: groupStoreContext, subscribe: true })
  groupStore!: GroupStore;

  @property()
  appletHash!: EntryHash;

  /** The name that the Tool shows now. */
  @property()
  currentName!: string;

  /** The name that the Tool was installed with. */
  @property()
  installName!: string;

  @property()
  permissionHash: ActionHash | undefined;

  @query('#dialog')
  _dialog!: MossDialog;

  @state()
  private _name = '';

  /** Names of the group's other Tools, or undefined while they load. */
  @state()
  private _otherNames: string[] | undefined;

  @state()
  private _saving = false;

  async show() {
    this._name = this.currentName;
    this._otherNames = undefined;
    this._saving = false;
    await this._dialog.show();
    const appletId = encodeHashToBase64(this.appletHash);
    try {
      this._otherNames = (await this.groupStore.fetchToolNames())
        .filter(([hash]) => encodeHashToBase64(hash) !== appletId)
        .map(([, name]) => name);
    } catch (e) {
      console.error('Failed to fetch the names of the Tools in the group:', e);
      this._otherNames = [];
    }
  }

  async hide() {
    await this._dialog.hide();
  }

  private problem(): string | undefined {
    if (this._name.trim() && isToolNameTaken(this._name, this._otherNames ?? [])) {
      return msg('Another Tool in this group has that name.');
    }
    return undefined;
  }

  private async _save() {
    if (this._otherNames === undefined || this.problem()) return;
    this._saving = true;
    try {
      await this.groupStore.renameTool(this.appletHash, this._name, this.permissionHash);
      notify(msg('Tool renamed.'));
      await this.hide();
    } catch (e) {
      if (e instanceof ToolNameTakenError) {
        notifyError(msg('Another Tool in this group has that name.'));
      } else {
        notifyError(msg('Failed to rename the Tool (See console for details).'));
      }
      console.error(e);
    }
    this._saving = false;
  }

  render() {
    const problem = this.problem();
    const loading = this._otherNames === undefined;
    return html`
      <moss-dialog id="dialog" width="480px" headerAlign="left">
        <span slot="header">${msg('Rename Tool')}</span>
        <div slot="content">
          <div class="description">${msg('The new name shows for everyone in the group.')}</div>
          <sl-input
            class="moss-input"
            .label=${msg('Name')}
            .value=${this._name}
            .placeholder=${this.installName}
            .helpText=${problem ?? msg('Leave empty to use the name it was installed with.')}
            @sl-input=${(e: Event) => {
              this._name = (e.target as HTMLInputElement).value;
            }}
            @keydown=${(e: KeyboardEvent) => {
              if (e.key === 'Enter') this._save();
            }}
          ></sl-input>
          <div class="actions row">
            <button class="moss-button-secondary" @click=${() => this.hide()}>
              ${msg('Cancel')}
            </button>
            <button
              class="moss-button"
              ?disabled=${this._saving || loading || !!problem}
              @click=${() => this._save()}
            >
              ${this._saving ? msg('Renaming…') : msg('Rename')}
            </button>
          </div>
        </div>
      </moss-dialog>
    `;
  }

  static styles = [
    mossStyles,
    css`
      .description {
        font-size: 15px;
        line-height: 1.5;
        opacity: 0.8;
        margin-bottom: 16px;
      }
      .actions {
        justify-content: flex-end;
        gap: 12px;
        margin-top: 28px;
      }
      .actions button {
        padding: 10px 24px;
        font-size: 16px;
        border-radius: 10px;
        white-space: nowrap;
      }
    `,
  ];
}
