# Weave services: build design

Status: 2026-12-17. This document is the build design for branch `feat/weave-services`. It refines `plans/services-abstraction.md` after a second review against Audio Sources and against service types that do not exist yet. Decisions that the user did not make are assumption points (APs). Each AP is listed in `assumptions.md` with the commits that depend on it.

## 1. Service types used to test the design

The design must carry these services without a new primitive for each one. The table shows the parts of each service that the abstraction must support.

| Service | Shape | Consent | Where data goes | Callers | Lifetime |
|---|---|---|---|---|---|
| ASR (Transcription) | session: open, push, events, close | grant per tool | stays on device | tool, Moss UI | ends with the frame |
| Audio Sources | call that returns a port stream | each request (picker) | stays on device | tool, cross-group view | ends with the frame or by the person |
| LLM harness | session plus host-to-tool requests | grant per tool and backend | device, remote, or group peer | tool | outlives a reload |
| Connections (OAuth, GitHub, Google) | call | grant per tool, connection and scopes | remote, named hosts | tool, Moss UI | none, later host jobs |
| Crypto wallet | call | grant to see addresses, each request to sign or send | device (sign), remote (broadcast) | tool | none |
| File storage (a folder) | call plus port stream for large files | grant per tool and folder, picker on first use | stays on device | tool | none |
| Git | a Connections provider (remote) or a File storage grant plus git operations (local) | as those services | as those services | tool | none |
| Moss telemetry | call (record), host job (upload) | grant from the person per category, outbox the person can read | remote, one named host | Moss UI, later tools | host job |
| Membrane | call (publish, pull inbox) | grant per tool and target | remote, the target's host | tool, Moss UI (group feature) | later host jobs |

Git and the wallet need no new primitive. Git is a provider of Connections or a user of File storage. The wallet is a service with two consent modes on different operations.

## 2. The consent rule

The maxim: no data leaves the device, and no resource is used for a caller, without the person's consent for that caller, that purpose and that destination. The design makes this structural instead of a convention.

1. Every service has a global switch. The default is off. A service that is off answers only `describe`, with `enabled: false`.
2. Every operation declares one consent mode:
   - `none`: the operation reads what the service can do. It uses no resource and sends nothing anywhere.
   - `grant`: the first call asks the person. The answer is stored per caller and scope and the person can revoke it in Settings.
   - `each`: the service asks the person on every call, with its own UI (a picker, a signature preview).
3. A grant names a scope. The service computes the scope from the arguments (a connection, a target, a backend). A grant for one scope never covers another scope.
4. A service that sends data off the device declares this. It gets no general network access. It gets an `egress` object from the registry that only reaches the destinations that the current grant names. A request to any other host fails. The consent prompt lists those destinations by name.
5. Installing, enabling or listing a service sends nothing anywhere. A provider definition (for example Google) is data. Moss contacts the provider only when a granted call needs it.
6. The registry in the main process enforces all of this. The renderer only reports who the caller is (AP-4).

## 3. Primitives

The abstraction has five primitives. Each existing or planned service is a combination of them.

1. Call: `{ service, op, args }` to a reply. A reply can transfer `MessagePort`s (Audio Sources, File storage).
2. Session: an operation marked `opensSession` returns `{ sessionId }`. The registry records the owner. An operation marked `inSession` must name a session that the same caller owns. The registry closes a caller's sessions when its frame or window goes away.
3. Event: the main process sends `{ service, sessionId?, event }` to a caller. Without a session id the event goes to every frame of that caller.
4. Consent: section 2.
5. Caller identity: `{ kind: 'applet', appletId } | { kind: 'cross-group', toolId } | { kind: 'moss' }`, with the frame and window that the call came from.

This branch does not build three things (AP-5). The harness needs host-to-tool requests and sessions that outlive a reload. Connections sync, telemetry upload and the membrane inbox need host jobs that run while no tool is open. The envelope leaves room for them: a new message type and a new owner kind, with no change to existing services.

## 4. Wire

Tool side (`libs/api/src/services.ts`): one request type `service-call` and one parent message type `service-event`. `ServiceTransport` is the seam that tests replace. Typed facades sit on top: `weaveClient.localModels` and `weaveClient.captureAudioSources` keep their shapes. `weaveClient.services.describe()` lists services. `weaveClient.membrane` is the spike facade.

Renderer (`applet-host.ts`): one `service-call` case. It resolves the caller from the iframe origin and forwards to main with the frame key and the sender window. A `service-bridge` routes events back to frames and to Moss UI listeners.

Main (`src/main/services/`): `ServiceRegistry` owns the IPC channels `service-call`, `service-event`, `service-release-frame`, the settings channels, the grant store and the consent dialog. Each service is a `ServiceHost` with an operation table. Electron imports stay in `wireUp.ts`. The rest is pure and unit-tested.

## 5. Existing services after the refactor

ASR: the tool-facing `asr-*` request types are gone. `AsrServiceHost` wraps the existing pure handlers. Consent moves from renderer localStorage to the main grant store, and the old keys are migrated one time. Hearth dictation calls ASR as the caller `moss`. The model management IPC (download, select) stays as it is, because it is settings, not a tool surface.

Audio Sources: `request-audio-sources` becomes `service-call { service: 'audio-sources', op: 'request' }`. The picker stays, as consent mode `each`. The port delivery becomes a generic service port delivery. The grant list and the stop button in Settings stay as they are.

Screen pickers (`user-select-screen`, `user-select-screen-area`) stay outside the abstraction (AP-6).

## 6. Membrane spike

The gateway mock in `services/membrane-gateway/` is a `fetch(request, env)` handler, the shape of a Cloudflare Worker. A Node server adapter runs it on a droplet, with storage in memory or in a JSON file. It has:

- `PUT /api/groups/:group/pages/:page` with the group's publish key: store a snapshot.
- `GET /g/:group/:page`: the public page.
- `POST /g/:group/inbox`: a public submission, with size and rate limits.
- `GET /api/groups/:group/inbox` and `POST /api/groups/:group/inbox/ack` with the publish key: pull and acknowledge.

`MembraneServiceHost` in main has the operations `targets` (none), `publish` (grant per tool and target), `pull-inbox` (grant per tool and target) and `ack-inbox`. A target is host configuration: gateway URL, group, publish key in the secret store. Inbox items reach the tool marked untrusted. What a tool admits into its DHT is the tool's decision.
