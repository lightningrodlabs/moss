import { LitElement, css, html } from 'lit';
import { customElement, property, query, state } from 'lit/decorators.js';

import { localized } from '@lit/localize';
import { notifyError, sharedStyles } from '@holochain-open-dev/elements';

import './elements/all-posts.js';
import './elements/asr-test.js';
import './elements/create-post.js';
import './elements/received-posts.js';
import {
  type WAL,
  type FrameNotification,
  WeaveClient,
  ReadonlyPeerStatusStore,
  UnsubscribeFunction,
  MossAccountability,
  stringifyHrl,
} from '@theweave/api';
import {
  AgentPubKey,
  AppClient,
  CellInfo,
  CellType,
  ClonedCell,
  DnaHash,
  encodeHashToBase64,
  ProvisionedCell,
} from '@holochain/client';
import '@theweave/elements/dist/elements/wal-embed.js';
import { StoreSubscriber } from '@holochain-open-dev/stores';
import { ProfilesStore, profilesStoreContext } from '@holochain-open-dev/profiles';
import { consume, provide } from '@lit/context';
import './elements/agent-status.js';
import '@holochain-open-dev/profiles/dist/elements/search-agent.js';
import { weaveClientContext } from '@theweave/elements';
import { decode, encode } from '@msgpack/msgpack';
import { Accountability } from '@theweave/group-client';
import { hrlToString } from '@holochain-open-dev/utils/dist/hrl';
import { POST_DEFS, POST_PATTERN, buildPostTree } from './sem-tree-posts.js';
import type { ReceivedPosts } from './elements/received-posts.js';
import type { Post } from './types.js';

@localized()
@customElement('example-applet-main')
export class AppletMain extends LitElement {
  @property()
  wal?: WAL;

  @property()
  client!: AppClient;

  @provide({ context: weaveClientContext })
  @property()
  weaveClient!: WeaveClient;

  @property()
  peerStatusStore!: ReadonlyPeerStatusStore;

  @consume({ context: profilesStoreContext, subscribe: true })
  @property()
  profilesStore!: ProfilesStore;

  @query('#wal-input-field')
  walInputField!: HTMLInputElement;

  @query('#wal-embed-input-field')
  walEmbedInputField!: HTMLInputElement;

  @query('#wal-embed-bare-field')
  walEmbedBareField!: HTMLInputElement;

  @state()
  mediumInterval: number | null = null;

  @state()
  highInterval: number | null = null;

  @state()
  selectedWal: WAL | undefined = undefined;

  @state()
  walLink: string = '';

  @state()
  walEmbedLink: string = '';

  @state()
  bare: boolean = true;

  @state()
  toolInstaller: AgentPubKey | undefined;

  @state()
  myAccountabilitiesPerGroup: [DnaHash, MossAccountability[]][] | undefined;

  @state()
  appletParticipants: AgentPubKey[] | undefined;

  @state()
  selectedAgent: AgentPubKey | undefined;
  // @state()
  // unsubscribe: undefined | (() => void);

  @state()
  notificationType: string = 'default';

  @state()
  lastRemoteSignal: string | undefined;

  @state()
  remoteSignalPayload = '';

  @state()
  locale = 'en';

  @state()
  cells: CellInfo[] = [];

  @query('#failUnbeforeUnloadCheckmark')
  failUnbeforeUnloadCheckmark!: HTMLInputElement;

  onBeforeUnloadUnsubscribe: UnsubscribeFunction | undefined;
  semTreeUnsubscribe: UnsubscribeFunction | undefined;

  @query('received-posts')
  receivedPostsEl!: ReceivedPosts;

  async firstUpdated() {
    // Register semantic tree definitions and subscribe for posts from other tools
    try {
      await this.weaveClient.semTrees.registerDefinitions(POST_DEFS);
      await this.weaveClient.semTrees.subscribeByPattern(POST_PATTERN, 'posts');
      this.semTreeUnsubscribe = this.weaveClient.semTrees.onSemTreeData((event) => {
        console.log('[SemTree] Received post tree:', event);
        this.receivedPostsEl?.addTreeEvent(event);
      });
    } catch (e) {
      console.error('[SemTree] Failed to set up post subscription:', e);
    }

    this.onBeforeUnloadUnsubscribe = this.weaveClient.onBeforeUnload(() => {
      if (this.failUnbeforeUnloadCheckmark.checked)
        throw new Error(
          'The onbeforeunload callback failed (intentionally for testing purposes) in the example applet :(.',
        );
      console.log('@example-applet: Running second unbeforeunload callback.');
    });

    this.myAccountabilitiesPerGroup = await this.weaveClient.myAccountabilitiesPerGroup();

    if (this.weaveClient.renderInfo.type === 'applet-view') {
      console.debug('Getting toolInstaller ...', this.weaveClient.renderInfo);
      this.toolInstaller = await this.weaveClient.toolInstaller(
        this.weaveClient.renderInfo.appletHash,
        //, this.weaveClient.renderInfo.groupHash
      );
    }

    this.appletParticipants = await this.weaveClient.appletParticipants();

    this.weaveClient.onRemoteSignal((payload) => {
      this.lastRemoteSignal = decode(payload) as string;
    });

    this.weaveClient.onLocaleChange((payload) => {
      console.log('<example-applet-main> Locale changed: ', payload);
      this.locale = payload;
      this.requestUpdate();
    });

    this.locale = this.weaveClient.getLocale();
    await this.updateCellInfos();
  }

  disconnectedCallback(): void {
    if (this.onBeforeUnloadUnsubscribe) this.onBeforeUnloadUnsubscribe();
    if (this.semTreeUnsubscribe) this.semTreeUnsubscribe();
  }

  async updateCellInfos() {
    if (this.weaveClient.renderInfo.type !== 'applet-view') return;
    const appletClient = this.weaveClient.renderInfo.appletClient;
    const appInfo = await appletClient.appInfo();
    if (!appInfo) return;
    const cellInfos = appInfo?.cell_info['forum'];
    this.cells = cellInfos;
  }

  _allProfiles = new StoreSubscriber(
    this,
    () => this.profilesStore.allProfiles,
    () => [this.profilesStore],
  );

  updateWalLink() {
    this.walLink = this.walInputField.value;
  }

  updateWalEmbedLink() {
    this.walEmbedLink = this.walEmbedInputField.value;
  }

  updateWalEmbedBare() {
    this.bare = this.walEmbedBareField.checked;
  }

  sendUrgentNotification(delay: number) {
    const notification: FrameNotification = {
      title: 'Title',
      body: 'Message body',
      notification_type: 'default',
      icon_src: 'https://static-00.iconduck.com/assets.00/duckduckgo-icon-512x512-zp12dd1l.png',
      urgency: 'high',
      timestamp: Date.now(),
    };
    setTimeout(() => {
      this.dispatchEvent(
        new CustomEvent('notification', {
          detail: [notification],
          bubbles: true,
        }),
      );
    }, delay);
  }

  sendMediumNotification(delay: number) {
    setTimeout(() => {
      const notification: FrameNotification = {
        title: 'Title',
        body: 'Message body',
        notification_type: 'default',
        icon_src: 'https://static-00.iconduck.com/assets.00/duckduckgo-icon-512x512-zp12dd1l.png',
        urgency: 'medium',
        timestamp: Date.now(),
      };
      this.dispatchEvent(
        new CustomEvent('notification', {
          detail: [notification],
          bubbles: true,
        }),
      );
    }, delay);
  }

  sendLowNotification(delay: number) {
    const notification: FrameNotification = {
      title: 'Title',
      body: 'Message body',
      notification_type: 'default',
      icon_src: 'https://static-00.iconduck.com/assets.00/duckduckgo-icon-512x512-zp12dd1l.png',
      urgency: 'low',
      timestamp: Date.now(),
    };
    setTimeout(() => {
      this.dispatchEvent(
        new CustomEvent('notification', {
          detail: [notification],
          bubbles: true,
        }),
      );
    }, delay);
  }

  handleAgentSelected(e: any) {
    console.log('Agent selected', e.detail);
    this.selectedAgent = e.detail.agentPubKey;
  }

  async sendActivityNotification(
    delay: number,
    agent: AgentPubKey | undefined,
    notificationType: string = 'default',
  ) {
    const selectedWal = await this.weaveClient.assets.userSelectAsset();
    console.log('Selected WAL for activity notification:', selectedWal);
    const notification: FrameNotification = {
      title: 'Activity Notification Title',
      body: 'New notification from agent ' + (agent ? encodeHashToBase64(agent) : 'unknown'),
      notification_type: notificationType,
      icon_src: 'https://static-00.iconduck.com/assets.00/duckduckgo-icon-512x512-zp12dd1l.png',
      urgency: 'low',
      timestamp: Date.now(),
      aboutWal: selectedWal,
      fromAgent: agent,
    };
    console.log('Sending activity notification', notification);
    setTimeout(() => {
      this.dispatchEvent(
        new CustomEvent('notification', {
          detail: [notification],
          bubbles: true,
        }),
      );
    }, delay);
  }

  async userSelectWal(from: 'search' | 'pocket' | 'create' | 'pocket-no-create') {
    const selectedWal = await this.weaveClient.assets.userSelectAsset(from);
    this.selectedWal = selectedWal;
  }

  renderGroupPeers() {
    switch (this._allProfiles.value.status) {
      case 'pending':
        return html`Loading peer profiles...`;
      case 'error':
        console.error('Failed to get peer profiles: ', this._allProfiles.value.error);
        return html`Failed to get peer profiles. See console for details.`;
      case 'complete':
        return html`
          ${Array.from(this._allProfiles.value.value.keys()).map(
            (agent) => html`
              <agent-status
                .agent=${agent}
                .peerStatusStore=${this.peerStatusStore}
                style="margin-right: 3px;"
              ></agent-status>
            `,
          )}
        `;
    }
  }

  renderAppletParticipants() {
    if (!this.appletParticipants) return html`Loading group participants...`;
    return html`
      ${Array.from(this.appletParticipants).map(
        (agent) => html`
          <agent-status
            .agent=${agent}
            .peerStatusStore=${this.peerStatusStore}
            style="margin-right: 3px;"
          ></agent-status>
        `,
      )}
    `;
  }

  renderCells() {
    const provisionedCells = this.cells
      .filter((cell) => cell.type === CellType.Provisioned)
      .map((cell) => cell.value);
    const clonedCells = this.cells
      .filter((cell) => cell.type === CellType.Cloned)
      .map((cell) => cell.value);
    return html`
      ${provisionedCells.map(
        (cell) => html`<div class="cell-card">${cell.name} (provisioned)</div>`,
      )}
      ${clonedCells.map((cell) => html`<div class="cell-card">${cell.clone_id} (cloned)</div>`)}
    `;
  }

  render() {
    return html`
      <div class="column" style="margin-bottom: 500px;">
        <div class="row" style="justify-content: flex-start; align-items: center;">
          <span>All group agents:</span>${this.renderGroupPeers()}
        </div>
        <div class="row" style="justify-content: flex-start; align-items: center;">
          <span>All Tool participants:</span>${this.renderAppletParticipants()}
        </div>
        <div><b>Tool Installer: </b>${this.toolInstaller ? encodeHashToBase64(this.toolInstaller) : 'unknown'}</div>
        <div><b>My Group Accountabilities: </b>${JSON.stringify(this.myAccountabilitiesPerGroup)}</div>
        <div><b>Locale: </b>${this.locale}</div>
        <div><b>Requested WAL: </b>${
          this.wal
            ? html`${stringifyHrl(this.wal.hrl)} | context: ${JSON.stringify(this.wal.context)}`
            : html`none`
        }</div>
        <div class="row">
          <div class="column">
            <create-post style="margin: 16px;" @post-created=${(e: CustomEvent) => {
              const post = e.detail.post as Post;
              if (post) {
                const tree = buildPostTree(post.title, post.content);
                this.weaveClient.semTrees.publishTree(tree, 'posts').catch((err: unknown) =>
                  console.error('[SemTree] Failed to publish post tree:', err)
                );
              }
            }}></create-post>
            <h2>Notifications</h2>
            <button @click=${() => this.sendLowNotification(5000)}>
              Send Low Urgency Notification with 5 seconds delay
            </button>
            <button @click=${() => this.sendMediumNotification(5000)}>
              Send Medium Urgency Notification with 5 seconds delay
            </button>
            <button @click=${() => this.sendUrgentNotification(5000)}>
              Send High Urgency Notification with 5 seconds delay
            </button>

            <h2>Local Storage</h2>

            <button @click=${() => {
              console.log('localstorage: ', window.localStorage);
            }}>Log localstorage</button>

            <h2>Media Access</h2>
            <button @click=${async () => {
              await navigator.mediaDevices.getUserMedia({
                audio: {
                  noiseSuppression: true,
                  echoCancellation: true,
                },
              });
            }}>Request Audio Access</button>

            <h2>Local ASR (whisper.cpp via Moss)</h2>
            <asr-test .weaveClient=${this.weaveClient}></asr-test>

            <h2>on-before-unload behavior</h2>

            <div class="row">
            <input type="checkbox" id="failUnbeforeUnloadCheckmark"/>
            Make the on-before-unload callback fail when reloading the applet to test how Moss handles this case.
            </div>


            <h2>Activity Notification</h2>

            <input type="text" placeholder="Notification Type" 
            @input=${(e: CustomEvent) => {
              this.notificationType = (e.target as any).value;
            }}
            />

            <search-agent
                @agent-selected=${this.handleAgentSelected}
            ></search-agent>
            <button @click=${() => {
              console.log(this.selectedAgent);
              this.sendActivityNotification(0, this.selectedAgent, this.notificationType);
            }}>
              Send Activity Notification
            </button>

            <h2>Links</h2>

            <div>Enter WAL:</div>
            <textarea
              id="wal-input-field"
              type="text"
              @input=${() => this.updateWalLink()}
              rows="4"
              cols="50"
            ></textarea>
            <button>Update WAL Link</button>
            <a href="${this.walLink}"
              >${this.walLink ? this.walLink : 'Paste WAL in field above to update me'}</a
            >
            <a href="${this.walLink}" target="_blank"
              >${this.walLink ? this.walLink : 'Paste WAL in field above to update me (blank)'}</a
            >
            <a href="https://duckduckgo.com">duckduckgo.com</a>
            <a href="https://duckduckgo.com" target="_blank">duckduckgo.com (blank)</a>

            <h2>Clipboard</h2>

            <button
              @click=${() => {
                navigator.clipboard.writeText('Easter Egg.');
              }}
            >
              Copy Something To Clipboard
            </button>

            <h2>Select WAL</h2>
              <div class="container">
                  <label for="myCombobox">Select WAL with </label>
                  <select id="myCombobox" @change=${() => {
                    const combobox = this.shadowRoot?.getElementById('myCombobox') as any;
                    this.userSelectWal(combobox.options[combobox.selectedIndex].text);
                  }}>
                      <option value="pocket">pocket</option>
                      <option value="pocket-no-create">pocket-no-create</option>
                      <option value="search">search</option>
                      <option value="create">create</option>
                  </select>
              </div>

              <div style="margin:10px;">
                  <div class="wal-output-label">Selected WAL:</div>
                  ${
                    this.selectedWal
                      ? html`<div id="selectedWal">${hrlToString(this.selectedWal.hrl)}</div>
                          <div style="margin-top:10px;">
                            CONTEXT: ${JSON.stringify(this.selectedWal?.context)}
                          </div>`
                      : html`<div>No WAL selected yet.</div>`
                  }
              </div>              
              
            <h2>WAL Embeds</h2>
            <div style="border: 1px solid black; padding: 5px; border-radius: 5px; margin: 10px 0;">
              <div><b>Embed WAL:</b></div>
              <div class="row" style="margin-bottom: 10px;">
                <input id="wal-embed-input-field" type="text" rows="4" cols="50" />
                <button
                  @click=${() => {
                    this.updateWalEmbedBare();
                    this.updateWalEmbedLink();
                  }}
                  style="width: 100px; margin-left: 5px;"
                >
                  Embed
                </button>
              </div>
              <input id="wal-embed-bare-field" type="checkbox">bare embed</input>
              ${
                this.walEmbedLink !== ''
                  ? html`
                      <wal-embed
                        style="margin-top: 20px;"
                        .src=${this.walEmbedLink}
                        ?bare=${this.bare}
                        closable
                        @open-in-sidebar=${() => console.log('Opening in sidebar')}
                        @close=${() => console.log('Closing requested')}
                      ></wal-embed>
                    `
                  : html``
              }
            </div>

            <h2>Remote Signals</h2>
            <div style="border-radius: 5px; ${
              this.lastRemoteSignal ? 'background: lightgreen;' : ''
            }">${
              this.lastRemoteSignal ? this.lastRemoteSignal : 'No remote signal received yet.'
            }</div>
            <div class="row items-center">
              <input type="text" @input=${(e: CustomEvent) => {
                this.remoteSignalPayload = (e.target as any).value;
              }} />
              <button .disabled=${!this.remoteSignalPayload} @click=${async () => {
                await this.weaveClient.sendRemoteSignal(encode(this.remoteSignalPayload));
              }}>Send Remote Signal</button>
            </div>

            <h2>Cloned Cells</h2>
            <button @click=${async () => {
              if (this.weaveClient.renderInfo.type !== 'applet-view') return;
              const appletClient = this.weaveClient.renderInfo.appletClient;
              try {
                await appletClient.createCloneCell({
                  role_name: 'forum',
                  modifiers: {
                    network_seed: 'blabla',
                  },
                });
              } catch (e: any) {
                notifyError(e.toString());
              }
            }}
            style="margin-bottom: 5px;"
            >Try Creating Cloned Cell with AppletClient (should fail)</button>
            <button @click=${async () => {
              try {
                await this.weaveClient.createCloneCell(
                  {
                    role_name: 'forum',
                    modifiers: {
                      network_seed: Math.random().toString(),
                    },
                  },
                  true,
                );
                await this.updateCellInfos();
              } catch (e: any) {
                notifyError(e.toString());
              }
            }}
            style="margin-bottom: 5px;"
            >Create Cloned Cell with WeaveClient (random seed, should succeed)</button>
            <div class="column">
              All Cells:
              ${this.renderCells()}
            </div>
          </div>
          <div class="row" style="flex-wrap: wrap;">
            <all-posts
              style="margin: 16px;"
              @notification=${(e: CustomEvent) => {
                this.dispatchEvent(
                  new CustomEvent('notification', {
                    detail: e.detail,
                    bubbles: true,
                  }),
                );
              }}
            ></all-posts>
          </div>
          <h2>Received Posts (via Semantic Tree Pub/Sub)</h2>
          <received-posts style="margin: 16px; max-width: 600px;"></received-posts>
        </div>
      </div>
    `;
  }

  static styles = [
    css`
      :host {
        display: flex;
        flex: 1;
      }

      .cell-card {
        padding: 20px;
        border-radius: 5px;
        border: 1px solid black;
        margin: 3px;
        background: #c3e2ff;
      }
    `,
    sharedStyles,
  ];
}
