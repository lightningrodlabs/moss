import { html, LitElement, css } from 'lit';
import { customElement, query, state } from 'lit/decorators.js';
import { localized, msg } from '@lit/localize';
import { getPrimaryVersionBranch } from '../utils.js';
import {
  DeveloperCollective,
  ToolCompatibilityId,
  ToolCurationConfig,
  ToolCurationList,
  ToolCurator,
} from '@theweave/moss-types';
import { UnifiedToolEntry } from '../types.js';
import {
  DEFAULT_PRODUCTION_TOOL_CURATION_CONFIGS,
  fetchUnifiedTools,
} from './fetch-unified-tools.js';

import '@shoelace-style/shoelace/dist/components/card/card.js';
import '@shoelace-style/shoelace/dist/components/icon/icon.js';
import '@shoelace-style/shoelace/dist/components/button/button.js';
import '@shoelace-style/shoelace/dist/components/switch/switch.js';

import { mossStyles } from '../shared-styles.js';
import '../groups/elements/invite/select-group.js';
import { mdiEmailOutline, mdiWeb } from '@mdi/js';
import { wrapPathInSvg } from '@holochain-open-dev/elements';
import './elements/curation-list-manager.js';
import './elements/installable-tools.js';
import { mossStoreContext } from '../context.js';
import { consume } from '@lit/context';
import { MossStore } from '../moss-store.js';
import { groupStoreContext } from '../groups/context.js';
import { GroupStore } from '../groups/group-store.js';
import { SelectGroup } from '../groups/elements/invite/select-group.js';
import { DnaHashB64, decodeHashFromBase64 } from '@holochain/client';
import { InstallToolDialog } from './elements/install-tool-dialog.js';
import './elements/install-tool-dialog.js';
import { ToolAndCurationInfo, ToolListUrl } from '../types';
import {
  appStoreIcon,
  closeIcon,
  devIcon,
  experimentalToolIcon,
  stableToolIcon,
} from '../ui/icons.js';
import '../ui/moss-dialog.js';
import '../theme/elements/library-themes.js';
import { MossDialog } from '../ui/moss-dialog';
import { NamedUrl, UrlListManager } from './elements/curation-list-manager';

enum ToolLibraryView {
  Main,
  Themes,
  //ToolDetail,
}

enum ToolDetailView {
  Description,
  //VersionHistory,
  //PublisherInfo,
}

/**
 * Marks the synthetic tag for Tools already on this computer. It is not a
 * developer-supplied tag, so it carries a name no tool list would use.
 */
const ON_THIS_COMPUTER_TAG = '__on_this_computer__';

@localized()
@customElement('tool-library')
export class ToolLibrary extends LitElement {
  @consume({ context: mossStoreContext, subscribe: true })
  mossStore!: MossStore;

  @consume({ context: groupStoreContext, subscribe: true })
  groupStore: GroupStore | undefined; // will only be defined if the Tools library is being accessed from within a group

  @state()
  view: ToolLibraryView = ToolLibraryView.Main;

  @state()
  detailView: ToolDetailView = ToolDetailView.Description;

  @query('#install-tool-dialog')
  _installToolDialog!: InstallToolDialog;

  @query('#select-group')
  _selectGroup!: SelectGroup;

  @query('#curation-dialog')
  _curationListDialog!: MossDialog;

  @query('#curation-manager')
  _curationManagerDialog!: UrlListManager;

  @state()
  _selectedTool: ToolAndCurationInfo | undefined;

  @state()
  _selectedGroupDnaHash: DnaHashB64 | undefined;

  @state()
  allDeveloperCollectives: Record<ToolListUrl, DeveloperCollective> = {};

  @state()
  availableTools: Record<ToolCompatibilityId, ToolAndCurationInfo> = {};

  @state()
  curationLists: { curator: ToolCurator; list: ToolCurationList }[] = [];

  @state()
  _toolCurationConfigs: ToolCurationConfig[] = [];

  @state()
  unifiedTools: Map<string, UnifiedToolEntry> = new Map();

  @state()
  classification = 'all';

  @state()
  libraryReachable = true;

  @state()
  sortMode: 'releaseDesc' | 'releaseAsc' | 'alphaAsc' | 'alphaDesc' = 'releaseDesc';

  // Empty string means "all tags" (no tag filtering).
  @state()
  selectedTag = '';

  /** */
  async firstUpdated() {
    /** Set initial config */
    // why: an explicit --tool-curation-url CLI override (used by the E2E test
    // harness) takes precedence over both dev config and persisted user config,
    // so a test can deterministically point at a local fixture.
    const cliOverride = await window.electronAPI.getToolCurationOverride();
    // In applet dev mode, we use a fake list generated from the weave.dev.config
    if (cliOverride) {
      this._toolCurationConfigs = [{ url: cliOverride, useLists: ['default'] }];
    } else if (!!this.mossStore.appletDevConfig) {
      this._toolCurationConfigs = this.mossStore.appletDevConfig.toolCurations;
    } else {
      // Get list of lists from localStorage
      const json: string | null = window.localStorage.getItem('mossCurationConfig');
      if (json) {
        try {
          const urls = JSON.parse(json) as string[];
          this._toolCurationConfigs = urls.map((url) => ({ url, useLists: ['default'] })); // TODO: handle multiple useLists
        } catch {
          this._toolCurationConfigs = DEFAULT_PRODUCTION_TOOL_CURATION_CONFIGS;
        }
      } else {
        // If none, use default
        this._toolCurationConfigs = DEFAULT_PRODUCTION_TOOL_CURATION_CONFIGS;
      }
    }
    /** Initialize curation list manager */
    await this._curationManagerDialog.initializeList(this._toolCurationConfigs.map((i) => i.url));
    /** Load tools from config */
    await this.fetchToolLists();
  }

  /** */
  async fetchToolLists() {
    const result = await fetchUnifiedTools(
      this._toolCurationConfigs,
      this.mossStore.devModeToolLibrary,
    );
    this.unifiedTools = result.unifiedTools;
    this.libraryReachable = result.libraryReachable;
    this.allDeveloperCollectives = result.developerCollectives;
    this.availableTools = result.availableTools;
    this.curationLists = result.curationLists;
  }

  resetView() {
    this.view = ToolLibraryView.Main;
  }

  renderMainView() {
    const unifiedToolsArray = Array.from(this.unifiedTools.values());
    const classificationFiltered =
      this.classification === 'all'
        ? unifiedToolsArray
        : this.classification === 'stable'
          ? unifiedToolsArray.filter((entry) => {
              const primary = getPrimaryVersionBranch(entry);
              return primary && primary.curationInfos[0]?.info.visiblity !== 'low';
            })
          : unifiedToolsArray.filter((entry) => {
              const primary = getPrimaryVersionBranch(entry);
              return primary && primary.curationInfos[0]?.info.visiblity === 'low';
            });
    // Offer every tag present across the (classification-filtered) tools, so the
    // tag options track the current classification view.
    const availableTags = Array.from(
      new Set(classificationFiltered.flatMap((entry) => entry.tags)),
    ).sort((a, b) => a.localeCompare(b));
    // Offered as one more tag rather than its own control, so it appears only
    // when there is something to select and disappears when there is not.
    if (
      classificationFiltered.some(
        (entry) => getPrimaryVersionBranch(entry)?.installedOnThisComputer,
      )
    ) {
      availableTags.push(ON_THIS_COMPUTER_TAG);
    }
    // If the selected tag is no longer offered (e.g. classification changed),
    // fall back to showing all tools rather than an empty list.
    const activeTag =
      this.selectedTag && availableTags.includes(this.selectedTag) ? this.selectedTag : '';
    const filteredUnifiedTools = !activeTag
      ? classificationFiltered
      : activeTag === ON_THIS_COMPUTER_TAG
        ? classificationFiltered.filter(
            (entry) => getPrimaryVersionBranch(entry)?.installedOnThisComputer,
          )
        : classificationFiltered.filter((entry) => entry.tags.includes(activeTag));
    return html`
      <div class="column" style="display: flex; margin: 16px; flex: 1;">
        <div class="row items-center library-controls">
          <label class="row items-center sort-control">
            <span style="margin-right: 6px; opacity: 0.6;">${msg('Sort by')}</span>
            <select
              class="sort-select"
              @change=${(e: Event) => {
                this.sortMode = (e.target as HTMLSelectElement).value as typeof this.sortMode;
              }}
            >
              <option value="releaseDesc" ?selected=${this.sortMode === 'releaseDesc'}>
                ${msg('Newest first')}
              </option>
              <option value="releaseAsc" ?selected=${this.sortMode === 'releaseAsc'}>
                ${msg('Oldest first')}
              </option>
              <option value="alphaAsc" ?selected=${this.sortMode === 'alphaAsc'}>
                ${msg('Name (A–Z)')}
              </option>
              <option value="alphaDesc" ?selected=${this.sortMode === 'alphaDesc'}>
                ${msg('Name (Z–A)')}
              </option>
            </select>
          </label>
          ${availableTags.length > 0
            ? html`
                <label class="row items-center sort-control">
                  <span style="margin-right: 6px; opacity: 0.6;">${msg('Tag')}</span>
                  <select
                    class="sort-select"
                    @change=${(e: Event) => {
                      this.selectedTag = (e.target as HTMLSelectElement).value;
                    }}
                  >
                    <option value="" ?selected=${activeTag === ''}>${msg('All tags')}</option>
                    ${availableTags.map(
                      (tag) =>
                        html`<option value=${tag} ?selected=${activeTag === tag}>
                          ${tag === ON_THIS_COMPUTER_TAG ? msg('on this computer') : tag}
                        </option>`,
                    )}
                  </select>
                </label>
              `
            : ''}
          <div class="tool-classification-selector">
            <button
              class="classification-button classification-button-all ${this.classification === 'all'
                ? 'classification-active'
                : ''}"
              @click=${async () => (this.classification = 'all')}
            >
              ${appStoreIcon(16)} <span class="all-tools-label">${msg('all tools')}</span>
            </button>
            <sl-tooltip .content=${msg('Tested and loved tools.')}>
              <button
                class="classification-button classification-button-stable ${this.classification ===
                'stable'
                  ? 'classification-active'
                  : ''}"
                @click=${async () => (this.classification = 'stable')}
              >
                ${stableToolIcon(16)} ${msg('stable')}
              </button></sl-tooltip
            >
            <sl-tooltip .content=${msg('Fun, but may glitch!')}>
              <button
                class="classification-button classification-button-experimental ${this
                  .classification === 'experimental'
                  ? 'classification-active'
                  : ''}"
                @click=${async () => (this.classification = 'experimental')}
              >
                ${experimentalToolIcon(16)} ${msg('experimental')}
              </button></sl-tooltip
            >
          </div>
        </div>
        <installable-tools
          style="display: flex; flex: 1; min-width: 0;"
          .devCollectives=${this.allDeveloperCollectives}
          .unifiedTools=${filteredUnifiedTools}
          .libraryReachable=${this.libraryReachable}
          .sortMode=${this.sortMode}
          @install-tool-to-group=${(e) => {
            // Handle both old format (tool) and new format (unifiedTool + versionBranch)
            if (e.detail.unifiedTool) {
              const versionBranch = e.detail.versionBranch;
              const branchInfo = e.detail.unifiedTool.versionBranches.get(versionBranch);
              if (branchInfo) {
                // Convert to ToolAndCurationInfo for the install dialog (backward compatibility)
                const toolForDialog: ToolAndCurationInfo = {
                  toolCompatibilityId: branchInfo.toolCompatibilityId,
                  toolInfoAndVersions: branchInfo.toolInfoAndVersions,
                  latestVersion: branchInfo.latestVersion,
                  curationInfos: branchInfo.curationInfos,
                  toolListUrl: e.detail.unifiedTool.toolListUrl,
                  developerCollectiveId: e.detail.unifiedTool.developerCollectiveId,
                };
                this._selectedTool = toolForDialog;
                this._selectedGroupDnaHash = e.detail.groupDnaHash;
                setTimeout(async () => this._installToolDialog.open(this._selectedTool!), 50);
              }
            } else if (e.detail.tool) {
              // Old format for backward compatibility
              this._selectedTool = e.detail.tool;
              this._selectedGroupDnaHash = e.detail.groupDnaHash;
              setTimeout(async () => this._installToolDialog.open(this._selectedTool!), 50);
            }
          }}
          @applet-installed=${(_e) => {
            console.log('@group-home: GOT APPLET INSTALLED EVENT.');
            this.view = ToolLibraryView.Main;
            this.detailView = ToolDetailView.Description;
            // re-dispatch event since for some reason it doesn't bubble further
            // this.dispatchEvent(
            //   new CustomEvent("applet-installed", {
            //     detail: e.detail,
            //     composed: true,
            //     bubbles: true,
            //   })
            // );
          }}
        ></installable-tools>
      </div>
    `;
  }

  renderToolDetail() {
    if (!this._selectedTool) return html`No Tool selected.`;
    return html`
      <div class="column" style="flex: 1;">
        <div class="row detail-header">
          <div class="row" style="align-items: center; flex: 1;">
            <img
              src=${this._selectedTool.toolInfoAndVersions.icon}
              alt="${this._selectedTool.toolInfoAndVersions.title} tool icon"
              style="height: 130px; width: 130px; border-radius: 10px; margin-right: 15px;"
            />
            <div class="column" style="margin-left: 30px;">
              <div class="row" style="align-items: flex-end;">
                <div style="font-size: 30px; font-weight: bold;">
                  ${this._selectedTool.toolInfoAndVersions.title}
                </div>
                <div style="font-size: 25px; margin-left: 10px;">
                  ${this._selectedTool.latestVersion.version}
                </div>
              </div>
              <div style="font-size: 24px;">${this._selectedTool.toolInfoAndVersions.subtitle}</div>
            </div>
            <span style="display: flex; flex: 1;"></span>
            <button
              class="moss-button"
              style="background: var(--moss-color-surface); color: var(--moss-color-text);"
              @click=${async () => this._selectGroup.show()}
              </button>>
              ${msg('+ Add to Group')}
            </button>
          </div>
        </div>
        <div class="body">${this.renderDetailBody()}</div>
      </div>
    `;
  }

  /** */
  renderCurationLists() {
    return html`
      <moss-dialog id="curation-dialog" width="870px" headerAlign="center">
        <span slot="header">${msg('Tool Curation Lists')}</span>
        <div slot="content">
          <curation-list-manager
            id="curation-manager"
            @urls-changed=${async (e) => {
              const urls = e.detail.map((url: NamedUrl) => url.url);
              this._toolCurationConfigs = urls.map((url: string) => {
                return { url, useLists: ['default'] };
              });
              await this.fetchToolLists();
              window.localStorage.setItem('mossCurationConfig', JSON.stringify(urls));
            }}
          ></curation-list-manager>
        </div>
      </moss-dialog>
    `;
  }

  /** */
  renderPublisher(publisher: DeveloperCollective | undefined) {
    if (!publisher) return html``;

    return html`
      <div class="column">
        <div class="row" style="align-items: center; font-size: 1.1rem;">
          <img
            alt=${publisher.name}
            .src=${publisher.icon}
            style="width: 40px; height: 40px; border-radius: 50%;"
          />
          <div style="margin-left: 10px; font-size: 1.2rem;">${publisher.name}</div>
        </div>
        <div style="margin-top: 20px; opacity: 0.8;">${publisher.description}</div>
        <div class="row" style="align-items: center; margin-top: 20px;">
          <sl-icon
            style="font-size: 1.3rem; margin-right: 2px;"
            .src=${wrapPathInSvg(mdiWeb)}
          ></sl-icon>
          <span style="margin-right: 10px;">${msg('Website')}:</span>
          ${publisher.contact.website && publisher.contact.website !== ''
            ? html`<span
                ><a href="${publisher.contact.website}">${publisher.contact.website}</a></span
              >`
            : html`<span>N/A</span>`}
        </div>
        <div class="row" style="align-items: center; margin-top: 8px;">
          <sl-icon
            style="font-size: 1.3rem; margin-right: 2px;"
            .src=${wrapPathInSvg(mdiEmailOutline)}
          ></sl-icon>
          <span style="margin-right: 10px;">${msg('Contact')}:</span>
          ${publisher.contact.email && publisher.contact.email !== ''
            ? html` <span>${publisher.contact.email}</span> `
            : html`<span>N/A</span>`}
        </div>
      </div>
    `;
  }

  renderDetailBody() {
    if (!this._selectedTool) return html`No Tool selected.`;
    switch (this.detailView) {
      case ToolDetailView.Description:
        return html`
          <div class="column">
            <div style="font-size: 20px; margin-bottom: 20px;">
              ${this._selectedTool.toolInfoAndVersions.description}
            </div>
            <h3>${msg('Published by:')}</h3>
            ${this.renderPublisher(this.allDeveloperCollectives[this._selectedTool.toolListUrl])}
          </div>
        `;
      default:
        return html`Nothing here.`;
    }
  }

  /** */
  renderContent() {
    switch (this.view) {
      case ToolLibraryView.Main:
        return this.renderMainView();
      case ToolLibraryView.Themes:
        return html`<moss-library-themes></moss-library-themes>`;
      //case ToolLibraryView.ToolDetail:
      //  return this.renderToolDetail();
    }
  }

  /** */
  render() {
    return html`
      ${this.renderCurationLists()}
      <group-context
        .groupDnaHash=${this._selectedGroupDnaHash
          ? decodeHashFromBase64(this._selectedGroupDnaHash)
          : undefined}
      >
        <install-tool-dialog
          id="install-tool-dialog"
          @install-tool-dialog-closed=${() => {
            this._selectedGroupDnaHash = undefined;
            this._selectedTool = undefined;
          }}
          @applet-installed=${() => {
            this._selectedGroupDnaHash = undefined;
            this._selectedTool = undefined;
            this.view = ToolLibraryView.Main;
            this.detailView = ToolDetailView.Description;
          }}
        ></install-tool-dialog>
      </group-context>
      <div class="column container" style="flex: 1;">
        <div class="header column center-content">
          <button
            class="moss-dialog-close-button close-library"
            aria-label=${msg('Close')}
            @click=${() =>
              this.dispatchEvent(
                new CustomEvent('close-library', { bubbles: true, composed: true }),
              )}
          >
            ${closeIcon(24)}
          </button>
          <div class="row" style="align-items: center; font-size: 34px;">
            <span style="flex: 1; margin-left: 10px; font-weight: bold;"> ${msg('Library')} </span>
          </div>
          <div class="row mode-switch" style="margin-top: 6px;">
            <button
              type="button"
              class="mode ${this.view === ToolLibraryView.Main ? 'selected' : ''}"
              aria-pressed=${this.view === ToolLibraryView.Main ? 'true' : 'false'}
              @click=${() => (this.view = ToolLibraryView.Main)}
            >
              ${msg('Tools')}
            </button>
            <button
              type="button"
              class="mode ${this.view === ToolLibraryView.Themes ? 'selected' : ''}"
              aria-pressed=${this.view === ToolLibraryView.Themes ? 'true' : 'false'}
              @click=${() => (this.view = ToolLibraryView.Themes)}
            >
              ${msg('Themes')}
            </button>
          </div>
          <sl-tooltip .content=${msg('Sources')}>
            <button
              class="moss-button-secondary sources-button"
              style="padding: 8px 10px;"
              aria-label=${msg('Sources')}
              @click=${() => {
                this._curationListDialog.show();
              }}
            >
              <div class="row items-center">
                ${devIcon(14)}
                <span class="sources-label">${msg('Sources')}</span>
              </div>
            </button>
          </sl-tooltip>
        </div>
        <div class="column flex-scrollable-parent" style="position:relative">
          <div class="flex-scrollable-container">
            <div class="column flex-scrollable-y">${this.renderContent()}</div>
          </div>
        </div>
      </div>
    `;
  }

  static styles = [
    css`
      :host {
        display: flex;
        flex: 1;
        /* background-color: var(--moss-color-text); */
        overflow: auto;
        padding: 8px;
        border-radius: 8px;
      }

      /* Sources sits in the header's top left corner, across from the close
         button, clear of the centered title and view switch. */
      .moss-button-secondary.sources-button {
        position: absolute;
        top: 0;
        left: 0;
      }
      .sources-label {
        margin-left: 5px;
        font-size: 12px;
      }
      /* In a narrow window the icon alone leaves room for the title. */
      @media (max-width: 480px) {
        .sources-label {
          display: none;
        }
      }

      /* The sort, tag and classification controls wrap onto more lines in a
         narrow window, instead of running off both sides. */
      .library-controls {
        gap: 12px;
        justify-content: center;
        flex-wrap: wrap;
      }

      /* Closes the Library and returns to My Moss. The host's 8px padding
         places it 8px from the corner. */
      .moss-dialog-close-button.close-library {
        position: absolute;
        top: 0;
        right: 0;
      }

      .container {
        /* background: var(--sl-color-tertiary-0); */
        border-radius: 8px;
        overflow: hidden;
      }

      .header {
        position: relative;
        height: 110px;
        /* background: var(--sl-color-tertiary-950); */
      }

      .detail-header {
        align-items: center;
        padding: 30px;
        height: 200px;
        color: var(--moss-color-text);
        background: color-mix(in srgb, var(--moss-color-surface) 25%, transparent);
        border-radius: 10px;
      }

      .body {
        flex: 1;
        /* background: linear-gradient(var(--sl-color-tertiary-300), #9fa9c1); */
        padding: 30px;
      }

      .back-btn {
        --sl-color-neutral-600: var(--moss-color-surface);
        --sl-color-primary-600: var(--moss-color-text-muted);
        --sl-color-primary-700: var(--moss-color-text);
      }

      .back-btn:hover {
        color: var(--moss-color-text);
      }

      .install-btn {
        all: unset;
        cursor: pointer;
        font-size: 1.5rem;
        background: var(--moss-color-surface-hover);
        height: 50px;
        border-radius: 30px;
        padding: 0 30px;
        color: var(--moss-color-text);
      }

      .install-btn:hover {
        background: var(--moss-color-control-hover);
      }

      .install-btn:focus {
        background: var(--moss-color-control-hover);
        outline: 2px solid var(--moss-color-border-strong);
      }

      .btn {
        all: unset;
        margin: 12px;
        font-size: 25px;
        height: 100px;
        min-width: 300px;
        background: var(--sl-color-primary-800);
        border-radius: 10px;
        cursor: pointer;
        box-shadow: 0 2px 5px var(--sl-color-primary-900);
      }

      .btn:hover {
        background: var(--sl-color-primary-700);
      }

      .btn:active {
        background: var(--sl-color-primary-600);
      }

      .tool-classification-selector {
        border-radius: 8px;
        background-color: color-mix(in srgb, var(--moss-color-text-muted) 10%, transparent);
        display: flex;
        flex-direction: row;

        justify-content: center;
        align-items: center;
        gap: 10px;
        flex-shrink: 0;
        /* Longer translations wrap instead of pushing past the window. */
        flex-wrap: wrap;
        max-width: 100%;
        padding: 3px 4px;
      }
      .all-tools-label {
        margin-left: 5px;
      }
      @media (max-width: 480px) {
        .tool-classification-selector {
          gap: 2px;
        }
        .tool-classification-selector .classification-button {
          padding: 8px 6px;
        }
        /* The labels alone say which list is shown, so the icons give way. */
        .tool-classification-selector .classification-button svg {
          display: none;
        }
        .tool-classification-selector .all-tools-label {
          margin-left: 0;
        }
      }
      .classification-button {
        height: 32px;
        border-radius: 8px;
        padding: 8px 10px;
        border: none;
        color: var(--moss-color-text-muted);
        background-color: transparent;
        display: flex;
        flex-direction: row;
        align-items: center;
        cursor: pointer;
      }
      .classification-button:hover {
        color: var(--moss-color-text);
      }
      .classification-active {
        background-color: var(--moss-color-surface);
        color: var(--moss-color-text);
      }
      .classification-disabled {
        color: var(--moss-color-text-subtle);
      }
      .classification-button-active.classification-button-experimental {
        color: var(--moss-color-accent);
      }

      .sort-control {
        font-size: 13px;
      }
      .sort-select {
        height: 32px;
        border-radius: 8px;
        border: 1px solid color-mix(in srgb, var(--moss-color-text-muted) 40%, transparent);
        background-color: var(--moss-color-surface);
        color: var(--moss-color-text);
        padding: 0 8px;
        cursor: pointer;
        font-family: inherit;
        font-size: 13px;
      }
    `,
    mossStyles,
  ];
}
