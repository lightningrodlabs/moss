import { describe, expect, it } from 'vitest';
import { get } from 'svelte/store';
import { encodeHashToBase64 } from '@holochain/client';
import {
  DAY_MS,
  DEFAULT_RETENTION_DAYS,
  FoyerHistory,
  type FoyerHistoryStorage,
  foyerTimeline,
  MAX_STORED_CHARACTERS,
  MAX_STORED_MESSAGES,
  type StoredFoyer,
} from './foyer-history.js';
import type { Attachment, ImageAttachment } from './foyer-attachment.js';
import { OFFLINE_THRESHOLD, PING_AGENTS_FREQUENCY_MS } from './ping-schedule.js';
import { type Message, Stream } from './stream.js';

const ANA = new Uint8Array(39).fill(1);
const BEN = new Uint8Array(39).fill(2);
const T0 = 1_700_000_000_000;
const MINUTE = 60_000;

const message = (created: number, text = 'hi', received = created, from = ANA): Message => ({
  payload: { type: 'Msg', created, text },
  from,
  received,
});

type MemoryStorage = FoyerHistoryStorage & {
  stored?: StoredFoyer;
  alive?: number;
  days: number;
  imageMap: Map<number, ImageAttachment>;
};

function memoryStorage(): MemoryStorage {
  const imageMap = new Map<number, ImageAttachment>();
  return {
    imageMap,
    days: DEFAULT_RETENTION_DAYS,
    retentionDays() {
      return this.days;
    },
    images: {
      put: async (created, image) => void imageMap.set(created, image),
      get: async (created) => imageMap.get(created),
      keepOnly: async (created) => {
        for (const key of imageMap.keys()) if (!created.includes(key)) imageMap.delete(key);
      },
    },
    load() {
      return this.stored;
    },
    save(value) {
      this.stored = structuredClone(value);
    },
    loadLastAlive() {
      return this.alive;
    },
    saveLastAlive(value) {
      this.alive = value;
    },
  };
}

/** A foyer as one launch of Moss sees it. */
function launch(storage: FoyerHistoryStorage, now: number) {
  const stream = new Stream('_all');
  const history = new FoyerHistory(stream, storage, now);
  const receive = (m: Message) => {
    history.beat(m.received);
    stream.addMessage(m);
    history.save();
  };
  return { stream, history, receive };
}

const texts = (stream: Stream) => get(stream.messages).map((m) => (m.payload as any).text);

describe('FoyerHistory', () => {
  it('restores messages and acks after a reload, without a cut', () => {
    const storage = memoryStorage();
    const first = launch(storage, T0);
    first.receive(message(T0 + 1, 'one'));
    first.receive({ payload: { type: 'Ack', created: T0 + 1 }, from: BEN, received: T0 + 2 });

    const second = launch(storage, T0 + 5_000);
    expect(texts(second.stream)).toEqual(['one']);
    expect(get(second.stream.messages)[0].from).toEqual(ANA);
    const acks = get(second.stream.acks())[T0 + 1];
    expect(Array.from(acks.keys()).map(encodeHashToBase64)).toEqual([encodeHashToBase64(BEN)]);
    expect(get(second.history.cuts)).toEqual([]);
  });

  it('records a cut from the last sign of life to the relaunch', () => {
    const storage = memoryStorage();
    const first = launch(storage, T0);
    first.receive(message(T0 + 1));
    first.history.beat(T0 + 10_000);

    const second = launch(storage, T0 + 60 * MINUTE);
    expect(get(second.history.cuts)).toEqual([{ from: T0 + 10_000, to: T0 + 60 * MINUTE }]);
    // The cut is still there after a quick reload that follows it.
    const third = launch(storage, T0 + 60 * MINUTE + 1_000);
    expect(get(third.history.cuts)).toHaveLength(1);
  });

  it('records a cut when the computer slept while Moss was running', () => {
    const { history, receive } = launch(memoryStorage(), T0);
    receive(message(T0 + 1));
    history.beat(T0 + (OFFLINE_THRESHOLD - PING_AGENTS_FREQUENCY_MS));
    expect(get(history.cuts)).toEqual([]);
    history.beat(T0 + 30 * MINUTE);
    expect(get(history.cuts)).toEqual([
      { from: T0 + (OFFLINE_THRESHOLD - PING_AGENTS_FREQUENCY_MS), to: T0 + 30 * MINUTE },
    ]);
  });

  it('records no cut when there is no earlier message to cut from', () => {
    const storage = memoryStorage();
    launch(storage, T0);
    expect(get(launch(storage, T0 + 60 * MINUTE).history.cuts)).toEqual([]);
  });

  it('drops messages, their acks and orphaned cuts after the retention time', () => {
    const storage = memoryStorage();
    const { stream, history, receive } = launch(storage, T0);
    receive(message(T0 + 1, 'old'));
    receive({ payload: { type: 'Ack', created: T0 + 1 }, from: BEN, received: T0 + 2 });
    history.beat(T0 + 60 * MINUTE);
    receive(message(T0 + 61 * MINUTE, 'new'));

    const later = T0 + DAY_MS + MINUTE;
    const second = launch(storage, later);
    expect(texts(second.stream)).toEqual(['new']);
    expect(get(second.stream.acks())).toEqual({});
    // Only the cut after 'new' is left.
    expect(get(second.history.cuts).map((c) => c.to)).toEqual([later]);
    expect(storage.stored!.messages.map((m) => m.text)).toEqual(['new']);

    history.beat(later);
    expect(texts(stream)).toEqual(['new']);
  });

  it('keeps messages for the number of days the user picked', () => {
    const storage = memoryStorage();
    storage.days = 3;
    launch(storage, T0).receive(message(T0 + 1, 'old'));
    expect(texts(launch(storage, T0 + 3 * DAY_MS).stream)).toEqual(['old']);
    expect(texts(launch(storage, T0 + 3 * DAY_MS + 2).stream)).toEqual([]);
  });

  it('applies a new number of days while Moss runs', () => {
    const storage = memoryStorage();
    storage.days = 3;
    const { stream, history, receive } = launch(storage, T0);
    receive(message(T0 + 1, 'old'));
    history.beat(T0 + 2 * DAY_MS);
    expect(texts(stream)).toEqual(['old']);
    storage.days = 1;
    history.beat(T0 + 2 * DAY_MS + 1);
    expect(texts(stream)).toEqual([]);
  });

  it('stores only the newest messages', () => {
    const storage = memoryStorage();
    const { stream, history } = launch(storage, T0);
    for (let i = 1; i <= MAX_STORED_MESSAGES + 5; i++) stream.addMessage(message(T0 + i, `${i}`));
    history.save();
    expect(storage.stored!.messages).toHaveLength(MAX_STORED_MESSAGES);
    expect(storage.stored!.messages[0].text).toBe('6');
  });

  it('keeps the other messages when one is too long to store', () => {
    const storage = memoryStorage();
    const { receive } = launch(storage, T0);
    receive(message(T0 + 1, 'before'));
    receive(message(T0 + 2, 'x'.repeat(MAX_STORED_CHARACTERS + 1)));
    receive(message(T0 + 3, 'after'));
    expect(storage.stored?.messages.map((m) => m.text)).toEqual(['before', 'after']);
  });

  it('records a cut as soon as peers can have stopped sending', () => {
    const storage = memoryStorage();
    const { receive } = launch(storage, T0);
    receive(message(T0));
    // A peer heard from us up to one ping interval before we stopped.
    const missed = OFFLINE_THRESHOLD - PING_AGENTS_FREQUENCY_MS;
    expect(get(launch(storage, T0 + missed).history.cuts)).toEqual([]);
    storage.alive = T0;
    expect(get(launch(storage, T0 + missed + 1).history.cuts)).toHaveLength(1);
  });

  it('removes an image at launch that no stored message refers to', async () => {
    const storage = memoryStorage();
    const image: ImageAttachment = {
      kind: 'image',
      dataUrl: 'data:image/webp;base64,AAAA',
      width: 1,
      height: 1,
    };
    const { receive } = launch(storage, T0);
    const withImage = message(T0 + 1);
    (withImage.payload as any).attachment = image;
    receive(withImage);
    storage.imageMap.set(5, image);
    launch(storage, T0 + 2);
    await Promise.resolve();
    expect([...storage.imageMap.keys()]).toEqual([T0 + 1]);
  });

  it('keeps working when the storage is full or unreadable', () => {
    const fail = () => {
      throw new Error('QuotaExceededError');
    };
    const { stream, receive } = launch(
      { ...memoryStorage(), load: fail, save: fail, loadLastAlive: fail, saveLastAlive: fail },
      T0,
    );
    receive(message(T0 + 1, 'still here'));
    expect(texts(stream)).toEqual(['still here']);
  });

  it('writes nothing after it is stopped', () => {
    const storage = memoryStorage();
    const { history, receive } = launch(storage, T0);
    history.stop();
    receive(message(T0 + 1));
    expect(storage.stored).toBeUndefined();
    expect(storage.alive).toBe(T0);
  });
});

describe('FoyerHistory with images', () => {
  const image: ImageAttachment = {
    kind: 'image',
    dataUrl: 'data:image/webp;base64,AAAA',
    width: 4,
    height: 3,
  };
  const imageMessage = (created: number): Message => ({
    payload: { type: 'Msg', created, text: '[image]', attachment: image },
    from: ANA,
    received: created,
  });
  const attachments = (stream: Stream) =>
    get(stream.messages).map((m) => (m.payload.type === 'Msg' ? m.payload.attachment : null));
  const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

  it('restores a message with its image after a reload', async () => {
    const storage = memoryStorage();
    launch(storage, T0).receive(imageMessage(T0 + 1));
    const second = launch(storage, T0 + 1000);
    // A save before the image is loaded must not forget that there is one.
    second.history.save();
    await settle();
    expect(attachments(second.stream)).toEqual([image]);
    expect(attachments(launch(storage, T0 + 2000).stream)).toEqual([undefined]);
    const fourth = launch(storage, T0 + 3000);
    await settle();
    expect(attachments(fourth.stream)).toEqual([image]);
  });

  it('restores a file offer', () => {
    const storage = memoryStorage();
    const offer: Attachment = {
      kind: 'file',
      fileId: 'f',
      name: 'a.pdf',
      size: 5,
      sha256: 'a'.repeat(64),
    };
    launch(storage, T0).receive({
      payload: { type: 'Msg', created: T0 + 1, text: '[file: a.pdf]', attachment: offer },
      from: ANA,
      received: T0 + 1,
    });
    expect(attachments(launch(storage, T0 + 1000).stream)).toEqual([offer]);
  });

  it('keeps image data out of the JSON storage', () => {
    const storage = memoryStorage();
    launch(storage, T0).receive(imageMessage(T0 + 1));
    expect(storage.stored!.messages).toHaveLength(1);
    expect(JSON.stringify(storage.stored)).not.toContain('data:');
  });

  it('shows the fallback text when the image is missing from the store', async () => {
    const storage = memoryStorage();
    launch(storage, T0).receive(imageMessage(T0 + 1));
    storage.imageMap.clear();
    const second = launch(storage, T0 + 1000);
    await settle();
    expect(attachments(second.stream)).toEqual([undefined]);
    expect(texts(second.stream)).toEqual(['[image]']);
  });

  it('removes the image when its message expires', async () => {
    const storage = memoryStorage();
    const { history, receive } = launch(storage, T0);
    receive(imageMessage(T0 + 1));
    expect(storage.imageMap.size).toBe(1);
    history.beat(T0 + 2 + DAY_MS);
    await settle();
    expect(storage.imageMap.size).toBe(0);
  });
});

describe('Stream.addMessage', () => {
  it('tells a new message from one that was sent again', () => {
    const stream = new Stream('_all');
    expect(stream.addMessage(message(T0))).toBe(true);
    expect(stream.addMessage(message(T0))).toBe(false);
  });
});

describe('foyerTimeline', () => {
  const shape = (messages: Message[], cuts: { from: number; to: number }[]) =>
    foyerTimeline(messages, cuts).map((item) =>
      item.type === 'cut'
        ? `cut x${item.cuts.length}`
        : `${(item.message.payload as any).text}${item.beforeCut ? ' (before)' : ''}`,
    );

  it('marks no message when there was no cut', () => {
    expect(shape([message(T0, 'a')], [])).toEqual(['a']);
  });

  it('puts the cut between the messages around it', () => {
    expect(
      shape(
        [message(T0, 'a'), message(T0 + 100 * MINUTE, 'b')],
        [{ from: T0 + 10 * MINUTE, to: T0 + 90 * MINUTE }],
      ),
    ).toEqual(['a (before)', 'cut x1', 'b']);
  });

  it('shows a cut that nothing followed yet', () => {
    expect(shape([message(T0, 'a')], [{ from: T0 + 10 * MINUTE, to: T0 + 90 * MINUTE }])).toEqual([
      'a (before)',
      'cut x1',
    ]);
  });

  it('groups cuts with no message between them', () => {
    const cuts = [
      { from: T0 + 10 * MINUTE, to: T0 + 20 * MINUTE },
      { from: T0 + 30 * MINUTE, to: T0 + 40 * MINUTE },
    ];
    expect(shape([message(T0, 'a'), message(T0 + 100 * MINUTE, 'b')], cuts)).toEqual([
      'a (before)',
      'cut x2',
      'b',
    ]);
  });

  it('puts a message that was sent during the cut but arrived later after it', () => {
    expect(
      shape(
        [message(T0, 'a'), message(T0 + 50 * MINUTE, 'late', T0 + 95 * MINUTE)],
        [{ from: T0 + 10 * MINUTE, to: T0 + 90 * MINUTE }],
      ),
    ).toEqual(['a (before)', 'cut x1', 'late']);
  });

  it('shows no cut that starts and ends in the same minute', () => {
    const minute = new Date(2026, 11, 14, 14, 1).getTime();
    const messages = [message(minute, 'a'), message(minute + 5 * MINUTE, 'b')];
    expect(shape(messages, [{ from: minute + 1_000, to: minute + 59_000 }])).toEqual(['a', 'b']);
    expect(shape(messages, [{ from: minute + 50_000, to: minute + 70_000 }])).toEqual([
      'a (before)',
      'cut x1',
      'b',
    ]);
  });
});
