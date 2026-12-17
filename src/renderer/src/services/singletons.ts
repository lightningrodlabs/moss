import { nanoid } from 'nanoid';

import type { IframeStore } from '../iframe-store.js';
import { LocalStorageStore } from '../persisted-store.js';
import { takeLegacyServiceState } from './legacy-migration.js';
import { ServiceBridge, type MossServiceFrame } from './service-bridge.js';

let bridge: ServiceBridge | undefined;

/**
 * The window's service bridge. `install` binds it to the window's iframe
 * store and subscribes to main's events; it runs once per window (the main
 * window and each WAL window).
 */
export function serviceBridge(): ServiceBridge {
  if (!bridge) throw new Error('The service bridge is not installed in this window');
  return bridge;
}

export function installServiceBridge(iframeStore: IframeStore): ServiceBridge {
  if (bridge) return bridge;
  bridge = new ServiceBridge({
    call: (req) => window.electronAPI.serviceCall(req),
    releaseFrame: (frameKey) => window.electronAPI.serviceReleaseFrame(frameKey),
    postToFrame: (frameKey, message) => iframeStore.postMessageToIframe(frameKey, message),
    newId: () => nanoid(12),
  });
  const installed = bridge;
  window.electronAPI.onServiceEvent((_e, message) => installed.deliver(message));
  return installed;
}

let mossFrame: MossServiceFrame | undefined;

/** One long-lived frame for Moss's own one-shot calls (capabilities, status). */
export function mossServices(): MossServiceFrame {
  if (!mossFrame) mossFrame = serviceBridge().mossFrame();
  return mossFrame;
}

/**
 * Moves switches and consents that the renderer stored itself into main,
 * one time. Runs in the main window only.
 */
export async function migrateLegacyServiceState(): Promise<void> {
  const legacy = takeLegacyServiceState(new LocalStorageStore(), Date.now());
  if (legacy) await window.electronAPI.servicesImportLegacy(legacy);
}
