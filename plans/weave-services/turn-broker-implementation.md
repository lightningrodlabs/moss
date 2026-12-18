# Group TURN Relay Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A steward configures a TURN broker once for a group. Any tool in that group that uses WebRTC then gets short-lived relay credentials through the Moss `relay` service.

**Architecture:** A broker (`services/turn-broker`) holds the provider secret and mints credentials for signed requests. A client package (`libs/turn-broker-client`) builds and signs requests and caches replies. The Moss host service `relay` wraps the client behind a grant per tool and per group. The steward's configuration travels in a `GroupMetaData` entry.

**Tech Stack:** TypeScript, WebCrypto (Ed25519, SHA-512, HMAC-SHA-1), Vitest, Lit, the host-service layer in `src/main/services`.

**Spec:** `plans/weave-services/turn-broker.md`

**Not in this plan:** the Presence changes (Moss mode and stand-alone) and billing for the paid broker. Each gets its own plan after Task 10.

## Global Constraints

- Tests first. `yarn test:unit` and `yarn typecheck` pass at every commit.
- Strong typing. No `any`.
- Comments state intent. They do not compare to earlier behavior.
- No Claude attribution in commits.
- User-facing text says "Tool". Hover text is an `sl-tooltip`. An icon-only button has an `aria-label`.
- Every new `msg()` string gets a translation in all 8 files in `src/renderer/xliff/`, then `npx lit-localize build`.
- The provider secret (Cloudflare API token, coturn secret) exists only in the broker's environment.
- The `relay` switch is off by default. Without a grant, Moss sends nothing to the broker.
- The broker and the client use WebCrypto only. No new runtime dependency.
- `brokerUrl` must be HTTPS. Dev mode also allows `http://localhost` and `http://127.0.0.1`.

## Wire format (all tasks use these exact values)

Request: `POST {brokerUrl}/v1/groups/{groupId}/ice-servers`

- Body: the JSON text of `{ "v": 1, "groupId", "agent", "timestamp", "nonce", "ttl", "token" }`.
  - `agent`: base64url, no padding, of the 32-byte Ed25519 public key.
  - `timestamp`: milliseconds since the epoch. `nonce`: 16 random bytes, base64url.
  - `ttl`: seconds. Default 86400.
- Header `x-weave-signature`: base64url of the Ed25519 signature over the SHA-512 digest of the body bytes.
- Header `content-type: application/json`.

Replies (JSON):

| Status | Body |
| --- | --- |
| 200 | `{ "iceServers": IceServer[], "expiresAt": number }` |
| 400 | `{ "reason": "bad-request" }` |
| 401 | `{ "reason": "unauthorized" }` |
| 402 | `{ "reason": "payment" }` |
| 403 | `{ "reason": "blocked" }` |
| 404 | `{ "reason": "unknown-group" }` |
| 429 | `{ "reason": "quota", "retryAfter": number }` |
| 502 | `{ "reason": "provider" }` |

The allowed clock difference is 120000 ms. Every reply carries `access-control-allow-origin: *`. `OPTIONS` replies 204 with `access-control-allow-headers: content-type, x-weave-signature`.

## Review Focus

1. The member's clock is wrong by more than 2 minutes. Expected: a clear error that names the clock, not "unauthorized". Test in Task 1.
2. The broker is down or slow. Expected: the tool gets an error within 10 seconds and the call continues without a relay. Test in Task 1 and Task 7.
3. The broker reply is hostile: URLs that are not `turn:` or `turns:`, hundreds of servers, an `expiresAt` in the past. Expected: the client refuses the reply. Test in Task 1.
4. The group record is malformed, or names a plain-HTTP broker. Expected: Moss treats the group as having no relay. Test in Task 6.
5. Two tools ask at the same moment. Expected: one request to the broker, both get the same credentials. Test in Task 2.

## File map

| Path | Responsibility |
| --- | --- |
| `libs/turn-broker-client/src/wire.ts` | Types, body building, reply checks, `requestIceServers` |
| `libs/turn-broker-client/src/cache.ts` | `IceServerCache` |
| `libs/turn-broker-client/src/config.ts` | `RelayConfig` and `parseRelayConfig` |
| `services/turn-broker/src/handler.ts` | The `fetch(request)` handler |
| `services/turn-broker/src/storage.ts` | `BrokerStorage`, memory and JSON-file stores |
| `services/turn-broker/src/providers.ts` | Cloudflare and coturn minting |
| `services/turn-broker/src/node-server.ts`, `worker.ts` | Adapters |
| `shared/group-client/src/groupClient.ts` | `setGroupRelay`, `getGroupRelay` |
| `src/main/relay/configStore.ts` | Relay record per group, in memory |
| `src/main/relay/serviceHost.ts` | The `relay` host service |
| `src/main/relay/wireUp.ts` | Registration and IPC |
| `libs/api/src/relay.ts` | `RelayApi` facade for tools |
| `src/renderer/src/groups/relay-sync.ts` | Pushes each group's record to main |
| `src/renderer/src/self/services/relay-service.ts` | The Relay page in the Services dialog |

---

### Task 1: Client wire format

**Files:**
- Create: `libs/turn-broker-client/package.json` (name `@theweave/turn-broker-client`, version `0.1.0`, `type: module`, `main: ./dist/index.js`, script `build: tsc`), `tsconfig.json` (copy `libs/api/tsconfig.json`), `src/index.ts`, `src/config.ts`, `src/wire.ts`
- Test: `libs/turn-broker-client/src/wire.test.ts`, `src/config.test.ts`
- Modify: `vitest.config.ts` (add `'libs/turn-broker-client/src/**/*.test.ts'`), root `package.json` (add `build:tbc` and put it first in `build:libs`)

**Interfaces (produces):**

```ts
// config.ts
export interface RelayConfig { version: 1; brokerUrl: string; groupId: string; token: string; label?: string }
/** Undefined for bad JSON, a wrong version, an empty brokerUrl, or a URL that is not allowed. */
export function parseRelayConfig(json: string, opts?: { allowLocalHttp?: boolean }): RelayConfig | undefined;

// wire.ts
export interface IceServer { urls: string | string[]; username?: string; credential?: string }
export interface IceServersReply { iceServers: IceServer[]; expiresAt: number }
export type BrokerErrorReason =
  | 'payment' | 'quota' | 'blocked' | 'unauthorized' | 'unknown-group'
  | 'clock' | 'network' | 'bad-reply' | 'provider';
export class BrokerError extends Error { readonly reason: BrokerErrorReason; readonly retryAfter?: number }
export interface BrokerClientDeps {
  fetch(url: string, init: RequestInit): Promise<Response>;
  /** Signs the 64-byte SHA-512 digest with the agent's Ed25519 key. */
  sign(digest: Uint8Array): Promise<Uint8Array>;
  /** The 32-byte Ed25519 public key. */
  agent: Uint8Array;
  now(): number;
  randomBytes(length: number): Uint8Array;
}
export const DEFAULT_TTL_SECONDS = 86400;
export const REQUEST_TIMEOUT_MS = 10_000;
export const MAX_ICE_SERVERS = 8;
export function buildRequest(config: RelayConfig, deps: BrokerClientDeps, ttl: number):
  Promise<{ url: string; body: string; signature: string }>;
export function requestIceServers(config: RelayConfig, deps: BrokerClientDeps, ttl?: number): Promise<IceServersReply>;
export function toBase64Url(bytes: Uint8Array): string;
export function fromBase64Url(text: string): Uint8Array;
```

- [ ] **Step 1: Write failing tests** in `wire.test.ts` and `config.test.ts`. Use a real key from `crypto.subtle.generateKey('Ed25519', true, ['sign','verify'])`.

  - `buildRequest`:
    - The URL is `https://b.example/v1/groups/g1/ice-servers`.
    - The body parses to the 7 fields.
    - The signature verifies over `SHA-512(body)` with the public key.
  - `requestIceServers` returns the reply for a 200 with one `turn:` and one `turns:` URL and `expiresAt = now + 86400000`.
  - It throws `BrokerError` with reason `payment` for 402, `blocked` for 403, `unknown-group` for 404, `provider` for 502, and `quota` with `retryAfter: 60` for 429.
  - If a 401 reply has a `date` header more than 120000 ms from `deps.now()`, the reason is `clock`. For any other 401, the reason is `unauthorized`.
  - If `fetch` rejects, the reason is `network`. If `fetch` does not settle within 10000 ms (fake timers), the reason is `network`.
  - Reason `bad-reply` for: a `stun:` only reply, a `http:` URL, 9 servers, `expiresAt <= now`, a body that is not JSON.
  - `parseRelayConfig`:
    - Accepts a valid HTTPS record.
    - Returns undefined for `http://b.example`, for `""` brokerUrl, for `version: 2`, for text that is not JSON.
    - Accepts `http://localhost:8787` only with `allowLocalHttp: true`.

- [ ] **Step 2: Run** `yarn vitest run libs/turn-broker-client`. Expected: FAIL, modules not found.
- [ ] **Step 3: Implement** `config.ts` and `wire.ts` to the signatures above. `requestIceServers` keeps from each server only `urls`, `username` and `credential`, and drops `stun:` URLs from a server that also has `turn:` URLs.
- [ ] **Step 4: Run** the same command. Expected: PASS. Run `yarn workspace @theweave/turn-broker-client build`. Expected: no errors.
- [ ] **Step 5: Commit** `feat(relay): broker client wire format`.

### Task 2: Client cache

**Files:**
- Create:
  - `libs/turn-broker-client/src/cache.ts`.
  - Export from `src/index.ts`.
- Test: `libs/turn-broker-client/src/cache.test.ts`

**Interfaces:**
- Consumes: `IceServersReply` from Task 1.
- Produces:

```ts
export const REFRESH_BEFORE_MS = 5 * 60 * 1000;
export class IceServerCache {
  constructor(request: () => Promise<IceServersReply>, now: () => number);
  /** The cached reply while it has more than REFRESH_BEFORE_MS left; otherwise a fresh one. */
  get(): Promise<IceServersReply>;
  clear(): void;
}
```

- [ ] **Step 1: Write failing tests:**
  - Two `get()` calls before the first settles make one request and resolve equal.
  - A `get()` 6 minutes before expiry uses the cache.
  - A `get()` 4 minutes before expiry requests again.
  - A rejected request is not cached, and the next `get()` requests again.
  - `clear()` forces a request.
- [ ] **Step 2: Run** `yarn vitest run libs/turn-broker-client/src/cache.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** `IceServerCache`.
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(relay): cache relay credentials until near expiry`.

### Task 3: Broker handler

**Files:**
- Create: `services/turn-broker/package.json` (copy the shape of `services/membrane-gateway/package.json`, name `@theweave/turn-broker`), `tsconfig.json`, `src/handler.ts`, `src/storage.ts`
- Test: `services/turn-broker/src/handler.test.ts`

**Interfaces:**
- Consumes: nothing from the client package. The broker defines its own types, so that it deploys alone. Task 5 tests the two against each other.
- Produces:

```ts
// storage.ts
export interface GroupRecord {
  id: string;
  token: string;
  blocked: string[];            // agent keys, base64url
  /** Credentials one agent may mint per UTC day. */
  dailyQuotaPerAgent: number;
  /** Epoch ms. Undefined means the group needs no payment. */
  paidUntil?: number;
}
export interface BrokerStorage {
  getGroup(id: string): Promise<GroupRecord | undefined>;
  putGroup(group: GroupRecord): Promise<void>;
  /** Records the nonce. Resolves false when it was already recorded and has not expired. */
  claimNonce(groupId: string, nonce: string, expiresAt: number): Promise<boolean>;
  /** Adds one to the agent's count for the day and resolves with the new count. */
  countMint(groupId: string, agent: string, day: string): Promise<number>;
  usage(groupId: string, day: string): Promise<Record<string, number>>;
}
export function memoryStorage(): BrokerStorage;

// handler.ts
export interface TurnProvider { mint(ttl: number, label: string): Promise<{ iceServers: IceServer[]; expiresAt: number }> }
export interface BrokerEnv {
  storage: BrokerStorage;
  provider: TurnProvider;
  adminKey: string;
  now(): number;
  /** Largest ttl in seconds. Larger requests are reduced to it. */
  maxTtl: number;
}
export const CLOCK_WINDOW_MS = 120_000;
export const DEFAULT_DAILY_QUOTA = 20;
export function createBroker(env: BrokerEnv): (request: Request) => Promise<Response>;
```

Admin routes, all with `authorization: Bearer {adminKey}`, 401 otherwise:
- `PUT /v1/admin/groups/{id}` with body `Partial<Omit<GroupRecord, 'id'>>`: creates or merges. A new group without a `token` gets 32 random bytes, base64url. Replies with the record.
- `GET /v1/admin/groups/{id}/usage?day=YYYY-MM-DD`: replies with `usage()`.

- [ ] **Step 1: Write failing tests** with `memoryStorage()`, a stub provider and a fixed clock. A helper `signedRequest(overrides)` builds a valid request with a generated key.

  - valid request → 200 with the provider's reply.
    - The provider's `label` argument is the first 12 characters of `agent`.
  - check order:
    - A bad signature with a wrong token → 401 (the signature check comes first).
    - A body changed after signing → 401.
  - `timestamp` 120001 ms old or ahead → 401.
    - Exactly 120000 → 200.
  - same nonce twice → second is 401.
  - wrong token → 401. Unknown group → 404. Path `groupId` different from the body `groupId` → 400.
  - blocked agent → 403. `paidUntil` in the past → 402.
    - `paidUntil` undefined → 200.
  - request 21 on one UTC day with the default quota → 429 with `retryAfter` equal to the seconds to the next UTC midnight.
    - A different agent still gets 200.
  - `ttl: 999999` with `maxTtl: 86400` → the provider receives 86400. `ttl: 0` or a non-number → 400.
  - provider throws → 502, and the count for the day does not increase.
  - `OPTIONS` → 204 with both CORS headers.
    - Every other reply has `access-control-allow-origin: *`.
  - no reply body, for any input, contains the string `secret-token-xyz` that the stub provider holds.
  - admin:
    - Wrong key → 401.
    - `PUT` creates a group with a generated token.
    - `PUT { blocked: [agent] }` then a request → 403.
    - Rotating `token` makes the old one 401.

- [ ] **Step 2: Run** `yarn vitest run services/turn-broker`. Expected: FAIL.
- [ ] **Step 3: Implement.** The client route checks in this order, and counts a mint only after the provider resolves:

  1. The body parses.
  2. The path group matches the body group.
  3. Signature.
  4. Timestamp.
  5. The group exists.
  6. Token (constant-time compare).
  7. Nonce.
  8. Blocked.
  9. Payment.
  10. Quota.
  11. Mint.
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(relay): TURN broker handler`.

### Task 4: Broker providers

**Files:**
- Create: `services/turn-broker/src/providers.ts`
- Test: `services/turn-broker/src/providers.test.ts`

**Interfaces:**
- Consumes: `TurnProvider`, `IceServer` from Task 3.
- Produces:

```ts
export function cloudflareProvider(opts: { keyId: string; apiToken: string; fetch: typeof fetch; now(): number }): TurnProvider;
export function coturnProvider(opts: { secret: string; urls: string[]; now(): number }): TurnProvider;
```

- [ ] **Step 1: Write failing tests.**
  - Cloudflare:
    - It sends `POST https://rtc.live.cloudflare.com/v1/turn/keys/{keyId}/credentials/generate-ice-servers` with `authorization: Bearer {apiToken}` and body `{"ttl":3600}`.
    - It accepts `iceServers` as one object and as a list.
    - It returns only `turn:` and `turns:` URLs with the username and credential.
    - `expiresAt = now + 3600000`.
    - A reply with no `turn:` URL throws.
    - A 403 from Cloudflare throws an error that does not contain the API token.
  - coturn, with `secret: 'north'`, `now: 1_700_000_000_000`, `ttl: 3600` and label `abc`:
    - The username is `1700003600:abc`.
    - The credential is the base64 HMAC-SHA-1 of the username. Compute the expected value in the test with `node:crypto`.
    - `urls` are the configured ones.
    - `expiresAt` is `1_700_003_600_000`.
- [ ] **Step 2: Run** `yarn vitest run services/turn-broker/src/providers.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** The Cloudflare parsing follows `presence/ui/src/cloudflare-turn.ts`. The coturn HMAC uses `crypto.subtle`.
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(relay): Cloudflare and coturn providers`.

### Task 5: Broker adapters and contract test

**Files:**
- Create: `services/turn-broker/src/node-server.ts`, `src/worker.ts`, `src/file-storage.ts`, `src/kv-storage.ts`, `wrangler.toml`, `README.md`
- Test: `services/turn-broker/src/contract.test.ts`, `src/file-storage.test.ts`, `src/kv-storage.test.ts`

**Interfaces:**
- Consumes:
  - `createBroker`, `BrokerStorage`, both providers.
  - `requestIceServers` from Task 1.
- Produces:

```ts
export function fileStorage(path: string): BrokerStorage;          // one JSON file, write then rename
export interface KvLike { get(key: string): Promise<string | null>; put(key: string, value: string, opts?: { expirationTtl?: number }): Promise<void> }
export function kvStorage(kv: KvLike): BrokerStorage;
export function envFromVars(vars: Record<string, string | undefined>, storage: BrokerStorage): BrokerEnv;
```

`envFromVars` reads: `ADMIN_KEY` (required), `PROVIDER` (`cloudflare` or `coturn`), `CF_TURN_KEY_ID`, `CF_TURN_API_TOKEN`, `COTURN_SECRET`, `COTURN_URLS` (comma-separated), `MAX_TTL` (default 86400). It throws an error that names the missing variable.

- [ ] **Step 1: Write failing tests.**
  - `contract.test.ts`:
    - `requestIceServers` from the client package, with `fetch` routed to `createBroker(...)` using the coturn provider, returns credentials.
    - A blocked agent gives `BrokerError` reason `blocked`.
    - A past `paidUntil` gives `payment`.
    - Quota 1 then a second call gives `quota`.
  - Storage tests: one shared suite runs against `memoryStorage`, `fileStorage` in a temp folder, and `kvStorage` over a `Map`. The suite covers a group round trip, a nonce claimed once, a count that increases, and usage by day.
  - `envFromVars`:
    - Throws `ADMIN_KEY is not set`.
    - Throws `CF_TURN_API_TOKEN is not set` for the Cloudflare provider.
- [ ] **Step 2: Run** `yarn vitest run services/turn-broker`. Expected: FAIL.
- [ ] **Step 3: Implement.** `node-server.ts` follows `services/membrane-gateway/src/node-server.ts` and reads `PORT` (default 8787) and `DATA_FILE`. `worker.ts` exports `{ fetch(request, env) }` and uses the KV binding `BROKER`. `wrangler.toml` declares the KV binding and no secret values.
- [ ] **Step 4: Write `README.md`** with these parts:
  - What the broker is, and the variables.
  - How to run it on a droplet (`node dist/node-server.js`).
  - How to deploy it as a Worker (`wrangler secret put` for each secret).
  - How to create a group with `curl` on the admin route.
  - What to paste into Moss.
- [ ] **Step 5: Run** the tests. Expected: PASS.
- [ ] **Step 6: Commit** `feat(relay): broker adapters for Node and Workers`.

### Task 6: The group record

**Files:**
- Modify: `shared/group-client/src/groupClient.ts` (next to `setGroupDescription`)
- Test: `shared/group-client/src/relay-record.test.ts`
- Create: `shared/group-client/src/relay-record.ts`

**Interfaces:**
- Consumes: `RelayConfig`, `parseRelayConfig` from Task 1 (add the client package to `shared/group-client/package.json`).
- Produces:

```ts
// relay-record.ts
export const GROUP_RELAY_NAME = 'turn-relay';
export function encodeRelayRecord(config: RelayConfig | null): string;   // null → '{"version":1,"brokerUrl":""}'
export function decodeRelayRecord(data: string | undefined, opts?: { allowLocalHttp?: boolean }): RelayConfig | undefined;
// groupClient.ts
setGroupRelay(permissionHash: ActionHash | undefined, config: RelayConfig | null): Promise<EntryRecord<GroupMetaData>>;
getGroupRelay(local?: boolean, opts?: { allowLocalHttp?: boolean }): Promise<RelayConfig | undefined>;
```

- [ ] **Step 1: Write failing tests**
  - For `relay-record.ts`: a round trip.
  - `null` encodes to a record that decodes to undefined.
  - Undefined data, bad JSON, and an `http://` broker decode to undefined.
- [ ] **Step 2: Run** `yarn vitest run shared/group-client`. Expected: FAIL.
- [ ] **Step 3: Implement** both files. The two client methods call `setGroupMetaData` and `getGroupMetaData` with `GROUP_RELAY_NAME`.
- [ ] **Step 4: Run** the tests and `yarn typecheck`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(relay): steward's relay record in group metadata`.

### Task 7: The `relay` host service

**Files:**
- Create: `src/main/relay/configStore.ts`, `src/main/relay/serviceHost.ts`, `src/main/relay/wireUp.ts`
- Test: `src/main/relay/serviceHost.test.ts` (build it on the helpers in `src/main/membrane/serviceHost.test.ts`)
- Modify: `src/main/index.ts` (call `wireUpRelay` after `wireUpMembrane`), `src/preload/admin.ts`, `src/renderer/src/electron-api.ts`

**Interfaces:**
- Consumes:
  - `RelayConfig`, `requestIceServers`, `IceServerCache`, `BrokerError`.
  - `ServiceHost`, `ServiceRegistry` from `src/main/services`.
- Produces:

```ts
// configStore.ts
export interface GroupRelay { mossGroupId: string; config: RelayConfig; /** 39-byte AgentPubKey of this person in the group. */ agentPubKey: Uint8Array }
export class RelayConfigStore {
  /** Resolves true when the broker origin changed or the relay was removed. */
  set(mossGroupId: string, relay: Omit<GroupRelay, 'mossGroupId'> | undefined): boolean;
  get(mossGroupId: string): GroupRelay | undefined;
  list(): Array<{ mossGroupId: string; brokerOrigin: string; label?: string }>;
}
// serviceHost.ts
export const RELAY_SERVICE_ID = 'relay';
export interface RelayHostDeps {
  configs: RelayConfigStore;
  /** Signs a digest with the given AgentPubKey. */
  sign(digest: Uint8Array, agentPubKey: Uint8Array): Promise<Uint8Array>;
  now(): number;
  randomBytes(length: number): Uint8Array;
}
export function createRelayServiceHost(deps: RelayHostDeps): ServiceHost;
export function setGroupRelay(configs: RelayConfigStore, services: ServiceRegistry, mossGroupId: string, relay: Omit<GroupRelay, 'mossGroupId'> | undefined): Promise<void>;
```

Host definition: `id: 'relay'`, `name: 'Relay'`, `egress: 'remote'`, `defaultEnabled` unset. Operations:
- `status`: consent `none`. Args `{ groupId?: string }`. Reply `{ groups: Array<{ mossGroupId; brokerOrigin; label? }> }`, limited to the caller's `groupIds` (all groups for the `moss` caller).
- `ice-servers`: consent `grant`. Args `{ groupId?: string }`. If `groupId` is absent, the first of the caller's groups that has a relay. Reply `{ iceServers, expiresAt }`. Errors carry the `BrokerError` reason in the message as `relay:{reason}`.

Scope:
  - The Moss group ID. Destinations: `[brokerOrigin]`. The 32-byte key for the request is bytes 3 to 35 of `agentPubKey`. One `IceServerCache` per group.
  - `setGroupRelay` clears it.

Consent prompt, exact text:
- title: `Use the group's relay?`
- message: `{tool name} wants to use the relay of this group`
- detail: `A relay carries a call when two people cannot connect directly. To get access, Moss contacts {origin}. The operator of that server sees your IP address and when you ask. The relay sees who you call and how much you send, but not the content. You can revoke this permission later in Services → Relay.`

IPC: `relay-config-set (mossGroupId, relay | undefined)`, `relay-config-list`. Preload: `relayConfigSet`, `relayConfigList`.

- [ ] **Step 1: Write failing tests** against a broker built with `createBroker` and the coturn provider, with `egress` routed to it.
  - `ice-servers` after the person agrees returns `turn:` URLs.
    - The prompt detail contains the broker origin.
  - the person denies → the broker receives nothing.
  - the switch is off → the broker receives nothing.
  - a tool whose `groupIds` do not include the group → `Unknown relay`.
    - `status` lists no group for it.
  - a second tool in the same group needs its own grant, then gets the cached credentials with no second broker request.
  - `setGroupRelay` with a new broker origin revokes the group's grants.
    - With the same origin and a new token it keeps them and clears the cache.
  - a broker 402 rejects with a message that contains `relay:payment`.
  - the request reaching the broker is signed by bytes 3 to 35 of the stored `agentPubKey`.
  - a record whose broker is `http://b.example` outside dev mode → the egress refuses.
- [ ] **Step 2: Run** `yarn vitest run src/main/relay`. Expected: FAIL.
- [ ] **Step 3: Implement** the three files. In `wireUp.ts`, `sign` calls `WE_RUST_HANDLER.signZomeCall(Array.from(digest), Array.from(agentPubKey))`, passed in from `index.ts`.
- [ ] **Step 4: Check the bundle.** Run `yarn typecheck:node` and `yarn build` for the main process. If the main bundle cannot load the ESM client package, add `@theweave/turn-broker-client` to the bundled packages in `electron.vite.config.ts`.
- [ ] **Step 5: Run** the tests. Expected: PASS.
- [ ] **Step 6: Commit** `feat(relay): relay host service`.

### Task 8: API facade for tools

**Files:**
- Create: `libs/api/src/relay.ts`
- Test: `libs/api/src/relay.test.ts` (pattern: `libs/api/src/membrane.test.ts`)
- Modify:
  - `libs/api/src/index.ts`
  - `libs/api/src/api.ts`, next to `membrane` (lines near 370 and 690)
  - `iframes/applet-iframe/src/index.ts`, next to `membrane: createMembraneApi(...)`
  - `src/renderer/src/services/service-bridge.ts`: give `relay` calls the caller's `groupIds`, as for `membrane`

**Interfaces:**
- Consumes: `callService`, `ServiceTransport`.
- Produces:

```ts
export const RELAY_SERVICE = 'relay';
export interface RelayIceServer { urls: string | string[]; username?: string; credential?: string }
export type RelayRefusal = 'payment' | 'quota' | 'blocked' | 'unauthorized' | 'unknown-group' | 'clock' | 'network' | 'bad-reply' | 'provider';
export class RelayError extends Error { readonly reason: RelayRefusal | 'denied' | 'unavailable' }
/** @experimental */
export interface RelayApi {
  /** Whether a group of this tool has a relay. Asks nothing and sends nothing. */
  available(): Promise<boolean>;
  /** Relay servers to add to an RTCPeerConnection. Rejects with RelayError. */
  iceServers(): Promise<{ iceServers: RelayIceServer[]; expiresAt: number }>;
}
export function createRelayApi(transport: ServiceTransport): RelayApi;
```

`WeaveClient.relay` is `RelayApi | undefined`, like `membrane`.

- [ ] **Step 1: Write failing tests**
  - With `fakeServiceTransport`: If `status` lists a group, `available()` is true. For an empty list, it is false.
  - `iceServers()` returns the reply.
  - A rejection whose message contains `relay:quota` becomes `RelayError` with reason `quota`.
  - A consent denial becomes `denied`.
  - A malformed reply rejects.
- [ ] **Step 2: Run** `yarn vitest run libs/api/src/relay.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** and wire the four modified files.
- [ ] **Step 4: Run** the test, then `yarn build:api && yarn build:iframes && yarn typecheck`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(api): relay facade for tools that use WebRTC`.

### Task 9: Group sync and the Relay page

**Files:**
- Create: `src/renderer/src/groups/relay-sync.ts`, `src/renderer/src/self/services/relay-service.ts`, `src/renderer/src/self/services/relay-form-state.ts`
- Test: `src/renderer/src/groups/relay-sync.test.ts`, `src/renderer/src/self/services/relay-form-state.test.ts`, extend `service-nav.test.ts`
- Modify:
  - `src/renderer/src/groups/group-store.ts`: call the sync after the store is ready
  - `src/renderer/src/self/services/service-nav.ts`: `KNOWN_ORDER = ['asr', 'audio-sources', 'relay', 'membrane']`
  - `services-panel.ts`: two `case 'relay'` branches
  - the xliff files

**Interfaces:**
- Consumes:
  - `getGroupRelay`, `setGroupRelay` from Task 6.
  - `relayConfigSet`, `relayConfigList` from Task 7.
  - `renderServicePage`, `registrySwitch`, `moss-service-access`.
- Produces:

```ts
// relay-sync.ts
export interface RelaySyncDeps {
  getGroupRelay(): Promise<RelayConfig | undefined>;
  push(mossGroupId: string, relay: { config: RelayConfig; agentPubKey: Uint8Array } | undefined): Promise<void>;
}
/** Reads the group's record and gives it to main. A read failure leaves main's copy as it is. */
export function syncGroupRelay(mossGroupId: string, agentPubKey: Uint8Array, deps: RelaySyncDeps): Promise<void>;

// relay-form-state.ts
export interface RelayForm { brokerUrl: string; groupId: string; token: string; label: string }
export function relayFormProblem(form: RelayForm, allowLocalHttp: boolean): 'url' | 'group' | 'token' | undefined;
export function formToConfig(form: RelayForm): RelayConfig;
```

The page (`moss-relay-service`):
- Note under the switch: `A relay carries a call when two people cannot connect directly. A steward sets up the relay for a group. Moss contacts it only for tools that you allow.`
- Setup: one row per group of this person: group name and the broker host, or `No relay`. For a steward: an `Edit` button (`moss-button`) that opens a form with Broker address, Group ID, Access token, Name, and `Save` and `Remove relay`. Save calls `setGroupRelay`, then `syncGroupRelay`.
- Tool access: `<moss-service-access serviceId="relay">` with empty text `No tool uses a relay yet.`

Sync runs at three moments: a group store becomes ready, the Relay page opens, a steward saves.

- [ ] **Step 1: Write failing tests.**
  - `syncGroupRelay`: pushes the record with the agent key.
  - If the group has no record, it pushes `undefined`.
  - If the read rejects, it does not push.
  - `relayFormProblem`: `url` for `http://b.example` and for text that is not a URL.
  - `group` for an empty group ID.
  - `token` for an empty token.
  - Undefined for a valid form.
  - `http://localhost:8787` passes only with `allowLocalHttp`. `serviceNav`: `relay` sorts between `audio-sources` and `membrane`.
- [ ] **Step 2: Run** `yarn vitest run src/renderer`. Expected: FAIL.
- [ ] **Step 3: Implement** the pure modules, then the component, then the two call sites.
- [ ] **Step 4: Translate.** `cd src/renderer && npx lit-localize extract`, fill every empty `<target>` in the 8 xliff files, `npx lit-localize build`.
- [ ] **Step 5: Run** `yarn vitest run src/renderer && yarn typecheck`. Expected: PASS.
- [ ] **Step 6: Commit** `feat(relay): Relay page and group sync`.

### Task 10: End to end with the example tool

**Files:**
- Modify `example/ui/src/`: add a "Relay" section next to the membrane section.
  - `Check relay` calls `available()`.
  - `Get relay servers` calls `iceServers()`. It shows the URLs and the expiry, never the credential.
- Modify `plans/weave-services/assumptions.md`: append AP-21 to AP-25 from the spec, with commit hashes.
- Test:
  - A unit test next to the example's membrane test for the display function (URL list and expiry text.
  - No credential in the output).

- [ ] **Step 1: Write the failing test,** run it, implement, run it again.
- [ ] **Step 2: Run the whole suite:** `yarn test:unit && yarn typecheck`. Expected: PASS.
- [ ] **Step 3: Manual run.** Start the broker: `ADMIN_KEY=dev PROVIDER=coturn COTURN_SECRET=dev COTURN_URLS=turn:localhost:3478 node services/turn-broker/dist/node-server.js`. Create group `g1` with `curl -X PUT -H 'authorization: Bearer dev' localhost:8787/v1/admin/groups/g1 -d '{}'`. Run `yarn tool-dev-example`. As the steward, open Services → Relay, enter `http://localhost:8787`, `g1` and the token. As the second agent, press `Get relay servers` in the example tool.
  Expected: a consent prompt that names `http://localhost:8787`, then one `turn:` URL and an expiry about 24 hours ahead. This step also proves that `signZomeCall` signs a 64-byte digest that the broker accepts. If the broker replies 401, stop and report: the signing path needs a different native call.
- [ ] **Step 4: Check the refusals by hand:** block the second agent with the admin route and press the button again. Expected: an error that says the steward blocked this device.
- [ ] **Step 5: Commit** `feat(example): relay section in the example tool`.

## After this plan

- Presence in Moss:
  - `iceConfig` adds `weaveClient.relay.iceServers()`.
  - The personal TURN fields stay.
- Stand-alone Presence: the space record holds the same JSON, and the page uses `@theweave/turn-broker-client` with its own `sign`.
- Paid broker: a billing system sets `paidUntil` and `dailyQuotaPerAgent` through the admin route.
- A real deploy of `worker.ts` with a Cloudflare TURN key. This needs your Cloudflare account.
