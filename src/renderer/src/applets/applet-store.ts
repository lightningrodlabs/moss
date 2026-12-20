import { Readable, Writable, derived, readable, writable } from '@holochain-open-dev/stores';
import { AppAuthenticationToken, encodeHashToBase64, EntryHash } from '@holochain/client';

import { AppletHost } from './applet-host.js';
import {
  clearAppletNotificationStatus,
  getAllIframes,
  loadAppletNotificationStatus,
} from '../utils.js';
import { ConductorInfo } from '../electron-api.js';
import { Applet } from '@theweave/group-client';
import { IframeStore } from '../iframe-store.js';
import { cacheDefined } from './cache-defined.js';
import { decideHostLookup } from './host-lookup.js';

/**
 * How long to wait for an applet's main iframe to report that it can answer
 * messages. It covers the full iframe bootstrap, including the app websocket
 * connections that the applet sets up before registering its message handlers.
 */
const IFRAME_READY_TIMEOUT_MS = 20000;

export class AppletStore {
  isAppletDev: boolean;

  /** The name to show for this Tool, following renames by the group's stewards. */
  name: Readable<string>;

  constructor(
    public appletHash: EntryHash,
    public applet: Applet,
    public conductorInfo: ConductorInfo,
    public authenticationToken: AppAuthenticationToken,
    isAppletDev: boolean,
    public iframeStore: IframeStore,
    name?: Readable<string>,
  ) {
    this.name = name ?? readable(applet.custom_name);
    this._unreadNotifications.set(loadAppletNotificationStatus(encodeHashToBase64(appletHash)));
    this.isAppletDev = isAppletDev;
  }

  private async resolveHost(): Promise<AppletHost | undefined> {
    const appletHashBase64 = encodeHashToBase64(this.appletHash);
    const registered = this.iframeStore.appletIframes[appletHashBase64] ?? [];
    const decision = decideHostLookup({
      hasReadyIframe: registered.some((info) => info.ready && info.subType === 'main'),
      registeredIframeCount: registered.length,
      domIframePresent: getAllIframes().some((iframe) => iframe.id === appletHashBase64),
    });
    if (decision === 'unavailable') return undefined;

    const readyIframe = await this.iframeStore.waitForReadyAppletIframe(
      appletHashBase64,
      'main',
      IFRAME_READY_TIMEOUT_MS,
    );
    if (readyIframe && readyIframe.source && readyIframe.source !== 'wal-window') {
      return new AppletHost(readyIframe.source, appletHashBase64, 'reported');
    }

    // An iframe that never reports readiness should still be reachable, so fall
    // back to whatever is in the DOM. Messages to it may go unanswered, which
    // the postMessage timeout reports.
    const relevantIframe = getAllIframes().find((iframe) => iframe.id === appletHashBase64);
    if (relevantIframe && relevantIframe.contentWindow) {
      console.warn(
        `Applet ${appletHashBase64} did not report readiness within ${IFRAME_READY_TIMEOUT_MS}ms. Falling back to its iframe in the DOM.`,
      );
      return new AppletHost(relevantIframe.contentWindow, appletHashBase64, 'assumed');
    }

    console.warn(
      `Connecting to applet host for applet ${appletHashBase64} timed out in ${IFRAME_READY_TIMEOUT_MS}ms`,
    );
    return undefined;
  }

  /** Resolves the host, looking it up again on the next call after a failed attempt. */
  getHost: () => Promise<AppletHost | undefined> = cacheDefined(() => this.resolveHost());

  _unreadNotifications: Writable<[string | undefined, number | undefined]> = writable([
    undefined,
    undefined,
  ]);

  unreadNotifications() {
    return derived(this._unreadNotifications, (store) => store);
  }

  setUnreadNotifications(unreadNotifications: [string | undefined, number | undefined]) {
    this._unreadNotifications.set(unreadNotifications);
  }

  clearNotificationStatus() {
    clearAppletNotificationStatus(encodeHashToBase64(this.appletHash));
    this._unreadNotifications.set([undefined, undefined]);
  }
}
