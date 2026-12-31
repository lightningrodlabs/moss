import { css, html, LitElement } from 'lit';
import { customElement, query, state } from 'lit/decorators.js';
import { localized, msg, str } from '@lit/localize';
import { notify, notifyError, sharedStyles, wrapPathInSvg } from '@holochain-open-dev/elements';
import { consume } from '@lit/context';
import '@holochain-open-dev/profiles/dist/elements/profiles-context.js';

import '@shoelace-style/shoelace/dist/components/button/button.js';
import '@shoelace-style/shoelace/dist/components/card/card.js';
import '../../ui/moss-dialog.js';
import '@shoelace-style/shoelace/dist/components/tooltip/tooltip.js';
import '@shoelace-style/shoelace/dist/components/dropdown/dropdown.js';
import '@shoelace-style/shoelace/dist/components/menu/menu.js';
import '@shoelace-style/shoelace/dist/components/menu-item/menu-item.js';
import { MossDialog } from '../../ui/moss-dialog.js';

import { groupStoreContext } from '../context.js';
import { GroupStore } from '../group-store.js';
import { MossStore } from '../../moss-store.js';
import { mossStoreContext } from '../../context.js';
import { Message, Payload, Stream } from '../stream.js';
import { type FoyerStore, GROUP_STREAM } from '../foyer.js';
import {
  type FoyerCut,
  foyerTimeline,
  DEFAULT_RETENTION_DAYS,
  MAX_RETENTION_DAYS,
} from '../foyer-history.js';
import { get, StoreSubscriber } from '@holochain-open-dev/stores';
import {
  AgentPubKey,
  HoloHashMap,
  decodeHashFromBase64,
  encodeHashToBase64,
} from '@holochain/client';
import { mdiChat, mdiContentCopy, mdiMessageCog } from '@mdi/js';
import { unsafeHTML } from 'lit/directives/unsafe-html.js';
import { mossStyles } from '../../shared-styles.js';
import { hearthIcon } from '../../ui/icons.js';
import './foyer-file-offer.js';
import './foyer-input.js';
import { type Attachment, fallbackText, type ImageAttachment } from '../foyer-attachment.js';
import type { FoyerDraft } from './foyer-draft.js';
import { liveFoyer } from '../live-foyer.js';
import type { MentionMember } from './foyer-mentions.js';
import DOMPurify from 'dompurify';
import { foyerMessageParts, HEARTH_MARKDOWN_SANITIZE } from './foyer-text.js';
import { foyerTime } from './foyer-time.js';
import { clickIsOutside } from './outside-click.js';
import {
  FoyerNotificationSettings,
  FoyerMessageUrgency,
  DEFAULT_FOYER_NOTIFICATION_SETTINGS,
} from '../../applets/types.js';

@localized()
@customElement('foyer-stream')
export class FoyerStream extends LitElement {
  @consume({ context: groupStoreContext, subscribe: true })
  groupStore!: GroupStore;

  @consume({ context: mossStoreContext, subscribe: true })
  mossStore!: MossStore;

  _peersStatus = new StoreSubscriber(
    this,
    () => this.groupStore.peerStatuses(),
    () => [this.groupStore],
  );

  _profiles = new StoreSubscriber(
    this,
    () => this.groupStore.allProfiles,
    () => [this.groupStore],
  );

  @state()
  stream: Stream | undefined;

  @query('#stream')
  private _conversationContainer!: HTMLElement;

  private _boundGroupStore: GroupStore | undefined;

  // Moss replaces the group store, and the foyer store with it, when groups
  // or tools change, so the view follows whichever store is current.
  willUpdate() {
    if (!this.groupStore || this.groupStore === this._boundGroupStore) return;
    const groupStore = this.groupStore;
    this._boundGroupStore = groupStore;
    this._notificationSettings = groupStore.getFoyerNotificationSettingsValue();
    this._retentionDays = this.mossStore.persistedStore.foyerRetentionDays.value(
      encodeHashToBase64(groupStore.groupDnaHash),
    );
    groupStore.foyerReady
      .then((foyer) => {
        if (this._boundGroupStore === groupStore) this._showFoyer(foyer);
      })
      .catch((e) => console.error('Failed to load the foyer:', e));
  }

  private _showFoyer(foyer: FoyerStore) {
    this._foyer = foyer;
    this.stream = get(foyer.streams)[GROUP_STREAM];
    if (this._messages) return;
    this._messages = new StoreSubscriber(
      this,
      () => this.stream!.messages,
      () => [this.stream],
    );
    this._acks = new StoreSubscriber(
      this,
      () => this.stream!.acks(),
      () => [this.stream],
    );
    this._cuts = new StoreSubscriber(
      this,
      () => this._foyer!.history.cuts,
      () => [this._foyer],
    );
  }

  @state()
  private _foyer: FoyerStore | undefined;

  @state()
  _cuts: StoreSubscriber<FoyerCut[]> | undefined;

  @state()
  _messages: StoreSubscriber<Message[]> | undefined;

  @state()
  _acks: StoreSubscriber<Record<number, HoloHashMap<Uint8Array, boolean>>> | undefined;

  @state()
  newMessages: number = 0;

  @state()
  previousMessageCount: number = 0;

  @state()
  _notificationSettings: FoyerNotificationSettings = DEFAULT_FOYER_NOTIFICATION_SETTINGS;

  @state()
  private _retentionDays = DEFAULT_RETENTION_DAYS;

  @state()
  _showNotificationSettings = false;

  private _boundCloseOnOutsideClick = this._closeOnOutsideClick.bind(this);

  private _closeOnOutsideClick(e: MouseEvent) {
    const panel = this.shadowRoot?.querySelector('.notification-settings-panel');
    const icon = this.shadowRoot?.querySelector('.notification-settings-trigger');
    if (panel && clickIsOutside(e.composedPath(), [panel, icon])) {
      this._showNotificationSettings = false;
      document.removeEventListener('click', this._boundCloseOnOutsideClick);
    }
  }

  private _toggleNotificationSettings() {
    this._showNotificationSettings = !this._showNotificationSettings;
    if (this._showNotificationSettings) {
      // Delay adding listener to avoid immediate close from the same click
      setTimeout(() => {
        document.addEventListener('click', this._boundCloseOnOutsideClick);
      }, 0);
    } else {
      document.removeEventListener('click', this._boundCloseOnOutsideClick);
    }
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    document.removeEventListener('click', this._boundCloseOnOutsideClick);
  }

  handleMentionsUrgencyChange(e: Event) {
    const value = (e.target as HTMLSelectElement).value as FoyerMessageUrgency;
    this._notificationSettings = { ...this._notificationSettings, mentions: value };
    this.groupStore.setFoyerNotificationSettings(this._notificationSettings);
  }

  handleAllMessagesUrgencyChange(e: Event) {
    const value = (e.target as HTMLSelectElement).value as FoyerMessageUrgency;
    this._notificationSettings = { ...this._notificationSettings, allMessages: value };
    this.groupStore.setFoyerNotificationSettings(this._notificationSettings);
  }

  /** The history reads the new value at its next heartbeat. */
  handleRetentionDaysChange(e: Event) {
    this._retentionDays = Number((e.target as HTMLSelectElement).value);
    this.mossStore.persistedStore.foyerRetentionDays.set(
      this._retentionDays,
      encodeHashToBase64(this.groupStore.groupDnaHash),
    );
  }

  getUrgencyLabel(urgency: FoyerMessageUrgency): string {
    switch (urgency) {
      case 'none':
        return msg('Off');
      case 'low':
        return msg('Low');
      case 'medium':
        return msg('Medium');
      case 'high':
        return msg('High');
    }
  }

  getRecipients(): AgentPubKey[] {
    const agents: AgentPubKey[] = [];
    const peers = this._peersStatus.value;
    if (!peers) return [];
    else {
      for (const key in peers) {
        const status = peers[key];
        if (
          key != encodeHashToBase64(this.groupStore.groupClient.myPubKey) &&
          status.status !== 'offline'
        )
          agents.push(decodeHashFromBase64(key));
      }
    }
    return agents;
  }

  /** Only online members, because nobody else receives the message. */
  getMentionMembers(): MentionMember[] {
    if (this._profiles.value?.status !== 'complete') return [];
    const online = new Set(this.getRecipients().map((agent) => encodeHashToBase64(agent)));
    const members: MentionMember[] = [];
    for (const [key, profile] of this._profiles.value.value.entries()) {
      const agent = encodeHashToBase64(key);
      if (profile.type === 'profile' && online.has(agent)) {
        members.push({ agent, nickname: profile.profile.entry.nickname });
      }
    }
    return members;
  }

  renderMessageText(text: string) {
    return foyerMessageParts(text).map((part) =>
      part.type === 'html'
        ? unsafeHTML(DOMPurify.sanitize(part.html, HEARTH_MARKDOWN_SANITIZE))
        : html`<div class="code-block">
            <pre><code>${part.text}</code></pre>
            <sl-tooltip content=${msg('Copy')}>
              <button
                class="moss-button-icon code-copy"
                aria-label=${msg('Copy')}
                @click=${async () => {
                  await navigator.clipboard.writeText(part.text);
                  notify(msg('Copied to clipboard'));
                }}
              >
                <sl-icon .src=${wrapPathInSvg(mdiContentCopy)}></sl-icon>
              </button>
            </sl-tooltip>
          </div>`,
    );
  }

  /** Resolves with the part of the draft that was not sent, for the user to keep. */
  sendDraft = async (draft: FoyerDraft): Promise<FoyerDraft | undefined> => {
    const { mossStore } = this;
    const { groupDnaHash, files } = this.groupStore;
    // A store that replaces the current one does not know yet who is online.
    const recipients = this.getRecipients();
    let attachment: Attachment | undefined = draft.image;
    if (draft.file) {
      try {
        attachment = await files.shares.offer(draft.file);
      } catch (e) {
        console.warn('Failed to offer a file:', e);
        notifyError(msg('This file cannot be read'));
        return { text: draft.text };
      }
    }
    let foyer: FoyerStore;
    try {
      foyer = await liveFoyer((hash) => mossStore.groupStore(hash), groupDnaHash);
    } catch (e) {
      console.warn('Failed to send a message:', e);
      notifyError(msg('The message was not sent'));
      return draft;
    }
    const payload: Payload = {
      type: 'Msg',
      text: attachment && !draft.text.trim() ? fallbackText(attachment) : draft.text,
      created: Date.now(),
      attachment,
    };
    // From here on the message is in the conversation, and is sent again if this fails.
    foyer
      .sendMessage(GROUP_STREAM, payload, recipients)
      .catch((e) => console.warn('Failed to send a message:', e));
    return undefined;
  };

  getAckCount = (acks: { [key: number]: HoloHashMap<Uint8Array, boolean> }, msgId): number => {
    const ack = acks[msgId];
    if (ack) {
      return ack.size;
    }
    return 0;
  };

  @state()
  _showRecipients = 0;

  renderRecipients(agents: AgentPubKey[]) {
    return html`
      <div
        class="column msg-recipients"
        @mouseleave=${() => {
          console.log('Got mouseout event');
          this._showRecipients = 0;
        }}
      >
        <div class="msg-recipients-title" style="margin-bottom: 2px;">${msg('received by:')}</div>
        <div class="row" style="flex-wrap: wrap;">
          ${agents.map(
            (agent) =>
              html`<agent-avatar
                style="margin-left: 2px; margin-bottom: 2px;"
                .size=${18}
                .agentPubKey=${agent}
              ></agent-avatar>`,
          )}
        </div>
      </div>
    `;
  }

  @query('#foyer-info-dialog')
  _foyerInfoDialog!: MossDialog;

  renderFoyerInfo() {
    return html` <moss-dialog
      id="foyer-info-dialog"
      width="580px"
      headerAlign="center"
      contentPadding="32px 40px"
    >
      <span
        slot="header"
        class="row"
        style="align-items: center; justify-content: center; gap: 6px;"
      >
        ${hearthIcon()}
        <sl-icon .src=${wrapPathInSvg(mdiChat)}></sl-icon>
        <span>${msg('Hearth')}</span>
      </span>
      <div slot="content">
        <div style="font-size: 20px;">
          <p>
            ${msg(
              'The Hearth is a space for sending ephemeral messages to other members of the group.',
            )}
          </p>
          <p>
            ${msg(
              "Messages only go to members who show as online in the group's member list. If you are away, you cannot get them later.",
            )}
          </p>
          <p>
            ${msg(
              'By default, Moss keeps the messages you sent and received on this computer for 1 day. You can pick up to 30 days in the Hearth settings. Moss keeps only the newest 500 messages. A line in the conversation shows when you were away.',
            )}
          </p>
        </div>
      </div>
    </moss-dialog>`;
  }

  renderCut(cuts: FoyerCut[]) {
    const from = foyerTime(cuts[0].from);
    const to = foyerTime(cuts[cuts.length - 1].to);
    return html`
      <div class="cut" role="separator">
        <div class="cut-title">
          ${cuts.length === 1
            ? msg(str`You were away ${from} – ${to}`)
            : msg(str`You were away ${cuts.length} times, ${from} – ${to}`)}
        </div>
        <div>${msg('The Hearth does not catch up on messages sent while you were away')}</div>
      </div>
    `;
  }

  @state()
  private _openImage: ImageAttachment | undefined;

  renderAttachment(attachment: Attachment, sender: AgentPubKey) {
    if (attachment.kind === 'file') {
      const senderB64 = encodeHashToBase64(sender);
      const status = this._peersStatus.value?.[senderB64]?.status;
      return html`
        <foyer-file-offer
          .offer=${attachment}
          .sender=${sender}
          .downloads=${this.groupStore.files.downloads}
          .isMine=${senderB64 === encodeHashToBase64(this.groupStore.groupClient.myPubKey)}
          .isShared=${this.groupStore.files.shares.has(attachment.fileId)}
          .senderOnline=${!!status && status !== 'offline'}
        ></foyer-file-offer>
      `;
    }
    return html`
      <button
        class="image-button"
        aria-label=${msg('Show the image at full size')}
        @click=${() => {
          this._openImage = attachment;
        }}
      >
        <img
          src=${attachment.dataUrl}
          width=${attachment.width}
          height=${attachment.height}
          alt=""
        />
      </button>
    `;
  }

  renderOpenImage() {
    return html`
      <moss-dialog
        class="image-dialog"
        width="fit-content"
        .noHeader=${true}
        contentPadding="24px"
        ?open=${!!this._openImage}
        @sl-after-hide=${(e: Event) => {
          if (e.target !== e.currentTarget) return;
          this._openImage = undefined;
        }}
      >
        ${this._openImage ? html`<img slot="content" src=${this._openImage.dataUrl} alt="" />` : ''}
      </moss-dialog>
    `;
  }

  renderStream() {
    if (!this._messages) return html`...`;
    if (this._conversationContainer) {
      const scrollTop = this._conversationContainer.scrollTop;
      const scrollHeight = this._conversationContainer.scrollHeight;
      const offsetHeight = this._conversationContainer.offsetHeight;
      const scrolledFromBottom = scrollHeight - (scrollTop + offsetHeight);
      // If not explicitly scrolled up by the user, scroll to the bottom if a new message arrives
      if (scrolledFromBottom < 100) {
        setTimeout(() => {
          this._conversationContainer.scrollTop = this._conversationContainer.scrollHeight;
        }, 100);
        this.newMessages = 0;
        this.previousMessageCount = this._messages.value.length;
      } else {
        const newMessages = this._messages.value.length - this.previousMessageCount;
        if (newMessages > 0) {
          this.newMessages = newMessages;
        }
      }
    }
    const myPubKey = encodeHashToBase64(this.groupStore.groupClient.myPubKey);
    return foyerTimeline(this._messages.value, this._cuts?.value ?? []).map((item) => {
      if (item.type === 'cut') return this.renderCut(item.cuts);
      const msg = item.message;
      const attachment = msg.payload.type === 'Msg' ? msg.payload.attachment : undefined;
      const isMyMessage = encodeHashToBase64(msg.from) === myPubKey;
      const ackCount = this._acks ? this.getAckCount(this._acks.value, msg.payload.created) : 0;
      return html`
        <div class="row ${item.beforeCut ? 'before-cut' : ''}" style="position: relative;">
          ${isMyMessage ? html`<span style="flex: 1;"></span>` : html``}
          ${!isMyMessage
            ? html`
                <agent-avatar
                  style="margin-right:5px"
                  disable-copy=${true}
                  size=${32}
                  agent-pub-key=${encodeHashToBase64(msg.from)}
                ></agent-avatar>
              `
            : ''}
          <div class=${isMyMessage ? 'my-msg msg' : 'msg'}>
            <div class="msg-content">
              ${msg.payload.type === 'Msg'
                ? html`
                    ${attachment ? this.renderAttachment(attachment, msg.from) : ''}
                    ${attachment && msg.payload.text === fallbackText(attachment)
                      ? ''
                      : this.renderMessageText(msg.payload.text)}
                    <div class="msg-meta">
                      <span
                        class="msg-timestamp"
                        title=${`Received: ${new Date(msg.received).toLocaleString()}`}
                        >${foyerTime(msg.payload.created)}</span
                      >
                      <div class="column">
                        ${isMyMessage
                          ? html`
                              ${ackCount > 0
                                ? html`
                                    <div
                                      tabindex="0"
                                      style="margin-top: 1px;"
                                      @mouseover=${() => {
                                        console.log('mouseover');
                                        if (this._showRecipients !== msg.payload.created) {
                                          this._showRecipients = msg.payload.created;
                                        }
                                      }}
                                      @keypress=${(e: KeyboardEvent) => {
                                        if (e.key === 'Enter' || e.key === ' ') {
                                          if (this._showRecipients === msg.payload.created) {
                                            this._showRecipients = 0;
                                          } else {
                                            this._showRecipients = msg.payload.created;
                                          }
                                        }
                                      }}
                                      class="ack-count row center-content ${ackCount > 9
                                        ? 'padded'
                                        : ''}"
                                    >
                                      ${ackCount}
                                    </div>
                                  `
                                : '...'}
                            `
                          : ''}
                        <span style="flex: 1;"></span>
                      </div>
                    </div>
                  `
                : ''}
            </div>
            ${this._acks &&
            isMyMessage &&
            ackCount > 0 &&
            this._showRecipients === msg.payload.created
              ? this.renderRecipients(Array.from(this._acks.value[msg.payload.created].keys()))
              : ''}
          </div>
          ${isMyMessage ? html`` : html`<span style="flex: 1;"></span>`}
        </div>
      `;
    });
  }

  render() {
    return html`
      ${this.renderFoyerInfo()} ${this.renderOpenImage()}
      <div class="person-feed">
        <div class="header">
          <div class="column">
            <div
              @click=${() => this._foyerInfoDialog.show()}
              @keypress=${(e: KeyboardEvent) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  this._foyerInfoDialog.show();
                }
              }}
              class="row info"
              style="align-items: center; font-size: 1.5rem; cursor: help;"
            >
              ${hearthIcon()}
            </div>
            <span
              >${msg('Hearth Messages:')}
              ${this._messages ? this._messages.value.length : '0'}</span
            >
          </div>
          <div style="display:flex; align-items: center; margin-right: 8px; position: relative;">
            <sl-icon
              class="info notification-settings-trigger"
              .src=${wrapPathInSvg(mdiMessageCog)}
              style="font-size: 1.5rem; cursor: pointer;"
              title=${msg('Hearth Settings')}
              @click=${() => this._toggleNotificationSettings()}
              @keypress=${(e: KeyboardEvent) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  this._toggleNotificationSettings();
                }
              }}
              tabindex="0"
            ></sl-icon>
            ${this._showNotificationSettings
              ? html`
                  <div class="notification-settings-panel">
                    <div class="notification-settings-header">${msg('Notification Settings')}</div>
                    <div class="notification-settings-row">
                      <span class="notification-settings-label">${msg('Mentions')}</span>
                      <select
                        class="notification-settings-select"
                        .value=${this._notificationSettings.mentions}
                        @change=${this.handleMentionsUrgencyChange}
                      >
                        <option
                          value="high"
                          ?selected=${this._notificationSettings.mentions === 'high'}
                        >
                          ${msg('High')}
                        </option>
                        <option
                          value="medium"
                          ?selected=${this._notificationSettings.mentions === 'medium'}
                        >
                          ${msg('Medium')}
                        </option>
                        <option
                          value="low"
                          ?selected=${this._notificationSettings.mentions === 'low'}
                        >
                          ${msg('Low')}
                        </option>
                        <option
                          value="none"
                          ?selected=${this._notificationSettings.mentions === 'none'}
                        >
                          ${msg('Off')}
                        </option>
                      </select>
                    </div>
                    <div class="notification-settings-row">
                      <span class="notification-settings-label">${msg('All messages')}</span>
                      <select
                        class="notification-settings-select"
                        .value=${this._notificationSettings.allMessages}
                        @change=${this.handleAllMessagesUrgencyChange}
                      >
                        <option
                          value="high"
                          ?selected=${this._notificationSettings.allMessages === 'high'}
                        >
                          ${msg('High')}
                        </option>
                        <option
                          value="medium"
                          ?selected=${this._notificationSettings.allMessages === 'medium'}
                        >
                          ${msg('Medium')}
                        </option>
                        <option
                          value="low"
                          ?selected=${this._notificationSettings.allMessages === 'low'}
                        >
                          ${msg('Low')}
                        </option>
                        <option
                          value="none"
                          ?selected=${this._notificationSettings.allMessages === 'none'}
                        >
                          ${msg('Off')}
                        </option>
                      </select>
                    </div>
                    <div class="notification-settings-hint">
                      ${msg('High = OS notification, Medium = systray, Low = feed only')}
                    </div>
                    <div class="notification-settings-header history-settings-header">
                      ${msg('History')}
                    </div>
                    <div class="notification-settings-row">
                      <label class="notification-settings-label" for="retention-days"
                        >${msg('Keep messages for')}</label
                      >
                      <select
                        id="retention-days"
                        class="notification-settings-select"
                        @change=${this.handleRetentionDaysChange}
                      >
                        ${Array.from({ length: MAX_RETENTION_DAYS }, (_, i) => i + 1).map(
                          (days) => html`
                            <option value=${days} ?selected=${this._retentionDays === days}>
                              ${days === 1 ? msg('1 day') : msg(str`${days} days`)}
                            </option>
                          `,
                        )}
                      </select>
                    </div>
                  </div>
                `
              : ''}
          </div>
        </div>
        <div id="stream" class="stream">${this.renderStream()}</div>
        ${this._messages && this.newMessages
          ? html`<div
              tabindex="0"
              class="new-message-indicator"
              @click=${() => {
                this._conversationContainer.scrollTop = this._conversationContainer.scrollHeight;
                this.newMessages = 0;
                this.previousMessageCount = this._messages!.value.length;
              }}
              @keypress=${(e: KeyboardEvent) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  this._conversationContainer.scrollTop = this._conversationContainer.scrollHeight;
                  this.newMessages = 0;
                  this.previousMessageCount = this._messages!.value.length;
                }
              }}
            >
              ${this.newMessages} new message(s)
            </div>`
          : html``}
        <foyer-input .members=${this.getMentionMembers()} .send=${this.sendDraft}></foyer-input>
      </div>
    `;
  }

  static styles = [
    sharedStyles,
    mossStyles,
    css`
      /* Fill the column the parent gives the foyer; the send row must not
         widen it past a narrow foyer width. */
      :host {
        min-width: 0;
      }
      .info:hover {
        opacity: 0.7;
      }
      .person-feed {
        color: var(--moss-color-text);
        display: flex;
        flex: 1;
        flex-direction: column;
        width: 100%;
        min-width: 0;
        position: relative;
        overflow: hidden;
      }
      .header {
        margin-top: 5px;
        display: flex;
        justify-content: space-between;
        align-items: flex-start;
      }
      .stream {
        width: 100%;
        display: flex;
        flex: 1;
        flex-direction: column;
        overflow-y: auto;
        overflow-x: hidden;
        min-height: 0;
        scrollbar-width: thin;
      }
      .stream::-webkit-scrollbar {
        width: 6px;
      }
      .stream::-webkit-scrollbar-track {
        background: transparent;
      }
      .stream::-webkit-scrollbar-thumb {
        background: color-mix(in srgb, var(--moss-color-text) 20%, transparent);
        border-radius: 3px;
      }
      .image-button {
        all: unset;
        display: flex;
        cursor: zoom-in;
        margin: 4px 0;
      }
      .image-button:focus-visible {
        outline: 2px solid currentColor;
      }
      .image-button img {
        /* The attributes give the shape before the image is decoded, so the
           stream does not jump. */
        width: auto;
        height: auto;
        max-width: 100%;
        max-height: 240px;
        border-radius: 6px;
      }
      .image-dialog img {
        display: block;
        max-width: 100%;
        /* Leaves room for the dialog's margins and padding, so that it does not scroll. */
        max-height: calc(100vh - 280px);
      }
      .before-cut {
        opacity: 0.6;
      }
      .before-cut:hover,
      .before-cut:focus-within {
        opacity: 1;
      }
      .cut {
        margin: 10px 0;
        padding: 12px 10px;
        position: relative;
        text-align: center;
        font-size: 12px;
        color: var(--moss-color-text);
      }
      .cut-title {
        font-weight: 600;
      }
      /* A torn edge above and below the text. */
      .cut::before,
      .cut::after {
        content: '';
        position: absolute;
        left: 0;
        right: 0;
        height: 6px;
        background-color: currentColor;
        opacity: 0.5;
        mask: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='6'%3E%3Cpath d='M0 5 L6 1 L12 5' fill='none' stroke='currentColor'/%3E%3C/svg%3E")
          repeat-x;
      }
      .cut::before {
        top: 0;
      }
      .cut::after {
        bottom: 0;
      }
      .msg {
        display: flex;
        flex-direction: column;
        margin: 3px 5px;
        border-radius: 10px;
        color: var(--moss-color-text);
        padding: 3px 10px;
        flex-shrink: 1;
        min-width: 0;
        align-self: flex-start;
        background-color: var(--moss-color-surface);
        max-width: calc(100% - 10px);
        word-wrap: break-word;
        overflow-wrap: anywhere;
        word-break: break-word;
      }
      .msg-content {
        display: flex;
        flex-direction: column;
        font-size: 16px;
        word-wrap: break-word;
        overflow-wrap: anywhere;
        word-break: break-word;
      }
      a {
        text-decoration: underline;
        color: inherit;
      }
      .msg-content p,
      .msg-content ul,
      .msg-content ol,
      .msg-content pre,
      .msg-content blockquote {
        margin: 0;
      }
      .msg-content * + p,
      .msg-content * + ul,
      .msg-content * + ol,
      .msg-content * + pre,
      .msg-content * + blockquote {
        margin-top: 6px;
      }
      .msg-content ul,
      .msg-content ol {
        padding-left: 20px;
      }
      .msg-content blockquote {
        padding-left: 8px;
        border-left: 3px solid color-mix(in srgb, currentColor 40%, transparent);
      }
      .msg-content code {
        font-family: monospace;
        font-size: 14px;
        padding: 0 3px;
        border-radius: 3px;
        background-color: color-mix(in srgb, currentColor 12%, transparent);
      }
      .msg-content pre {
        white-space: pre-wrap;
        padding: 4px 6px;
        border-radius: 5px;
        background-color: color-mix(in srgb, currentColor 12%, transparent);
      }
      .msg-content pre code {
        padding: 0;
        background: none;
      }
      .code-block {
        position: relative;
      }
      .code-block pre {
        padding-right: 30px;
      }
      .code-copy {
        position: absolute;
        top: 4px;
        right: 4px;
        padding: 3px;
        border-radius: 4px;
        font-size: 14px;
      }
      .my-msg {
        align-self: flex-end;
        background-color: var(--moss-color-accent);
        color: var(--moss-color-text-on-accent);
      }
      .my-msg a {
        color: var(--moss-color-text-on-accent);
      }

      .msg-meta {
        display: flex;
        flex-direction: row;
        align-self: flex-end;
      }
      .msg-timestamp {
        margin-left: 4px;
        font-size: 12px;
        font-weight: 500;
        color: var(--moss-color-text-muted);
      }
      .my-msg .msg-timestamp {
        color: var(--moss-color-text-on-accent);
      }
      .ack-count {
        margin: auto;
        min-width: 14px;
        height: 14px;
        margin-left: 5px;
        background-color: color-mix(in srgb, currentColor 16%, transparent);
        font-size: 11px;
        border-radius: 4px;
      }

      .padded {
        padding: 0 3px;
      }

      .person-inactive {
        opacity: 0.5;
      }
      .new-message-indicator {
        position: absolute;
        bottom: 60px;
        right: 30px;
        border-radius: 12px;
        background: var(--moss-color-accent);
        color: var(--moss-color-text-on-accent);
        padding: 4px 8px;
        cursor: pointer;
      }
      .msg-recipients {
        z-index: 1;
        align-items: flex-end;
        position: absolute;
        top: 20px;
        right: 5px;
        background-color: var(--moss-color-panel);
        margin-top: 5px;
        padding: 5px;
        color: var(--moss-color-text);
        border-radius: 4px;
        max-width: 220px;
      }
      .msg-recipients-title {
        font-size: 10px;
        color: var(--moss-color-text);
        cursor: default;
      }

      .notification-settings-panel {
        position: absolute;
        top: 30px;
        right: 0;
        background: var(--moss-color-surface-raised);
        color: var(--moss-color-text);
        border: 1px solid var(--moss-color-border);
        border-radius: 8px;
        padding: 12px;
        box-shadow: 0 4px 12px var(--moss-color-shadow);
        z-index: 100;
        min-width: 220px;
      }

      .notification-settings-header {
        font-weight: 600;
        font-size: 13px;
        margin-bottom: 10px;
        padding-bottom: 8px;
        border-bottom: 1px solid var(--moss-color-border-subtle);
      }

      .history-settings-header {
        margin-top: 12px;
      }
      .notification-settings-row {
        display: flex;
        justify-content: space-between;
        align-items: center;
        margin-bottom: 8px;
      }

      .notification-settings-label {
        font-size: 13px;
      }

      .notification-settings-select {
        padding: 4px 8px;
        border-radius: 4px;
        border: 1px solid var(--moss-color-border);
        background: var(--moss-color-surface);
        color: var(--moss-color-text);
        font-size: 12px;
        min-width: 80px;
        cursor: pointer;
      }

      .notification-settings-select:hover {
        border-color: var(--moss-color-text-subtle);
      }

      .notification-settings-hint {
        font-size: 11px;
        color: var(--moss-color-text-muted);
        margin-top: 8px;
        padding-top: 8px;
        border-top: 1px solid var(--moss-color-border-subtle);
      }
    `,
  ];
}
