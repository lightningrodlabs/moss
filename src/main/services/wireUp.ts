// Electron wiring of the service registry. Everything Electron-specific about
// host services lives here; the registry and the hosts are pure and tested
// without Electron.

import fs from 'node:fs';
import path from 'node:path';
import { BrowserWindow, dialog, ipcMain, webContents } from 'electron';
import type { Event, WebContents, WebContentsDidStartNavigationEventParams } from 'electron';

import { GrantStore } from './grantStore';
import { ServiceRegistry } from './registry';
import type { ServiceCaller, ServiceGrant, ServicesState } from './types';

/** What a window sends with every service call. The caller comes from the iframe origin. */
export interface ServiceCallIpcRequest {
  service: string;
  op: string;
  args?: unknown;
  callId: string;
  caller: ServiceCaller;
  frameKey: string;
}

export interface ServicesWireUpConfig {
  configDir: string;
  /** Dev mode: let remote services reach `http://localhost`. */
  allowLocalHttp: boolean;
  fallbackWindow: () => BrowserWindow | undefined;
}

export const SERVICES_FILE = 'services.json';

/**
 * Creates the registry and registers its IPC channels. Hosts are registered
 * on the returned registry by their own wire-up.
 */
export function wireUpServiceRegistry(config: ServicesWireUpConfig): ServiceRegistry {
  const file = path.join(config.configDir, SERVICES_FILE);
  const store = new GrantStore({
    read: () => (fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : undefined),
    write: (contents) => {
      // Write then rename, so a crash mid-write cannot leave a half file.
      fs.writeFileSync(`${file}.tmp`, contents);
      fs.renameSync(`${file}.tmp`, file);
    },
  });

  const broadcastState = (state: ServicesState): void => {
    for (const w of BrowserWindow.getAllWindows()) {
      if (!w.isDestroyed()) w.webContents.send('services-state-changed', state);
    }
  };

  const registry = new ServiceRegistry({
    store,
    askConsent: async (prompt, senderId) => {
      const sender = webContents.fromId(senderId);
      const window =
        (sender && !sender.isDestroyed() ? BrowserWindow.fromWebContents(sender) : null) ??
        config.fallbackWindow();
      const options = {
        type: 'question' as const,
        title: prompt.title,
        message: prompt.message,
        detail: prompt.detail,
        buttons: ['Deny', 'Allow'],
        defaultId: 1,
        cancelId: 0,
        noLink: true,
      };
      const { response } = window
        ? await dialog.showMessageBox(window, options)
        : await dialog.showMessageBox(options);
      return response === 1;
    },
    sendEvent: (senderId, message) => {
      const wc = webContents.fromId(senderId);
      if (wc && !wc.isDestroyed()) wc.send('service-event', message);
    },
    isSenderAlive: (senderId) => {
      const wc = webContents.fromId(senderId);
      return !!wc && !wc.isDestroyed();
    },
    fetch: (input, init) => fetch(input, init),
    allowLocalHttp: config.allowLocalHttp,
    now: () => Date.now(),
    onStateChanged: broadcastState,
  });

  const watched = new Set<number>();
  /** Closes a window's sessions when its page is gone: closed, navigated, or crashed. */
  const watchSender = (sender: WebContents): void => {
    if (watched.has(sender.id)) return;
    watched.add(sender.id);
    const id = sender.id;
    const release = (): void => void registry.releaseSender(id);
    const onNavigated = (details: Event<WebContentsDidStartNavigationEventParams>): void => {
      if (details.isMainFrame && !details.isSameDocument) release();
    };
    sender.on('did-start-navigation', onNavigated);
    sender.on('render-process-gone', release);
    sender.once('destroyed', () => {
      watched.delete(id);
      release();
    });
  };

  ipcMain.handle('service-call', (e, req: ServiceCallIpcRequest) => {
    watchSender(e.sender);
    return registry.call(
      { service: req.service, op: req.op, args: req.args, callId: req.callId },
      { caller: req.caller, senderId: e.sender.id, frameKey: req.frameKey },
    );
  });
  ipcMain.handle('service-release-frame', (e, frameKey: string) =>
    registry.releaseFrame(e.sender.id, frameKey),
  );
  ipcMain.handle('services-state', () => registry.state());
  // The renderer reads the state synchronously at first use, so UI code that
  // reads a switch does not have to wait.
  ipcMain.on('services-state-sync', (e) => {
    e.returnValue = registry.state();
  });
  ipcMain.handle('services-set-enabled', (_e, service: string, enabled: boolean) =>
    registry.setEnabled(service, enabled),
  );
  ipcMain.handle('services-revoke', (_e, service: string, callerKey: string, scope?: string) =>
    registry.revoke(service, callerKey, scope),
  );
  ipcMain.handle(
    'services-import-legacy',
    (_e, legacy: { enabled: Record<string, boolean>; grants: ServiceGrant[] }) => {
      for (const [service, on] of Object.entries(legacy.enabled)) {
        if (registry.hasExplicitChoice(service)) continue;
        registry
          .setEnabled(service, on)
          .catch((err) => console.warn(`[services] legacy switch ${service} not imported`, err));
      }
      for (const grant of legacy.grants) registry.importGrant(grant);
    },
  );

  return registry;
}
