import { LitElement, css, html } from 'lit';
import { customElement, state } from 'lit/decorators.js';
import { mossStyles } from './shared-styles';
import { followCachedTheme } from './theme/theme-colors-cache.js';

followCachedTheme();
import '@shoelace-style/shoelace/dist/components/icon/icon.js';
import {
  AppletHash,
  AppletId,
  AppletInfo,
  AppletToParentMessage,
  AssetLocationAndInfo,
  GroupProfile,
  ParentToAppletMessage,
  WAL,
  ScreenSelection,
} from '@theweave/api';
import {
  CallZomeRequest,
  CallZomeRequestSigned,
  decodeHashFromBase64,
  DnaHash,
  DnaHashB64,
  encodeHashToBase64,
} from '@holochain/client';
import { localized, msg } from '@lit/localize';

import '@shoelace-style/shoelace/dist/components/button/button.js';
import { IframeStore } from './iframe-store';
import { getIframeKind } from './applets/applet-host';
import { deriveWalMessageSource, walZomeCallSigning } from './wal-message-source';
import { replyWithError } from './applets/reply-envelope';
import { releaseGrantsFor } from './audio-sources/singletons.js';
import type { ToolServiceCaller } from './audio-sources/grants-client.js';
import { TransferableReply } from './transferable-reply.js';
import { handleFrameServiceCall } from './services/frame-call.js';
import { isGroupScopedService } from './services/group-scoped.js';
import { installServiceBridge, serviceBridge } from './services/singletons.js';

// import { ipcRenderer } from 'electron';

type ParentToAppletMessagePayload = {
  message: ParentToAppletMessage;
  forApplets: AppletId[];
};

// IPC_CHANGE here
declare global {
  interface Window {
    __WINDOW_CLOSING__: boolean | undefined;
  }
  interface WALWindow {
    electronAPI: {
      appletMessageToParent: (message: AppletToParentMessage) => Promise<any>;
      closeWindow: () => Promise<void>;
      focusMainWindow: () => Promise<void>;
      focusMyWindow: () => Promise<void>;
      getMySrc: () => Promise<
        | {
            iframeSrc: string;
            appletId: AppletId;
            groupId: DnaHashB64;
            wal: WAL;
          }
        | undefined
      >;
      isAppletDev: () => Promise<boolean>;
      onWindowClosing: (callback: (e: Electron.IpcRendererEvent) => any) => void;
      onWillNavigateExternal: (callback: (e: any) => any) => void;
      removeWillNavigateListeners: () => void;
      onParentToAppletMessage: (
        callback: (e: Electron.IpcRendererEvent, payload: ParentToAppletMessagePayload) => any,
      ) => void;
      onRequestIframeStoreSync: (callback: (e: Electron.IpcRendererEvent) => any) => void;
      iframeStoreSync: (storeContent) => void;
      selectScreenOrWindow: () => Promise<string>;
      selectScreenArea: () => Promise<ScreenSelection>;
      setMyIcon: (icon: string) => Promise<void>;
      setMyTitle: (title: string) => Promise<void>;
      signZomeCallApplet: (
        request: CallZomeRequest,
        callerAppletIds: string[],
      ) => Promise<CallZomeRequestSigned>;
    };
  }
}

const walWindow = window as unknown as WALWindow;

@localized()
@customElement('wal-window')
export class WalWindow extends LitElement {
  iframeStore = new IframeStore();

  isAppletDev: boolean | undefined;

  @state()
  iframeSrc: string | undefined;

  @state()
  appletHash: AppletHash | undefined;

  @state()
  groupHash: DnaHash | undefined;

  @state()
  appletName: string | undefined;

  @state()
  loading: string | undefined = msg('loading...');

  @state()
  slowLoading = false;

  @state()
  slowReloadTimeout: number | undefined;

  @state()
  onBeforeUnloadHandler: ((e) => Promise<void>) | undefined;

  @state()
  shouldClose = false;

  beforeUnloadListener = async (e) => {
    // Wait first to check whether it's triggered by a will-navigate or will-frame-navigate
    // event to an external location (https, mailto, ...) and this listener should therefore
    // not be executed (https://github.com/electron/electron/issues/29921)
    let shouldProceed = true;
    await new Promise((resolve) => {
      window.electronAPI.onWillNavigateExternal(() => {
        shouldProceed = false;
        window.electronAPI.removeWillNavigateListeners();
        resolve(null);
      });
      setTimeout(() => {
        resolve(null);
      }, 500);
    });

    if (shouldProceed) {
      e.preventDefault();
      console.log('onbeforeunload event');
      this.loading = 'Saving...';
      // If it takes longer than 5 seconds to unload, offer to hard reload
      this.slowReloadTimeout = window.setTimeout(() => {
        this.slowLoading = true;
      }, 4500);
      await this.iframeStore.postMessageToAppletIframes(
        { type: 'all' },
        { type: 'on-before-unload' },
      );
      console.log('on-before-unload callbacks finished.');
      window.removeEventListener('beforeunload', this.beforeUnloadListener);
      // The logic to set this variable lives in walwindow.html
      if (window.__WINDOW_CLOSING__) {
        console.log('__WINDOW_CLOSING__ is true.');
        walWindow.electronAPI.closeWindow();
      } else {
        window.location.reload();
      }
    }
  };

  async firstUpdated() {
    // add the beforeunload listener only 5 seconds later as there won't be anything
    // meaningful to save by applets before and it will ensure that the iframes
    // are ready to respond to the on-before-reload event
    setTimeout(() => {
      window.addEventListener('beforeunload', this.beforeUnloadListener);
    }, 5000);

    walWindow.electronAPI.onParentToAppletMessage(async (_e, { message, forApplets }) => {
      await this.iframeStore.postMessageToAppletIframes({ type: 'some', ids: forApplets }, message);
    });

    walWindow.electronAPI.onRequestIframeStoreSync(async () => {
      const storeContent = [this.iframeStore.appletIframes, this.iframeStore.crossGroupIframes];
      await walWindow.electronAPI.iframeStoreSync(storeContent);
    });

    // Route host service events from main to this window's frames.
    installServiceBridge(this.iframeStore);

    // set up handler to handle iframe messages
    window.addEventListener('message', async (message: MessageEvent<AppletToParentMessage>) => {
      const request = message.data;

      // The preload relays grant ports into this page with window.postMessage;
      // those are this window's own messages, never an applet's.
      if (message.source === window) return;

      // Derive the sender's identity from its iframe origin, never from the
      // message. Skip without responding while the window is not yet
      // initialised, and for `default-app://`, which has its own listener.
      if (this.isAppletDev === undefined) return;
      // getIframeKind throws for an origin matching none of its branches (e.g. an
      // embedded remote iframe). Fail closed with an error reply, as the main
      // window does, so the sender's request rejects instead of waiting forever.
      let iframeKind: ReturnType<typeof getIframeKind>;
      try {
        iframeKind = getIframeKind(message, this.isAppletDev);
      } catch (e) {
        console.warn('WAL window: rejecting message from an unrecognized iframe origin.', e);
        replyWithError(message.ports, e);
        return;
      }
      if (!iframeKind) return;

      const handleRequest = async (request: AppletToParentMessage) => {
        const derivedSource = deriveWalMessageSource(
          iframeKind,
          request.source.subType,
          this.groupHash!,
        );

        const handleDefault = () => {
          return walWindow.electronAPI.appletMessageToParent({
            request: request.request,
            source: derivedSource,
          });
        };
        if (request) {
          switch (request.request.type) {
            case 'sign-zome-call': {
              const signing = walZomeCallSigning(iframeKind);
              if (signing.route === 'relay') return handleDefault();
              return window.electronAPI.signZomeCallApplet(
                request.request.request,
                signing.callerAppletIds,
              );
            }
            case 'user-select-screen':
              return window.electronAPI.selectScreenOrWindow();
            case 'user-select-screen-area':
              return window.electronAPI.selectScreenArea();
            // Handled in this window, never `handleDefault()`: main sends the
            // session events back to the window that made the call, and an Audio
            // Sources reply carries a transferred `MessagePort` that cannot cross
            // the IPC hop to the main window.
            case 'service-call': {
              const caller: ToolServiceCaller =
                iframeKind.type === 'applet'
                  ? {
                      kind: 'applet',
                      appletId: encodeHashToBase64(iframeKind.appletHash),
                      name: this.appletName ?? encodeHashToBase64(iframeKind.appletHash),
                      // A relay and a membrane target belong to a group: this
                      // window shows the tool in the context of its group.
                      ...(isGroupScopedService(request.request.service) && this.groupHash
                        ? { groupIds: [encodeHashToBase64(this.groupHash)] }
                        : {}),
                    }
                  : {
                      kind: 'cross-group',
                      toolId: iframeKind.toolCompatibilityId,
                      name: iframeKind.toolCompatibilityId,
                    };
              return handleFrameServiceCall(
                request.request,
                caller,
                this.iframeStore.findIframeIdBySource(message.source),
              );
            }
            case 'request-close':
              return walWindow.electronAPI.closeWindow();
            // The group sidebar that this report marks belongs to the main window.
            case 'set-shown-applets':
              return;
            case 'user-select-asset': {
              await walWindow.electronAPI.focusMainWindow();
              let error;
              let response;
              const appletToParentMessage: AppletToParentMessage = {
                request: message.data.request,
                source: derivedSource,
              };
              try {
                response = await walWindow.electronAPI.appletMessageToParent(appletToParentMessage);
              } catch (e) {
                error = e;
              }
              await walWindow.electronAPI.focusMyWindow();
              if (error) return Promise.reject(`Failed to select WAL: ${error}`);
              return response;
            }
            case 'user-select-asset-relation-tag': {
              await walWindow.electronAPI.focusMainWindow();
              let error;
              let response;
              const appletToParentMessage: AppletToParentMessage = {
                request: message.data.request,
                source: derivedSource,
              };
              try {
                response = await walWindow.electronAPI.appletMessageToParent(appletToParentMessage);
              } catch (e) {
                error = e;
              }
              await walWindow.electronAPI.focusMyWindow();
              if (error) return Promise.reject(`Failed to select asset relation tag: ${error}`);
              return response;
            }
            case 'get-iframe-config': {
              if (iframeKind.type === 'cross-group') {
                this.iframeStore.registerCrossGroupIframe(iframeKind.toolCompatibilityId, {
                  id: request.request.id,
                  subType: request.request.subType,
                  source: message.source,
                });
              } else {
                this.iframeStore.registerAppletIframe(encodeHashToBase64(iframeKind.appletHash), {
                  id: request.request.id,
                  subType: request.request.subType,
                  source: message.source,
                });
              }
              // Forward under the child iframe's own identity, not this window's.
              return walWindow.electronAPI.appletMessageToParent({
                request: request.request,
                source: derivedSource,
              });
            }
            case 'unregister-iframe': {
              if (iframeKind.type === 'cross-group') {
                this.iframeStore.unregisterCrossGroupIframe(
                  iframeKind.toolCompatibilityId,
                  request.request.id,
                );
              } else {
                this.iframeStore.unregisterAppletIframe(
                  encodeHashToBase64(iframeKind.appletHash),
                  request.request.id,
                );
              }
              releaseGrantsFor(request.request.id);
              void serviceBridge().releaseFrame(request.request.id);
              return walWindow.electronAPI.appletMessageToParent({
                request: request.request,
                source: derivedSource,
              });
            }

            default:
              return handleDefault();
          }
        }
      };
      try {
        const result = await handleRequest(request);
        if (result instanceof TransferableReply) {
          message.ports[0].postMessage({ type: 'success', result: result.result }, result.transfer);
        } else {
          message.ports[0].postMessage({ type: 'success', result });
        }
      } catch (e) {
        console.error(
          'Error while handling applet iframe message. Error: ',
          e,
          'Message: ',
          message,
        );
        message.ports[0].postMessage({ type: 'error', error: (e as any).message });
      }
    });

    this.isAppletDev = await walWindow.electronAPI.isAppletDev();
    const appletSrcInfo = await walWindow.electronAPI.getMySrc();
    if (!appletSrcInfo) throw new Error('No associated applet info found.');
    this.iframeSrc = appletSrcInfo.iframeSrc;
    this.appletHash = decodeHashFromBase64(appletSrcInfo.appletId);
    this.groupHash = decodeHashFromBase64(appletSrcInfo.groupId);
    try {
      const appletInfo: AppletInfo = await walWindow.electronAPI.appletMessageToParent({
        request: {
          type: 'get-applet-info',
          appletHash: this.appletHash,
        },
        source: {
          type: 'applet',
          appletHash: this.appletHash!,
          groupHash: this.groupHash!,
          subType: 'wal-window',
        },
      });
      this.appletName = appletInfo.appletName;
      let assetLocationAndInfo: AssetLocationAndInfo | undefined;
      console.log('Getting global asset info for WAL: ', appletSrcInfo.wal);
      try {
        assetLocationAndInfo = await walWindow.electronAPI.appletMessageToParent({
          request: {
            type: 'get-global-asset-info',
            wal: appletSrcInfo.wal,
          },
          source: {
            type: 'applet',
            appletHash: this.appletHash!,
            groupHash: this.groupHash!,
            subType: 'wal-window',
          },
        });
      } catch (e) {
        console.warn('Failed to get asset info: ', e);
      }

      let groupProfile: GroupProfile | undefined;
      if (appletInfo.groupsHashes.length > 0) {
        const groupDnaHash = appletInfo.groupsHashes[0];
        try {
          groupProfile = await walWindow.electronAPI.appletMessageToParent({
            request: {
              type: 'get-group-profile',
              groupHash: groupDnaHash,
            },
            source: {
              type: 'applet',
              appletHash: this.appletHash!,
              groupHash: this.groupHash!,
              subType: 'wal-window',
            },
          });
        } catch (e) {
          console.warn('Failed to get group profile: ', e);
        }
      }

      const title = `${appletInfo.appletName}${groupProfile ? ` (${groupProfile.name})` : ''} - ${assetLocationAndInfo ? `${assetLocationAndInfo.assetInfo.name}` : 'unknown'}`;

      await walWindow.electronAPI.setMyTitle(title);
      await walWindow.electronAPI.setMyIcon(appletInfo.appletIcon);
    } catch (e) {
      console.warn('Failed to set window title or icon: ', e);
    }
  }

  hardRefresh() {
    this.slowLoading = false;
    window.removeEventListener('beforeunload', this.beforeUnloadListener);
    // The logic to set this variable lives in walwindow.html
    if (window.__WINDOW_CLOSING__) {
      walWindow.electronAPI.closeWindow();
    } else {
      window.location.reload();
    }
  }

  renderLoading() {
    return html`
      <div
        class="column center-content"
        style="flex: 1; padding: 0; margin: 0; ${this.loading ? '' : 'display: none'}"
      >
        <img src="loading_animation.svg" />
        <div
          style="margin-top: 25px; margin-left: 10px; font-size: 18px; color: var(--moss-color-text)"
        >
          ${this.loading}
        </div>
        ${this.slowLoading
          ? html`
              <div class="column items-center" style="margin-top: 50px; max-width: 600px;">
                <div>
                  ${msg(
                    'One or more Tools take unusually long to unload. Do you want to force reload?',
                  )}
                </div>
                <div style="margin-top: 10px; margin-bottom: 20px;">
                  ${msg(
                    html`(<b>Warning:</b> Force reloading may interrupt the Tool from saving unsaved
                      content)`,
                  )}
                </div>
                <button
                  class="moss-button"
                  @click=${() => this.hardRefresh()}
                  style="margin-top: 20px; min-width: 150px;"
                >
                  ${msg('Force Reload')}
                </button>
              </div>
            `
          : html``}
      </div>
    `;
  }

  render() {
    if (!this.iframeSrc) return html`<div class="center-content">${msg('Loading...')}</div>`;
    return html`
      <iframe
        id="wal-iframe"
        frameborder="0"
        src="${this.iframeSrc}"
        style=${`flex: 1; display: ${this.loading ? 'none' : 'block'}; padding: 0; margin: 0; height: 100vh;`}
        allow="camera *; microphone *; display-capture *; clipboard-write *;"
        @load=${() => {
          this.loading = undefined;
        }}
      ></iframe>
      ${this.renderLoading()}
    `;
  }

  static get styles() {
    return [
      mossStyles,
      css`
        :host {
          flex: 1;
          display: flex;
          margin: 0;
          padding: 0;
          background: url(Moss-launch-background.png);
          font-family: 'Inter Variable', 'Aileron', 'Open Sans', 'Helvetica Neue', sans-serif;
        }
        :host-context(html[data-moss-color-scheme='dark']) {
          background-image: url(Moss-launch-background-dark.png);
        }
        :host-context(html[data-moss-color-scheme='dark']) img[src='loading_animation.svg'] {
          filter: invert(1);
        }
      `,
    ];
  }
}
