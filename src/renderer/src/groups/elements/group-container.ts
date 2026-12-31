import { localized, msg } from '@lit/localize';
import { css, html, LitElement } from 'lit';
import { customElement, property, query, state } from 'lit/decorators.js';
import { AppInfo, DnaHash, encodeHashToBase64 } from '@holochain/client';
import { groupStoreContext } from '../context.js';
import { GroupStore } from '../group-store.js';
import { MossStore } from '../../moss-store.js';
import { mossStoreContext } from '../../context.js';
import { mossStyles } from '../../shared-styles.js';
import { consume } from '@lit/context';

import '@shoelace-style/shoelace/dist/components/button/button.js';

import './applet-main-views.js';
import '../../app/navigation/group-area-sidebar.js';
import './group-home.js';
import '../../self/profile/moss-profile-prompt.js';
import './settings/my-profile-settings.js';
import { notifyError, wrapPathInSvg } from '@holochain-open-dev/elements';
import { renderAppStartError } from './app-start-error.js';
import { mdiPowerPlugOff } from '@mdi/js';
import { completed, StoreSubscriber } from '@holochain-open-dev/stores';
import { AppletHash } from '@theweave/api';
import { GroupHome } from './group-home.js';
import type { GroupContextAction } from '../../app/navigation/group-context-menu-items.js';
import { MyProfileSettings } from './settings/my-profile-settings.js';
import { MossDialog } from '../../ui/moss-dialog.js';
import '../../ui/moss-dialog.js';
import { currentColorScheme } from '../../theme/color-scheme.js';
import { applyMossTheme, followThemeChoices, groupThemeOfUser } from '../../theme/theme-choice.js';
import { broadcastThemeHints } from '../../applets/ui-hints.js';
import { groupThemeToDraw } from '../../theme/theme-draft.js';
import { SHOELACE_ROLES_ATTRIBUTE, shoelaceRoleStyles } from '../../theme/shoelace-roles.js';

/** Carries `{ color }`: the frame color of the selected group, if its theme sets one. */
export const GROUP_FRAME_COLOR_EVENT = 'group-frame-color';

@localized()
@customElement('group-container')
export class GroupContainer extends LitElement {
  @consume({ context: mossStoreContext, subscribe: true })
  private _mossStore!: MossStore;

  @consume({ context: groupStoreContext, subscribe: true })
  private _groupStore: GroupStore | undefined;

  @query('#group-home')
  private _groupHome: GroupHome | undefined;

  @query('#my-profile-dialog')
  private _myProfileDialog: MossDialog | undefined;

  @query('#my-profile-settings')
  private _myProfileSettings: MyProfileSettings | undefined;

  @property()
  groupDnaHash!: DnaHash;

  /** The conductor's record of this group, read only while the group is disabled. */
  @state()
  private _disabledGroupApp: AppInfo | undefined;

  private _dashboardState = new StoreSubscriber(
    this,
    () => this._mossStore.dashboardState(),
    () => [this._mossStore],
  );

  private _groupTheme = new StoreSubscriber(
    this,
    () => this._groupStore?.groupTheme ?? completed(undefined),
    () => [this._groupStore],
  );

  private _stopFollowingThemeChoices: (() => void) | undefined;
  private _drawnTheme: string | undefined;
  private _wasSelected = false;

  connectedCallback() {
    super.connectedCallback();
    this._stopFollowingThemeChoices = followThemeChoices(() => this.drawGroupTheme());
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    this._stopFollowingThemeChoices?.();
  }

  /**
   * Draws the group area in the group's theme, and tells the group's Tools
   * when the theme they must follow changed.
   */
  private drawGroupTheme() {
    const status = this._groupTheme.value;
    const groupDnaHash = encodeHashToBase64(this.groupDnaHash);
    const groupTheme = groupThemeToDraw(
      groupDnaHash,
      groupThemeOfUser(groupDnaHash, status?.status === 'complete' ? status.value : undefined),
    );
    const scheme = currentColorScheme();
    // The parent template owns this element's style attribute, so the colors
    // go on the root element of the group area instead.
    const area = this.shadowRoot?.querySelector<HTMLElement>('moss-profile-prompt');
    if (!area) return;
    const colors = applyMossTheme(area.style, groupTheme, scheme, () => false);
    area.toggleAttribute(SHOELACE_ROLES_ATTRIBUTE, colors !== undefined);
    this._frameColor = colors?.['app-bg'];
    if (this.isSelected()) this.announceFrameColor();
    const drawn = JSON.stringify([groupTheme ?? null, scheme]);
    if (this._drawnTheme !== undefined && this._drawnTheme !== drawn && this._mossStore) {
      broadcastThemeHints(this._mossStore).catch((e) =>
        console.warn('Failed to tell Tools about the theme:', e),
      );
    }
    this._drawnTheme = drawn;
  }

  private _frameColor: string | undefined;

  private isSelected(): boolean {
    return (
      this._dashboardState.value.viewType === 'group' &&
      encodeHashToBase64(this._dashboardState.value.groupHash) ===
        encodeHashToBase64(this.groupDnaHash)
    );
  }

  /**
   * The window frame and the border of the group's icon lie outside the
   * group area. The dashboard draws them in the color announced here, so
   * that they join the area of the selected group.
   */
  private announceFrameColor() {
    this.dispatchEvent(
      new CustomEvent(GROUP_FRAME_COLOR_EVENT, {
        detail: { color: this._frameColor },
        bubbles: true,
        composed: true,
      }),
    );
  }

  updated() {
    this.drawGroupTheme();
    const selected = this.isSelected();
    if (selected && !this._wasSelected) {
      this.announceFrameColor();
      // A steward may have changed the theme since this group was last open.
      this._groupStore?.groupTheme.reload();
    }
    this._wasSelected = selected;
  }

  selectedAppletHash(): AppletHash | undefined {
    if (this._dashboardState.value.viewType === 'group') {
      return this._dashboardState.value.appletHash;
    }
    return undefined;
  }

  public closeGroupActionDialogs(keep?: GroupContextAction): void {
    this._groupHome?.closeGroupActionDialogs(keep);
  }

  public async requestGroupAction(action: GroupContextAction): Promise<void> {
    await this.updateComplete;
    if (action === 'enable') {
      await this.enableGroup();
      return;
    }
    await this._groupHome?.requestGroupAction(action);
  }

  async enableGroup() {
    try {
      await this._mossStore.enableGroup(this.groupDnaHash);
    } catch (e) {
      console.error('Failed to enable group:', e);
      notifyError(msg('Failed to enable group (see console for details).'));
    }
  }

  private async loadDisabledGroupApp() {
    try {
      this._disabledGroupApp = await this._mossStore.groupAppInfo(this.groupDnaHash);
    } catch (e) {
      console.warn('Failed to read why the group is disabled:', e);
    }
  }

  firstUpdated() {
    if (!this._groupStore) this.loadDisabledGroupApp();
  }

  renderDisabledGroup() {
    return html` <div class="column center-content" style="flex: 1;">
      <div class="row center-content" style="font-size: 2.5rem; font-weight: bold;">
        <sl-icon style="font-size: 3rem;" .src=${wrapPathInSvg(mdiPowerPlugOff)}></sl-icon>
        <div style="margin-left: 10px;">${msg('This group is disabled.')}</div>
      </div>
      <div style="max-width: 600px;">
        ${renderAppStartError(this._disabledGroupApp, msg('This group could not start:'))}
      </div>
      <button
        class="moss-button"
        style="margin-top: 30px;"
        @click=${() => this.enableGroup()}
        variant="success"
      >
        ${msg('Enable')}
      </button>
      <div style="margin-top: 50px;">
        ${msg('Group ID:')} ${encodeHashToBase64(this.groupDnaHash)}
      </div>
    </div>`;
  }

  render() {
    if (!this._groupStore) {
      return this.renderDisabledGroup();
    } else {
      return html`
        <moss-profile-prompt>
          <moss-dialog
            class="gradient"
            width="670px"
            id="my-profile-dialog"
            @sl-hide=${(e: Event) => {
              // Tooltips inside the dialog also fire sl-hide, and it bubbles here.
              // Only the dialog closing discards unsaved profile edits.
              if (e.target === e.currentTarget) this._myProfileSettings?.resetProfile();
            }}
          >
            <span slot="header">${msg('My Profile')}</span>
            <my-profile-settings
              slot="content"
              id="my-profile-settings"
              show-group-profile
            ></my-profile-settings>
          </moss-dialog>
          <div class="row flex-1">
            <group-area-sidebar
              class="flex"
              .selectedAppletHash=${this.selectedAppletHash()}
              @unjoined-tools-clicked=${() => {
                if (this._groupHome) {
                  this._groupHome.openInactiveTools();
                  // this.dispatchEvent(
                  //   new CustomEvent('group-selected', {
                  //     detail: { groupDnaHash: this.groupDnaHash },
                  //     composed: true,
                  //   }),
                  // );

                  // this._groupHome.selectTab('unjoined tools');
                }
              }}
              @my-profile-clicked=${() => {
                this._myProfileDialog?.show();
              }}
            ></group-area-sidebar>
            <applet-main-views
              class="flex flex-1"
              style="${this.selectedAppletHash() ? '' : 'display: none;'}"
            ></applet-main-views>
            <group-home
              id="group-home"
              class="group-home"
              style="flex: 1; position: relative; ${this.selectedAppletHash()
                ? 'display: none;'
                : ''}"
            ></group-home>
          </div>
        </moss-profile-prompt>
      `;
    }
  }

  static styles = [
    mossStyles,
    shoelaceRoleStyles,
    css`
      :host {
      }
      #my-profile-dialog::part(panel) {
        background: linear-gradient(
          180deg,
          var(--moss-color-gradient-top) 18.05%,
          var(--moss-color-gradient-bottom) 99.92%
        );
        color: var(--moss-color-text);
      }
      .group-home {
        display: flex;
        padding: 8px;
        background: var(--moss-color-panel);
        /* The frame shadow is black in every scheme. */
        filter: drop-shadow(0px 2px 4px rgba(0, 0, 0, 0.5)); /* color-check-ignore: shadow */
        border-radius: 5px;
      }
    `,
  ];
}
