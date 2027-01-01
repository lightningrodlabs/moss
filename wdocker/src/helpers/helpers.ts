import fs from 'fs';
import crypto from 'crypto';
import rustUtils from '@lightningrodlabs/we-rust-utils';
import Table from 'cli-table';

import {
  AdminWebsocket,
  AppInfo,
  AppWebsocket,
  CallZomeRequest,
  CallZomeTransform,
  DnaHashB64,
  encodeHashToBase64,
  InstalledAppId,
  ProvisionedCell,
} from '@holochain/client';
import { password as passwordInput } from '@inquirer/prompts';

import { AdminSocketCloseInfo, connectAdminWebsocket, createAppWebsocket } from '@theweave/utils';

import { AppAuthTokenParams, PER_CYCLE_APP_AUTH_TOKEN_PARAMS } from './appWsLifecycle.js';
import { WDockerFilesystem } from '../filesystem.js';
import { GROUP_HAPP_URL, MOSS_CONFIG } from '../const.js';
import { downloadFile, signZomeCall } from '../utils.js';
import { decode } from '@msgpack/msgpack';

function consumePasswordFromEnv(): string | undefined {
  const envPassword = process.env.WDOCKER_PASSWORD;
  if (envPassword === undefined) {
    return undefined;
  }

  if (envPassword.trim() === '') {
    delete process.env.WDOCKER_PASSWORD;
    throw new Error('WDOCKER_PASSWORD must be a non-empty value when provided.');
  }

  delete process.env.WDOCKER_PASSWORD;
  return envPassword;
}

export async function getPassword(): Promise<string> {
  const envPassword = consumePasswordFromEnv();
  if (envPassword) {
    return envPassword;
  }
  return passwordInput({ message: 'conductor password:' });
}

export async function getInitPassword(): Promise<string | null> {
  const envPassword = consumePasswordFromEnv();
  if (envPassword) {
    return envPassword;
  }
  const pw = await passwordInput({ message: 'Choose password:' });
  const pwConfirm = await passwordInput({ message: 'Confirm password:' });
  if (pw !== pwConfirm) {
    console.log("Passwords don't match.");
    return null;
  }
  return pw;
}

export async function getAdminWs(
  id: string,
  password: string,
  onClose?: (info: AdminSocketCloseInfo) => void,
): Promise<AdminWebsocket> {
  const wDockerFs = new WDockerFilesystem();
  wDockerFs.setConductorId(id);
  const runningInfo = wDockerFs.readRunningSecretFile(password);
  if (!runningInfo)
    throw new Error(
      'Failed to connect to admin websocket: No port file found. Make sure that the conductor is running.',
    );
  return connectAdminWebsocket(
    {
      url: new URL(`ws://localhost:${runningInfo.adminPort}`),
      wsClientOptions: { origin: runningInfo.allowedOrigin },
    },
    onClose,
  );
}

export async function getAdminWsAndAppPort(
  id: string,
  password: string,
  onClose?: (info: AdminSocketCloseInfo) => void,
): Promise<{ adminWs: AdminWebsocket; appPort: number }> {
  const adminWs = await getAdminWs(id, password, onClose);
  // Get or attach app interface
  const appInterfaces = await adminWs.listAppInterfaces();
  let appPort: number;
  if (appInterfaces.length > 0) {
    appPort = appInterfaces[0].port;
  } else {
    const attachAppInterfaceResponse = await adminWs.attachAppInterface({
      allowed_origins: 'wdocker',
    });
    console.log('Attached app interface port: ', attachAppInterfaceResponse);
    appPort = attachAppInterfaceResponse.port;
  }
  return {
    adminWs,
    appPort,
  };
}

/**
 * Connect an app websocket for `installedAppId`.
 *
 * `tokenParams` decides how long the socket can keep re-authenticating:
 * callers that hold the socket for the uptime of the node have to pass
 * LONG_LIVED_APP_AUTH_TOKEN_PARAMS. The default suits a socket that is closed
 * again within the same check cycle.
 */
export async function getAppWs(
  adminWs: AdminWebsocket,
  appPort: number,
  installedAppId: InstalledAppId,
  weRustHandler: rustUtils.WeRustHandler,
  tokenParams: AppAuthTokenParams = PER_CYCLE_APP_AUTH_TOKEN_PARAMS,
): Promise<AppWebsocket> {
  const authTokenResponse = await adminWs.issueAppAuthenticationToken({
    installed_app_id: installedAppId,
    ...tokenParams,
  });
  const callZomeTransform: CallZomeTransform = {
    input: (req) => signZomeCall(req as CallZomeRequest, weRustHandler),
    output: (o) => decode(o as any),
  };
  // Pin the auth token across reconnects so a long-lived daemon socket stays
  // usable after a transient failure.
  return createAppWebsocket({
    url: new URL(`ws://localhost:${appPort}`),
    token: authTokenResponse.token,
    callZomeTransform,
    wsClientOptions: {
      origin: 'wdocker',
    },
  });
}

export async function getWeRustHandler(
  wDockerFs: WDockerFilesystem,
  password: string,
): Promise<rustUtils.WeRustHandler> {
  const lairUrl = wDockerFs.readLairUrl();
  if (!lairUrl) throw new Error('Failed to read lair connection url');
  return rustUtils.WeRustHandler.connect(lairUrl, password);
}

/**
 * Get AppInfo of a group happ
 *
 * @param adminWs
 * @param groupDnaHashB64
 * @returns
 */
export async function getGroupAppInfo(
  adminWs: AdminWebsocket,
  groupDnaHashB64: DnaHashB64,
): Promise<AppInfo | undefined> {
  const allApps = await adminWs.listApps({});
  const groupApps = allApps.filter((app) => app.installed_app_id.startsWith('group#'));

  return groupApps.find(
    (app) =>
      encodeHashToBase64((app.cell_info['group'][0].value as ProvisionedCell).cell_id[0]) ===
      groupDnaHashB64,
  );
}

/**
 * Downloads the group happ from github if necessary
 */
export async function downloadGroupHappIfNecessary() {
  const wDockerFs = new WDockerFilesystem();
  const happSha256 = MOSS_CONFIG.groupHapp.sha256;
  if (!happSha256) throw new Error('Group happ sha256 undefined.');

  // Check presence and integrity of group happ
  let needsToBeFetched = false;
  const groupHappPath = wDockerFs.happFilePath(happSha256);
  if (fs.existsSync(groupHappPath)) {
    const fileBytes = fs.readFileSync(groupHappPath);
    const hasher = crypto.createHash('sha256');
    hasher.update(fileBytes);
    const sha256Hex = hasher.digest('hex');
    if (sha256Hex !== happSha256) {
      needsToBeFetched = true;
      console.warn(
        `sha256 of the group happ found does not match the expected sha256, indicating that the happ file got corrupted. Got ${sha256Hex} but expected ${happSha256}`,
      );
    }
  } else {
    needsToBeFetched = true;
  }

  if (needsToBeFetched) {
    await downloadFile(GROUP_HAPP_URL, groupHappPath, happSha256, false);
  }
}

// /**
//  * Downloads the tool library happ from github if necessary
//  */
// export async function downloadToolLibraryHappIfNecessary(): Promise<void> {
//   const wDockerFs = new WDockerFilesystem();
//   const happSha256 = MOSS_CONFIG.toolsLibrary.sha256;
//   if (!happSha256) throw new Error('Tool library happ sha256 undefined.');
//
//   // Check presence and integrity of group happ
//   let needsToBeFetched = false;
//   const toolLibraryHappPath = path.join(wDockerFs.happsDir, `${happSha256}.happ`);
//   if (fs.existsSync(toolLibraryHappPath)) {
//     const fileBytes = fs.readFileSync(toolLibraryHappPath);
//     const hasher = crypto.createHash('sha256');
//     hasher.update(fileBytes);
//     const sha256Hex = hasher.digest('hex');
//     if (sha256Hex !== happSha256) {
//       needsToBeFetched = true;
//       console.warn(
//         `sha256 of the tool library happ found does not match the expected sha256, indicating that the happ file got corrupted. Got ${sha256Hex} but expected ${happSha256}`,
//       );
//     }
//   } else {
//     needsToBeFetched = true;
//   }
//
//   if (needsToBeFetched) {
//     await downloadFile(TOOLS_LIBRARY_URL, toolLibraryHappPath, happSha256, false);
//   }
// }

export function cleanTable() {
  return new Table({
    chars: {
      top: '',
      'top-mid': '',
      'top-left': '',
      'top-right': '',
      bottom: '',
      'bottom-mid': '',
      'bottom-left': '',
      'bottom-right': '',
      left: '',
      'left-mid': '',
      mid: '',
      'mid-mid': '',
      right: '',
      'right-mid': '',
      middle: ' ',
    },
    style: { 'padding-left': 0, 'padding-right': 10 },
  });
}
