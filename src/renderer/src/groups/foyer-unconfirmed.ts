import { type AgentPubKey, type AgentPubKeyB64, encodeHashToBase64 } from '@holochain/client';

/** How long a peer has to confirm a message before it is sent again. Doubles with each attempt. */
export const RESEND_AFTER_MS = 5000;
const MAX_RESEND_AFTER_MS = 5 * 60 * 1000;

type SentMessage = { streamId: string; created: number };
type Entry = SentMessage & { lastSent: number; attempts: number; wanted: boolean };
type Peer = {
  agent: AgentPubKey;
  entries: Map<number, Entry>;
  timer?: ReturnType<typeof setTimeout>;
};

/**
 * The messages that peers did not confirm. A signal from a peer shows that it
 * is reachable, so its messages are sent again. The waiting time keeps a busy
 * or hostile peer from causing a new copy with every signal.
 */
export class UnconfirmedMessages {
  private peers = new Map<AgentPubKeyB64, Peer>();

  /** `resend` returns undefined when the message no longer exists. */
  constructor(
    private resend: (peer: AgentPubKey, message: SentMessage) => Promise<void> | undefined,
  ) {}

  sent(agent: AgentPubKey, { streamId, created }: SentMessage) {
    const key = encodeHashToBase64(agent);
    const peer: Peer = this.peers.get(key) ?? { agent, entries: new Map() };
    this.peers.set(key, peer);
    peer.entries.set(created, {
      streamId,
      created,
      lastSent: Date.now(),
      attempts: 0,
      wanted: false,
    });
  }

  confirmed(agent: AgentPubKey, created: number) {
    this.peers.get(encodeHashToBase64(agent))?.entries.delete(created);
  }

  heardFrom(agent: AgentPubKey) {
    const peer = this.peers.get(encodeHashToBase64(agent));
    if (!peer) return;
    for (const entry of peer.entries.values()) entry.wanted = true;
    this.flush(peer);
  }

  stop() {
    for (const peer of this.peers.values()) clearTimeout(peer.timer);
    this.peers.clear();
  }

  /** Sends what is due, and comes back for what was asked for too early. */
  private flush(peer: Peer) {
    clearTimeout(peer.timer);
    const now = Date.now();
    let next = Infinity;
    for (const entry of [...peer.entries.values()]) {
      if (!entry.wanted) continue;
      const wait = Math.min(RESEND_AFTER_MS * 2 ** entry.attempts, MAX_RESEND_AFTER_MS);
      const due = entry.lastSent + wait;
      if (due > now) {
        next = Math.min(next, due);
        continue;
      }
      const sending = this.resend(peer.agent, entry);
      if (!sending) {
        peer.entries.delete(entry.created);
        continue;
      }
      sending.catch((e) => console.warn('Failed to send a foyer message again:', e));
      entry.lastSent = now;
      entry.attempts++;
      entry.wanted = false;
    }
    if (next !== Infinity) peer.timer = setTimeout(() => this.flush(peer), next - now);
  }
}
