import { AgentPubKey, EntryHash, encodeHashToBase64 } from '@holochain/client';
import { hashProperty, wrapPathInSvg } from '@holochain-open-dev/elements';
import { consume } from '@lit/context';
import { css, html, LitElement, nothing } from 'lit';
import { property, state } from 'lit/decorators.js';
import { msg } from '@lit/localize';
import { mdiArchiveArrowUpOutline } from '@mdi/js';

import '@holochain-open-dev/profiles/dist/elements/agent-avatar.js';
import '@shoelace-style/shoelace/dist/components/spinner/spinner.js';
import '@shoelace-style/shoelace/dist/components/icon/icon.js';
import '@shoelace-style/shoelace/dist/components/tooltip/tooltip.js';
import '@shoelace-style/shoelace/dist/components/button/button.js';

import '../../ui/copy-hash';
import '../../ui/moss-mini-button.js';
import { deprecateIcon, devIcon } from '../../ui/icons.js';
import {
  deprecateTool,
  undeprecateTool,
} from '../../groups/elements/settings/tool-settings-utils.js';

import { ALWAYS_ONLINE_TAG, Applet, GroupAppletsMetaData } from '@theweave/group-client';

import { StoreSubscriber, lazyLoadAndPoll } from '@holochain-open-dev/stores';
import { mossStoreContext } from '../../context.js';
import { MossStore } from '../../moss-store.js';
import { groupStoreContext } from '../../groups/context.js';
import { GroupStore } from '../../groups/group-store.js';
import { amIPrivileged, canArchive } from '../../groups/accountability-utils.js';
import { mossStyles } from '../../shared-styles.js';
import { toolNameFromStatus } from '../tool-name.js';
import { toolSettingsStyles } from '../../groups/elements/settings/tool-settings-styles.js';

/**
 * Base class for applet settings cards.
 * Contains all shared functionality between abandoned and active applet settings cards.
 */
export abstract class BaseAppletSettingsCard extends LitElement {
  @consume({ context: mossStoreContext, subscribe: true })
  mossStore!: MossStore;

  @consume({ context: groupStoreContext, subscribe: true })
  groupStore!: GroupStore;

  _joinedMembers = new StoreSubscriber(
    this,
    () => this.groupStore.joinedAppletAgents.get(this.appletHash)!,
    () => [this.groupStore, this.appletHash],
  );

  _abandonedMembers = new StoreSubscriber(
    this,
    () =>
      lazyLoadAndPoll(
        () => this.groupStore.groupClient.getAbandonedAppletAgents(this.appletHash),
        20000,
        () => this.groupStore.groupClient.getAbandonedAppletAgents(this.appletHash, true),
      ),
    () => [this.groupStore],
  );

  _allAdvertisedApplets = new StoreSubscriber(
    this,
    () => this.groupStore.allAdvertisedApplets,
    () => [this.groupStore],
  );

  myAccountabilities = new StoreSubscriber(
    this,
    () => this.groupStore.myAccountabilities,
    () => [this.groupStore],
  );

  groupAppletsMetaData = new StoreSubscriber(
    this,
    () => this.groupStore.groupAppletsMetaData,
    () => [this.groupStore],
  );

  // Common properties
  @property(hashProperty('applet-hash'))
  appletHash!: EntryHash;

  @property()
  applet!: Applet;

  @state()
  addedBy: AgentPubKey | undefined;

  @state()
  showDetails = false;

  @state()
  showAdvanced = false;

  // Lifecycle methods
  async firstUpdated() {
    const appletRecord = await this.groupStore.groupClient.getPublicApplet(this.appletHash);
    if (appletRecord) {
      this.addedBy = appletRecord.action.header.author;
    }
    await this.onAfterFirstUpdated();
  }

  /**
   * Override to perform component-specific initialization after common firstUpdated logic
   */
  protected async onAfterFirstUpdated(): Promise<void> {
    // Override in subclasses if needed
  }

  /** The name to show for this Tool, following renames by the group's stewards. */
  toolName(): string {
    return toolNameFromStatus(
      this.groupAppletsMetaData.value,
      encodeHashToBase64(this.appletHash),
      this.applet,
    );
  }

  amIPrivileged(): boolean {
    return (
      this.myAccountabilities.value.status === 'complete' &&
      amIPrivileged(this.myAccountabilities.value.value)
    );
  }

  canIArchive(): boolean {
    const accountabilities = this.myAccountabilities.value;
    return canArchive(
      accountabilities.status === 'complete' ? accountabilities.value : [],
      this.addedBy,
      this.groupStore.groupClient.myPubKey,
    );
  }

  deprecateState(): 'archived' | 'notArchived' | undefined {
    if (this._allAdvertisedApplets.value.status !== 'complete') return undefined;
    return this._allAdvertisedApplets.value.value
      .map((hash) => encodeHashToBase64(hash))
      .includes(encodeHashToBase64(this.appletHash))
      ? 'notArchived'
      : 'archived';
  }

  /**
   * Whether this applet is set for always-online nodes to install
   *
   * @param metaData
   * @returns
   */
  alwaysOnlineNodesShouldInstall(metaData: GroupAppletsMetaData | undefined): boolean {
    if (!metaData) return false;
    const appletMetaData = metaData[encodeHashToBase64(this.appletHash)];
    if (appletMetaData && appletMetaData.tags && appletMetaData.tags.includes(ALWAYS_ONLINE_TAG))
      return true;
    return false;
  }

  // Common render methods - identical in both components
  renderInstallerRow() {
    return html`
      <div class="installer row">
        ${this.addedBy
          ? html`<agent-avatar
              style="margin-right: 5px;"
              .agentPubKey=${this.addedBy}
            ></agent-avatar>`
          : html`${msg('unknown')}`}
        <span>${msg('added this Tool to the group')}</span>
      </div>
    `;
  }

  renderJoinedMembers() {
    switch (this._joinedMembers.value.status) {
      case 'error':
        console.error(
          'Failed to get members that activated this tool: ',
          this._joinedMembers.value.error,
        );
        return html`${msg('ERROR: See console for details.')}`;
      case 'pending':
        return html`<sl-spinner></sl-spinner>`;
      case 'complete':
        return html`
          <div class="participants row">
            <span>${msg('In use by: ')}</span>
            ${this._joinedMembers.value.value.length === 0
              ? html`<span>${msg('Nobody has joined, or everyone left.')}</span>`
              : this._joinedMembers.value.value.map(
                  (appletAgent) => html`
                    <agent-avatar
                      style="margin-left: 5px;"
                      .agentPubKey=${appletAgent.group_pubkey}
                    ></agent-avatar>
                  `,
                )}
          </div>
        `;
    }
  }

  renderAbandonedMembers() {
    switch (this._abandonedMembers.value.status) {
      case 'error':
        console.error(
          'Failed to get members that abandoned the tool: ',
          this._abandonedMembers.value.error,
        );
        return html`${msg('ERROR: See console for details.')}`;
      case 'pending':
        return html`<sl-spinner></sl-spinner>`;
      case 'complete':
        if (this._abandonedMembers.value.value.length === 0) return html``;
        return html`
          <div class="row items-center" style="margin-top: 4px;">
            <span>${msg('Left:')} </span>
            ${this._abandonedMembers.value.value.map(
              (appletAgent) => html`
                <agent-avatar
                  style="margin-left: 5px;"
                  .agentPubKey=${appletAgent.group_pubkey}
                ></agent-avatar>
              `,
            )}
          </div>
        `;
    }
  }

  renderDeprecateButton() {
    if (!this.canIArchive()) return html``;
    switch (this.deprecateState()) {
      case 'notArchived':
        return html`
          <sl-tooltip
            content=${msg(
              'Retiring hides this Tool from new members, so they cannot join it. Members who already joined can keep using it.',
            )}
          >
            <moss-mini-button
              variant="secondary"
              color="var(--moss-color-warning)"
              style="margin-right: 5px;"
              @click=${() => deprecateTool(this.groupStore, this.appletHash)}
              @keypress=${async (e: KeyboardEvent) => {
                if (e.key === 'Enter') {
                  deprecateTool(this.groupStore, this.appletHash);
                }
              }}
            >
              <div class="row center-content">
                ${deprecateIcon(18)}
                <span style="margin-left: 5px;">${msg('Retire for Group')}</span>
              </div>
            </moss-mini-button>
          </sl-tooltip>
        `;
      case 'archived':
        return html`
          <sl-tooltip content=${msg('Reinstate this Tool so that new members can join it again.')}>
            <moss-mini-button
              variant="secondary"
              style="margin-right: 5px;"
              @click=${() => undeprecateTool(this.groupStore, this.appletHash)}
              @keypress=${async (e: KeyboardEvent) => {
                if (e.key === 'Enter') {
                  undeprecateTool(this.groupStore, this.appletHash);
                }
              }}
            >
              <div class="row center-content">
                <sl-icon
                  style="height: 20px; width: 20px;"
                  .src=${wrapPathInSvg(mdiArchiveArrowUpOutline)}
                ></sl-icon
                ><span style="margin-left: 5px;">${msg('Reinstate')}</span>
              </div>
            </moss-mini-button>
          </sl-tooltip>
        `;
      default:
        return html``;
    }
  }

  renderAdvancedSettingsToggle() {
    return html`
      <moss-mini-button
        variant="secondary"
        style="margin-right:8px;"
        @click=${(e: MouseEvent) => {
          e.stopPropagation();
          this.showAdvanced = !this.showAdvanced;
        }}
      >
        <div class="row center-content">
          ${devIcon(16)}
          <span style="margin-left:5px;">${msg('Advanced settings')}</span>
        </div>
      </moss-mini-button>
    `;
  }

  // Render structure - template methods for customization
  render() {
    return html`
      <div
        class="column tool flex-1 ${this.showDetails ? 'tool-expanded' : ''}"
        style="position: relative; ${this.deprecateState() === 'archived' ? 'opacity: 0.6' : ''}"
        @click=${(e) => {
          e.stopPropagation();
          this.showDetails = !this.showDetails;
        }}
        @keypress=${(e) => {
          e.stopPropagation();
        }}
      >
        ${this.deprecateState() === 'archived'
          ? html`<span class="tool-deprecated" style="position: absolute; top: 2px; right: 2px;"
              >${msg('Retired')}</span
            > `
          : html``}

        <div
          class="column ${this.getInnerContainerClass()}"
          style="${this.getInnerContainerStyle()}"
        >
          ${this.renderTitleBar()} ${this.renderStartError()} ${this.renderDetailsContainer()}
        </div>
      </div>
    `;
  }

  /**
   * Override to customize inner container class
   */
  protected getInnerContainerClass(): string {
    return 'flex-1';
  }

  /**
   * Override to customize inner container style
   */
  protected getInnerContainerStyle(): string {
    return '';
  }

  /**
   * Render the title bar. Override renderTitleBarContent() to customize content.
   */
  protected renderTitleBar() {
    return html`
      <div
        class="row title-bar flex-1 items-center"
        tabindex="0"
        @click=${(e) => {
          e.stopPropagation();
          this.showDetails = !this.showDetails;
        }}
        @keypress=${(e: KeyboardEvent) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.stopPropagation();
            this.showDetails = !this.showDetails;
          }
        }}
      >
        ${this.renderTitleBarContent()}
      </div>
    `;
  }

  /**
   * Override to customize title bar content
   */
  protected abstract renderTitleBarContent(): ReturnType<typeof html>;

  /**
   * Override to show why the Tool could not start. Stays visible while the
   * details are hidden.
   */
  protected renderStartError(): ReturnType<typeof html> | typeof nothing {
    return nothing;
  }

  /**
   * Render the details container. Common structure with installer, members, and actions.
   */
  protected renderDetailsContainer() {
    return html`
      <div class="column details-container" style="${this.showDetails ? '' : 'display: none;'}">
        ${this.renderInstallerRow()} ${this.renderJoinedMembers()} ${this.renderAbandonedMembers()}

        <div
          class="row"
          style="${this.showAdvanced
            ? 'display:none; '
            : ''} padding-top: 12px; border-top: 1px solid var(--moss-color-border-subtle); align-items: flex-end; justify-content:space-between; "
          @click=${(e: MouseEvent) => {
            e.stopPropagation();
          }}
        >
          ${this.renderDetailsActions()}
        </div>
        ${this.showAdvanced
          ? html`
              <div
                @click=${(e: MouseEvent) => {
                  e.stopPropagation();
                  // Allow clicking the header to toggle advanced section
                  const target = e.target as HTMLElement;
                  if (target.closest('.meta-settings')) {
                    this.showAdvanced = !this.showAdvanced;
                  }
                }}
              >
                ${this.renderAdvancedSection()}
              </div>
            `
          : html``}
      </div>
    `;
  }

  /**
   * Override to customize action buttons row (outside advanced section)
   * Should include advanced settings toggle and other action buttons
   */
  protected abstract renderDetailsActions(): ReturnType<typeof html>;

  /**
   * Render the advanced settings section with common header and applet hash.
   * Override renderAdvancedSectionContent() to customize the content below the header.
   */
  renderAdvancedSection() {
    return html`
      <div class="column meta-settings">
        <div style="color: var(--console-heading)">${devIcon(16)} ${msg('Advanced Settings')}</div>
        <div class="row items-center">
          <div class="row items-center">
            <span style="margin-left:8px; margin-bottom: 4px; margin-top: 4px;"
              >${msg('tool hash')}:</span
            >
            <div class="row">
              <copy-hash
                styles="color: var(--console-value)"
                .hash=${encodeHashToBase64(this.appletHash)}
              ></copy-hash>
            </div>
          </div>
        </div>
        ${this.renderAdvancedSectionContent()}
      </div>
    `;
  }

  /**
   * Override to customize advanced settings section content (below the header and applet hash)
   */
  protected abstract renderAdvancedSectionContent(): ReturnType<typeof html>;

  static styles = [
    mossStyles,
    toolSettingsStyles,
    css`
      .title-bar {
        background-clip: border-box;
        padding: 6px;
      }

      .title-bar:hover {
        background: var(--moss-color-surface-sunken);
      }

      .meta-settings {
        --console-heading: #89d6aa; /* color-check-ignore: the advanced panel is a dark console in both schemes */
        --console-value: #e7eec4; /* color-check-ignore: the advanced panel is a dark console in both schemes */
        color: #e8e8e8; /* color-check-ignore: the advanced panel is a dark console in both schemes */
        background-color: #151a11; /* color-check-ignore: the advanced panel is a dark console in both schemes */
        border-radius: 8px;
        padding: 10px;
        margin: 15px 0 10px 0;
        cursor: pointer;
      }
    `,
  ];
}
