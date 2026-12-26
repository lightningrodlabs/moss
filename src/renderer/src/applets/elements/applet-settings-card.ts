import { ActionHash, AppInfo, encodeHashToBase64 } from '@holochain/client';
import { notify, notifyError, wrapPathInSvg } from '@holochain-open-dev/elements';
import { css, html } from 'lit';
import { customElement, query, state } from 'lit/decorators.js';
import { localized, msg } from '@lit/localize';
import { mdiLogout, mdiPencilOutline, mdiTune } from '@mdi/js';

import '@holochain-open-dev/profiles/dist/elements/agent-avatar.js';
import '@shoelace-style/shoelace/dist/components/icon/icon.js';
import '@shoelace-style/shoelace/dist/components/tooltip/tooltip.js';
import '@shoelace-style/shoelace/dist/components/button/button.js';
import '@shoelace-style/shoelace/dist/components/divider/divider.js';
import '@shoelace-style/shoelace/dist/components/spinner/spinner.js';
import '@shoelace-style/shoelace/dist/components/switch/switch.js';
import '@shoelace-style/shoelace/dist/components/card/card.js';

import '../../ui/copy-hash';
import './applet-logo';
import './rename-tool-dialog.js';
import { RenameToolDialog } from './rename-tool-dialog.js';

import { ALWAYS_ONLINE_TAG } from '@theweave/group-client';

import { StoreSubscriber } from '@holochain-open-dev/stores';
import { appIdFromAppletHash, isAppRunning } from '@theweave/utils';
import { dnaHashForCell, getCellNetworkSeed, getProvisionedCells } from '../../utils.js';
import { chevronSingleDownIcon, chevronSingleUpIcon } from '../../ui/icons.js';
import { renderAppStartError } from '../../groups/elements/app-start-error.js';
import { BaseAppletSettingsCard } from './base-applet-settings-card.js';
import { myStewardPermissionHash } from '../../groups/accountability-utils.js';
import { hasAnyProperties } from '../../groups/dna-property-values.js';
import {
  selectDevUiWebhapp,
  setDevUiOverride,
  clearDevUiOverride,
  getDevUiOverride,
} from '../../electron-api.js';

@localized()
@customElement('applet-settings-card')
export class AppletSettingsCard extends BaseAppletSettingsCard {
  _toolVersion = new StoreSubscriber(
    this,
    () => this.mossStore.appletToolVersion.get(this.appletHash)!,
    () => [this.mossStore, this.appletHash],
  );

  @state()
  appInfo: AppInfo | undefined | null;

  @state()
  _hasDevOverride = false;

  @state()
  _devOverrideLoading = false;

  @query('rename-tool-dialog')
  _renameDialog!: RenameToolDialog;

  protected async onAfterFirstUpdated(): Promise<void> {
    const appId = appIdFromAppletHash(this.appletHash);
    const [appletClient, _] = await this.mossStore.getAppClient(appId);
    this.appInfo = await appletClient.appInfo();
    try {
      const result = await getDevUiOverride(appId);
      this._hasDevOverride = result.active;
    } catch (e) {
      console.warn('Failed to check dev UI override:', e);
    }
  }

  async applyDevUiOverride() {
    this._devOverrideLoading = true;
    try {
      const webhappPath = await selectDevUiWebhapp();
      if (!webhappPath) {
        this._devOverrideLoading = false;
        return;
      }
      const appId = appIdFromAppletHash(this.appletHash);
      const result = await setDevUiOverride(appId, webhappPath);
      if (!result.happHashMatch) {
        notify(
          msg('Warning: DNA hash mismatch. The UI may not work correctly with the current data.'),
        );
      }
      this._hasDevOverride = true;
      notify(msg('Dev UI override applied. Reload the tool to see the new UI.'));
    } catch (e) {
      notify(msg('Failed to apply dev UI override (see console for details)'));
      console.error(e);
    }
    this._devOverrideLoading = false;
  }

  async removeDevUiOverride() {
    this._devOverrideLoading = true;
    try {
      const appId = appIdFromAppletHash(this.appletHash);
      await clearDevUiOverride(appId);
      this._hasDevOverride = false;
      notify(msg('Dev UI override removed. Reload the tool to see the production UI.'));
    } catch (e) {
      notify(msg('Failed to clear dev UI override (see console for details)'));
      console.error(e);
    }
    this._devOverrideLoading = false;
  }

  async uninstallApplet() {
    this.dispatchEvent(
      new CustomEvent('uninstall-applet', {
        bubbles: true,
        composed: true,
        detail: this.appletHash,
      }),
    );
  }

  async toggleAlwaysOnlineNodesSetting() {
    console.log('this.groupAppletsMetaData.value', this.groupAppletsMetaData.value);
    console.log('amIPrivileged: ', this.amIPrivileged());
    if (this.groupAppletsMetaData.value.status !== 'complete' || !this.amIPrivileged()) {
      return;
    }
    console.log('Changing setting.');
    const groupAppletsMetaData = this.groupAppletsMetaData.value.value || {};
    const appletId = encodeHashToBase64(this.appletHash);
    const appletMetaData = groupAppletsMetaData[appletId]
      ? groupAppletsMetaData[appletId]
      : { tags: [] };

    let message = '';
    if (appletMetaData.tags.includes(ALWAYS_ONLINE_TAG)) {
      appletMetaData.tags = appletMetaData.tags.filter((tag) => tag !== ALWAYS_ONLINE_TAG);
      message = msg('Disabled.');
    } else {
      appletMetaData.tags = [...appletMetaData.tags, ALWAYS_ONLINE_TAG];
      message = msg('Enabled.');
    }

    groupAppletsMetaData[appletId] = appletMetaData;
    const permissionHash = this.getMyPermissionHash();
    await this.groupStore.groupClient.setGroupAppletsMetaData(permissionHash, groupAppletsMetaData);
    notify(message);
    await this.groupStore.groupAppletsMetaData.reload();
  }

  getMyPermissionHash(): ActionHash | undefined {
    return this.myAccountabilities.value.status === 'complete'
      ? myStewardPermissionHash(this.myAccountabilities.value.value)
      : undefined;
  }

  toolVersion() {
    switch (this._toolVersion.value.status) {
      case 'error':
        console.error("Failed to get tool's version: ", this._toolVersion.value.error);
        return 'unknown';
      case 'pending':
        return 'unknown';
      case 'complete':
        return this._toolVersion.value.value;
    }
  }

  renderMetaSettings() {
    if (this.groupAppletsMetaData.value.status === 'error') {
      console.log('Failed to get group applets metadata: ', this.groupAppletsMetaData.value.error);
    }
    const isSteward = this.groupAppletsMetaData.value.status === 'complete' && this.amIPrivileged();
    const alwaysOnlineEnabled =
      this.groupAppletsMetaData.value.status === 'complete'
        ? this.alwaysOnlineNodesShouldInstall(this.groupAppletsMetaData.value.value)
        : false;

    return html`
      <!-- Cells -->
      <div style="margin-top: 5px; margin-bottom: 3px; color: var(--console-heading)">
        // ${msg('Cells')}:
      </div>
      <div>
        ${this.appInfo
          ? getProvisionedCells(this.appInfo).map(
              ([roleName, cellInfo]) => html`
                <div class="column cell-card">
                  <div class="row" style="justify-content: flex-start;">
                    <span><b>${roleName} </b></span><br />
                  </div>
                  <div class="row  items-center" style="margin-bottom: 3px;">
                    ${msg('DNA hash')}:
                    <copy-hash
                      styles="color: var(--console-value);font-size:12px;"
                      .hash=${dnaHashForCell(cellInfo)}
                    ></copy-hash>
                  </div>
                  <div class="row items-center" style="margin-bottom: 4px;">
                    ${msg('network seed')}:
                    <copy-hash
                      styles="color: var(--console-value);font-size:12px;"
                      .hash=${getCellNetworkSeed(cellInfo)}
                    ></copy-hash>
                  </div>
                </div>
              `,
            )
          : html``}
        ${hasAnyProperties(this.applet.properties)
          ? html`<div class="row items-center" style="margin: 6px 0 8px;">
              <span>${msg('DNA Properties')}</span>
              <span style="flex: 1;"></span>
              <sl-button
                variant="neutral"
                size="small"
                @click=${(e: MouseEvent) => {
                  e.stopPropagation();
                  this.dispatchEvent(
                    new CustomEvent('view-dna-properties', {
                      bubbles: true,
                      composed: true,
                      detail: this.appletHash,
                    }),
                  );
                }}
              >
                <sl-icon slot="prefix" .src=${wrapPathInSvg(mdiTune)}></sl-icon>
                ${msg('View')}
              </sl-button>
            </div>`
          : html``}

        <div class="row items-center">
          ${isSteward
            ? html`
                <sl-switch
                  style="--sl-color-primary-600: var(--moss-color-success); margin-bottom: 5px;"
                  size="large"
                  ?checked=${alwaysOnlineEnabled}
                  @sl-change=${async () => this.toggleAlwaysOnlineNodesSetting()}
                >
                </sl-switch>
                <span>${msg('Always-online nodes should join this Tool by default')}</span>
              `
            : html`
                <span style="margin-right: 5px;"
                  >${alwaysOnlineEnabled ? msg('Enabled') : msg('Disabled')}:</span
                >
                <span>${msg('Always-online nodes should join this Tool by default')}</span>
              `}
        </div>

        ${isSteward
          ? html`
              <div class="row items-center" style="margin-top: 8px;">
                <span>${msg('Dev UI Override')}</span>
                <span style="flex: 1;"></span>
                ${this._devOverrideLoading
                  ? html`<sl-spinner style="margin-right: 8px;"></sl-spinner>`
                  : this._hasDevOverride
                    ? html`
                        <span class="dev-override-badge">${msg('DEV')}</span>
                        <sl-button
                          variant="warning"
                          size="small"
                          style="margin-left: 8px;"
                          @click=${(e: MouseEvent) => {
                            e.stopPropagation();
                            this.applyDevUiOverride();
                          }}
                          >${msg('Replace')}</sl-button
                        >
                        <sl-button
                          variant="neutral"
                          size="small"
                          style="margin-left: 8px;"
                          @click=${(e: MouseEvent) => {
                            e.stopPropagation();
                            this.removeDevUiOverride();
                          }}
                          >${msg('Clear Override')}</sl-button
                        >
                      `
                    : html`
                        <sl-button
                          variant="neutral"
                          size="small"
                          @click=${(e: MouseEvent) => {
                            e.stopPropagation();
                            this.applyDevUiOverride();
                          }}
                          >${msg('Override from .webhapp')}</sl-button
                        >
                      `}
              </div>
            `
          : html``}
      </div>
    `;
  }

  render() {
    if (!this.appInfo) return html``;
    return html`${super.render()}
      <rename-tool-dialog
        .appletHash=${this.appletHash}
        .currentName=${this.toolName()}
        .installName=${this.applet.custom_name}
        .permissionHash=${this.getMyPermissionHash()}
      ></rename-tool-dialog>`;
  }

  protected getInnerContainerStyle(): string {
    return 'flex: 1;';
  }

  protected renderTitleBarContent() {
    return html`
      <applet-logo
        .appletHash=${this.appletHash}
        style="margin-right: 16px; --size: 64px;"
      ></applet-logo>
      <div class="column">
        <div class="tool-name">
          ${this.toolName()} <span class="tool-version"> v${this.toolVersion()}</span>
        </div>
        <div class="tool-short-description">${this.applet.subtitle}</div>
      </div>

      <span style="flex: 1;"></span>
      <span style="margin-right: 5px; font-size: 14px;">
        ${this.appInfo && isAppRunning(this.appInfo) ? msg('running') : msg('paused')}
      </span>
      <sl-tooltip
        .content=${this.appInfo && isAppRunning(this.appInfo)
          ? msg('Pause this Tool on this computer')
          : msg('Resume')}
      >
        <sl-switch
          style="--sl-color-primary-600: var(--moss-color-success); margin-bottom: 5px;"
          size="medium"
          ?checked=${this.appInfo && isAppRunning(this.appInfo)}
          ?disabled=${!this.appInfo}
          @sl-change=${async () => {
            if (this.appInfo && isAppRunning(this.appInfo)) {
              await this.mossStore.disableApplet(this.appletHash);
              this.dispatchEvent(
                new CustomEvent('applets-disabled', {
                  detail: [this.appletHash],
                  bubbles: true,
                  composed: true,
                }),
              );
              notify(msg('Paused.'));
            } else if (this.appInfo && !isAppRunning(this.appInfo)) {
              try {
                await this.mossStore.enableApplet(this.appletHash);
                notify(msg('Resumed.'));
              } catch (e) {
                console.error('Failed to resume Tool:', e);
                notifyError(msg('Failed to resume Tool (see console for details).'));
              }
            }
            // Refresh local appInfo so the switch reflects the new state.
            const [appletClient] = await this.mossStore.getAppClient(
              appIdFromAppletHash(this.appletHash),
            );
            this.appInfo = await appletClient.appInfo();
          }}
        >
        </sl-switch>
      </sl-tooltip>
      <div style="margin-left:24px">
        ${this.showDetails ? chevronSingleDownIcon(18) : chevronSingleUpIcon(18)}
      </div>
    `;
  }

  protected renderStartError() {
    return renderAppStartError(this.appInfo, msg('This Tool could not start:'));
  }

  protected renderDetailsActions() {
    if (!this.appInfo) return html``;
    return html`
      <div class="row">
        ${this.renderAdvancedSettingsToggle()}

        <div style="flex-grow: 1"></div>

        ${this.amIPrivileged()
          ? html`<sl-tooltip content=${msg('Rename this Tool for everyone in the group')}>
              <moss-mini-button
                variant="secondary"
                color="var(--moss-color-text-muted)"
                style=" margin-right:8px;"
                @click=${() => this._renameDialog.show()}
                @keypress=${(e: KeyboardEvent) => {
                  if (e.key === 'Enter') this._renameDialog.show();
                }}
              >
                <div class="row center-content">
                  <sl-icon
                    style="height: 20px; width: 20px;"
                    .src=${wrapPathInSvg(mdiPencilOutline)}
                  ></sl-icon
                  ><span style="margin-left: 5px;">${msg('Rename')}</span>
                </div>
              </moss-mini-button>
            </sl-tooltip>`
          : html``}

        <sl-tooltip
          content=${msg('Leave this Tool and delete your copy of its data (irreversible)')}
        >
          <moss-mini-button
            variant="secondary"
            color="var(--moss-color-text-muted)"
            style=" margin-right:8px;"
            @click=${() => this.uninstallApplet()}
            @keypress=${(e: KeyboardEvent) => {
              if (e.key === 'Enter') {
                this.uninstallApplet();
              }
            }}
          >
            <div class="row center-content">
              <sl-icon style="height: 20px; width: 20px;" .src=${wrapPathInSvg(mdiLogout)}></sl-icon
              ><span style="margin-left: 5px;">${msg('Leave')}</span>
            </div>
          </moss-mini-button>
        </sl-tooltip>

        ${this.renderDeprecateButton()}
      </div>
    `;
  }

  protected renderAdvancedSectionContent() {
    if (!this.appInfo) return html``;
    return html` ${this.renderMetaSettings()} `;
  }

  static styles = [
    ...BaseAppletSettingsCard.styles,
    css`
      .cell-card {
        border-radius: 10px;
        padding: 8px 12px;
        margin-top: 5px;
        box-shadow: 0 0 5px 0 black; /* color-check-ignore: shadow */
      }

      .dev-override-badge {
        background: var(--moss-color-warning);
        color: var(--moss-color-text-on-accent);
        font-size: 11px;
        font-weight: bold;
        padding: 2px 8px;
        border-radius: 4px;
      }
    `,
  ];
}
