import { css, html, LitElement } from 'lit';
import { customElement, query, state } from 'lit/decorators.js';
import { localized, msg, str } from '@lit/localize';
import { sharedStyles, wrapPathInSvg } from '@holochain-open-dev/elements';
import { consume } from '@lit/context';
import '@holochain-open-dev/profiles/dist/elements/profiles-context.js';

import '@shoelace-style/shoelace/dist/components/button/button.js';
import '@shoelace-style/shoelace/dist/components/card/card.js';
import '../../ui/moss-dialog.js';
import '@shoelace-style/shoelace/dist/components/textarea/textarea.js';
import '@shoelace-style/shoelace/dist/components/tooltip/tooltip.js';
import '@shoelace-style/shoelace/dist/components/dropdown/dropdown.js';
import '@shoelace-style/shoelace/dist/components/menu/menu.js';
import '@shoelace-style/shoelace/dist/components/menu-item/menu-item.js';
import SlTextarea from '@shoelace-style/shoelace/dist/components/textarea/textarea.js';
import { MossDialog } from '../../ui/moss-dialog.js';

import { groupStoreContext } from '../context.js';
import { GroupStore } from '../group-store.js';
import { MossStore } from '../../moss-store.js';
import { mossStoreContext } from '../../context.js';
import { Message, Payload, Stream } from '../stream.js';
import { type FoyerStore, GROUP_STREAM } from '../foyer.js';
import { type FoyerCut, foyerTimeline } from '../foyer-history.js';
import { get, StoreSubscriber } from '@holochain-open-dev/stores';
import {
  AgentPubKey,
  HoloHashMap,
  decodeHashFromBase64,
  encodeHashToBase64,
} from '@holochain/client';
import { mdiChat, mdiMessageCog, mdiFireplace } from '@mdi/js';
import { unsafeHTML } from 'lit/directives/unsafe-html.js';
import { mossStyles } from '../../shared-styles.js';
import { sendIcon } from '../../ui/icons.js';
import '../../asr/dictation-button.js';
import { appendTranscript } from '../../asr/dictation.js';
import { foyerMessageHtml } from './foyer-text.js';
import { foyerTime } from './foyer-time.js';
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

  @state()
  stream: Stream | undefined;

  @query('#msg-input')
  private _msgInput!: SlTextarea;

  @query('#stream')
  private _conversationContainer!: HTMLElement;

  // Once the message wraps past one line, the mic and send buttons stack
  // in a column so the text keeps more width. They go back side by side
  // only when the input is empty, because stacking widens the input and
  // could otherwise unwrap the text and flip the layout back and forth.
  @state()
  _stackButtons = false;

  private _singleLineInputHeight = 0;

  private _inputResize = new ResizeObserver(() => this._updateButtonStacking());

  private _updateButtonStacking() {
    const height = this._msgInput?.getBoundingClientRect().height ?? 0;
    if (height === 0) return; // hidden; nothing to measure
    if (!this._msgInput.value) {
      this._singleLineInputHeight = height;
      this._stackButtons = false;
    } else if (this._singleLineInputHeight && height > this._singleLineInputHeight + 4) {
      this._stackButtons = true;
    }
  }

  connectedCallback() {
    super.connectedCallback();
    if (this._msgInput) this._inputResize.observe(this._msgInput);
  }

  firstUpdated() {
    this._inputResize.observe(this._msgInput);
  }

  private _boundGroupStore: GroupStore | undefined;

  // Moss replaces the group store, and the foyer store with it, when groups
  // or tools change, so the view follows whichever store is current.
  willUpdate() {
    if (!this.groupStore || this.groupStore === this._boundGroupStore) return;
    const groupStore = this.groupStore;
    this._boundGroupStore = groupStore;
    this._notificationSettings = groupStore.getFoyerNotificationSettingsValue();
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
  disabled = true;

  @state()
  _notificationSettings: FoyerNotificationSettings = DEFAULT_FOYER_NOTIFICATION_SETTINGS;

  @state()
  _showNotificationSettings = false;

  private _boundCloseOnOutsideClick = this._closeOnOutsideClick.bind(this);

  private _closeOnOutsideClick(e: MouseEvent) {
    const panel = this.shadowRoot?.querySelector('.notification-settings-panel');
    const icon = this.shadowRoot?.querySelector('.notification-settings-trigger');
    if (panel && !panel.contains(e.target as Node) && !icon?.contains(e.target as Node)) {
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
    this._inputResize.disconnect();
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
        if (key != this.groupStore.foyerStore.myPubKeyB64 && status.status !== 'offline')
          agents.push(decodeHashFromBase64(key));
      }
    }
    return agents;
  }

  convertMessageText = (text: string): string => foyerMessageHtml(text);

  sendMessage = async () => {
    const payload: Payload = {
      type: 'Msg',
      text: this._msgInput.value,
      created: Date.now(),
    };
    const hashes = this.getRecipients();
    console.log('SENDING TO', hashes, this.groupStore.foyerStore);
    await this.groupStore.foyerStore.sendMessage(GROUP_STREAM, payload, hashes);
    this._msgInput.value = '';
    this.disabled = true;
    this._msgInput.focus();
  };

  /** Dictated text goes into the input for the user to edit and send. */
  appendDictation = (text: string) => {
    this._msgInput.value = appendTranscript(this._msgInput.value, text);
    this.disabled = !this._msgInput.value;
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
      width="500px"
      headerAlign="center"
      contentPadding="32px 40px"
    >
      <span slot="header" class="row" style="align-items: center; justify-content: center;">
        <sl-icon .src=${wrapPathInSvg(mdiFireplace)}></sl-icon>
        <sl-icon .src=${wrapPathInSvg(mdiChat)}></sl-icon>
        <span style="margin-left: 5px;">${msg('Hearth')}</span>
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
              'Moss keeps the messages you sent and received on this computer for 24 hours. A line in the conversation shows when you were away.',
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
    return foyerTimeline(this._messages.value, this._cuts?.value ?? []).map((item) => {
      if (item.type === 'cut') return this.renderCut(item.cuts);
      const msg = item.message;
      const isMyMessage = encodeHashToBase64(msg.from) == this.groupStore.foyerStore.myPubKeyB64;
      const msgText = this.convertMessageText((msg.payload as any).text);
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
                    ${unsafeHTML(msgText)}
                    <div class="msg-meta">
                      <span
                        class="msg-timestamp"
                        title=${`Received: ${new Date(msg.received).toLocaleTimeString()}`}
                        >${new Date(msg.payload.created).toLocaleTimeString()}</span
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
      ${this.renderFoyerInfo()}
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
              <sl-icon .src=${wrapPathInSvg(mdiFireplace)}></sl-icon>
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
              title=${msg('Notification Settings')}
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
        <div class="send-controls">
          <sl-textarea
            id="msg-input"
            class="msg-input"
            rows="1"
            resize="auto"
            @sl-input=${() => {
              this.disabled = !this._msgInput?.value;
            }}
            @keydown=${(e: KeyboardEvent) => {
              // Enter sends; Shift+Enter starts a new line; Enter that
              // confirms an IME composition belongs to the IME.
              if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
                e.preventDefault();
                this.sendMessage();
                e.stopPropagation();
              }
            }}
            placeholder=${msg('my message')}
          ></sl-textarea>
          <div class="send-buttons ${this._stackButtons ? 'stacked' : ''}">
            <moss-dictation-button
              @dictation-text=${(e: CustomEvent<string>) => this.appendDictation(e.detail)}
            ></moss-dictation-button>
            <sl-tooltip content=${msg('Send')}>
              <button
                class="moss-button send-button"
                aria-label=${msg('Send')}
                ?disabled=${this.disabled}
                @click=${() => this.sendMessage()}
              >
                <div class="column center-content" style="padding-top: 2px;">${sendIcon(18)}</div>
              </button>
            </sl-tooltip>
          </div>
        </div>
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
      .my-msg {
        align-self: flex-end;
        background-color: var(--moss-color-accent);
        color: var(--moss-color-text-on-accent);
      }
      .my-msg a {
        color: var(--moss-color-text-on-accent);
      }

      .send-controls {
        display: flex;
        justify-content: flex-end;
        /* The input grows upward with its text; the buttons stay one line
           tall at the bottom. */
        align-items: flex-end;
        padding: 5px;
        gap: 8px;
      }

      .send-buttons {
        display: flex;
        gap: 8px;
        align-items: flex-end;
        flex-shrink: 0;
      }
      /* One line of the input tall, whether side by side or stacked. */
      .send-buttons moss-dictation-button,
      .send-buttons .send-button {
        height: 40px;
        box-sizing: border-box;
      }
      .send-buttons.stacked {
        flex-direction: column;
        align-items: stretch;
      }
      .msg-input {
        flex: 1;
        min-width: 0;
      }
      .msg-input::part(textarea) {
        max-height: 9em;
        overflow-y: auto;
      }
      .send-button {
        padding: 0 11px;
        border-radius: 9px;
        flex-shrink: 0;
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
