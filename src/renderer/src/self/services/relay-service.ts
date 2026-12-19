// The Relay page of the Services dialog: the broker that carries a call when
// two people cannot connect directly.
//   - Setup: each of this person's groups with its broker, or none. A
//     steward edits the group's record here.
//   - Tool access: the tools the person allowed to use a relay, with revoke.
// Opening the page and saving both pass each group's record to main.

import { css, html, LitElement } from 'lit';
import { customElement, property, query, state } from 'lit/decorators.js';
import { localized, msg, str } from '@lit/localize';
import { consume } from '@lit/context';
import { toPromise } from '@holochain-open-dev/stores';
import { notifyError } from '@holochain-open-dev/elements';
import { encodeHashToBase64, type ActionHash } from '@holochain/client';
import type { ServiceDescription } from '@theweave/api';
import type { RelayConfig } from '@theweave/turn-broker-client';

import { mossStoreContext } from '../../context.js';
import type { MossStore } from '../../moss-store.js';
import type { GroupStore } from '../../groups/group-store.js';
import { amIPrivileged, myStewardPermissionHash } from '../../groups/accountability-utils.js';
import { syncGroupClientRelay } from '../../groups/relay-sync.js';
import { isDevModeEnabled } from '../../electron-api.js';
import { mossStyles } from '../../shared-styles.js';
import { serviceStyles } from './service-styles.js';
import { registrySwitch, renderServicePage } from './service-page.js';
import '@shoelace-style/shoelace/dist/components/details/details.js';
import '../../ui/moss-dialog.js';
import type { MossDialog } from '../../ui/moss-dialog.js';
import './relay-steward-form.js';
import './service-access.js';

type GroupRow = {
  mossGroupId: string;
  name: string;
  groupStore: GroupStore;
  steward: boolean;
  permissionHash: ActionHash | undefined;
  config: RelayConfig | undefined;
};

/** The host part of a broker origin, for a short line. */
function brokerHost(origin: string): string {
  try {
    return new URL(origin).host;
  } catch {
    return origin;
  }
}

@localized()
@customElement('moss-relay-service')
export class MossRelayService extends LitElement {
  /** The registry's description of the service, with its switch. */
  @property({ attribute: false }) description: ServiceDescription | undefined;

  @consume({ context: mossStoreContext })
  mossStore!: MossStore;

  @query('#about-dialog')
  private _aboutDialog!: MossDialog;

  @state() private rows: GroupRow[] = [];
  @state() private hosts = new Map<string, string>();
  @state() private editing: string | undefined;
  @state() private busy = false;
  @state() private allowLocalHttp = false;
  @state() private error: string | undefined;

  connectedCallback(): void {
    super.connectedCallback();
    void this.refresh();
  }

  private async loadRow(groupStore: GroupStore): Promise<GroupRow> {
    const mossGroupId = encodeHashToBase64(groupStore.groupDnaHash);
    const [profile, accountabilities, config] = await Promise.all([
      toPromise(groupStore.groupProfile).catch(() => undefined),
      toPromise(groupStore.myAccountabilities).catch(() => []),
      syncGroupClientRelay(mossGroupId, groupStore.groupClient, false),
    ]);
    return {
      mossGroupId,
      name: profile?.name ?? mossGroupId.slice(0, 8),
      groupStore,
      steward: amIPrivileged(accountabilities),
      permissionHash: myStewardPermissionHash(accountabilities),
      config,
    };
  }

  private async refresh(): Promise<void> {
    try {
      this.allowLocalHttp = await isDevModeEnabled();
      const groupStores = Array.from((await toPromise(this.mossStore.groupStores)).values());
      const loaded = await Promise.allSettled(groupStores.map((gs) => this.loadRow(gs)));
      this.rows = loaded
        .flatMap((r) => (r.status === 'fulfilled' ? [r.value] : []))
        .sort((a, b) => a.name.localeCompare(b.name));
      await this.refreshHosts();
      this.error = undefined;
    } catch (e) {
      this.error = (e as Error).message;
    }
  }

  /** What main holds, so the page shows the broker Moss will actually contact. */
  private async refreshHosts(): Promise<void> {
    const list = await window.electronAPI.relayConfigList();
    this.hosts = new Map(list.map((r) => [r.mossGroupId, brokerHost(r.brokerOrigin)]));
  }

  private async save(row: GroupRow, config: RelayConfig | null): Promise<void> {
    this.busy = true;
    try {
      await row.groupStore.groupClient.setGroupRelay(row.permissionHash, config);
      row.config = await syncGroupClientRelay(row.mossGroupId, row.groupStore.groupClient);
      await this.refreshHosts();
      this.editing = undefined;
    } catch (e) {
      console.error('Failed to save the relay:', e);
      notifyError(msg('Failed to save the relay.'));
    } finally {
      this.busy = false;
    }
  }

  private renderRow(row: GroupRow) {
    const host = this.hosts.get(row.mossGroupId);
    const editing = this.editing === row.mossGroupId;
    return html`
      <div class="service-line">
        <span class="service-line-name">${row.name}</span>
        <span class="service-line-meta"
          >${host ? msg(str`TURN broker at ${host}`) : msg('No relay')}</span
        >
        ${row.steward && !editing
          ? html`<button class="moss-button" @click=${() => (this.editing = row.mossGroupId)}>
              ${msg('Edit')}
            </button>`
          : ''}
      </div>
      ${editing
        ? html`<moss-relay-steward-form
            .config=${row.config}
            dnaHash=${row.mossGroupId}
            ?allowLocalHttp=${this.allowLocalHttp}
            ?busy=${this.busy}
            @relay-save=${(e: CustomEvent<RelayConfig | null>) => void this.save(row, e.detail)}
            @relay-cancel=${() => (this.editing = undefined)}
          ></moss-relay-steward-form>`
        : ''}
    `;
  }

  private renderSetup() {
    if (this.error) return html`<div class="service-error">${this.error}</div>`;
    if (this.rows.length === 0) {
      return html`<p class="service-empty">${msg('No relay')}</p>`;
    }
    return html`<div class="column relay-groups">${this.rows.map((r) => this.renderRow(r))}</div>`;
  }

  render() {
    return html`${renderServicePage({
      title: msg('Relay'),
      about: { label: msg('About the relay'), open: () => this._aboutDialog.show() },
      switch: registrySwitch(this.description),
      note: msg(
        'When a direct connection fails, Tools that use WebRTC can connect through a relay. A steward sets up the relay for a group. Moss contacts it only for Tools that you allow.',
      ),
      setup: this.renderSetup(),
      access: html`<moss-service-access
        serviceId="relay"
        emptyText=${msg('No tool uses a relay yet.')}
        .scopeLabel=${(scope: string) =>
          this.rows.find((r) => r.mossGroupId === scope)?.name ?? scope.slice(0, 8)}
      ></moss-service-access>`,
    })}
    ${this.renderAboutDialog()}`;
  }

  private renderAboutDialog() {
    return html`
      <moss-dialog id="about-dialog" width="780px" headerAlign="left">
        <span slot="header">${msg('About the relay')}</span>
        <div slot="content" class="column service-about" style="gap: 16px;">
          <p>
            ${msg(
              'Tools that use WebRTC, for example for calls or screen sharing, connect people directly. When a network blocks a direct connection, a TURN server forwards the traffic instead.',
            )}
          </p>
          <p>
            ${msg(
              'A steward does not enter TURN server addresses or credentials here. The steward connects the group to a TURN broker: a small service that checks that a request comes from a member of the group, then gives out TURN credentials that expire after a short time. The broker can be run by the group itself, using its own Cloudflare account or TURN server, or by a paid provider.',
            )}
          </p>
          <p>
            ${msg(
              'The broker operator sees your IP address and when you ask for access. The TURN server sees who you connect to and how much you send, but not the content.',
            )}
          </p>
          <sl-details summary=${msg('Setup for stewards')}>
            <div class="service-details column" style="gap: 8px;">
              <div>
                <b>${msg('TURN broker URL:')}</b>
                ${msg('the address of the broker, not of a TURN server.')}
              </div>
              <div>
                <b>${msg('Group ID at the broker:')}</b>
                ${msg(
                  'leave it empty to use the ID of this group. Give that ID to the broker operator.',
                )}
              </div>
              <div>
                <b>${msg('Broker access token:')}</b>
                ${msg('the broker operator creates the group and gives you this token.')}
              </div>
              <div>
                <!-- TODO: link to the turn broker page of the Weave dev docs once it is written. -->
                ${msg(
                  html`To run your own broker, read the
                    <a
                      href="https://github.com/lightningrodlabs/moss/blob/main/services/turn-broker/README.md"
                      target="_blank"
                      rel="noopener noreferrer"
                      >turn-broker README</a
                    >.`,
                )}
              </div>
            </div>
          </sl-details>
        </div>
      </moss-dialog>
    `;
  }

  static styles = [
    mossStyles,
    serviceStyles,
    css`
      :host {
        display: flex;
      }

      .relay-groups {
        border: 1px solid color-mix(in srgb, var(--moss-color-text) 12%, transparent);
        border-radius: 6px;
      }
    `,
  ];
}
