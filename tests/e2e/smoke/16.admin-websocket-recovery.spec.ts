import { test, expect } from '../fixtures/moss';
import { startFreshIfLegacyImport, waitForBoot } from '../helpers/bootToReady';

/**
 * Smoke #16 — The renderer's admin websocket recovers from a close.
 *
 * why: the renderer holds one admin websocket for the life of the window, and
 * installing, enabling and listing apps all go through it. A close (for example
 * on a network change) must cost one reconnect, not leave every later admin
 * request failing with WebsocketClosedError until the user reloads.
 */
test('an admin request succeeds after the admin websocket closed', async ({ moss }) => {
  await waitForBoot(moss.mainWindow, 90_000);
  await startFreshIfLegacyImport(moss.mainWindow);

  const result = await moss.mainWindow.evaluate(async () => {
    const app = document.querySelector('moss-app') as unknown as {
      _mossStore: {
        adminWebsocket: {
          client: { socket: WebSocket };
          listApps(args: object): Promise<unknown[]>;
        };
      };
    };
    const admin = app._mossStore.adminWebsocket;
    const firstSocket = admin.client.socket;
    await new Promise<void>((resolve) => {
      firstSocket.addEventListener('close', () => resolve(), { once: true });
      firstSocket.close();
    });
    const closedState = firstSocket.readyState;
    const apps = await admin.listApps({});
    return {
      closedState,
      isArray: Array.isArray(apps),
      replaced: admin.client.socket !== firstSocket,
      liveState: admin.client.socket.readyState,
    };
  });

  expect(result).toEqual({
    closedState: 3, // WebSocket.CLOSED
    isArray: true,
    replaced: true,
    liveState: 1, // WebSocket.OPEN
  });
});
