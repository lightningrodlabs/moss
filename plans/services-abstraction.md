# Weave Services: a late-bound host-service abstraction

Status: proposal (2026-08-06). Research inputs: the moss `ai-transcription` branch (based on `main-0.7`, 21 commits) and the acorn `clarity-forge` branch (based on acorn `main-0.6`, 58 commits).

Review 2026-12-17: sections 8 and 9 add two use cases (connections and membrane) and list the changes they force on sections 1 to 7. The state of the code also changed since August. See "Code state at the December review".

## Problem

Moss has two concrete cases of a tool needing a capability that only the host can provide, that may or may not be present, and that the user must consent to:

1. **ASR** (`ai-transcription` branch): `WeaveClient.localModels.asr` — a whisper-server sidecar brokered by the main process, exposed to applets through a hand-built six-layer chain (api lib → iframe → postMessage → preload → IPC → broker).
2. **LLM harness** (acorn `clarity-forge` branch): Acorn's chat-with-your-tree feature runs against a `HarnessClient` interface with two providers — a dev-server sidecar (ACP agent subprocess or direct OpenAI-compatible HTTP) and a **stub `MossHarnessClient`** that feature-detects a harness affordance on the Weave host and throws "Moss does not yet provide an LLM harness affordance." Acorn has already named the seam it needs; Moss just doesn't fill it.

The ASR branch namespaces everything by hand: `asr-` appears in the IPC channel names, the `AppletToParentRequest` variants, the TypeBox schemas, the preload methods, and the `electronAPI` typings — four to six repetitions of the same plumbing per layer. Adding the harness the same way would duplicate all of it again. Two use cases is enough to extract the pattern.

## What the two cases share

Both need:

- **Late-bound discovery.** A tool asks "is this service here, and what can it do?" and degrades gracefully when the answer is no. The ASR branch's three-state model is worth preserving: namespace absent → capability query reports `available: false` → real error surfaces lazily at first use (`initError` pattern: init never throws; the first `openSession()` gets the helpful message, not app startup).
- **Sessions.** Open a session, exchange messages, receive streamed events, close. ASR pushes PCM and receives final-transcript events; the harness sends prompts and receives message/thought/tool_call/plan updates.
- **Consent.** A global per-service enable switch (default off) plus per-applet first-use consent with revocation in settings. The ASR branch built exactly this (renderer-side gates in `applet-host.ts`, persisted in localStorage, native consent dialog attached to the originating window, a "Local AI" settings tab).
- **Host-owned backend lifecycle.** Sidecar/subprocess spawn, lazy cold start, ref-counting, idle unload, cleanup when the owning webContents dies.
- **Host-owned configuration.** Which model, which binary, which endpoint — never from the tool, never from env in the packaged app. Acorn's README is explicit that its env-var config is scaffolding for "a single harness configuration blob the host hands over per session."

Where the harness goes beyond ASR — these are the deltas the generalization must cover, not bolt on later:

- **Reverse RPC.** The agent must call back *into the applet* (permission requests, and applet-hosted tool calls like Acorn's `read_tree`/`propose_edits` — the data the model reads lives in the applet's renderer state and nowhere else). ASR only ever pushes events outward.
- **Sessions that outlive the iframe.** A renderer reload must not kill a running agent turn; Acorn's sidecar supports `resumeSession`. ASR sessions correctly die with their webContents.
- **Per-session tool-supplied config** (system prompt, skill text, tool declarations) layered on top of host-supplied backend config.

## Design

### 1. Service model (main process)

A `ServiceRegistry` in main owns generic IPC and delegates to per-service hosts:

```ts
interface ServiceHost {
  readonly id: ServiceId; // 'asr' | 'harness' | ...
  readonly policy: { resumable: boolean };
  capabilities(): Promise<unknown>; // service-specific shape
  openSession(opts: unknown, ctx: SessionContext): Promise<string>; // sessionId
  request(sessionId: string, payload: unknown): Promise<unknown>;
  closeSession(sessionId: string): Promise<void>;
  // events out + reverse requests in, via callbacks the registry hands to the host:
  // emitEvent(sessionId, event), hostRequest(sessionId, request) => Promise<response>
}
```

Generic IPC channels replace the per-service quads: `service-capabilities`, `service-open-session`, `service-request`, `service-close-session`, `service-event` (main → renderer), `service-host-request`/`service-host-response` (reverse RPC), `service-request-consent`. Every payload carries `service: ServiceId`.

Ownership and cleanup generalize from the ASR session registry: sessions are keyed `(serviceId, sessionId)` with an owner. For non-resumable services the owner is the webContents id and `web-contents-created`/`destroyed` closes everything, exactly as ASR does today. For resumable services the owner is the appletId; sessions survive iframe reload, reattach via `resumeSession`, and expire on a TTL.

The `initError` late-binding, idempotent registration, and the "Electron imports live in one wireUp file, everything else is unit-testable pure logic" structure from `src/main/asr/` carry over as the template for every host.

### 2. Wire protocol (postMessage + validation)

Two new `AppletToParentRequest` variants instead of four-per-service:

```ts
| { type: 'service-request'; service: ServiceId; payload: ServiceRequestPayload }
| { type: 'service-host-response'; service: ServiceId; requestId: string; response: unknown }
```

and two `ParentToAppletMessage` variants:

```ts
| { type: 'service-event'; service: ServiceId; sessionId: string; event: unknown }
| { type: 'service-host-request'; service: ServiceId; sessionId: string; requestId: string; request: unknown }
```

Lesson from the ASR branch baked in: the envelope owns the `type` discriminator, so inner payloads discriminate on a different field (`kind`), avoiding the `eventType`-vs-`type` collision that bit `asr-event`.

Validation: the envelope is validated generically in `validationSchemas.ts`; each service registers a TypeBox schema for its payload/event shapes so `additionalProperties: false` rigor is kept per service, not lost to `unknown`.

### 3. Weave API surface (libs/api)

Generalize `AsrTransport` into the shared seam:

```ts
interface ServiceTransport {
  request(payload: ServiceRequestPayload): Promise<unknown>;
  subscribe(cb: (event: ServiceEvent) => void): UnsubscribeFn;
  onHostRequest(handler: (req: ServiceHostRequest) => Promise<unknown>): UnsubscribeFn;
}
```

On top of it, **typed facades per service** — tools never see the envelope:

- `weaveClient.localModels` keeps its exact current shape (`capabilities()`, `asr.openSession()`, `AsrSession`) so nothing on the `ai-transcription` branch's public API breaks; only its transport swaps from `asr-*` messages to `service-request { service: 'asr' }`.
- `weaveClient.harness` is a **backend directory**, because a tool may use several harnesses simultaneously (e.g. Claude for synthesis, a local Ollama model for air-gapped work): `harness.list()` returns backend descriptors (`id`, display name, kind: `acp-agent` | `direct`, locality: `local` | `remote` | `group`), and `harness.get(backendId)` returns a handle with exactly Acorn's `HarnessClient` shape (`available`, `initialize()`, `newSession({ treeContext, systemPrompt?, tools? })`, `resumeSession(id)`, `onPermissionRequest`, `onToolCall`, sessions with `prompt()`, `cancel()`, `on('update')`, `dispose()`). Acorn's `mossClient.ts` stub feature-detects `host.harness` and its chat history is already persisted per-project *per-agent*, so one handle per backend maps straight onto it. The facade lives at `weaveClient.harness` directly, rather than buried under a `services.` prefix, for least friction with the existing stub.

A small generic query (`weaveClient.services.list()` or just per-facade `capabilities()`) covers discovery; the three-state availability model stays: facade always defined, `capabilities()` folds `available` to `false` when the service is disabled or unconfigured (while still reporting descriptive fields so a tool can say "enable X in Moss settings"), and the real resolver error surfaces at first `openSession`.

The `AppletAsrSession` pattern — a transport-agnostic class fully unit-tested without an iframe (23 tests) — is the testing template for the harness session class.

### 4. Permissions

Generalize the ASR two-gate model, with consent keys that carry an optional per-service **sub-scope**:

- `persisted-store`: `serviceEnabled#<serviceId>` (global switch, default `false`) and `serviceConsent#<serviceId>[#<subScope>]#<appletId>` (`granted | denied | undefined`), with revoke/list helpers and a change event, replacing `localAiEnabled`/`appletAsrConsent#...` (migrate the existing keys).
- The sub-scope exists because backends within one service can have materially different privacy properties: a blanket "this tool may use LLM harnesses" grant would let a user who approved a local Ollama backend silently also approve sending their project tree to a hosted Claude. For the harness service the sub-scope is the `backendId`; for ASR it is the model/backend id once ASR grows plurality (see §6). The consent dialog names the backend and whether it is local or remote.
- Group scope: once services can be provided *to a group* over Holochain (§7), consent gains a group dimension on the **provider** side — "I allow these tools in this group to use my backend" — keyed by `(serviceId, subScope, groupDnaHash, toolId)`. The consumer-side per-applet grant above is unchanged. Design the persisted-store helpers so scope is a structured key, not string-concatenation conventions, from the start.
- Consent prompt: the existing native-dialog flow (`asr-request-consent`) becomes `service-request-consent` with service name, backend + locality, and applet name in the copy, still attached to the originating BrowserWindow.
- Settings: the "Local AI" tab becomes a "Services" tab — one section per registered service with the enable switch, live capabilities info, and per-tool grants with revoke. `local-ai-settings.ts` is most of this already.
- Source gating stays: `service-request` is only accepted from `source.type === 'applet'`.

Known limitation, carried over deliberately: enforcement is renderer-side (`applet-host.ts`); main-process handlers do no permission checks, so a compromised renderer could bypass the gates. That is already true for ASR. Moving authoritative enforcement into main requires main to know the applet identity behind a request — record it as a follow-up (it intersects the applet-trust-boundary work from PR #231), don't block v1 on it. Manifest-declared permissions (the ASR plan's deferred "M3 manifest declaration") also stay deferred.

### 5. The harness service itself

The main-process `HarnessServiceHost` is essentially acorn's `sidecar.js` relocated, but promoted from "one configured backend" to a **broker over N configured backends** used simultaneously: an ACP client per agent-subprocess backend (JSON-RPC over stdio), plus direct OpenAI-compatible backends (`directBackend.js`), all behind the same interface. Sessions are keyed by backend; the ASR broker's ref-counting and idle-unload logic applies *per backend* rather than once — another reason to extract that broker logic into the shared package instead of leaving it ASR-specific. Acorn's per-backend system-slot adapters (`systemSlot.js` `ADAPTERS`) are already a keyed dispatch, so the extraction must preserve that shape, not collapse it into a singleton. Two further findings from the acorn branch are load-bearing for the port:

- **Don't trust advertised agent capabilities.** Agents misreport `_meta.systemPrompt`/embedded-context support; the only universally forwarded channel is plain user prompt text. Acorn's `promptContext.js` (inline-text floor) + `systemSlot.js` (per-backend adapters) must come along, not be "simplified away."
- **The abstraction sits above the transport.** Routing a local model through an ACP agent failed (OpenCode never surfaced the hosted tools to the model); the fix was a second, simpler HTTP backend behind the same `HarnessClient` interface. The service host must keep both backend families.

Configuration splits cleanly: **host config** (backend selection, command/base-URL/model/credentials — a Moss settings blob, `${VAR}` interpolation for secrets, editable in the Services settings pane) vs **per-session tool config** (system prompt, skill text, context blocks, the tool's hosted tool declarations — passed by the applet in `newSession`).

The ACP client + backend adapters + prompt composition are not Moss-specific and Acorn's Kangaroo build needs them too — extract them into a shared package rather than copying (candidate homes: a `@theweave/harness-host` package in this monorepo, or the `ai-tools` repo).

Explicitly *not* Moss's job: Acorn's draft/review pipeline (`propose_edits` → inert overlay → human Confirm). That is tool-side policy on top of the tool-call channel and stays in Acorn.

One thing multiplicity does *not* change: the host still owns backend configuration (which backends exist, credentials, models). Tools choose *among* host-configured backends; `newSession` must not become a channel for tools to inject arbitrary endpoints.

### 6. ASR plurality

The same directory shape applies to ASR, just later. Today's host is one whisper-server + one model, and `LocalAsrCapabilities.model` is explicitly read-only telemetry. When ASR grows multiple models (or remote/group-provided ASR, §7), it follows the harness pattern: capabilities lists backend descriptors with locality, sessions are opened against a backend id, and consent sub-scopes by backend. No API break needed now — the existing `localModels.asr` facade can default to the host's preferred backend — but the generic layer's sub-scoped consent keys and `(service, sessionId)` multiplexing mean ASR picks this up without touching the envelope.

### 7. Group-provided services over Holochain (direction)

The eventual goal that gives this abstraction its power: a node with no Claude subscription (or no GPU) sends signals to a group peer that has one, using **Holochain as the transport layer for distributed LLM — and other — services within a group**. A member effectively says "my harness/ASR is available to these tools in this group," and other members' tools discover and use it like any local backend.

This is future work, but it shapes decisions being made now:

- **`ServiceHost` must be transport-agnostic.** Nothing in the interface (§1) may assume the backend is a local subprocess. A `GroupServiceHost` implements the same interface with sessions carried over group-DNA remote signals; the consuming tool sees just another backend descriptor with locality `group` and a provider agent key.
- **Provider side is the mirror image.** The providing node routes inbound group-peer requests to its local broker, gated by its provider-side consent grants (§4): per group, per tool, per backend. The broker/registry split means the provider reuses the same `ServiceHost` it uses locally — only the front door differs (remote signal handler instead of applet-host).
- **The session protocol must be serializable and delay-tolerant.** Request/event/host-request payloads already travel as validated data over postMessage and IPC; keeping them plain data (no transferables beyond byte arrays, explicit timeouts, idempotent close) is what makes them liftable onto signals. The reverse-RPC round-trip (`service-host-request`/`response` with `requestId`) works unchanged over a network — it just needs timeouts tuned for it.
- **Capability discovery becomes partly group-sourced.** Backend descriptors for group-provided services come from group state (who is currently offering what), not local config — which suggests the harness/ASR settings pane and a group-side "services I offer" UI eventually share the descriptor type.
- **Trust changes shape.** Local backends trust the OS boundary; group backends mean member A's tool data transits member B's machine and possibly B's cloud account. That is a consent decision on *both* sides and should be named in the consent copy (locality `group`, provider identity), never inferred.

None of this lands in M0–M4; the deliverable now is that the interfaces above don't foreclose it.

### 8. Two more use cases: connections and membrane

**Connections** is the login service. A person signs in to an outside web service (Google, GitHub) one time in Moss. Main holds the tokens, encrypted with `safeStorage` as `src/main/feedback/reporterSeed.ts` does. A tool never sees a token. The tool asks main to make the web request, and main attaches the token and refuses hosts that the provider definition does not list. First consumers: Tempo (Google Calendar) and KanDo/Acorn (GitHub issues).

```ts
interface ConnectionsApi {
  providers(): Promise<ProviderDescriptor[]>;
  list(): Promise<ConnectionInfo[]>; // id, provider, account label, granted scopes
  request(opts: { provider: string; scopes: string[] }): Promise<ConnectionInfo>;
  fetch(connectionId: string, req: ConnectionRequest): Promise<ConnectionResponse>;
  onChange(cb: (c: ConnectionInfo[]) => void): UnsubscribeFn;
}
```

**Membrane** lets a group publish snapshots to a public web page and admit public input. It needs an always-on web endpoint (a gateway), because a group has no public address. Public input waits in a queue on the gateway. A member's node pulls the queue, and a tool or a person decides what to admit.

```ts
interface MembraneApi {
  targets(): Promise<MembraneTarget[]>;
  publish(targetId: string, snapshot: Snapshot): Promise<PublishedInfo>;
  inbox(targetId: string): InboxHandle; // pull and acknowledge untrusted public items
}
```

### 9. What these use cases change in sections 1 to 7

1. **Requests without a session (§1, §2, §3).** `ServiceHost` only has `request(sessionId, payload)`, and `service-event` always carries a `sessionId`. Connections has no sessions. Add `call(payload, ctx)` to `ServiceHost`, make `sessionId` optional on `service-event`, and let `ServiceTransport.subscribe` deliver service-level events (the `onChange` case).
2. **Caller identity resolved in main (§1, §4).** `SessionContext` is not defined. Define it as `{ appletId, toolId, groupDnaHash, webContentsId }`, filled by main and never taken from the renderer payload. `src/main/appletZomeCallAuthorizer.ts` already resolves applet identity for zome call signing. Renderer-side enforcement was an accepted limit for ASR. It is not acceptable for credentials, so main-side enforcement moves from "follow-up" to a prerequisite of the connections host.
3. **Grants are records, not one sub-scope string (§4).** A connections grant is `(appletId, connectionId, scopes[])`, and scopes grow over time. Make the grant a structured record with a service-defined `detail` field, and let a service ask for a new consent when the request exceeds the grant. Store grants for main-enforced services in main, not in renderer localStorage.
4. **Shared secret store (§5).** The harness section puts credentials in a settings blob with `${VAR}` interpolation. Add one `SecretStore` in `src/main/services/` on `safeStorage`. Connections and the harness both use it. A harness backend can then name a connection as its credential.
5. **Interactive requests (§1).** A login runs in the system browser and has no deadline. `src/main/appletRelayPolicy.ts` already exempts `asr-open-session` from the relay timeout by name. Replace that with a per-service declaration of which requests wait on a person, and give every such request a cancel path.
6. **Work with no open tool (§1).** The two ownership models (webContents, or appletId with a TTL) both assume a live or recently live iframe. Polling an outside service and pulling the membrane inbox need a third model: a host-owned job that survives restarts and delivers queued events when the tool next loads. This is not designed here. Version 1 of both services can run only while the tool is open.
7. **Callers that are not tools (§4).** The plan accepts `service-request` only from `source.type === 'applet'`. Membrane is a service of the group, and Moss itself can be the consumer (a group feature that publishes snapshots). The registry needs a Moss-internal front door with its own identity in `SessionContext`.
8. **Store-and-forward on the group transport (§7).** Section 7 assumes live sessions over remote signals. A membrane provider and a "bridge member" who lends a GitHub connection to the group are both group-provided services, but their consumers are often offline at the same time as the provider. The group transport needs a second mode where requests and results are DHT entries, not signals.
9. **Payload limits (§2).** `fetch` bodies and snapshots are larger than ASR or harness messages. The envelope schema must state a maximum body size, and each service states its own lower limit.
10. **Manifest declaration (§4).** Still deferred, but connections makes it more useful: a tool that declares its providers, scopes and hosts in `weave.config.json` lets a person review them at install time.

Not the job of the service layer: sync logic. The tool decides what to write to its DHT. The developer guide must cover two problems that every sync tool has. If several members connect the same outside account, each node imports the same item, so the tool needs deterministic ids or one named bridge member. A desktop node cannot receive a webhook, so sync is by polling.

Not a code problem, but a blocker with lead time: someone must own the OAuth client registrations. Google requires app verification for calendar scopes and caps an unverified client at 100 users. The provider definition carries the client id. Moss ships its own for Google and GitHub, and a tool or a person can override it. Sign-in must use the system browser with a loopback redirect and PKCE, because Google blocks embedded web views. GitHub also has the device flow, which needs no redirect.

### Code state at the December review

- The `ai-transcription` branch merged as PR #249 with its `asr-*` plumbing. The generic envelope does not exist. M1 is now a refactor on merged code, so the sequencing question in M1 is closed.
- A third hand-built service landed: Audio Sources (`request-audio-sources`, grants held in main in `src/main/audioSourceGrants.ts`, audio delivered over a `MessagePort`). Its grant model in main is closer to what item 3 needs than the ASR localStorage consent. Its `MessagePort` stream does not fit the "plain data only" envelope. M1 must decide between two options. The envelope gains an optional port transfer, or Audio Sources keeps its own data path and moves only its control messages and grants.

## Milestones (TDD, each lands green on its own)

- **M0 — envelope types + transport.** `ServiceTransport`, envelope types, TypeBox schemas in libs/api + `validationSchemas.ts`. Unit tests at the transport seam (no iframe, no Electron), mirroring `libs/api/src/__tests__/asr.test.ts`.
- **M1 — registry + ASR port.** `ServiceRegistry` in main with generic IPC, ownership, cleanup, consent channel; `AsrServiceHost` wraps the existing broker; iframe/applet-host/preload switch to the generic channels; `localModels` facade unchanged for tools. Done when the ASR example-applet test panel works unmodified and the ~10 existing `src/main/asr/__tests__` suites still pass. (Sequencing: if `ai-transcription` is close to shipping, land it as-is first and make M1 a refactor on top — the facade makes that a compatible change. If not, rebase the branch onto the generic plumbing before merge and skip the churn.)
- **M2 — generalized permissions + settings.** Key migration, generic consent dialog, "Services" settings pane. Tests for gate logic (disabled → capabilities folded; denied → throws; consent persisted; revoke event fires).
- **M3 — harness host v1.** Extract the ACP client + direct backend + prompt composition into the shared package (acorn's 27 dev-harness test suites come along); `HarnessServiceHost` in main as a multi-backend broker from the start (`list`/`get`, per-backend sessions and consent sub-scopes — even if the initial config UI only lets the user define one or two backends); reverse-RPC path (`service-host-request` round-trip) tested against a fake service. Resumable-session policy (appletId ownership, TTL) implemented here since ASR doesn't exercise it.
- **M4 — consume it.** `weaveClient.harness` facade; Acorn's `MossHarnessClient` filled in against it; a harness panel in the example applet (pattern: `asr-test.ts`); a services developer guide generalizing `docs/build/transcription.md` (feature detection, three-bucket error taxonomy, fallback pattern for tools shipped outside Moss).

- **M5 — main-side enforcement.** Items 2 to 5 of §9: `SessionContext` filled by main, grants as records stored in main, `SecretStore`, and the interactive-request declaration. Items 1 and 9 of §9 belong in M0, because they change the envelope.
- **M6 — connections host.** GitHub first (device flow, no client verification), then Google. `weaveClient.connections` facade, a connections panel in the example applet, a Connections section in the Services settings pane. M6 does not depend on M3 or M4.
- **M7 — membrane.** Outbound publish through a connection (for example GitHub Pages) needs no new infrastructure. The gateway, the inbox, the Moss-internal front door and the store-and-forward group transport (items 6 to 8 of §9) need their own design document.

## Open questions

- Facade naming: `weaveClient.harness` (matches Acorn's stub) vs everything under `weaveClient.services.<id>`. Recommendation: top-level typed facades (`localModels`, `harness`) + a generic `services` query for discovery; the envelope is an implementation detail.
- Sequencing of M1 vs landing `ai-transcription` (see M1 note) — depends on how close that branch is to release.
- Process model: the ASR plan's intended `utilityProcess` isolation for brokers applies equally to the harness (an agent subprocess OOM shouldn't take main down), and more so with N concurrent backends. Same follow-up, same seam.
- Main-process permission enforcement and manifest-declared permissions — both deferred, both recorded above. The group direction (§7) raises the stakes: provider-side grants gate access to *someone else's* requests, so they need enforcement at the provider's front door (main / signal handler), not in a renderer.
- Concurrent harness sessions per tool (acorn's `acorn-concurrent-sessions-plan.md`): the generic transport should multiplex by `(service, sessionId)` from day one so this is tool-side work only.
- Group transport specifics (§7): signal payload size limits for streaming updates, session liveness across peer disconnects, and whether provider discovery lives in the group DNA or a dedicated service DNA — all deliberately unresolved here; a separate design doc when that phase starts.

- Who owns the Google and GitHub OAuth client registrations, and who starts the Google verification.
- Who runs the membrane gateway: Lightningrod for all groups, or each group brings its own.
- Whether a tool iframe keeps running when its view is closed. Not checked in the December review. The answer decides how much of item 6 of §9 version 1 can skip.
- Tools that also ship outside Moss (Tempo has a Tauri build planned) need a fallback for `connections`. The M4 developer guide's fallback pattern must cover it.

## Primary touchpoints

- `libs/api/src/` — new `services.ts` (transport, envelope, facade helpers), `harness.ts`; `asr.ts` retargeted onto `ServiceTransport`; `types.ts` envelope variants.
- `iframes/applet-iframe/src/index.ts` — one generic transport adapter replacing the ASR-specific one; `service-event`/`service-host-request` re-dispatch.
- `src/renderer/src/applets/applet-host.ts` — two generic cases replacing four `asr-*` cases; permission gates parameterized by service.
- `src/renderer/src/applets/` — `asr-bridge.ts` generalizes to `service-bridge.ts` (event fan-out keyed by service+session).
- `src/preload/admin.ts`, `src/renderer/src/electron-api.ts` — generic `serviceRequest`/`onServiceEvent`/`serviceHostRespond`.
- `src/main/services/` — new registry + wireUp; `src/main/asr/` becomes the first host; new `src/main/harness/` (thin wrapper over the extracted package).
- `src/renderer/src/persisted-store.ts`, `self/settings/` — generalized keys + Services pane.
