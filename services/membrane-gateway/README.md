# Membrane gateway (spike)

A group's membrane to the web. Members publish snapshots that the gateway serves as public pages. The public leaves messages in an inbox that members pull. The gateway never forwards public input. A member's Moss pulls it, and the group decides what enters its tools.

`src/handler.ts` is a `fetch(request)` handler, the shape of a Cloudflare Worker. `src/node-server.ts` runs it on Node, for a droplet or for local development.

## Run it locally

```bash
cd services/membrane-gateway
npx tsc -p .
GATEWAY_GROUPS='{"my-group":"a-long-random-key"}' PORT=8787 node dist/node-server.js
```

Set `GATEWAY_DATA` to a file path to keep pages and the inbox across restarts.

## API

| Method and path                           | Who                                   | What                                                                             |
| ----------------------------------------- | ------------------------------------- | -------------------------------------------------------------------------------- |
| `PUT /api/groups/:group/pages/:page`      | member, `Authorization: Bearer <key>` | store a snapshot `{ title, sections: [{ heading?, text }], acceptSubmissions? }` |
| `GET /g/:group/:page`                     | public                                | the page as HTML, all text escaped, no script                                    |
| `GET /g/:group/:page.json`                | public                                | the snapshot as JSON                                                             |
| `POST /g/:group/inbox`                    | public                                | a message `{ name?, text }`, JSON or form post, rate limited                     |
| `GET /api/groups/:group/inbox?after=<id>` | member                                | messages after a cursor                                                          |
| `POST /api/groups/:group/inbox/ack`       | member                                | `{ ids }`: delete pulled messages                                                |

Limits are in `DEFAULT_LIMITS` in `src/handler.ts`. One publish key per group is a spike shortcut. See `plans/weave-services/assumptions.md`, AP-11.

The rate limit counts each client address, and an IPv6 client by its /64 network. If the gateway runs behind a reverse proxy, set `TRUST_PROXY=1`, so that the limit counts the address in `X-Forwarded-For`. A full inbox refuses new messages until members acknowledge old ones, so many clients together can fill it. A production gateway needs a stronger defense, for example a challenge on the form.
