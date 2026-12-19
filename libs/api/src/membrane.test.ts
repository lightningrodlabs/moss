import { describe, expect, it } from 'vitest';

import { createMembraneApi } from './membrane';
import { fakeServiceTransport } from './services';

describe('createMembraneApi', () => {
  it('maps each method to one membrane service call', async () => {
    const t = fakeServiceTransport({
      reply: (c) =>
        c.op === 'publish'
          ? { url: 'https://gw/g/g1/home' }
          : c.op === 'pull-inbox'
            ? { items: [], cursor: 'c1' }
            : [],
    });
    const m = createMembraneApi(t);
    await expect(m.publish('t1', 'home', { title: 'x', sections: [] })).resolves.toEqual({
      url: 'https://gw/g/g1/home',
    });
    await expect(m.pullInbox('t1', 'c0')).resolves.toEqual({ items: [], cursor: 'c1' });
    await m.ackInbox('t1', ['a']);
    expect(t.calls.map((c) => [c.service, c.op, c.args])).toEqual([
      [
        'membrane',
        'publish',
        { targetId: 't1', page: 'home', snapshot: { title: 'x', sections: [] } },
      ],
      ['membrane', 'pull-inbox', { targetId: 't1', after: 'c0' }],
      ['membrane', 'ack-inbox', { targetId: 't1', ids: ['a'] }],
    ]);
  });

  it('rejects a malformed publish reply', async () => {
    const m = createMembraneApi(fakeServiceTransport({ reply: () => ({}) }));
    await expect(m.publish('t1', 'home', { title: 'x', sections: [] })).rejects.toThrow(/Bad/);
  });
});
