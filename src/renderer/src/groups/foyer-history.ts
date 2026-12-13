import {
  type AgentPubKeyB64,
  decodeHashFromBase64,
  encodeHashToBase64,
  HoloHashMap,
} from '@holochain/client';
import { get, type Readable, type Writable, writable } from 'svelte/store';
import { OFFLINE_THRESHOLD } from './ping-schedule.js';
import type { Message, Stream } from './stream.js';

/** How long a foyer message stays on this computer after it was received. */
export const FOYER_RETENTION_MS = 24 * 60 * 60 * 1000;
/** Limits that keep one busy foyer from filling the browser storage all settings share. */
export const MAX_STORED_MESSAGES = 500;
export const MAX_STORED_CHARACTERS = 200_000;

/** A time span in which this Moss could not receive foyer messages. */
export type FoyerCut = { from: number; to: number };

export type StoredFoyer = {
  messages: { created: number; text: string; from: AgentPubKeyB64; received: number }[];
  acks: [created: number, agents: AgentPubKeyB64[]][];
  cuts: FoyerCut[];
};

export interface FoyerHistoryStorage {
  load(): StoredFoyer | undefined;
  save(value: StoredFoyer): void;
  loadLastAlive(): number | undefined;
  saveLastAlive(value: number): void;
}

/**
 * Keeps one foyer stream on this computer for a limited time, and records the
 * cuts: the spans in which Moss was not running or the computer was asleep.
 * Messages sent during a cut are not recoverable, so the cut is the only trace
 * that something can be missing.
 */
export class FoyerHistory {
  private _cuts: Writable<FoyerCut[]> = writable([]);
  cuts: Readable<FoyerCut[]> = this._cuts;
  private lastAlive: number | undefined;
  private stopped = false;

  constructor(
    private stream: Stream,
    private storage: FoyerHistoryStorage,
    now: number = Date.now(),
  ) {
    this.guarded(() => this.restore(storage.load()));
    this.guarded(() => {
      this.lastAlive = storage.loadLastAlive();
    });
    this.beat(now);
  }

  /**
   * Call this regularly, and before each received message. A long silence
   * between two calls means that Moss could not receive anything in between.
   * Peers stop sending to us after OFFLINE_THRESHOLD, so a shorter silence
   * loses nothing.
   */
  beat(now: number = Date.now()) {
    if (this.stopped) return;
    const last = this.lastAlive;
    this.lastAlive = now;
    this.guarded(() => this.storage.saveLastAlive(now));
    const isCut = last !== undefined && now - last > OFFLINE_THRESHOLD;
    if (isCut) this._cuts.update((cuts) => [...cuts, { from: last, to: now }]);
    const expired = this.stream.removeReceivedBefore(now - FOYER_RETENTION_MS);
    if (isCut || expired) this.save();
  }

  save() {
    if (this.stopped) return;
    const messages = get(this.stream.messages);
    // A cut separates messages, so it means nothing without an earlier one.
    const cuts = get(this._cuts);
    const kept = cuts.filter((cut) => messages.some((m) => m.received <= cut.from));
    if (kept.length !== cuts.length) this._cuts.set(kept);
    this.guarded(() => this.storage.save(toStored(this.stream, kept)));
  }

  stop() {
    this.stopped = true;
  }

  private restore(stored: StoredFoyer | undefined) {
    if (!stored) return;
    for (const { created, text, from, received } of stored.messages) {
      this.stream.addMessage({
        payload: { type: 'Msg', created, text },
        from: decodeHashFromBase64(from),
        received,
      });
    }
    for (const [created, agents] of stored.acks) {
      for (const agent of agents) {
        this.stream.addMessage({
          payload: { type: 'Ack', created },
          from: decodeHashFromBase64(agent),
          received: created,
        });
      }
    }
    this._cuts.set(stored.cuts);
  }

  /** The foyer must work without its history, for example when the storage is full. */
  private guarded(action: () => void) {
    try {
      action();
    } catch (e) {
      console.warn('Foyer history storage failed:', e);
    }
  }
}

function toStored(stream: Stream, cuts: FoyerCut[]): StoredFoyer {
  const messages: StoredFoyer['messages'] = [];
  const acks: StoredFoyer['acks'] = [];
  const allAcks: Record<number, HoloHashMap<Uint8Array, boolean>> = get(stream.acks());
  let characters = 0;
  for (const { payload, from, received } of [...get(stream.messages)].reverse()) {
    if (payload.type !== 'Msg') continue;
    characters += payload.text.length;
    if (messages.length >= MAX_STORED_MESSAGES || characters > MAX_STORED_CHARACTERS) break;
    const { created, text } = payload;
    messages.unshift({ created, text, from: encodeHashToBase64(from), received });
    const ack = allAcks[created];
    if (ack) acks.unshift([created, Array.from(ack.keys()).map((a) => encodeHashToBase64(a))]);
  }
  return { messages, acks, cuts };
}

export type FoyerTimelineItem =
  | { type: 'message'; message: Message; beforeCut: boolean }
  | { type: 'cut'; cuts: FoyerCut[] };

/**
 * Places the cuts between the messages. A message that was sent during a cut
 * but arrived later goes after it, because it was received after it. Cuts with
 * no message between them share one item.
 */
export function foyerTimeline(messages: Message[], cuts: FoyerCut[]): FoyerTimelineItem[] {
  const items: FoyerTimelineItem[] = [];
  let next = 0;
  let lastCutIndex = -1;
  const placeCuts = (until: number) => {
    const due: FoyerCut[] = [];
    while (next < cuts.length && cuts[next].to <= until) due.push(cuts[next++]);
    if (due.length === 0 || items.length === 0) return;
    lastCutIndex = items.length;
    items.push({ type: 'cut', cuts: due });
  };
  for (const message of messages) {
    placeCuts(message.received);
    items.push({ type: 'message', message, beforeCut: false });
  }
  placeCuts(Infinity);
  return items.map((item, i) =>
    item.type === 'message' && i < lastCutIndex ? { ...item, beforeCut: true } : item,
  );
}
