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
Commits: 6870f444, efc224b6.

## AP-4: enforcement in main, identity from the renderer

Choice: the main process enforces switches, grants, sessions and egress. The renderer tells main which caller sent a request, from the iframe origin.
Alternative: main derives the caller itself, which needs a per-frame channel from each iframe to main.
Reason: the threat is a tool, not the Moss renderer. A tool cannot forge its iframe origin. Today ASR consent is enforced in the renderer only.
Commits: c46b5893, efc224b6.

## AP-5: primitives left out of this branch

Choice: no host-to-tool requests, no sessions that outlive a reload, no host jobs.
Reason: no existing service and not the membrane spike needs them. The envelope leaves room for them.
Commits: none.

## AP-6: switches and grants live in main

Choice: the service switches and grants move from renderer localStorage (`localAiEnabled`, `appletAsrConsent#…`, `audioSourcesEnabled`) to a JSON file in the profile `config/` folder, owned by main. The renderer reads a cache that main keeps current. The old keys are migrated one time and then deleted.
Alternative: keep them in the renderer and send them with every call.
Reason: AP-4 needs main to own them.
Commits: c46b5893, efc224b6, 5fb01d7e.

## AP-7: Moss's own UI needs the switch, not a grant

Choice: a call from Moss's own UI (caller `moss`, for example Hearth dictation) passes the global switch check and needs no grant.
Reason: the person starts it with a click in Moss, which is the consent. A grant per Moss feature adds a prompt with no information.
Commits: c46b5893.

## AP-8: egress object

Choice: a service that sends data off the device gets no general `fetch`. It gets an `egress.fetch` that the registry builds per call. It only reaches the hosts that the grant names, and only HTTPS, with `http://localhost` allowed in dev mode.
Reason: this makes "no leak by a loose default" a property of the code, not a review rule.
Commits: c46b5893, 3a59b4b7.

## AP-9: wire and API break for ASR

Choice: the `asr-*` request types and the `asr-event` message are removed from `libs/api`. The exports `AsrTransport`, `openAsrSession`, `fetchAsrCapabilities`, `warmUpAsr` and `fetchAsrStatus` are replaced by functions on `ServiceTransport`. `weaveClient.localModels` keeps its shape.
Reason: Moss ships the iframe script that speaks this wire, so tools never send these messages. A tool that imported the transport helpers breaks at compile time. I found none.
Commits: 2f38e987, efc224b6.

## AP-10: gateway mock shape and location

Choice: a plain folder `services/membrane-gateway` (not a yarn workspace; the root vitest configuration runs its tests) with a Worker-shaped `fetch(request, env)` handler, a Node server adapter, and storage in memory or a JSON file. No Cloudflare dependency.
Reason: the same handler runs as a Worker or on a droplet. The spike tests it in Node.
Commits: 03d7e382.

## AP-11: membrane target configuration and keys

Choice: a target is `{ id, name, mossGroupId, gatewayUrl, groupId, publishKey }`. Targets are stored in main in `config/membrane-targets.json`. In this spike the person adds a target through a settings IPC that a later UI uses. One publish key per group, shared by the members who publish.
Alternative: a key per member, signed requests with the agent key.
Reason: a spike. Per-member signing is the real design and needs the gateway to know the group membership.
Commits: 3a59b4b7, 69ac14f6.

## AP-12: membrane facade is experimental

Choice: `weaveClient.membrane` exists only when the host offers it and is marked experimental in its doc comment.
Commits: 3a59b4b7.

## AP-13: the Audio Sources port path stays specific

Choice: Audio Sources keeps its own port delivery (`audio-source-port`, the port receiver, the grants client) and moves only its control call and its switch onto the registry. The registry has no generic port transfer.
Alternative: a generic `service-port` delivery keyed by call id.
Reason: the port path has tested timing and orphan handling. A second stream service (File storage) is the time to generalize it, with two real cases.
Commits: 6870f444.

## AP-14: each window calls main directly; the renderer keeps a cache of switches and grants

Choice: the main window and each WAL window send `service-call` straight to main, with the caller taken from the iframe origin. Service calls no longer use the WAL-to-main-renderer relay. Main sends events back to the window that made the call. The renderer reads switches and grants from a cache that main fills (one synchronous read at first use) and updates by event. The old `PersistedStore` keys `localAiEnabled`, `audioSourcesEnabled` and `appletAsrConsent` are removed. The settings UI reads `servicesState()`, and a one-time migration moves the old values to main.
Reason: the relay added a 60 s timeout that broke interactive operations. The cache keeps synchronous reads in UI code that exists today.
Commits: 6870f444, efc224b6.

## AP-15: Audio Sources stays on by default

Choice: a service starts off, except when it declares `defaultEnabled` and every operation that uses a resource has consent mode `each`. The registry refuses a default-on service with `grant` operations. Audio Sources declares it, because its picker asks on every request. This keeps today's behavior (`audioSourcesEnabled` defaulted to true).
Alternative: every service starts off, which turns Audio Sources off for people who never touched the switch.
Commits: afc7ffdf.

## AP-16: a membrane target belongs to one Moss group

Choice: the person binds each target to a Moss group (`mossGroupId`). For membrane calls only, the main window adds the tool's group ids to the caller. Main lists and accepts only the targets of those groups, and checks this before it asks the person. Membrane calls from WAL windows and cross-group views are refused, because those windows have no group lookup.
Alternative: targets visible to every tool, with the group named in the consent prompt.
Reason: a review found that a tool in one group could ask to publish to another group's page. The group lookup is a local zome call, so it runs only for membrane calls.
Commits: 69ac14f6.

## AP-17: a change by the person during a call wins over the call

Choice: the registry keeps change counters for each service switch, each caller's grants and each window's page. A call compares them after the consent prompt, after a session opens, and before each egress fetch. If the person switched the service off, revoked the grant or the page navigated, the call fails and a new session closes. Editing a membrane target revokes its grants.
Reason: a review found that a call in flight during a consent prompt or a slow model load outlived a switch-off.
Commits: e49240cb, 69ac14f6.

## AP-18: Permissions is the one place for switches and tool access

Choice: the Permissions sub-tab holds the switch of every tool-facing service and everything each tool may do, grouped by service: stored decisions with revoke, and the Audio Sources captures running now with stop. The Transcription and Audio Sources sub-tabs keep only what is specific to them (models, availability check, live capture details) and show whether the service is on, with a button to Permissions. Local Discovery is a Moss network setting, not a tool-facing service, so it keeps its own switch and has no row in Permissions.
Alternative: no Permissions tab, a switch and grant list on each service tab, and a new tab for Membrane.
Reason: in testing, the duplicated lists disagreed (Audio Sources captures did not appear in Permissions). One place answers "what can each tool do" as more services arrive.
Commits: 42875cca.


## AP-19: Services is its own dialog, one page per service (replaces AP-18)

Choice: a Services dialog, opened from a puzzle-piece icon (mdiPuzzle) in the sidebar between Library and Settings, lists every service on the left with whether it is on: Transcription, Audio Sources, Membrane and Local Discovery. Each service page has the same parts in the same order: the switch with a note on what the service does and where its data goes, then Setup, Tool access and Activity, each hidden when it does not apply. Local Discovery uses the same page; its Tool access says only Moss uses it. Audio Sources has no stored decisions, so its permissions are its Activity, the captures running now. Settings no longer has a Services tab, and the Permissions tab is gone. The sidebar icon shows a red dot while a tool captures audio.
Alternative: one sidebar menu icon that opens Library, Services or Settings, which keeps a slot for groups. Or a per-Tool view across services, which can be added as a second tab of the dialog later.
Reason: with AP-18 some switches were in Permissions and one (Local Discovery) was not. One page shape per service puts every switch in the same spot and scales to Google, Git or a wallet. A live-capture indicator needs a visible place, which argues for a permanent icon.
Commits: cf513886.

## AP-20: "Local Network", and an offer after a local network join

Choice: the mDNS switch is named Local Network (was Local Discovery). Its note and about dialog say it lets members find each other without the Moss servers, and that joining with a local network invite does not need it, because the invite beacon listens only while the invite or join dialog is open. After a successful local network join with the switch off, Moss offers to turn it on. The offer saves the setting for the next start and does not relaunch, because a relaunch right after a join would interrupt the new group while it sets up.
Alternative: "Nearby Peers"; or offer "Relaunch now" in the prompt.
Reason: the user's decision on the name. The offer closes the gap where someone joins offline and then cannot reach the inviter without servers.
Commits: 4924673a.

## AP-21: the group token stays in the request until membrane proofs cover every group

Choice: the group token stays in the request until membrane proofs cover every group.
Commits: 657a1e0e, 6ff05bc9.

## AP-22: the record is `GroupMetaData`, so the token is permanent on the DHT and rotation is the only removal

Choice: the record is `GroupMetaData`, so the token is permanent on the DHT and rotation is the only removal.
Commits: db57bfc8.

## AP-23: one relay per group, not a list

Choice: one relay per group, not a list.
Commits: db57bfc8, 6623fa35.

## AP-24: credentials are per member (one mint per member per period), not one credential for the group

Choice: credentials are per member (one mint per member per period), not one credential for the group.
Reason: This gives usage per member.
Commits: 6623fa35.

## AP-25: the client package lives in Moss as its own npm package, and Presence depends on it

Choice: the client package lives in Moss as its own npm package, and Presence depends on it.
Commits: c135c01c.

## AP-26: The broker reserves a quota slot before it mints and releases it on failure

Choice: The broker reserves a quota slot before it mints and releases it on failure.
Reason: Concurrent requests could otherwise pass the quota.
Commits: 6ff05bc9.

## Decision (2026-12-19): the membrane service is in dev builds only for 0.16

Choice: packaged builds do not register the membrane service, so they show no Membrane page, and `weaveClient.membrane.available()` is false. Dev builds keep it.
Reason: the membrane is a spike. Its gateway has no deploy and AP-1 to AP-20 are not reviewed yet. Leaving it out lets rc.15 and 0.16 ship. To turn it on in 0.16.x, remove the `app.isPackaged` check around `wireUpMembrane` in `src/main/index.ts`.
