import { AdminWebsocket, WebsocketConnectionOptions, WsClient } from '@holochain/client';

/** `WebSocket.OPEN`, spelled out so this module also loads where no global `WebSocket` exists. */
const SOCKET_OPEN = 1;

export interface AdminSocketCloseInfo {
  code: number;
  reason: string;
  wasClean: boolean;
}

export interface AdminWebsocketRecoveryOptions {
  /** Open a new connection to the same admin interface. */
  reconnect: () => Promise<WsClient>;
  /** Called each time an admin socket closes, so that the cause can be recorded. */
  onClose?: (info: AdminSocketCloseInfo) => void;
}

/**
 * Connect an AdminWebsocket the moss way: standard `AdminWebsocket.connect`
 * plus recovery from a closed socket.
 *
 * Use this from every long-lived site that needs an `AdminWebsocket`. An
 * instance from `AdminWebsocket.connect` rejects every request with
 * `WebsocketClosedError` once its socket closes, because `@holochain/client`
 * only reconnects sockets that hold an app authentication token.
 */
export async function connectAdminWebsocket(
  options: WebsocketConnectionOptions,
  onClose?: (info: AdminSocketCloseInfo) => void,
): Promise<AdminWebsocket> {
  const adminWs = await AdminWebsocket.connect(options);
  // The client may have redirected the url (launcher environment), so reconnect
  // to where the first connection actually went.
  const url = adminWs.client.url;
  if (!url) throw new Error('Admin websocket has no url to reconnect to.');
  makeAdminWebsocketRecoverable(adminWs, {
    reconnect: () => WsClient.connect(url, options.wsClientOptions),
    onClose,
  });
  return adminWs;
}

/**
 * Keep `adminWs` usable across socket closes: a request made while the socket
 * is not open first replaces `adminWs.client` with a new connection, then runs
 * on it. Holders of the `AdminWebsocket` reference need no changes, because
 * every admin method reads `this.client` at call time.
 */
export function makeAdminWebsocketRecoverable(
  adminWs: AdminWebsocket,
  { reconnect, onClose }: AdminWebsocketRecoveryOptions,
): void {
  const holder = adminWs as unknown as { client: WsClient };
  let reconnecting: Promise<WsClient> | undefined;

  const liveClient = async (): Promise<WsClient> => {
    if (holder.client.socket.readyState === SOCKET_OPEN) return holder.client;
    if (!reconnecting) {
      reconnecting = reconnect()
        .then((fresh) => {
          adopt(fresh);
          holder.client = fresh;
          return fresh;
        })
        .finally(() => {
          reconnecting = undefined;
        });
    }
    return reconnecting;
  };

  const adopt = (client: WsClient): void => {
    client.socket.addEventListener('close', (event) => {
      onClose?.({ code: event.code, reason: event.reason, wasClean: event.wasClean });
    });
    const send = client.request.bind(client);
    client.request = async <Response>(request: unknown): Promise<Response> => {
      const live = await liveClient();
      return live === client ? send<Response>(request) : live.request<Response>(request);
    };
  };

  adopt(holder.client);
}
