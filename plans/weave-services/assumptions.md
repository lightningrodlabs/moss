# Weave services: assumption points

Each assumption point (AP) is a decision that the user did not make. The build continued with the choice below. The "Commits" line names the commits that depend on the AP, so a different answer can be applied by reverting or redoing those commits. Review all APs at the end of the build.

## AP-1: base branch

Choice: branch `feat/weave-services` from `main` (baf6191b).
Alternative: base on `refactor/applet-channel`, which rewrites the applet request routing in `applet-host.ts`.
Reason: that branch is based on `main-0.7`, unmerged, last changed 2026-10-05. The services change adds one request case, so whichever branch merges second has a small conflict.
Commits: all.

## AP-2: native build, not subagent-driven

Choice: I build each step myself in this session. Subagents do only the independent reviews at the end.
Alternative: one subagent per task with a review between tasks.
Reason: the refactor crosses six layers (api, iframe, renderer, preload, main, settings) that share types. Handoffs between subagents lose that context.
Commits: none (process only).

## AP-3: which services count as "existing"

Choice: ASR (Transcription) and Audio Sources move onto the abstraction. The screen pickers (`user-select-screen`, `user-select-screen-area`) and LAN discovery stay as they are.
Reason: the screen pickers are one-shot pickers with no switch, grant or session, so the abstraction adds nothing. LAN discovery is not a tool-facing service.
Commits: see the ASR and Audio Sources commits.

## AP-4: enforcement in main, identity from the renderer

Choice: the main process enforces switches, grants, sessions and egress. The renderer tells main which caller sent a request, from the iframe origin.
Alternative: main derives the caller itself, which needs a per-frame channel from each iframe to main.
Reason: the threat is a tool, not the Moss renderer. A tool cannot forge its iframe origin. Today ASR consent is enforced in the renderer only.
Commits: the registry and renderer commits.

## AP-5: primitives left out of this branch

Choice: no host-to-tool requests, no sessions that outlive a reload, no host jobs.
Reason: no existing service and not the membrane spike needs them. The envelope leaves room for them.
Commits: none.

## AP-6: switches and grants live in main

Choice: the service switches and grants move from renderer localStorage (`localAiEnabled`, `appletAsrConsent#…`, `audioSourcesEnabled`) to a JSON file in the profile `config/` folder, owned by main. The renderer reads a cache that main keeps current. The old keys are migrated one time and then deleted.
Alternative: keep them in the renderer and send them with every call.
Reason: AP-4 needs main to own them.
Commits: the grant store and settings commits.

## AP-7: Moss's own UI needs the switch, not a grant

Choice: a call from Moss's own UI (caller `moss`, for example Hearth dictation) passes the global switch check and needs no grant.
Reason: the person starts it with a click in Moss, which is the consent. A grant per Moss feature adds a prompt with no information.
Commits: the registry commit.

## AP-8: egress object

Choice: a service that sends data off the device gets no general `fetch`. It gets an `egress.fetch` that the registry builds per call. It only reaches the hosts that the grant names, and only HTTPS, with `http://localhost` allowed in dev mode.
Reason: this makes "no leak by a loose default" a property of the code, not a review rule.
Commits: the registry and membrane commits.

## AP-9: wire and API break for ASR

Choice: the `asr-*` request types and the `asr-event` message are removed from `libs/api`. The exports `AsrTransport`, `openAsrSession`, `fetchAsrCapabilities`, `warmUpAsr` and `fetchAsrStatus` are replaced by functions on `ServiceTransport`. `weaveClient.localModels` keeps its shape.
Reason: Moss ships the iframe script that speaks this wire, so tools never send these messages. A tool that imported the transport helpers breaks at compile time. I found none.
Commits: the api commits.

## AP-10: gateway mock shape and location

Choice: a workspace `services/membrane-gateway` with a Worker-shaped `fetch(request, env)` handler, a Node server adapter, and storage in memory or a JSON file. No Cloudflare dependency.
Reason: the same handler runs as a Worker or on a droplet. The spike tests it in Node.
Commits: the gateway commit.

## AP-11: membrane target configuration and keys

Choice: a target is `{ id, name, gatewayUrl, groupId, publishKey }`. Targets are stored in main in `config/membrane-targets.json`. In this spike the person adds a target through a settings IPC that a later UI uses. One publish key per group, shared by the members who publish.
Alternative: a key per member, signed requests with the agent key.
Reason: a spike. Per-member signing is the real design and needs the gateway to know the group membership.
Commits: the membrane commits.

## AP-12: membrane facade is experimental

Choice: `weaveClient.membrane` exists only when the host offers it and is marked experimental in its doc comment.
Commits: the membrane commits.

## AP-13: the Audio Sources port path stays specific

Choice: Audio Sources keeps its own port delivery (`audio-source-port`, the port receiver, the grants client) and moves only its control call and its switch onto the registry. The registry has no generic port transfer.
Alternative: a generic `service-port` delivery keyed by call id.
Reason: the port path has tested timing and orphan handling. A second stream service (File storage) is the time to generalize it, with two real cases.
Commits: the Audio Sources commit.

## AP-14: each window calls main directly; the renderer keeps a cache of switches and grants

Choice: the main window and each WAL window send `service-call` straight to main, with the caller taken from the iframe origin. Service calls no longer use the WAL-to-main-renderer relay. Main sends events back to the window that made the call. The renderer reads switches and grants from a cache that main fills (one synchronous read at first use) and updates by event. `PersistedStore.localAiEnabled`, `audioSourcesEnabled` and `appletAsrConsent` keep their API and read the cache, so the settings UI changes little.
Reason: the relay added a 60 s timeout that broke interactive operations. The cache keeps synchronous reads in UI code that exists today.
Commits: the registry wire-up and renderer commits.

## AP-15: Audio Sources stays on by default

Choice: a service starts off, except when it declares `defaultEnabled` and every operation that uses a resource has consent mode `each`. The registry refuses a default-on service with `grant` operations. Audio Sources declares it, because its picker asks on every request. This keeps today's behavior (`audioSourcesEnabled` defaulted to true).
Alternative: every service starts off, which turns Audio Sources off for people who never touched the switch.
Commits: the default-switch commit.
