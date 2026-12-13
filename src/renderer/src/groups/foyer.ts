import {
  type AppClient,
  type AgentPubKeyB64,
  type RoleName,
  encodeHashToBase64,
  type AgentPubKey,
  InstalledAppId,
  RoleNameCallZomeRequest,
  AppAuthenticationToken,
  HoloHashMap,
} from '@holochain/client';
import { msg } from '@lit/localize';
import type { ProfilesStore } from '@holochain-open-dev/profiles';
import {
  type Writable,
  writable,
  get,
  type Readable,
  readable,
  toPromise,
} from '@holochain-open-dev/stores';
import { type Message, Stream, type Payload } from './stream';
import { derived } from 'svelte/store';
import { FrameNotification, GroupProfile } from '@theweave/api';
import { GroupStore } from './group-store';
import { parseAttachment } from './foyer-attachment';
import { FoyerHistory } from './foyer-history';
import { mentions } from './elements/foyer-mentions';

export const time = readable(Date.now(), function start(set) {
  const interval = setInterval(() => {
    set(Date.now());
  }, 1000);

  return function stop() {
    clearInterval(interval);
  };
});

const ZOME_NAME = 'foyer';
const HEARTBEAT_MS = 5000;
/** The stream that every member of the group is in. */
export const GROUP_STREAM = '_all';

export class FoyerClient {
  constructor(
    public client: AppClient,
    public roleName,
    public zomeName = ZOME_NAME,
  ) {}

  get myPubKey(): AgentPubKey {
    return this.client.myPubKey;
  }

  get installedAppId(): InstalledAppId {
    return this.client.installedAppId;
  }

  async sendMessage(streamId: string, payload: Payload, agents: AgentPubKey[]) {
    await this.callZome('send_message', {
      streamId,
      content: JSON.stringify(payload),
      agents,
    });
  }
  private callZome(fn_name: string, payload: any) {
    const req: RoleNameCallZomeRequest = {
      role_name: this.roleName,
      zome_name: this.zomeName,
      fn_name,
      payload,
    };
    return this.client.callZome(req);
  }
}

export class FoyerStore {
  myPubKeyB64: AgentPubKeyB64;
  updating = false;
  client: FoyerClient;
  streams: Writable<{ [key: string]: Stream }> = writable({});
  lastSeen: Writable<HoloHashMap<AgentPubKey, number>> = writable(new HoloHashMap());
  lastActivity: Writable<{ [key: string]: number }> = writable({});
  expectations: HoloHashMap<AgentPubKey, Array<number>> = new HoloHashMap();
  /** What the group stream keeps on this computer across reloads and restarts. */
  history: FoyerHistory;
  private _heartbeat: ReturnType<typeof setInterval>;
  private _signalUnsub: () => void;
  private _activeAgents: HoloHashMap<AgentPubKey, boolean> = new HoloHashMap();
  agentActive: Readable<HoloHashMap<AgentPubKey, boolean>> = derived(time, ($time) => {
    Array.from(get(this.lastSeen).entries()).forEach(([agent, lastSeen]) =>
      this._activeAgents.set(agent, $time - lastSeen < 31000),
    );
    return this._activeAgents;
  });

  async sendMessage(streamId: string, payload: Payload, agents: AgentPubKey[]) {
    console.log(
      'Sending Message to',
      agents.map((agent) => encodeHashToBase64(agent)),
    );
    this.addMessageToStream(streamId, {
      payload,
      from: this.client.myPubKey,
      received: Date.now(),
    });
    for (const agent of agents) {
      let messageList: Array<number> = this.expectations.get(agent)!;
      if (!messageList) {
        messageList = [];
      }
      messageList.push(payload.created);
      this.expectations.set(agent, messageList);
    }
    await this.client.sendMessage(streamId, payload, agents);
  }

  /**
   * Tells a peer that we can receive messages again. A peer that sent us
   * messages we did not confirm sends them again when it hears from us.
   */
  async announceTo(agent: AgentPubKey) {
    await this.client.sendMessage(GROUP_STREAM, { type: 'Ping', created: Date.now() }, [agent]);
  }

  cleanup() {
    clearInterval(this._heartbeat);
    this._signalUnsub();
    this.history.stop();
  }

  newStream(streamId: string): Stream {
    const stream = new Stream(streamId);
    this.streams.update((s) => {
      s[streamId] = stream;
      return s;
    });
    return stream;
  }
  zapStream(streamId: string) {
    this.streams.update((s) => {
      delete s[streamId];
      return s;
    });
  }

  async addMessageToStream(streamId: string, message: Message) {
    if (message.payload.type != 'Ping') {
      this.lastActivity.update((l) => {
        l[streamId] = message.received;
        return l;
      });
    }
    this.lastSeen.update((l) => {
      l.set(message.from, message.received);
      return l;
    });
    let stream = get(this.streams)[streamId];
    if (!stream) {
      stream = this.newStream(streamId);
    }

    if (streamId === GROUP_STREAM) this.history.beat(message.received);
    const isNew = stream.addMessage(message);
    if (streamId === GROUP_STREAM && message.payload.type != 'Ping') this.history.save();
    if (message.payload.type == 'Msg') {
      const b64From = encodeHashToBase64(message.from);

      if (b64From != this.myPubKeyB64) {
        const senderProfile = await toPromise(this.profilesStore.profiles.get(message.from)!);
        const senderNickname = senderProfile ? senderProfile.entry.nickname : b64From;
        const myProfile = await toPromise(this.profilesStore.myProfile);
        const myNickname = myProfile?.entry.nickname ?? '';

        const amIMentioned = mentions(message.payload.text, myNickname);

        // Get the user's notification settings for this group's foyer
        const settings = this.groupStore.getFoyerNotificationSettingsValue();

        // Determine urgency based on whether user is mentioned
        const messageUrgency = amIMentioned ? settings.mentions : settings.allMessages;

        // Skip notification entirely if urgency is 'none', or if a peer sent the message again
        if (isNew && messageUrgency !== 'none') {
          const urgency = messageUrgency;
          // Send OS notification for high urgency only
          const sendOSNotification = urgency === 'high';

          // Only suppress unread count if the foyer is currently visible:
          // window is focused AND user is on this group's home page (no applet open)
          const mainWindowFocused = await window.electronAPI.isMainWindowFocused();
          const dashboardState = get(this.groupStore.mossStore.dashboardState());
          const foyerVisible =
            mainWindowFocused &&
            dashboardState.viewType === 'group' &&
            encodeHashToBase64(dashboardState.groupHash) ===
              encodeHashToBase64(this.groupStore.groupDnaHash) &&
            !dashboardState.appletHash;

          const notification: FrameNotification = {
            title: `${msg('from')} ${senderNickname}`,
            body: message.payload.text,
            notification_type: amIMentioned ? 'mention' : 'message',
            icon_src: undefined,
            urgency,
            fromAgent: message.from,
            timestamp: message.payload.created,
          };

          // Use the unified notification handler (ephemeral - not persisted)
          await this.groupStore.mossStore.handleNotification(
            { type: 'group', groupDnaHash: encodeHashToBase64(this.groupStore.groupDnaHash) },
            [notification],
            {
              persist: false, // foyer messages are ephemeral
              showInFeed: true,
              updateUnreadCount: !foyerVisible,
              sendOSNotification: sendOSNotification && !mainWindowFocused,
              playSound: !foyerVisible,
              sourceName: `${this.groupProfile?.name || ''} ${msg('Hearth')}`,
            },
          );
        }

        await this.client.sendMessage(streamId, { type: 'Ack', created: message.payload.created }, [
          message.from,
        ]);
      }
    }
  }

  static async create(
    groupStore: GroupStore,
    profilesStore: ProfilesStore,
    clientIn: AppClient,
    authenticationToken: AppAuthenticationToken,
    roleName: RoleName,
    zomeName: string = ZOME_NAME,
  ) {
    let groupProfile: undefined | GroupProfile = undefined;
    groupProfile = await toPromise(groupStore.groupProfile);
    return new FoyerStore(
      groupStore,
      groupProfile,
      profilesStore,
      clientIn,
      authenticationToken,
      roleName,
      zomeName,
    );
  }

  constructor(
    protected groupStore: GroupStore,
    protected groupProfile: GroupProfile | undefined,
    public profilesStore: ProfilesStore,
    protected clientIn: AppClient,
    protected authenticationToken: AppAuthenticationToken,
    protected roleName: RoleName,
    protected zomeName: string = ZOME_NAME,
  ) {
    this.client = new FoyerClient(clientIn, this.roleName, this.zomeName);

    this.history = new FoyerHistory(
      this.newStream(GROUP_STREAM),
      groupStore.mossStore.persistedStore.foyerHistory(encodeHashToBase64(groupStore.groupDnaHash)),
    );
    this._heartbeat = setInterval(() => this.history.beat(), HEARTBEAT_MS);

    this._signalUnsub = this.client.client.on('signal', async (sig) => {
      if (sig.type !== 'app') return;
      const signal = sig.value.payload;
      // @ts-ignore
      if (signal.type == 'Message') {
        // @ts-ignore
        const from: AgentPubKey = signal.from;
        // @ts-ignore
        const streamId = signal.stream_id;
        // @ts-ignore
        const payload: Payload = JSON.parse(signal.content);
        if (payload.type === 'Msg') payload.attachment = parseAttachment(payload.attachment);
        const message: Message = {
          payload,
          from,
          received: Date.now(),
        };
        this.addMessageToStream(streamId, message);
        let messageList = this.expectations.get(message.from);
        if (messageList) {
          if (payload.type == 'Ack') {
            const idx = messageList.findIndex((created) => created == payload.created);
            if (idx >= 0) {
              messageList.splice(idx, 1);
              this.expectations.set(message.from, messageList);
            }
          }
          // we just received a message from someone who we are expecting
          // to have acked something but they haven't so we retry to send the message
          if (messageList.length > 0) {
            const streams = Object.values(get(this.streams));
            for (const msgId of messageList) {
              for (const stream of streams) {
                const msg = stream.findMessage(msgId);
                if (msg) {
                  console.log('Resending', msg);
                  await this.client.sendMessage(stream.id, msg.payload, [message.from]);
                }
              }
            }
          }
        }
      }
    });

    this.myPubKeyB64 = encodeHashToBase64(this.client.myPubKey);
  }
}
