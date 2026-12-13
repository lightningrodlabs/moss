import { AgentPubKey, HoloHashMap } from '@holochain/client';
import { get, writable, type Readable, type Writable, derived } from 'svelte/store';
import type { Attachment } from './foyer-attachment.js';

export type Msg = {
  created: number;
  text: string;
  attachment?: Attachment;
};

export type Payload =
  | ({ type: 'Msg' } & Msg)
  | ({ type: 'Ack' } & { created: number })
  | ({ type: 'Ping' } & { created: number });

export type Message = {
  payload: Payload;
  from: AgentPubKey;
  received: number;
};

export class Stream {
  _store = {};
  private store: Writable<Message[]> = writable([]);
  messages: Readable<Message[]>;
  _acks: Writable<Record<number, HoloHashMap<AgentPubKey, boolean>>> = writable({});
  constructor(public id: string) {
    this.messages = derived(this.store, (s) =>
      s.sort((a, b) => a.payload.created - b.payload.created),
    );
  }
  acks() {
    return derived(this._acks, (store) => store);
  }
  /** Returns whether the message adds something new; a peer can send the same one again. */
  addMessage(message: Message): boolean {
    if (message.payload.type == 'Ack') {
      this._acks.update((acks) => {
        let ack = acks[message.payload.created];
        if (!ack) {
          ack = new HoloHashMap();
          acks[message.payload.created] = ack;
        }
        ack.set(message.from, true);
        return acks;
      });
    } else if (message.payload.type == 'Msg') {
      if (!(message.payload.created in this._store)) {
        this._store[message.payload.created] = message;
        this.store.update((messages) => {
          messages.push(message);
          return messages;
        });
        return true;
      }
    }
    return false;
  }
  /** Completes a message whose attachment was loaded after its text. */
  setAttachment(created: number, attachment: Attachment) {
    const message: Message | undefined = this._store[created];
    if (message?.payload.type !== 'Msg') return;
    message.payload.attachment = attachment;
    this.store.update((messages) => messages);
  }
  /** Returns whether any message was removed. */
  removeReceivedBefore(time: number): boolean {
    const expired = get(this.store).filter((m) => m.received < time);
    if (expired.length === 0) return false;
    for (const { payload } of expired) delete this._store[payload.created];
    this._acks.update((acks) => {
      for (const { payload } of expired) delete acks[payload.created];
      return acks;
    });
    this.store.update((messages) => messages.filter((m) => m.received >= time));
    return true;
  }
  findMessage(msgId: number) {
    return this._store[msgId];
  }
}
