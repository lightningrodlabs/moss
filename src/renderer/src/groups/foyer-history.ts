import {
  type AgentPubKeyB64,
  decodeHashFromBase64,
  encodeHashToBase64,
  HoloHashMap,
} from '@holochain/client';
import { get, type Readable, type Writable, writable } from 'svelte/store';
import type { FileOffer, ImageAttachment } from './foyer-attachment.js';
import { OFFLINE_THRESHOLD, PING_AGENTS_FREQUENCY_MS } from './ping-schedule.js';
import type { Message, Stream } from './stream.js';

export const DAY_MS = 24 * 60 * 60 * 1000;
/** How many days a foyer message stays on this computer after it was received. */
export const DEFAULT_RETENTION_DAYS = 1;
export const MAX_RETENTION_DAYS = 30;
/** Limits that keep one busy foyer from filling the browser storage all settings share. */
export const MAX_STORED_MESSAGES = 500;
export const MAX_STORED_CHARACTERS = 200_000;
export const MAX_STORED_IMAGES = 100;

/**
 * Peers stop sending to us OFFLINE_THRESHOLD after they last heard from us,
 * which can be one ping before our last sign of life.
 */
const MAX_HARMLESS_SILENCE_MS = OFFLINE_THRESHOLD - PING_AGENTS_FREQUENCY_MS;

/** A time span in which this Moss could not receive foyer messages. */
export type FoyerCut = { from: number; to: number };

export type StoredFoyer = {
  messages: {
    created: number;
    text: string;
    from: AgentPubKeyB64;
    received: number;
    /** The image itself is in `FoyerHistoryStorage.images`. */
    hasImage?: true;
    file?: FileOffer;
  }[];
  acks: [created: number, agents: AgentPubKeyB64[]][];
  cuts: FoyerCut[];
};

export interface FoyerHistoryStorage {
  load(): StoredFoyer | undefined;
  save(value: StoredFoyer): void;
  loadLastAlive(): number | undefined;
  saveLastAlive(value: number): void;
  /** The user can change this while the foyer is in use. */
  retentionDays(): number;
  /** Images by the time their message was created. */
  images: {
    put(created: number, image: ImageAttachment): Promise<void>;
    get(created: number): Promise<ImageAttachment | undefined>;
    keepOnly(created: number[]): Promise<void>;
  };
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
  private retentionDays = DEFAULT_RETENTION_DAYS;
  /** Messages whose image is in the image store, including those not loaded yet. */
  private withImage = new Set<number>();

  constructor(
    private stream: Stream,
    private storage: FoyerHistoryStorage,
    now: number = Date.now(),
  ) {
    this.guarded(() => {
      this.restore(storage.load());
      storage.images.keepOnly([...this.withImage]).catch(storageFailed);
    });
    this.guarded(() => {
      this.lastAlive = storage.loadLastAlive();
    });
    this.beat(now);
  }

  /**
   * Call this regularly, and before each received message. A long silence
   * between two calls means that Moss could not receive anything in between.
   * After a shorter silence, peers send again what we did not confirm.
   */
  beat(now: number = Date.now()) {
    if (this.stopped) return;
    const last = this.lastAlive;
    this.lastAlive = now;
    this.guarded(() => this.storage.saveLastAlive(now));
    const isCut = last !== undefined && now - last > MAX_HARMLESS_SILENCE_MS;
    if (isCut) this._cuts.update((cuts) => [...cuts, { from: last, to: now }]);
    this.guarded(() => {
      this.retentionDays = this.storage.retentionDays();
    });
    const expired = this.stream.removeReceivedBefore(now - this.retentionDays * DAY_MS);
    if (isCut || expired) this.save();
  }

  save() {
    if (this.stopped) return;
    const messages = get(this.stream.messages);
    // A cut separates messages, so it means nothing without an earlier one.
    const cuts = get(this._cuts);
    const kept = cuts.filter((cut) => messages.some((m) => m.received <= cut.from));
    if (kept.length !== cuts.length) this._cuts.set(kept);
    this.saveImages();
    const stored = toStored(this.stream, kept, this.withImage);
    this.guarded(() => this.storage.save(stored));
  }

  private saveImages() {
    const { images } = this.storage;
    const created: number[] = [];
    for (const { payload } of get(this.stream.messages)) {
      if (payload.type !== 'Msg') continue;
      if (payload.attachment?.kind === 'image' && !this.withImage.has(payload.created)) {
        this.withImage.add(payload.created);
        images.put(payload.created, payload.attachment).catch(storageFailed);
      }
      if (this.withImage.has(payload.created)) created.push(payload.created);
    }
    const kept = new Set(created.slice(-MAX_STORED_IMAGES));
    if (kept.size === this.withImage.size) return;
    this.withImage = kept;
    images.keepOnly([...kept]).catch(storageFailed);
  }

  stop() {
    this.stopped = true;
  }

  private restore(stored: StoredFoyer | undefined) {
    if (!stored) return;
    for (const { created, text, from, received, hasImage, file } of stored.messages) {
      this.stream.addMessage({
        payload: { type: 'Msg', created, text, attachment: file },
        from: decodeHashFromBase64(from),
        received,
      });
      if (hasImage) this.restoreImage(created);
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

  private restoreImage(created: number) {
    this.withImage.add(created);
    this.storage.images
      .get(created)
      .then((image) => {
        if (image) this.stream.setAttachment(created, image);
      })
      .catch(storageFailed);
  }

  /** The foyer must work without its history, for example when the storage is full. */
  private guarded(action: () => void) {
    try {
      action();
    } catch (e) {
      storageFailed(e);
    }
  }
}

function storageFailed(e: unknown) {
  console.warn('Foyer history storage failed:', e);
}

function toStored(stream: Stream, cuts: FoyerCut[], withImage: Set<number>): StoredFoyer {
  const messages: StoredFoyer['messages'] = [];
  const acks: StoredFoyer['acks'] = [];
  const allAcks: Record<number, HoloHashMap<Uint8Array, boolean>> = get(stream.acks());
  let characters = 0;
  for (const { payload, from, received } of [...get(stream.messages)].reverse()) {
    if (payload.type !== 'Msg' || payload.text.length > MAX_STORED_CHARACTERS) continue;
    characters += payload.text.length;
    if (messages.length >= MAX_STORED_MESSAGES || characters > MAX_STORED_CHARACTERS) break;
    const { created, text } = payload;
    messages.unshift({
      created,
      text,
      from: encodeHashToBase64(from),
      received,
      ...(withImage.has(created) ? { hasImage: true as const } : {}),
      ...(payload.attachment?.kind === 'file' ? { file: payload.attachment } : {}),
    });
    const ack = allAcks[created];
    if (ack) acks.unshift([created, Array.from(ack.keys()).map((a) => encodeHashToBase64(a))]);
  }
  return { messages, acks, cuts };
}

export type FoyerTimelineItem =
  | { type: 'message'; message: Message; beforeCut: boolean }
  | { type: 'cut'; cuts: FoyerCut[] };

const MINUTE_MS = 60_000;

/** Cuts show clock times in minutes, so a shorter one would start and end at the same time. */
const isWithinOneMinute = ({ from, to }: FoyerCut) =>
  Math.floor(from / MINUTE_MS) === Math.floor(to / MINUTE_MS);

/**
 * Places the cuts between the messages. A message that was sent during a cut
 * but arrived later goes after it, because it was received after it. Cuts with
 * no message between them share one item. Cuts within one minute are left out.
 */
export function foyerTimeline(messages: Message[], allCuts: FoyerCut[]): FoyerTimelineItem[] {
  const cuts = allCuts.filter((cut) => !isWithinOneMinute(cut));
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
