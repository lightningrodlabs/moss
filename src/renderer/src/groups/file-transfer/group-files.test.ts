import { describe, expect, it } from 'vitest';
import { get } from 'svelte/store';
import type { AgentPubKey } from '@holochain/client';
import type { FileTransferMessage } from '@theweave/group-client';
import { GroupFiles } from './group-files.js';
import { FILE_CHUNK_SIZE } from './types.js';

const ANA = new Uint8Array(39).fill(1);
const BEN = new Uint8Array(39).fill(2);

/** A group client that hands each signal to the other member's files. */
const client = (me: AgentPubKey, other: () => GroupFiles, sent: string[] = [], name = '') =>
  ({
    myPubKey: me,
    remoteSignalArbitrary: async ({ payload }: { payload: FileTransferMessage }) => {
      sent.push(name);
      setTimeout(() => other().transport.receive(payload));
    },
  }) as any;

describe('GroupFiles', () => {
  it('finishes a download when the group store is replaced during it', async () => {
    const sent: string[] = [];
    const ana: GroupFiles = new GroupFiles(client(ANA, () => ben));
    const ben: GroupFiles = new GroupFiles(client(BEN, () => ana, sent, 'old'));
    const offer = await ana.shares.offer(new File([new Uint8Array(FILE_CHUNK_SIZE * 12)], 'a'));
    const state = ben.downloads.state(ANA, offer);
    let replaced = false;
    state.subscribe((s) => {
      if (s.state !== 'downloading' || s.done !== 3 || replaced) return;
      replaced = true;
      ben.use(client(BEN, () => ana, sent, 'new'));
    });
    const blob = await ben.downloads.accept(ANA, offer);
    expect(blob?.size).toBe(offer.size);
    expect(get(state).state).toBe('done');
    expect(sent[0]).toBe('old');
    expect(sent.at(-1)).toBe('new');
  });
});
