import path from 'path';
import { createJiti } from 'jiti';

/**
 * Loads a `weave.dev.config.ts` (or .js) file and returns its default export.
 *
 * jiti strips the TypeScript types without type-checking, so loading works with
 * whatever TypeScript version (if any) the tool project has installed. The load
 * is synchronous because the dev config is read during startup, before the
 * Electron app is ready.
 */
export function loadDevConfigModule(configPath: string, cwd: string = process.cwd()): unknown {
  const jiti = createJiti(__filename, { moduleCache: false, fsCache: false });
  return jiti(path.resolve(cwd, configPath)).default;
}
