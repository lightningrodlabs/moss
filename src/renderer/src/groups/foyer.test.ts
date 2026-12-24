import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { get, readable } from 'svelte/store';
import { encodeHashToBase64, type AgentPubKey } from '@holochain/client';
import { FoyerStore, GROUP_STREAM } from './foyer.js';
import type { Payload } from './stream.js';

const ANA = new Uint8Array(39).fill(1);
const BEN = new Uint8Array(39).fill(2);
const NAMES = new Map([
  [encodeHashToBase64(ANA), 'Ana'],
  [encodeHashToBase64(BEN), 'Ben'],
]);

const complete = <T>(value: T) => readable({ status: 'complete' as const, value });
const profile = (agent: AgentPubKey) =>
  complete({ entry: { nickname: NAMES.get(encodeHashToBase64(agent)) } });

/** Members that exchange foyer signals in memory, after a short delay. */
function network() {
  const listeners = new Map<string, Set<(signal: unknown) => void>>();
  const sent: { from: AgentPubKey; payload: Payload }[] = [];
  const open: FoyerStore[] = [];

  const join = (me: AgentPubKey) => {
    const notified: { notification_type: string }[] = [];
    const heardFrom: AgentPubKey[] = [];
    const mine = new Set<(signal: unknown) => void>();
    listeners.set(encodeHashToBase64(me), mine);
    const client = {
      myPubKey: me,
      on: (_name: string, listener: (signal: unknown) => void) => {
        mine.add(listener);
        return () => mine.delete(listener);
      },
      callZome: async ({ payload }: any) => {
        sent.push({ from: me, payload: JSON.parse(payload.content) });
        for (const agent of payload.agents) {
          setTimeout(() => {
            listeners.get(encodeHashToBase64(agent))?.forEach((listener) =>
              listener({
                type: 'app',
                value: {
                  payload: {
                    type: 'Message',
                    from: me,
                    stream_id: payload.streamId,
                    content: payload.content,
                  },
                },
              }),
            );
          }, 50);
        }
      },
    };
    const groupStore = {
      groupDnaHash: new Uint8Array(39).fill(9),
      getFoyerNotificationSettingsValue: () => ({ mentions: 'high', allMessages: 'low' }),
      peerHeardFrom: (agent: AgentPubKey) => void heardFrom.push(agent),
      mossStore: {
        dashboardState: () => readable({ viewType: 'personal' }),
        handleNotification: async (_from: unknown, [n]: { notification_type: string }[]) =>
          void notified.push(n),
        persistedStore: {
          foyerHistory: () => ({
            load: () => undefined,
            save: () => {},
            loadLastAlive: () => undefined,
            saveLastAlive: () => {},
            retentionDays: () => 1,
            images: { put: async () => {}, get: async () => undefined, keepOnly: async () => {} },
          }),
        },
      },
    };
    const profiles = { profiles: { get: profile }, myProfile: profile(me) };
    const store = new FoyerStore(
      groupStore as any,
      undefined,
      profiles as any,
      client as any,
      [] as any,
      'foyer',
    );
    open.push(store);
    return { store, notified, heardFrom, texts: () => textsOf(store) };
  };
  return { join, sent, close: () => open.forEach((store) => store.cleanup()) };
}

const textsOf = (store: FoyerStore) =>
  get(get(store.streams)[GROUP_STREAM].messages).map((m) => (m.payload as { text: string }).text);

const message = (text: string, created = Date.now()): Payload => ({ type: 'Msg', created, text });

describe('FoyerStore', () => {
  let net: ReturnType<typeof network>;
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('window', { electronAPI: { isMainWindowFocused: async () => true } });
    vi.spyOn(console, 'log').mockImplementation(() => {});
    net = network();
  });
  afterEach(() => {
    net.close();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  const copies = (text: string) =>
    net.sent.filter(({ payload }) => payload.type === 'Msg' && payload.text === text).length;

  it('sends each message of a lively exchange only once', async () => {
    const ana = net.join(ANA);
    const ben = net.join(BEN);
    for (let i = 0; i < 5; i++) {
      void ana.store.sendMessage(GROUP_STREAM, message(`a${i}`, 100 + i), [BEN]);
      void ben.store.sendMessage(GROUP_STREAM, message(`b${i}`, 200 + i), [ANA]);
    }
    await vi.advanceTimersByTimeAsync(60_000);
    expect(ana.texts()).toHaveLength(10);
    expect(ben.texts()).toHaveLength(10);
    expect(net.sent.filter(({ payload }) => payload.type === 'Msg')).toHaveLength(10);
  });

  it('sends a message again to a peer that was reloading', async () => {
    const ana = net.join(ANA);
    void ana.store.sendMessage(GROUP_STREAM, message('missed'), [BEN]);
    await vi.advanceTimersByTimeAsync(3000);
    const ben = net.join(BEN);
    await ben.store.announceTo(ANA);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(ben.texts()).toEqual(['missed']);
    expect(copies('missed')).toBe(2);
  });

  it('notifies once, and says whether the member was mentioned', async () => {
    const ana = net.join(ANA);
    const ben = net.join(BEN);
    const mention = message('hi @ben', 1);
    await ana.store.sendMessage(GROUP_STREAM, mention, [BEN]);
    await ana.store.sendMessage(GROUP_STREAM, message('hi @benno', 2), [BEN]);
    await vi.advanceTimersByTimeAsync(1000);
    await ana.store.client.sendMessage(GROUP_STREAM, mention, [BEN]);
    await vi.advanceTimersByTimeAsync(1000);
    expect(ben.notified.map((n) => n.notification_type)).toEqual(['mention', 'message']);
    expect(ana.notified).toEqual([]);
  });

  it('reports the sender of a message as heard from', async () => {
    const ana = net.join(ANA);
    const ben = net.join(BEN);
    await ana.store.sendMessage(GROUP_STREAM, message('hello'), [BEN]);
    await vi.advanceTimersByTimeAsync(1000);
    expect(ben.heardFrom).toContainEqual(ANA);
  });

  it('is silent after cleanup', async () => {
    const ana = net.join(ANA);
    const ben = net.join(BEN);
    ben.store.cleanup();
    await ana.store.sendMessage(GROUP_STREAM, message('late'), [BEN]);
    await vi.advanceTimersByTimeAsync(1000);
    expect(ben.texts()).toEqual([]);
    expect(net.sent).toHaveLength(1);
  });
});
