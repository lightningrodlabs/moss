# TURN broker

Mints short-lived TURN credentials for the members of a group. The provider secret (a Cloudflare API token or a coturn shared secret) lives only in the broker's environment. A member proves membership with the group token and an Ed25519 signature, and gets credentials that expire.

The handler (`createBroker`) is a plain `fetch(request)` function. It runs on Node (`src/node-server.ts`) or as a Cloudflare Worker (`src/worker.ts`).

## Variables

| Name | Meaning |
| --- | --- |
| `ADMIN_KEY` | Required, at least 16 characters. Bearer key for the admin route. |
| `PROVIDER` | `cloudflare` (default) or `coturn`. |
| `CF_TURN_KEY_ID`, `CF_TURN_API_TOKEN` | Required for `cloudflare`. |
| `COTURN_SECRET`, `COTURN_URLS` | Required for `coturn`. `COTURN_URLS` is comma-separated. |
| `MAX_TTL` | Largest credential lifetime in seconds. Default 86400. |
| `PORT`, `HOST`, `DATA_FILE` | Node only. Defaults: 8787, 127.0.0.1, in-memory storage. |

## Run on a droplet

```sh
yarn typecheck && yarn build
ADMIN_KEY=... PROVIDER=coturn COTURN_SECRET=... COTURN_URLS=turn:turn.example.org:3478 \
DATA_FILE=/var/lib/turn-broker/data.json node dist/node-server.js
```

The server listens on 127.0.0.1. Put a TLS reverse proxy in front of it; Moss requires an HTTPS broker URL. `DATA_FILE` is one JSON file and suits a single process.

## Deploy as a Worker

1. Create a KV namespace and put its id in `wrangler.toml` (binding `BROKER`).
2. Set each secret: `wrangler secret put ADMIN_KEY`, then `CF_TURN_KEY_ID` and `CF_TURN_API_TOKEN` (or `COTURN_SECRET` and `COTURN_URLS`).
3. `yarn build && wrangler deploy`.

KV has no atomic increment, so quotas and nonce checks are approximate when several Worker isolates serve requests at once. A Durable Object store would make them exact; it is not built.

## Create a group

```sh
curl -X PUT https://broker.example.org/v1/admin/groups/my-group \
  -H "authorization: Bearer $ADMIN_KEY" -H 'content-type: application/json' \
  -d '{"dailyQuotaPerAgent": 20}'
```

The reply holds the generated `token`. Send the same request again to change `dailyQuotaPerAgent`, `dailyQuotaPerGroup` (default 200), `blocked` (agent keys), `paidUntil` (epoch ms, or `null` to clear) or `token`.

The broker cannot tell which keys belong to members. Anyone who has the group token can sign with a new key, and each new key gets its own `dailyQuotaPerAgent`. So `dailyQuotaPerGroup` is the limit on what a group costs you, and `blocked` stops only one key. To shut out a person who has the token, change the token. Read a day's usage with `GET /v1/admin/groups/my-group/usage?day=2026-12-18`.

## What to paste into Moss

The group's relay setting takes this JSON:

```json
{ "version": 1, "brokerUrl": "https://broker.example.org", "groupId": "my-group", "token": "<token from the reply>" }
```
