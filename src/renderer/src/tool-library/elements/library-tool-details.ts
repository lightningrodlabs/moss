import { css, html, LitElement } from 'lit';
import { unsafeHTML } from 'lit/directives/unsafe-html.js';
import { customElement, property, state } from 'lit/decorators.js';
import { localized, msg, str } from '@lit/localize';
import { ToolAndCurationInfo, UnifiedToolEntry, VersionBranchInfo } from '../../types';
import { getPrimaryVersionBranch, markdownParseSafe } from '../../utils';
import { mossStyles } from '../../shared-styles';
import { DeveloperCollective } from '@theweave/moss-types';
import { libraryStyles } from '../libraryStyles';
import { getLocalizedTimeAgo } from '../../locales/localization.js';
import '@shoelace-style/shoelace/dist/components/tooltip/tooltip.js';
import '../../groups/elements/invite/select-group.js';

enum TabsState {
  Overview,
  Versions,
}

/**
 * @element library-tool-details
 */
@localized()
@customElement('library-tool-details')
export class LibraryToolDetails extends LitElement {
  timeAgo = getLocalizedTimeAgo();

  @property()
  tool: ToolAndCurationInfo | undefined; // Keep for backward compatibility

  @property()
  unifiedTool: UnifiedToolEntry | undefined;

  @property()
  devCollectives: Record<string, DeveloperCollective> = {};

  // TODO(test): unit test deferred — see plans/tool-info-popup.md "TDD plan" #1.
  //   When informational=true, no install controls should render; the rest of
  //   the body must still render. Re-enable when renderer-side Vitest infra lands.
  @property({ type: Boolean })
  informational: boolean = false;

  /** Whether the curation lists answered when this Tool's entry was built. */
  @property()
  libraryReachable: boolean = true;

  @state()
  tabsState: TabsState = TabsState.Overview;

  renderOverview() {
    const tool =
      this.unifiedTool ||
      (this.tool
        ? {
            description: this.tool.toolInfoAndVersions.description,
          }
        : null);
    const description = tool?.description || this.tool?.toolInfoAndVersions.description || '';
    // A Tool offered from local assets has no description to show: the install
    // records the hashes and the name, not the prose. Say why the panel is
    // empty rather than leaving it blank.
    if (!description.trim() && this.unifiedTool?.onlyOnThisComputer) {
      return html`
        <div class="tool-description details-unavailable" style="margin-top:25px;">
          ${this.libraryReachable
            ? msg('Details unavailable because this Tool is not in any curation list.')
            : msg('Details unavailable because the curation lists could not be loaded.')}
        </div>
      `;
    }
    return html`
      <div class="tool-description" style="margin-top:25px;">
        ${unsafeHTML(markdownParseSafe(description))}
      </div>
    `;
  }

  renderVersion(
    version,
    showInstallButton = false,
    versionBranch?: string,
    isFirstInList = false,
    hasMultipleBranches = false,
  ) {
    return html`<div class="column">
      <div class="tool-description">
        <h2>v${version.version} ${isFirstInList ? msg('(latest)') : ''}</h2>
        <p>
          ${msg('Released:')}
          <sl-tooltip .content="${`${new Date(version.releasedAt)}`}">
            <span>${this.timeAgo.format(version.releasedAt)}</span></sl-tooltip
          >
        </p>
        <p>${msg('Change Log:')}</p>
        <div class="changelog">${unsafeHTML(markdownParseSafe(version.changelog ?? ''))}</div>
      </div>
      ${!this.informational && showInstallButton && hasMultipleBranches
        ? html`
            <select-group
              .buttonWidth=${'auto'}
              .buttonText=${msg(str`Install v${version.version} to a group space`)}
              @group-selected=${async (e: CustomEvent) => {
                this.dispatchEvent(
                  new CustomEvent('install-tool-to-group', {
                    detail: {
                      unifiedTool: this.unifiedTool,
                      versionBranch: versionBranch,
                      groupDnaHash: e.detail,
                    },
                    composed: true,
                  }),
                );
              }}
            ></select-group>
          `
        : ''}
    </div>`;
  }

  renderVersionBranch(
    branchInfo: VersionBranchInfo,
    isPrimaryBranch = false,
    hasMultipleBranches = false,
    isFirstBranch = false,
  ) {
    return html`
      ${!isFirstBranch ? html`<div class="version-branch-divider"></div>` : ''}
      ${branchInfo.allVersions.map((version, index) =>
        this.renderVersion(
          version,
          index === 0 && hasMultipleBranches, // Show install button after first version if there are multiple branches
          branchInfo.versionBranch,
          index === 0 && isPrimaryBranch, // isFirstInList - only mark as latest if it's the primary branch and first version
          hasMultipleBranches,
        ),
      )}
    `;
  }

  renderVersions() {
    if (this.unifiedTool) {
      // Show version branches grouped by major version
      // Sort by comparing versionBranch strings properly:
      // - Extract numeric parts and compare
      // - Handle formats like "1.x.x", "0.1.x", "0.0.1"
      const branches = Array.from(this.unifiedTool.versionBranches.values()).sort((a, b) => {
        // Parse versionBranch strings to compare properly
        const parseVersionBranch = (vb: string): number[] => {
          // Handle formats: "1.x.x", "0.1.x", "0.0.1"
          const parts = vb.split('.');
          const nums: number[] = [];
          for (const part of parts) {
            if (part === 'x') break; // Stop at first 'x'
            const num = parseInt(part, 10);
            if (!isNaN(num)) {
              nums.push(num);
            } else {
              break;
            }
          }
          return nums;
        };

        const partsA = parseVersionBranch(a.versionBranch);
        const partsB = parseVersionBranch(b.versionBranch);

        // Compare parts from left to right
        const maxLen = Math.max(partsA.length, partsB.length);
        for (let i = 0; i < maxLen; i++) {
          const valA = partsA[i] ?? 0;
          const valB = partsB[i] ?? 0;
          if (valB !== valA) {
            return valB - valA; // Descending
          }
        }

        // If all parts are equal, compare strings
        return b.versionBranch.localeCompare(a.versionBranch);
      });

      const primaryBranch = getPrimaryVersionBranch(this.unifiedTool);
      const hasMultipleBranches = branches.length > 1;

      return html`
        <div class="version-list">
          ${branches.map((branch, branchIndex) =>
            this.renderVersionBranch(
              branch,
              branch === primaryBranch,
              hasMultipleBranches,
              branchIndex === 0,
            ),
          )}
        </div>
      `;
    } else if (this.tool) {
      // Fallback to old behavior - no branches, so no install buttons in list
      const versions = this.tool.toolInfoAndVersions.versions;
      return html`
        <div class="version-list">
          ${versions.map((version, index) =>
            this.renderVersion(version, false, undefined, index === 0, false),
          )}
        </div>
      `;
    }
    return html``;
  }

  renderContent() {
    switch (this.tabsState) {
      case TabsState.Overview:
        return this.renderOverview();
      case TabsState.Versions:
        return this.renderVersions();
    }
  }

  render() {
    const tool = this.unifiedTool || this.tool;
    if (!tool) {
      return 'NOTHING';
    }

    const primaryBranch = this.unifiedTool ? getPrimaryVersionBranch(this.unifiedTool) : null;
    const displayTool = this.unifiedTool || {
      icon: this.tool!.toolInfoAndVersions.icon,
      title: this.tool!.toolInfoAndVersions.title,
      subtitle: this.tool!.toolInfoAndVersions.subtitle,
      tags: this.tool!.toolInfoAndVersions.tags,
      latestVersion: this.tool!.latestVersion,
    };

    // Calculate if there are multiple version branches (major versions) for "older versions available" message
    let hasMultipleBranches = false;
    if (this.unifiedTool) {
      hasMultipleBranches = this.unifiedTool.versionBranches.size > 1;
    } else if (this.tool) {
      // For old format, check if there are multiple versions (can't determine branches)
      hasMultipleBranches = false; // Old format doesn't have branch info, so don't show the message
    }

    return html`
      <div class="column" style="margin-top: 10px;">
        <div class="row" style="justify-content: space-between; align-items: center;">
          <div class="row">
            <img
              src=${displayTool.icon}
              alt="${displayTool.title} tool icon"
              style="height: 64px; width: 64px; border-radius: 16px; margin-right: 15px;"
            />
            <div class="column">
              ${displayTool.subtitle}
              ${displayTool.tags.length > 0
                ? html`
                    <div class="row tool-tag-list" style="margin-top:6px">
                      ${displayTool.tags.map((tag) => html`<div class="tool-tag">${tag}</div>`)}
                    </div>
                  `
                : ''}
            </div>
          </div>
          <div class="column" style="align-items: flex-end;">
            ${this.informational
              ? ''
              : primaryBranch
                ? html`
                    <select-group
                      .buttonWidth=${'auto'}
                      .buttonText=${msg(
                        str`Install v${primaryBranch.latestVersion.version} to a group space`,
                      )}
                      @group-selected=${async (e: CustomEvent) => {
                        this.dispatchEvent(
                          new CustomEvent('install-tool-to-group', {
                            detail: {
                              unifiedTool: this.unifiedTool,
                              versionBranch: primaryBranch.versionBranch,
                              groupDnaHash: e.detail,
                            },
                            composed: true,
                          }),
                        );
                      }}
                    ></select-group>
                  `
                : this.tool
                  ? html`
                      <select-group
                        .buttonWidth=${'auto'}
                        .buttonText=${(() => {
                          if (
                            this.tool?.toolInfoAndVersions.versions &&
                            this.tool.toolInfoAndVersions.versions.length > 0
                          ) {
                            const version = this.tool.toolInfoAndVersions.versions[0].version;
                            return msg(str`Install v${version} to a group space`);
                          }
                          return undefined;
                        })()}
                        @group-selected=${async (e: CustomEvent) => {
                          this.dispatchEvent(
                            new CustomEvent('install-tool-to-group', {
                              detail: { tool: this.tool, groupDnaHash: e.detail },
                              composed: true,
                            }),
                          );
                        }}
                      ></select-group>
                    `
                  : ''}
            ${!this.informational && hasMultipleBranches
              ? html`
                  <div
                    style="font-size: 12px; color: color-mix(in srgb, var(--moss-color-text) 40%, transparent); margin-top: -15px; text-align: right;"
                  >
                    ${msg('older versions available')}
                  </div>
                `
              : ''}
          </div>
        </div>
        <div class="row items-center tab-bar flex-1" style="margin-top:30px">
          <button
            class="tab ${this.tabsState === TabsState.Overview ? 'tab-selected' : ''}"
            @click=${() => {
              this.tabsState = TabsState.Overview;
            }}
          >
            ${msg('Overview')}
          </button>
          <button
            class="tab ${this.tabsState === TabsState.Versions ? 'tab-selected' : ''}"
            @click=${() => {
              this.tabsState = TabsState.Versions;
            }}
          >
            ${msg('Versions')}
          </button>
        </div>
        <div class="column">${this.renderContent()}</div>
      </div>
    `;
  }
  static styles = [
    mossStyles,
    libraryStyles,
    css`
      .changelog p,
      .changelog ul,
      .changelog ol {
        margin: 4px 0;
      }
      .changelog ul,
      .changelog ol {
        padding-left: 20px;
      }
      .details-unavailable {
        font-style: italic;
        opacity: 0.6;
      }
      .version-list {
        margin-top: 25px;
      }
      /* A version's number is the section heading here, so headings authored
         inside a changelog have to sit below it in the hierarchy. */
      .changelog h1,
      .changelog h2,
      .changelog h3,
      .changelog h4,
      .changelog h5,
      .changelog h6 {
        font-size: 16px;
        margin: 14px 0;
      }
      .version-branch-divider {
        height: 1px;
        background-color: color-mix(in srgb, var(--moss-color-text) 10%, transparent);
        margin: 20px 0;
      }
    `,
  ];
}
