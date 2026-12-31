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

/**
 * why: the main process holds its own admin websocket for the life of the app,
 * and tool and group installs go through it. Reloading the window does not
 * replace that socket, so a lost one must recover by itself.
 */
test('a main process admin request succeeds after its admin websocket dropped', async ({
  moss,
}) => {
  await waitForBoot(moss.mainWindow, 90_000);
  await startFreshIfLegacyImport(moss.mainWindow);

  const adminPort = await moss.mainWindow.evaluate(
    () =>
      (window as unknown as { __HC_LAUNCHER_ENV__: { ADMIN_INTERFACE_PORT: number } })
        .__HC_LAUNCHER_ENV__.ADMIN_INTERFACE_PORT,
  );

  // The manager is not reachable from here, so drop the TCP connection under it.
  const dropped = await moss.app.evaluate(async (_electron, port) => {
    type Handle = {
      remotePort?: number;
      destroy?: () => void;
      once?: (event: 'close', listener: () => void) => void;
    };
    const handles = (process as unknown as { _getActiveHandles(): Handle[] })._getActiveHandles();
    const sockets = handles.filter((h) => h.remotePort === port);
    await Promise.all(
      sockets.map(
        (s) =>
          new Promise<void>((resolve) => {
            s.once!('close', () => resolve());
            s.destroy!();
          }),
      ),
    );
    return sockets.length;
  }, adminPort);
  expect(dropped).toBeGreaterThan(0);

  // Rejects with WebsocketClosedError if the main process cannot reconnect.
  await moss.mainWindow.evaluate(() =>
    (
      window as unknown as { electronAPI: { dumpNetworkStats(): Promise<void> } }
    ).electronAPI.dumpNetworkStats(),
  );
});
