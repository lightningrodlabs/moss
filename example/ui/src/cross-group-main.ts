import { LitElement, css, html } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { localized } from '@lit/localize';

import { sharedStyles } from '@holochain-open-dev/elements';
import { lazyLoad, StoreSubscriber } from '@holochain-open-dev/stores';
import { WeaveClient, type AppletClients, WeaveServices } from '@theweave/api';
import { getAppletsInfosAndGroupsProfiles, weaveClientContext } from '@theweave/elements';
import { consume } from '@lit/context';
import { encodeHashToBase64, EntryHash } from '@holochain/client';

@localized()
@customElement('cross-group-main')
export class CrossGroupMain extends LitElement {
  @property()
  applets!: ReadonlyMap<EntryHash, AppletClients>;

  @consume({ context: weaveClientContext, subscribe: true })
  weaveClient!: WeaveClient | WeaveServices;

  appletsInfo = new StoreSubscriber(
    this,
    () =>
      lazyLoad(async () =>
        getAppletsInfosAndGroupsProfiles(
          this.weaveClient as WeaveClient,
          Array.from(this.applets.keys()),
        ),
      ),
    () => [],
  );

  /** Instances that the user filtered out, as base64 applet hashes. */
  @state()
  hiddenApplets: string[] = [];

  async toggleShown(appletHash: EntryHash, shown: boolean) {
    const id = encodeHashToBase64(appletHash);
    this.hiddenApplets = shown
      ? this.hiddenApplets.filter((h) => h !== id)
      : [...this.hiddenApplets, id];
    const all = Array.from(this.applets.keys());
    const shownApplets = all.filter(
      (hash) => !this.hiddenApplets.includes(encodeHashToBase64(hash)),
    );
    // Tell Moss which instances this view shows; undefined means all of them.
    await (this.weaveClient as WeaveClient).setShownApplets?.(
      shownApplets.length === all.length ? undefined : shownApplets,
    );
  }

  renderFilter() {
    switch (this.appletsInfo.value.status) {
      case 'pending':
        return html`<div>Loading instances...</div>`;
      case 'error':
        return html`<div>Failed to load instances: ${this.appletsInfo.value.error}</div>`;
      case 'complete': {
        const { appletsInfos, groupsProfiles } = this.appletsInfo.value.value;
        return html`
          <h2>Shown instances</h2>
          ${Array.from(appletsInfos.entries()).map(([appletHash, info]) => {
            const groupNames = info.groupsHashes
              .map((groupHash) => groupsProfiles.get(groupHash)?.name ?? 'Unknown group')
              .join(', ');
            return html`
              <label style="display: block;">
                <input
                  type="checkbox"
                  .checked=${!this.hiddenApplets.includes(encodeHashToBase64(appletHash))}
                  @change=${(e: Event) =>
                    this.toggleShown(appletHash, (e.target as HTMLInputElement).checked)}
                />
                ${info.appletName} (${groupNames})
              </label>
            `;
          })}
        `;
      }
    }
  }

  render() {
    return html`Hello from cross-group-main
      <div>${this.renderFilter()}</div>
      <div>
        <h2>Media Access</h2>
        <button
          @click=${async () => {
            await navigator.mediaDevices.getUserMedia({
              audio: {
                noiseSuppression: true,
                echoCancellation: true,
              },
            });
          }}
        >
          Request Audio Access
        </button>
      </div> `;
  }

  static styles = [
    css`
      :host {
        display: flex;
        flex: 1;
      }
    `,
    sharedStyles,
  ];
}
