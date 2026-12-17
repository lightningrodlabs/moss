import fs from 'node:fs';
import path from 'node:path';
import { ipcMain, safeStorage } from 'electron';

import type { ServiceRegistry } from '../services/registry';
import {
  createMembraneServiceHost,
  putMembraneTarget,
  revokeMembraneTargetGrants,
} from './serviceHost';
import { MembraneTargetStore, type MembraneTarget } from './targets';

export const MEMBRANE_TARGETS_FILE = 'membrane-targets.json';

/**
 * Registers the `membrane` host and the settings channels through which the
 * person adds and removes targets. Tools never configure targets.
 */
export function wireUpMembrane(
  services: ServiceRegistry,
  configDir: string,
  opts: {
    /**
     * Dev mode only: a JSON list of targets to add at start, so the spike can
     * run against a local gateway before a settings UI exists.
     */
    devTargets?: string;
  } = {},
): void {
  const file = path.join(configDir, MEMBRANE_TARGETS_FILE);
  const targets = new MembraneTargetStore(
    {
      read: () => (fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : undefined),
      write: (contents) => {
        fs.writeFileSync(`${file}.tmp`, contents, { mode: 0o600 });
        fs.renameSync(`${file}.tmp`, file);
      },
    },
    {
      // On Linux without a keyring, Electron "encrypts" with a fixed password;
      // that counts as no encryption.
      isEncryptionAvailable: () =>
        safeStorage.isEncryptionAvailable() &&
        (process.platform !== 'linux' || safeStorage.getSelectedStorageBackend() !== 'basic_text'),
      encrypt: (plain) => safeStorage.encryptString(plain.toString('base64')),
      decrypt: (cipher) => Buffer.from(safeStorage.decryptString(cipher), 'base64'),
    },
  );
  services.register(createMembraneServiceHost(targets));
  if (opts.devTargets) {
    try {
      for (const t of JSON.parse(opts.devTargets) as MembraneTarget[]) {
        putMembraneTarget(targets, services, t).catch((e) =>
          console.warn(`[membrane] dev target ${String(t?.id)} not added`, e),
        );
      }
    } catch (e) {
      console.warn('[membrane] MOSS_MEMBRANE_TARGETS is not a valid list of targets', e);
    }
  }

  ipcMain.handle('membrane-targets-list', () => targets.list());
  ipcMain.handle('membrane-targets-put', (_e, target: MembraneTarget) =>
    putMembraneTarget(targets, services, target),
  );
  ipcMain.handle('membrane-targets-remove', async (_e, id: string) => {
    targets.remove(id);
    // Grants for the target name its gateway; they go with it.
    await revokeMembraneTargetGrants(services, id);
  });
}
