import { css, html, LitElement } from 'lit';
import { customElement, query, state } from 'lit/decorators.js';
import { localized, msg } from '@lit/localize';

import '@shoelace-style/shoelace/dist/components/input/input.js';
import '@shoelace-style/shoelace/dist/components/button/button.js';
import '@shoelace-style/shoelace/dist/components/radio-group/radio-group.js';
import '@shoelace-style/shoelace/dist/components/radio/radio.js';

import { mossStyles } from '../../../shared-styles.js';
import './general-settings.js';
import './group-theme-settings.js';
import './tools-settings.js';
import '../members/group-member-list.js';
import './my-profile-settings.js';
import './danger-zone.js';

import { GroupStore } from '../../group-store.js';
import { groupStoreContext } from '../../context.js';
import { consume } from '@lit/context';
import { ToolsSettings } from './tools-settings.js';

enum TabsState {
  General,
  Appearance,
  Tools,
  Members,
  MyProfile,
  DangerZone,
}

/**
 * @element group-settings
 */
@localized()
@customElement('group-settings')
export class GroupSettings extends LitElement {
  @consume({ context: groupStoreContext, subscribe: true })
  groupStore!: GroupStore;

  @state()
  tabsState: TabsState = TabsState.General;
  @query('#tools-settings')
  toolsSettings: ToolsSettings | undefined;

  public showInactiveTools() {
    this.tabsState = TabsState.Tools;
    setTimeout(() => {
      this.toolsSettings?.showInactiveTools();
    }, 100);
  }

  renderGeneral() {
    return html`<group-general-settings style="margin-top: 45px;"></group-general-settings>`;
  }

  renderAppearance() {
    return html`<group-theme-settings style="margin: 40px 0 8px 0;"></group-theme-settings>`;
  }

  renderMembers() {
    return html`<group-member-list style="margin-top: 25px;"></group-member-list>`;
  }

  renderTools() {
    return html` <tools-settings id="tools-settings"></tools-settings> `;
  }

  renderMyProfile() {
    return html` <my-profile-settings style="margin-top: 40px;"></my-profile-settings>`;
  }

  renderDangerZone() {
    return html`<danger-zone></danger-zone>`;
  }

  renderContent() {
    switch (this.tabsState) {
      case TabsState.General:
        return this.renderGeneral();
      case TabsState.Appearance:
        return this.renderAppearance();
      case TabsState.Members:
        return this.renderMembers();
      case TabsState.Tools:
        return this.renderTools();
      case TabsState.MyProfile:
        return this.renderMyProfile();
      case TabsState.DangerZone:
        return this.renderDangerZone();
    }
  }

  render() {
    return html`
      <div class="row items-center tab-bar flex-1">
        <button
          class="tab ${this.tabsState === TabsState.General ? 'tab-selected' : ''}"
          @click=${() => {
            this.tabsState = TabsState.General;
          }}
        >
          ${msg('General')}
        </button>
        <button
          class="tab ${this.tabsState === TabsState.Appearance ? 'tab-selected' : ''}"
          @click=${() => {
            this.tabsState = TabsState.Appearance;
          }}
        >
          ${msg('Appearance')}
        </button>
        <button
          class="tab ${this.tabsState === TabsState.Tools ? 'tab-selected' : ''}"
          @click=${() => {
            this.tabsState = TabsState.Tools;
          }}
        >
          ${msg('Group Tools')}
        </button>
        <button
          class="tab ${this.tabsState === TabsState.Members ? 'tab-selected' : ''}"
          @click=${() => {
            this.tabsState = TabsState.Members;
          }}
        >
          ${msg('Members')}
        </button>
        <button
          class="tab ${this.tabsState === TabsState.MyProfile ? 'tab-selected' : ''}"
          @click=${() => {
            this.tabsState = TabsState.MyProfile;
          }}
        >
          ${msg('My Profile')}
        </button>
        <button
          class="tab ${this.tabsState === TabsState.DangerZone ? 'tab-selected' : ''}"
          @click=${() => {
            this.tabsState = TabsState.DangerZone;
          }}
        >
          ${msg('Danger Zone')}
        </button>
      </div>
      <div class="column" style="margin-top: 0px; min-height: 380px; overflow-y: auto;">
        ${this.renderContent()}
      </div>
    `;
  }

  static styles = [
    mossStyles,
    css`
      /* In a narrow dialog the tabs go on a second line. */
      .tab-bar {
        flex-wrap: wrap;
      }
    `,
  ];
}
