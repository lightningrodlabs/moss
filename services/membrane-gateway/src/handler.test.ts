import { describe, expect, it } from 'vitest';

import { createGateway, escapeHtml } from './handler';
import { MemoryStorage } from './storage';

const KEY = 'k-123';
const BASE = 'https://gw.example.org';

function gateway(limits = {}, clock?: () => number, newId?: () => string) {
  let t = 1_000;
  let n = 0;
  return createGateway({
    storage: new MemoryStorage(),
    groups: JSON.parse(JSON.stringify({ g1: KEY })) as Record<string, string>,
    now: clock ?? (() => (t += 10)),
    newId: newId ?? (() => `id${++n}`),
    limits,
  });
}

const auth = { authorization: `Bearer ${KEY}` };
const snapshot = {
  title: 'Weekly <b>news</b>',
  sections: [{ heading: 'Plans', text: 'Build <script>alert(1)</script>' }],
  acceptSubmissions: true,
};

async function publish(gw: ReturnType<typeof gateway>, body: unknown = snapshot, headers = auth) {
  return gw.fetch(
    new Request(`${BASE}/api/groups/g1/pages/home`, {
      method: 'PUT',
      headers,
      body: JSON.stringify(body),
    }),
  );
}

async function submit(gw: ReturnType<typeof gateway>, body: unknown, address = '1.2.3.4') {
  return gw.fetch(
    new Request(`${BASE}/g/g1/inbox`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    }),
    address,
  );
}

describe('membrane gateway: publishing', () => {
  it('publishes with the group key and serves the page with all text escaped', async () => {
    const gw = gateway();
    const res = await publish(gw);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ url: `${BASE}/g/g1/home` });
    const page = await gw.fetch(new Request(`${BASE}/g/g1/home`));
    const html = await page.text();
    expect(html).toContain('Weekly &lt;b&gt;news&lt;/b&gt;');
    expect(html).not.toContain('<script>');
    expect(page.headers.get('content-security-policy')).toContain("default-src 'none'");
    expect(html).toContain('<form method="post" action="/g/g1/inbox">');
  });

  it('serves the snapshot as JSON', async () => {
    const gw = gateway();
    await publish(gw);
    const res = await gw.fetch(new Request(`${BASE}/g/g1/home.json`));
    expect((await res.json()).title).toBe(snapshot.title);
  });

  it('refuses a publish without the right key', async () => {
    const gw = gateway();
    expect((await publish(gw, snapshot, { authorization: 'Bearer wrong' })).status).toBe(401);
    expect((await gw.fetch(new Request(`${BASE}/g/g1/home`))).status).toBe(404);
  });

  it('refuses a malformed or too large snapshot', async () => {
    const gw = gateway({ snapshotBytes: 100 });
    expect((await publish(gw, { title: 3, sections: [] })).status).toBe(400);
    expect((await publish(gw, { title: 'x', sections: [{ text: 'y'.repeat(200) }] })).status).toBe(
      413,
    );
  });

  it('answers 404 for a group the gateway does not host', async () => {
    const gw = gateway();
    expect((await gw.fetch(new Request(`${BASE}/g/other/home`))).status).toBe(404);
  });
});

describe('membrane gateway: inbox', () => {
  it('takes public submissions and lets members pull and acknowledge them', async () => {
    const gw = gateway();
    expect((await submit(gw, { name: 'Ana', text: 'Hello group' })).status).toBe(202);
    await submit(gw, { text: 'Second' }, '5.6.7.8');
    const pull = await gw.fetch(new Request(`${BASE}/api/groups/g1/inbox`, { headers: auth }));
    const { items, cursor } = (await pull.json()) as {
      items: Array<{ id: string; text: string; name?: string }>;
      cursor: string;
    };
    expect(items.map((i) => [i.name, i.text])).toEqual([
      ['Ana', 'Hello group'],
      [undefined, 'Second'],
    ]);
    const after = await gw.fetch(
      new Request(`${BASE}/api/groups/g1/inbox?after=${items[0].id}`, { headers: auth }),
    );
    expect(((await after.json()) as { items: unknown[] }).items).toHaveLength(1);
    await gw.fetch(
      new Request(`${BASE}/api/groups/g1/inbox/ack`, {
        method: 'POST',
        headers: auth,
        body: JSON.stringify({ ids: items.map((i) => i.id) }),
      }),
    );
    const empty = await gw.fetch(new Request(`${BASE}/api/groups/g1/inbox`, { headers: auth }));
    expect(await empty.json()).toEqual({ items: [], cursor: '' });
    expect(cursor).toBe(items[1].id);
  });

  it('accepts a form post from the public page', async () => {
    const gw = gateway();
    const res = await gw.fetch(
      new Request(`${BASE}/g/g1/inbox`, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: 'name=Bo&text=From+the+form',
      }),
    );
    expect(res.status).toBe(202);
  });

  it('keeps the inbox private to members', async () => {
    const gw = gateway();
    expect((await gw.fetch(new Request(`${BASE}/api/groups/g1/inbox`))).status).toBe(401);
  });

  it('limits submissions per address, and refuses empty and too large ones', async () => {
    const gw = gateway({ submissionsPerMinute: 2, submissionBytes: 50 });
    expect((await submit(gw, { text: '' })).status).toBe(400);
    expect((await submit(gw, { text: 'x'.repeat(100) }, '9.9.9.9')).status).toBe(413);
    // Refused attempts count too, so probing costs the same as posting.
    expect((await submit(gw, { text: 'second' })).status).toBe(202);
    expect((await submit(gw, { text: 'third' })).status).toBe(429);
    expect((await submit(gw, { text: 'other address' }, '7.7.7.7')).status).toBe(202);
  });

  it('refuses new submissions once the inbox is full', async () => {
    const gw = gateway({ inboxCapacity: 1 });
    expect((await submit(gw, { text: 'one' })).status).toBe(202);
    expect((await submit(gw, { text: 'two' }, '2.2.2.2')).status).toBe(503);
  });
});

describe('escapeHtml', () => {
  it('escapes the characters that open markup or attributes', () => {
    expect(escapeHtml(`<a href="x" onclick='y'>&</a>`)).toBe(
      '&lt;a href=&quot;x&quot; onclick=&#39;y&#39;&gt;&amp;&lt;/a&gt;',
    );
  });
});

describe('membrane gateway: hardening', () => {
  it('knows only the groups it was given, not names inherited from Object', async () => {
    const gw = gateway();
    for (const [name, key] of [
      ['constructor', String(Object)],
      ['toString', String(Object.prototype.toString)],
      ['__proto__', '[object Object]'],
    ]) {
      const res = await gw.fetch(
        new Request(`${BASE}/api/groups/${name}/pages/p1`, {
          method: 'PUT',
          headers: { authorization: `Bearer ${key}` },
          body: JSON.stringify(snapshot),
        }),
      );
      expect(res.status).toBe(401);
      expect((await gw.fetch(new Request(`${BASE}/g/${name}/p1`))).status).toBe(404);
    }
  });

  it('never skips an item that arrives after a pull, whatever its clock or random id', async () => {
    const ids = ['zzz', 'aaa'];
    const gw = gateway(
      {},
      () => 5_000,
      () => ids.shift() ?? 'x',
    );
    await submit(gw, { text: 'first' });
    const first = (await (
      await gw.fetch(new Request(`${BASE}/api/groups/g1/inbox`, { headers: auth }))
    ).json()) as { cursor: string };
    await submit(gw, { text: 'second' }, '5.6.7.8');
    const next = (await (
      await gw.fetch(
        new Request(`${BASE}/api/groups/g1/inbox?after=${first.cursor}`, { headers: auth }),
      )
    ).json()) as { items: Array<{ text: string }> };
    expect(next.items.map((i) => i.text)).toEqual(['second']);
  });

  it('counts IPv6 clients by their /64 network', async () => {
    const gw = gateway({ submissionsPerMinute: 2 });
    expect((await submit(gw, { text: 'a' }, '2001:db8:1:2::1')).status).toBe(202);
    expect((await submit(gw, { text: 'b' }, '2001:db8:1:2::2')).status).toBe(202);
    expect((await submit(gw, { text: 'c' }, '2001:db8:1:2:ffff::9')).status).toBe(429);
    expect((await submit(gw, { text: 'd' }, '2001:db8:1:3::1')).status).toBe(202);
  });
});
