// <relay-test> — exercises the group relay (`weaveClient.relay`) from inside
// a tool: checks that a group has a relay and fetches its ICE servers. The
// credential is never rendered.

import { LitElement, css, html } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { sharedStyles } from '@holochain-open-dev/elements';

import type { WeaveClient } from '@theweave/api';
import { describeRelayError, describeRelayServers } from '../relay-display.js';

@customElement('relay-test')
export class RelayTest extends LitElement {
  @property()
  weaveClient!: WeaveClient;

  @state() private output: string = '';
  @state() private lastError: string | null = null;
  @state() private busy: boolean = false;

  private async run(action: () => Promise<string>) {
    this.lastError = null;
    this.busy = true;
    try {
      this.output = await action();
    } catch (e) {
      this.output = '';
      this.lastError = describeRelayError(e);
    } finally {
      this.busy = false;
    }
  }

  checkRelay() {
    return this.run(async () => `relay available: ${await this.weaveClient.relay!.available()}`);
  }

  getServers() {
    return this.run(async () =>
      describeRelayServers(await this.weaveClient.relay!.iceServers(), Date.now()),
    );
  }

  render() {
    if (!this.weaveClient?.relay) {
      return html`<div class="warn">
        <b>weaveClient.relay is undefined.</b> The host has no relay.
      </div>`;
    }
    return html`
      <div class="column">
        <div class="row">
          <button @click=${() => this.checkRelay()} ?disabled=${this.busy}>Check relay</button>
          <button @click=${() => this.getServers()} ?disabled=${this.busy}>
            Get relay servers
          </button>
        </div>
        ${this.output ? html`<pre class="status">${this.output}</pre>` : ''}
        ${this.lastError ? html`<div class="error">error: ${this.lastError}</div>` : ''}
      </div>
    `;
  }

  static styles = [
    sharedStyles,
    css`
      :host {
        display: block;
      }
      .column {
        display: flex;
        flex-direction: column;
        gap: 8px;
        max-width: 600px;
      }
      .row {
        display: flex;
        gap: 8px;
      }
      .status {
        font-family: monospace;
        font-size: 0.9em;
        color: #555;
        margin: 0;
      }
      .error {
        color: #b00;
        font-family: monospace;
      }
      .warn {
        background: #fff3cd;
        border: 1px solid #ffeeba;
        padding: 8px;
        border-radius: 4px;
      }
    `,
  ];
}
