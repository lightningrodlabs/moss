import { describe, expect, it, vi } from 'vitest';
import type { AdminWebsocket, WsClient } from '@holochain/client';

import { AdminSocketCloseInfo, makeAdminWebsocketRecoverable } from './admin-websocket.js';

const OPEN = 1;
const CLOSED = 3;

interface FakeSocket {
  readyState: number;
  addEventListener(type: 'close', listener: (e: AdminSocketCloseInfo) => void): void;
  /** Close the socket the way the browser does: flip the state, then fire the event. */
  drop(info?: Partial<AdminSocketCloseInfo>): void;
}

function fakeSocket(): FakeSocket {
  const listeners: Array<(e: AdminSocketCloseInfo) => void> = [];
  return {
    readyState: OPEN,
    addEventListener(_type, listener) {
      listeners.push(listener);
    },
    drop(info = {}) {
      this.readyState = CLOSED;
      listeners.forEach((l) => l({ code: 1006, reason: '', wasClean: false, ...info }));
    },
  };
}

/** A WsClient stand-in that answers every request with its own name while its socket is open. */
function fakeClient(name: string): WsClient & { socket: FakeSocket } {
  const socket = fakeSocket();
  return {
    socket,
    request: async (req: unknown) => {
      if (socket.readyState !== OPEN) throw new Error('Websocket is not open');
      return { from: name, req };
    },
  } as unknown as WsClient & { socket: FakeSocket };
}

/** An AdminWebsocket stand-in that, like the real one, reads `this.client` on every request. */
function fakeAdminWs(client: WsClient): AdminWebsocket & { ask(req: string): Promise<unknown> } {
  return {
    client,
    ask(req: string) {
      return this.client.request(req);
    },
  } as unknown as AdminWebsocket & { ask(req: string): Promise<unknown> };
}

describe('makeAdminWebsocketRecoverable', () => {
  it('passes requests through while the socket is open', async () => {
    const first = fakeClient('first');
    const adminWs = fakeAdminWs(first);
    const reconnect = vi.fn();
    makeAdminWebsocketRecoverable(adminWs, { reconnect });

    expect(await adminWs.ask('a')).toEqual({ from: 'first', req: 'a' });
    expect(reconnect).not.toHaveBeenCalled();
  });

  it('reconnects and answers the next request after the socket closed', async () => {
    const first = fakeClient('first');
    const second = fakeClient('second');
    const adminWs = fakeAdminWs(first);
    const reconnect = vi.fn(async () => second);
    makeAdminWebsocketRecoverable(adminWs, { reconnect });

    first.socket.drop();

    expect(await adminWs.ask('a')).toEqual({ from: 'second', req: 'a' });
    expect(adminWs.client).toBe(second);
    expect(await adminWs.ask('b')).toEqual({ from: 'second', req: 'b' });
    expect(reconnect).toHaveBeenCalledTimes(1);
  });

  it('shares one reconnect between concurrent requests', async () => {
    const first = fakeClient('first');
    const second = fakeClient('second');
    const adminWs = fakeAdminWs(first);
    const reconnect = vi.fn(async () => second);
    makeAdminWebsocketRecoverable(adminWs, { reconnect });

    first.socket.drop();
    const answers = await Promise.all([adminWs.ask('a'), adminWs.ask('b'), adminWs.ask('c')]);

    expect(answers.map((a) => (a as { from: string }).from)).toEqual([
      'second',
      'second',
      'second',
    ]);
    expect(reconnect).toHaveBeenCalledTimes(1);
  });

  it('retries the reconnect on the next request after a failed attempt', async () => {
    const first = fakeClient('first');
    const second = fakeClient('second');
    const adminWs = fakeAdminWs(first);
    const reconnect = vi
      .fn<() => Promise<WsClient>>()
      .mockRejectedValueOnce(new Error('conductor not listening'))
      .mockResolvedValueOnce(second);
    makeAdminWebsocketRecoverable(adminWs, { reconnect });

    first.socket.drop();

    await expect(adminWs.ask('a')).rejects.toThrow('conductor not listening');
    expect(await adminWs.ask('b')).toEqual({ from: 'second', req: 'b' });
  });

  it('recovers again when the replacement socket also closes', async () => {
    const first = fakeClient('first');
    const second = fakeClient('second');
    const third = fakeClient('third');
    const adminWs = fakeAdminWs(first);
    const reconnect = vi
      .fn<() => Promise<WsClient>>()
      .mockResolvedValueOnce(second)
      .mockResolvedValueOnce(third);
    makeAdminWebsocketRecoverable(adminWs, { reconnect });

    first.socket.drop();
    await adminWs.ask('a');
    second.socket.drop();

    expect(await adminWs.ask('b')).toEqual({ from: 'third', req: 'b' });
  });

  it('routes a request made on a replaced client to the live one', async () => {
    const first = fakeClient('first');
    const second = fakeClient('second');
    const adminWs = fakeAdminWs(first);
    makeAdminWebsocketRecoverable(adminWs, { reconnect: async () => second });

    first.socket.drop();
    await adminWs.ask('a');

    expect(await first.request('late')).toEqual({ from: 'second', req: 'late' });
  });

  it('reports every close with its code and reason', async () => {
    const first = fakeClient('first');
    const second = fakeClient('second');
    const adminWs = fakeAdminWs(first);
    const onClose = vi.fn();
    makeAdminWebsocketRecoverable(adminWs, { reconnect: async () => second, onClose });

    first.socket.drop({ code: 1006, reason: '', wasClean: false });
    await adminWs.ask('a');
    second.socket.drop({ code: 1001, reason: 'bye', wasClean: true });

    expect(onClose.mock.calls.map(([info]) => info)).toEqual([
      { code: 1006, reason: '', wasClean: false },
      { code: 1001, reason: 'bye', wasClean: true },
    ]);
  });
});
