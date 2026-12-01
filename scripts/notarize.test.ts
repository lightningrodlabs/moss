import { afterEach, beforeEach, describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import os from 'os';
import { createRequire } from 'module';

const source = fs.readFileSync(
  path.join(path.dirname(fileURLToPath(import.meta.url)), 'notarize.js'),
  'utf-8',
);

/**
 * Notarization must be requested for the bundle identifier that electron-builder wrote
 * into Info.plist. A literal appId in this script silently goes stale on every breaking
 * version bump.
 */
describe('notarize hook', () => {
  it('takes the bundle identifier from the packager rather than a literal', () => {
    expect(source).not.toMatch(/org\.lightningrodlabs\.moss/);
    expect(source).toContain('params.packager.appInfo.macBundleIdentifier');
  });
});

/**
 * The pull-request release build has no Apple credentials, so it asks the hook to
 * skip notarization. The skip is opt-in: a release build without credentials must
 * still fail.
 */
describe('notarize hook skip', () => {
  const require = createRequire(import.meta.url);
  const hook = require('./notarize.js') as (params: unknown) => Promise<void>;
  let appOutDir: string;
  const platform = Object.getOwnPropertyDescriptor(process, 'platform')!;

  beforeEach(() => {
    appOutDir = fs.mkdtempSync(path.join(os.tmpdir(), 'notarize-'));
    fs.mkdirSync(path.join(appOutDir, 'Moss.app'));
    Object.defineProperty(process, 'platform', { value: 'darwin' });
    delete process.env.APPLE_ID_EMAIL;
    delete process.env.APPLE_ID_PASSWORD;
    delete process.env.APPLE_TEAM_ID;
  });

  afterEach(() => {
    Object.defineProperty(process, 'platform', platform);
    delete process.env.MOSS_SKIP_NOTARIZE;
    fs.rmSync(appOutDir, { recursive: true, force: true });
  });

  const params = () => ({
    appOutDir,
    packager: { appInfo: { macBundleIdentifier: 'test.bundle', productFilename: 'Moss' } },
  });

  it('skips notarization when MOSS_SKIP_NOTARIZE=1', async () => {
    process.env.MOSS_SKIP_NOTARIZE = '1';
    await expect(hook(params())).resolves.toBeUndefined();
  });

  it('still attempts notarization, and fails, without the skip and without credentials', async () => {
    await expect(hook(params())).rejects.toThrow();
  });
});
