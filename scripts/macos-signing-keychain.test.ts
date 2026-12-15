import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { spawnSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), 'macos-signing-keychain.sh');

/** Runs the script with a stand-in for the macOS `security` command. */
describe.skipIf(process.platform === 'win32')('macos-signing-keychain.sh', () => {
  let dir: string;
  let githubEnv: string;

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'signing-'));
    githubEnv = path.join(dir, 'github-env');
    fs.mkdirSync(path.join(dir, 'bin'));
    fs.writeFileSync(path.join(dir, 'bin', 'security'), '#!/bin/sh\nexit 0\n', { mode: 0o755 });
  });

  afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

  const run = (command: string, env: Record<string, string> = {}) =>
    spawnSync('bash', [script, command], {
      encoding: 'utf-8',
      env: {
        PATH: `${path.join(dir, 'bin')}:${process.env.PATH}`,
        RUNNER_TEMP: dir,
        GITHUB_ENV: githubEnv,
        P12_BASE64: 'Y2VydA==',
        P12_PASSWORD: 'password',
        API_ISSUER: 'issuer',
        API_KEY_ID: 'KEYID',
        API_KEY_P8: 'line one\nline two',
        ...env,
      },
    });

  const exported = () =>
    Object.fromEntries(
      fs
        .readFileSync(githubEnv, 'utf-8')
        .trim()
        .split('\n')
        .map((line) => line.split('=')),
    ) as Record<string, string>;

  it('writes a private key file and exports what the notarize hook reads', () => {
    const result = run('create');
    expect(result.stderr).toBe('');
    expect(result.status).toBe(0);
    const env = exported();
    expect(env.APPLE_API_ISSUER).toBe('issuer');
    expect(env.APPLE_API_KEY_ID).toBe('KEYID');
    expect(fs.readFileSync(env.APPLE_API_KEY_PATH, 'utf-8')).toBe('line one\nline two\n');
    expect(fs.statSync(env.APPLE_API_KEY_PATH).mode & 0o777).toBe(0o600);
    expect(env.CSC_KEYCHAIN).toContain(dir);
  });

  it('deletes the key file', () => {
    run('create');
    const keyPath = exported().APPLE_API_KEY_PATH;
    expect(run('delete').status).toBe(0);
    expect(fs.existsSync(keyPath)).toBe(false);
  });

  it.each(['API_ISSUER', 'API_KEY_ID', 'API_KEY_P8'])('fails when %s is empty', (name) => {
    const result = run('create', { [name]: '' });
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain(`APPLE_${name}`);
  });
});
