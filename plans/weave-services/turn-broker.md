# Group TURN relay through a broker

Status: plan, not started. Branch: `feat/weave-services`.

## Goal

A steward provisions a TURN relay once for a group. When a call needs a relay, each member's
client gets short-lived relay credentials. No member holds the secret
that mints credentials.

TURN is a relay server. If two peers cannot connect directly, it carries their
WebRTC media. ICE servers are the STUN and TURN addresses, with a username and a
password, that a WebRTC connection receives at setup.

## Decisions already made

- Direct mode is a broker that the steward deploys to their own account. It is not
  the steward's Moss.
- Each request is signed with the member's agent key for that group.
- The paid service from HBE and the self-deployed broker run the same code and speak
  the same protocol.
- The relay is for every tool that uses WebRTC, not for Presence only. The record is
  per group, and the grant is per tool.

## Use case matrix

| Case | Who configures | Who calls the broker | Covered by |
| --- | --- | --- | --- |
| Moss, tool in a group | Steward, in Services → Relay | Moss main process, for the tool | Phases 1 to 4 |
| Stand-alone Presence | Steward, in the space settings | The Presence page | Phase 5 |
| Paid broker (HBE) | HBE operates it, steward subscribes | Same client | Phases 1 and 6 |
| Self-deployed broker, Cloudflare TURN | Steward deploys with their TURN key | Same client | Phase 1 |
| Self-deployed broker, own TURN server on a droplet | Steward deploys with the coturn secret | Same client | Phase 1 |
| Personal TURN fields in Presence | Each person | Nobody (static values) | Unchanged |

## Parts

```
steward ──writes──▶ group record "turn-relay" { brokerUrl, groupId, groupToken }
                              │ (every member reads it)
tool ─service-call─▶ Moss `relay` service ─signed POST─▶ broker ─mint─▶ Cloudflare / coturn
        ◀── iceServers, expiresAt ──┘
```

1. `libs/turn-broker-client` (in Moss, published as `@theweave/turn-broker-client`).
   Pure TypeScript with no Moss or Holochain dependency, so stand-alone Presence can
   install it alone. It sits in the same repository as the broker, and one test runs
   the client against the broker handler to keep the two in step. It builds the request,
   takes a `sign(bytes)` function and a `fetch` function as inputs, checks the reply,
   and caches credentials until 5 minutes before expiry. This is the refresh logic
   that `presence/ui/src/presence-app.ts` has today.
2. `services/turn-broker` (in Moss, next to `services/membrane-gateway`, same shape:
   a Worker-style `fetch(request, env)` handler, a Node adapter, storage in memory or
   a JSON file).
3. Moss host service `relay` in `src/main/relay/`, built on the pattern of
   `src/main/membrane/serviceHost.ts`.
4. `libs/api/src/relay.ts`, the facade for tools.
5. Presence reads the group relay and adds it to `iceConfig`.

## Broker protocol

One endpoint for clients:

```
POST {brokerUrl}/v1/groups/{groupId}/ice-servers
body: { agent, timestamp, nonce, ttl, groupToken }
header: x-weave-signature = ed25519 signature by `agent` over the SHA-512 digest of the body

200: { iceServers: RTCIceServer[], expiresAt }
401: bad signature, stale timestamp, or wrong group token
402: { reason: "payment" }      the subscription is not paid
403: { reason: "blocked" }      the steward blocked this agent
429: { reason: "quota", retryAfter }
```

Rules in the broker:

- It verifies the signature, then the timestamp (within 2 minutes), then the token.
- It refuses a nonce that it saw before inside the timestamp window.
- It keeps a count per group and per agent, and a block list per group.
- It answers cross-origin requests, because stand-alone Presence calls it from a page.
- It never returns the provider secret.

Provider backends behind one interface `mint(ttl, label) → { iceServers, expiresAt }`:

- `cloudflare`: the call that `presence/ui/src/cloudflare-turn.ts` makes today, moved
  to the broker. Inputs: TURN key ID and API token.
- `coturn`: the shared-secret scheme of coturn (`use-auth-secret`). The username is
  `{expiry}:{label}` and the password is the HMAC-SHA1 of the username with the secret.
  No network call.

Authorization is data on the group, not a second code path. Each group on the broker
has a token, a block list, a daily quota per agent, and an optional `paidUntil` date.

- Self-deployed: no `paidUntil`, so the broker asks for no payment.
- Paid: a billing system sets `paidUntil` and the quota through the steward endpoints.

Steward endpoints, protected by an admin key: create a group, rotate the group
token, block an agent, read usage.

## The group record

The steward's Moss writes a `GroupMetaData` entry with the name `turn-relay`. The
group DNA already limits this entry type to stewards, so the DNA does not change.
`data` is JSON:

```
{ version: 1, brokerUrl, groupId, groupToken, label }
```

The entry type cannot be updated or deleted. The newest entry wins, and an entry
with an empty `brokerUrl` means "no relay".

The group token is a shared secret that every member can read, and a removed member
keeps it. It is weak on purpose: it mints only short-lived credentials, under a
quota, and the steward can rotate it. When every group has a membrane proof, the
proof replaces the token in the request and the record drops the field.

## Moss service `relay`

- Operations: `status` (consent `none`: is a relay configured for my group) and
  `ice-servers` (consent `grant`).
- Scope of the grant: the group ID. Destinations: the origin of `brokerUrl`. The
  egress layer then refuses every other host.
- The consent prompt names the broker host and says that its operator sees the
  member's IP address and the time of each request. The switch is off by default.
- If the steward changes `brokerUrl`, the grants for that group go and Moss asks again.
- The renderer reads the group record and passes it to main, as it passes
  `groupIds` today. Main signs with the group's agent key and calls the broker.
- The tool receives only `{ iceServers, expiresAt }`.
- Services dialog: a "Relay" page. Setup shows each group's broker host and, for a
  steward, a form (broker URL, group ID, token). Tool access lists the grants.

## Phases

Each phase lands with its tests first.

1. Broker. Handler tests in Node for: signature, replay, token, block, quota,
   payment state, both backends (Cloudflare with a stub fetch, coturn against a known
   HMAC vector), cross-origin headers. Then one manual deploy as a Worker with a real
   TURN key.
2. Client package. Tests for: request bytes, reply checks, cache, refresh before
   expiry, error mapping (payment, quota, blocked).
3. Moss service and API facade. Tests on the pattern of
   `src/main/membrane/serviceHost.test.ts`: no grant means no call, egress limited to
   the broker, grants revoked on a URL change, switch off wins over a call in flight.
4. Group record and UI. Steward form, member page, strings in all 8 locales.
   Presence in Moss: add the group relay to `iceConfig`, keep the personal fields.
5. Stand-alone Presence. The space record holds the same JSON. The page uses the
   client package with its own `sign` and `fetch`.
6. Paid broker. Subscription check and plan quotas behind `authorize`. Billing
   itself is outside this plan.

## Assumption points

- AP-21: the group token stays in the request until membrane proofs cover every group.
- AP-22: the record is `GroupMetaData`, so the token is permanent on the DHT and
  rotation is the only removal.
- AP-23: one relay per group, not a list.
- AP-24: credentials are per member (one mint per member per period), not one
  credential for the group. This gives usage per member.
- AP-25: the client package lives in Moss as its own npm package, and Presence
  depends on it.

## To verify before phase 3

- Moss main can sign arbitrary request bytes with a group's agent key.
  `handler.signZomeCall(bytes, provenance)` in `src/main/utils.ts` signs a hash.
  If raw signing is not available, the plan signs the SHA-512 of the body.
- Stand-alone Presence can get the same signature from its page.
- The largest `ttl` that Cloudflare accepts, and whether it accepts a label per
  credential for usage reports.
