import { followUserTheme } from './theme/theme-choice.js';
import { installShoelaceRoles } from './theme/shoelace-roles.js';
import { broadcastThemeHints } from './applets/ui-hints.js';
import { importCurationUrls } from './tool-library/fetch-unified-tools.js';
import { provide } from '@lit/context';
import { state, customElement } from 'lit/decorators.js';
import { DnaHash, ProvisionedCell } from '@holochain/client';
import { LitElement, html, css, nothing } from 'lit';

import '@holochain-open-dev/elements/dist/elements/display-error.js';
import '@shoelace-style/shoelace/dist/components/spinner/spinner.js';
import '@shoelace-style/shoelace/dist/components/input/input.js';
import '@shoelace-style/shoelace/dist/components/input/input.js';
import '@shoelace-style/shoelace/dist/components/radio-group/radio-group.js';
import '@shoelace-style/shoelace/dist/components/radio/radio.js';

import './app/main-dashboard.js';
import {
  COLOR_SCHEME_STORAGE_KEY,
  followColorScheme,
  isColorSchemePreference,
} from './theme/color-scheme.js';
import { mossStyles } from './shared-styles.js';
import { mossStoreContext } from './context.js';
import { MossStore } from './moss-store.js';
import {
  appletDevConfig,
  getConductorInfo,
  GroupImportResult,
  ImportGroupsProgress,
} from './electron-api.js';
import { LegacyImportOffer, LegacyProfileCopyResult, LegacyProfileInfo } from './electron-api.js';
import './app/legacy-import-card.js';
import './app/legacy-import-summary.js';
import { localized, msg } from '@lit/localize';
import { arrowLeftShortIcon, createGroupIcon, mossIcon } from './ui/icons.js';
import './ui/moss-select-avatar.js';
import './ui/moss-select-avatar-fancy.js';
import { defaultIcons } from './ui/defaultIcons.js';
// import { GroupProfile } from '@theweave/api';
import SlInput from '@shoelace-style/shoelace/dist/components/input/input.js';
import './app/dialogs/local-network-join.js';
import './ui/language-picker.js';
import { connectAdminWebsocket, partialModifiersFromInviteString } from '@theweave/utils';
import { inviteErrorMessage } from './invite-error.js';
import { notify, notifyError } from '@holochain-open-dev/elements';
import { safeSetInterval, SafeIntervalHandle } from './utils.js';
import { buildHeadlessWeaveClient } from './applets/applet-host.js';
import { FEEDBACK_EMAIL } from './app/design-feedback/feedback-email.js';
import SlRadioGroup from '@shoelace-style/shoelace/dist/components/radio-group/radio-group.js';
import {
  PartialModifiers,
  WEAVE_PROTOCOL_VERSION,
  WEAVE_URL_PREFIX,
  WEAVE_WEB_PREFIX,
} from '@theweave/moss-types';

enum MossAppState {
  Loading,
  LegacyKeystoreImport,
  LegacyImportSummary,
  InitialSetup,
  CreateGroupStep1,
  CreateGroupStep2,
  CreatingGroup,
  JoiningGroup,
  Error,
  Running,
}
@localized()
@customElement('moss-app')
export class MossApp extends LitElement {
  @state()
  state: MossAppState = MossAppState.Loading;

  @state()
  _appletUiUpdateCheckInterval: SafeIntervalHandle | undefined;

  // @state()
  // previousState: State = { state: 'loading' };

  @provide({ context: mossStoreContext })
  @state()
  _mossStore!: MossStore;

  /**
   * The group to which the main-dashboard will switch to immediately
   * in the beginning. Used in case of the initial setup.
   */
  @state()
  initialGroup: DnaHash | undefined;

  @state()
  creatingGroup = false;

  @state()
  private inviteLink: string = '';

  /**
   * Which way in the visitor is looking at. The local-network pane is only
   * rendered while it is chosen, so nothing binds a socket — and on macOS
   * nothing asks for local network permission — until someone picks it.
   */
  @state()
  private _setupPane: 'invite' | 'network' | 'create' = 'invite';

  /**
   * Whether the local-network answer has been opened. It stays mounted after
   * that, hidden behind the other answers: someone who has announced themselves
   * and then looks at another answer should still be announced when they come
   * back, and should still see the same countdown.
   */
  @state()
  private _networkVisited = false;

  /**
   * Used if group is created as part of initial setup
   */
  @state()
  private groupName = '';

  /**
   * Used if group is created as part of initial setup
   */
  @state()
  private groupIcon = '';

  /**
   * Used if group is created as part of initial setup
   */
  @state()
  private useProgenitor = true;

  // /**
  //  * Used if group is created as part of initial setup
  //  */
  // @state()
  // private nickname = '';

  // /**
  //  * Used if group is created as part of initial setup
  //  */
  // @state()
  // private avatar = '';

  @state()
  private loadingText = msg('loading...');

  /** Why the last launch failed, shown on the error page until the user acts. */
  @state()
  private launchError: string | undefined;

  private _happMessageListener: ((event: MessageEvent) => void) | undefined;

  private _legacyKeystoreResolve: (() => void) | undefined;

  @state()
  private _legacyImportOffer: LegacyImportOffer | undefined;

  private _legacyImportResults: GroupImportResult = [];

  private _legacyProfileCopied: LegacyProfileCopyResult = { identity: false, groups: false };

  private _legacyImportSummaryResolve: (() => void) | undefined;

  @state()
  private _importGroupsProgress: ImportGroupsProgress | undefined = undefined;

  private _didImportLegacyProfile = false;

  private _stopFollowingColorScheme: (() => void) | undefined;
  private _stopFollowingUserTheme: (() => void) | undefined;

  async firstUpdated() {
    // Note: Locale is initialized in index.html before the app loads
    // to avoid flash of untranslated content

    // Tools see the same prefers-color-scheme as Moss once the user chose a scheme.
    const savedScheme = window.localStorage.getItem(COLOR_SCHEME_STORAGE_KEY);
    if (isColorSchemePreference(savedScheme)) {
      window.electronAPI
        .setNativeThemeSource(savedScheme)
        .catch((e) => console.warn('Failed to set the native theme source:', e));
    }
    this._stopFollowingColorScheme = followColorScheme((colorScheme) =>
      this._mossStore?.broadcastUiHintsChange({ colorScheme }),
    );
    installShoelaceRoles();
    this._stopFollowingUserTheme = followUserTheme(() => {
      if (!this._mossStore) return;
      broadcastThemeHints(this._mossStore).catch((e) =>
        console.warn('Failed to tell Tools about the theme:', e),
      );
    });

    this.loadingText = msg('loading...');
    window.window.__WEAVE_PROTOCOL_VERSION__ = WEAVE_PROTOCOL_VERSION;
    window.__ZOME_CALL_LOGGING_ENABLED__ = !!window.sessionStorage.getItem(
      '__ZOME_CALL_LOGGING_ENABLED__',
    );
    try {
      await this.connect();
    } catch (e) {
      console.error(e);
    }

    this._happMessageListener = async (message: MessageEvent) => handleHappMessage(message);
    window.addEventListener('message', this._happMessageListener);

    if (this._mossStore) {
      // why: <wal-embed> (from @theweave/elements) reads window.__WEAVE_API__
      // directly in firstUpdated() instead of taking a client via context. In
      // applet iframes the iframe bootstrap sets that global, but in the host
      // renderer it's undefined, so any host-side wal-embed mount throws and
      // the tile renders "invalid URL." Install the headless client globally
      // so wal-embed works wherever it's used in the host (group dashboard).
      window.__WEAVE_API__ = buildHeadlessWeaveClient(this._mossStore) as any;
      await this._mossStore.checkForUiUpdates();
      // Check once every hour or on page refresh
      // Uses safeSetInterval to prevent call stacking
      this._appletUiUpdateCheckInterval = safeSetInterval({
        name: 'checkForUiUpdates',
        fn: async () => {
          await this._mossStore.checkForUiUpdates();
        },
        intervalMs: 3_600_000,
        runImmediately: false,
      });
    }
  }

  disconnectedCallback(): void {
    this._stopFollowingColorScheme?.();
    this._stopFollowingUserTheme?.();
    if (this._appletUiUpdateCheckInterval) {
      this._appletUiUpdateCheckInterval.cancel();
    }
    if (this._happMessageListener) {
      window.removeEventListener('message', this._happMessageListener);
      this._happMessageListener = undefined;
    }
  }

  // why: e2e tests synchronize on app state via this DOM attribute rather than
  // inspecting view internals. Keep it reflective of MossAppState by name.
  updated(changed: Map<string | number | symbol, unknown>) {
    if (changed.has('state')) {
      this.setAttribute('data-state', MossAppState[this.state]);
    }
  }

  async connect() {
    this.state = MossAppState.Loading;
    let isFirstLaunch = await window.electronAPI.lairSetupRequired();
    if (isFirstLaunch) {
      // This is to ensure that a page reload on the initial setup
      // screen will stay on the initial setup screen or that reloading
      // Moss will remain on the first screen
      window.localStorage.setItem('isFirstLaunch', 'true');
    }

    if (isFirstLaunch) {
      const offer = await window.electronAPI.findLegacyImportOffer();
      if (offer && offer.profiles.length > 0) {
        this._legacyImportOffer = offer;
        await new Promise<void>((resolve) => {
          this._legacyKeystoreResolve = resolve;
          this.state = MossAppState.LegacyKeystoreImport;
        });
        this.state = MossAppState.Loading;
      }
    }

    let info = await getConductorInfo();
    // If the conductor is not running yet, start it
    // (it may, for example, already be running if the connect() function is being run as part of a page reload)
    if (!info) {
      try {
        this.loadingText = msg('starting Holochain...');
        await window.electronAPI.launch();
        info = await getConductorInfo();
        if (!info) throw new Error('Failed to get conductor info after launch.');
        // Auto-import groups from a legacy profile if the user selected one to import
        if (isFirstLaunch) {
          this.loadingText = msg('Importing groups...');
          window.electronAPI.onImportGroupsProgress((_e, payload) => {
            this._importGroupsProgress = payload;
          });
          const importResults = await window.electronAPI
            .consumePendingGroupsImport(await importCurationUrls())
            .catch((e) => {
              console.warn('Auto-import of groups from legacy profile failed:', e);
              return null;
            });
          this._importGroupsProgress = undefined;
          this.loadingText = msg('Opening Moss...');
          // Show what was carried over before Moss opens, so nothing is skipped silently.
          if (this._didImportLegacyProfile) {
            this._legacyImportResults = importResults ?? [];
            await new Promise<void>((resolve) => {
              this._legacyImportSummaryResolve = resolve;
              this.state = MossAppState.LegacyImportSummary;
            });
            this.state = MossAppState.Loading;
          }
        }
      } catch (e) {
        // The IPC wrapper prefix says nothing the user can use.
        this.launchError = String(e).replace(/^Error invoking remote method 'launch': /, '');
        this.state = MossAppState.Error;
        return;
      }
    }

    window['__HC_LAUNCHER_ENV__'] = {
      APP_INTERFACE_PORT: info.app_port,
      ADMIN_INTERFACE_PORT: info.admin_port,
      INSTALLED_APP_ID: '',
    };

    const adminWebsocket = await connectAdminWebsocket(
      { url: new URL(`ws://127.0.0.1:${info.admin_port}`) },
      ({ code, reason, wasClean }) =>
        console.warn(
          `Admin websocket closed (code ${code}, reason "${reason}", clean ${wasClean}). The next admin request reconnects.`,
        ),
    );

    const devConfig = await appletDevConfig();

    this._mossStore = new MossStore(
      adminWebsocket,
      info,
      // new ToolsLibraryStore(
      //   new ToolsLibraryClient(toolsLibraryAppClient, 'tools', 'library'),
      //   info,
      // ),
      devConfig,
    );

    isFirstLaunch = !!window.localStorage.getItem('isFirstLaunch');
    const isDev = await window.electronAPI.isDevModeEnabled();
    console.debug('isDevModeEnabled', isDev);

    // Listen for general activity to set the latest activity timestamp
    document.addEventListener('mousemove', () => {
      this._mossStore.myLatestActivity = Date.now();
    });
    document.addEventListener('mousedown', () => {
      this._mossStore.myLatestActivity = Date.now();
    });
    document.addEventListener('keypress', () => {
      this._mossStore.myLatestActivity = Date.now();
    });
    document.addEventListener('touchmove', () => {
      this._mossStore.myLatestActivity = Date.now();
    });

    const allApps = await adminWebsocket.listApps({});
    console.log('ALL INSTALLED APPS: ', allApps);

    const hasGroups = allApps.some((app) => app.installed_app_id.startsWith('group#'));
    if (isFirstLaunch && !isDev && !this._didImportLegacyProfile && !hasGroups) {
      this.state = MossAppState.InitialSetup;
    } else {
      this.state = MossAppState.Running;
    }
  }

  async createGroupAndHeadToMain(): Promise<void> {
    this.state = MossAppState.CreatingGroup;
    this.creatingGroup = true;
    const appInfo = await this._mossStore.createGroup(
      this.groupName,
      this.groupIcon,
      this.useProgenitor,
    );
    const groupDnaHash: DnaHash = (appInfo.cell_info['group'][0].value as ProvisionedCell)
      .cell_id[0];
    this.initialGroup = groupDnaHash;
    this.state = MossAppState.Running;
    this.creatingGroup = false;
    window.localStorage.removeItem('isFirstLaunch');
  }

  async joinGroupAndHeadToMain(): Promise<void> {
    this.creatingGroup = true;
    let modifiers: PartialModifiers;
    try {
      modifiers = partialModifiersFromInviteString(this.inviteLink);
    } catch (e) {
      notifyError(inviteErrorMessage(e));
      console.error('Error: Failed to join group: Invite is invalid: ', e);
      this.creatingGroup = false;
      return;
    }

    if (!modifiers) {
      notifyError(msg('Modifiers undefined.'));
      console.error('Error: Failed to join group: Modifiers undefined.');
      this.creatingGroup = false;
      return;
    }

    this.state = MossAppState.JoiningGroup;

    try {
      const appInfo = await this._mossStore.joinGroup(modifiers.networkSeed, modifiers.progenitor);
      const groupDnaHash: DnaHash = (appInfo.cell_info['group'][0].value as ProvisionedCell)
        .cell_id[0];
      this.initialGroup = groupDnaHash;
      this.state = MossAppState.Running;
    } catch (e) {
      notifyError(msg('Failed to join the group.'));
      console.error(e);
      this.state = MossAppState.InitialSetup;
    }
    this.creatingGroup = false;
    window.localStorage.removeItem('isFirstLaunch');
  }

  renderCreateGroupStep1() {
    return html`
      <div class="column center-content flex-1 launch-bg">
        <div class="moss-card" style="width: 630px; height: 466px;">
          <button
            class="moss-hover-icon-button"
            style="margin-left: -8px; margin-top: -8px;"
            @click=${() => {
              this.state = MossAppState.InitialSetup;
            }}
          >
            <div class="row items-center">
              <div class="moss-hover-icon-button-icon" style="margin-right: 10px;">
                ${arrowLeftShortIcon(24)}
              </div>
              <div class="moss-hover-icon-button-text">${msg('back')}</div>
            </div>
          </button>
          <div class="column items-center">
            <span
              style="font-size: 28px; font-weight: 500; margin-bottom: 48px; margin-top: 30px; letter-spacing: -0.56px;"
              >${msg('My group is called')}</span
            >

            <sl-input
              id="group-name-input"
              class="moss-input"
              placeholder=${msg('group name')}
              label=${msg('group name')}
              size="medium"
              style="margin-bottom: 20px; width: 350px;"
              value=${this.groupName}
              required
              autofocus
              @input=${() => {
                const groupNameInput = this.shadowRoot?.getElementById(
                  'group-name-input',
                ) as unknown as SlInput;
                this.groupName = groupNameInput.value;
              }}
            >
            </sl-input>

            <moss-select-avatar-fancy
              style="margin-bottom: 56px;"
              .defaultImgs=${defaultIcons}
              label=""
              .required=${true}
              @avatar-selected=${(e) => {
                this.groupIcon = e.detail.avatar;
              }}
            ></moss-select-avatar-fancy>

            <button
              class="moss-button"
              style="width: 310px; margin-bottom: 56px;"
              ?disabled=${!this.groupIcon || !this.groupName || this.creatingGroup}
              @click=${() => {
                this.state = MossAppState.CreateGroupStep2;
              }}
            >
              ${this.creatingGroup
                ? html`<div class="column center-content">
                    <div class="dot-carousel" style="margin: 5px 0;"></div>
                  </div>`
                : html`${msg('Create group space')}`}
            </button>

            <div class="row">
              <div class="dialog-dot bg-black" style="margin-right: 20px;"></div>
              <div class="dialog-dot"></div>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  /**
   * Renders the dialog to select whether group is stewarded or not
   */
  renderCreateGroupStep2() {
    return html`
      <div class="column center-content flex-1 launch-bg">
        <div class="moss-card" style="width: 630px; height: 466px;">
          <button
            class="moss-hover-icon-button"
            style="margin-left: -8px; margin-top: -8px;"
            @click=${() => {
              this.state = MossAppState.CreateGroupStep1;
            }}
          >
            <div class="row items-center">
              <div class="moss-hover-icon-button-icon" style="margin-right: 10px;">
                ${arrowLeftShortIcon(24)}
              </div>
              <div class="moss-hover-icon-button-text">${msg('back')}</div>
            </div>
          </button>
          <div class="column items-center flex-1" style="height: calc(100% - 28px);">
            <span
              style="font-size: 28px; font-weight: 500; margin-bottom: 48px; margin-top: 30px; letter-spacing: -0.56px;"
              >${msg('Choose Group Type')}</span
            >

            <sl-radio-group
              id="group-type-radio"
              style="margin-left: 50px; max-width: 500px;"
              value="1"
            >
              <sl-radio style="margin-top: 5px;" value="1"
                ><b>${msg('Stewarded')} ${msg('(default)')}</b><br /><span
                  style="opacity: 0.8; font-size: 0.9rem;"
                  >${msg(
                    'The group creator (you) is the initial Steward. Only Stewards can edit the group profile, add and remove Tools and add additional Stewards.',
                  )}</span
                ></sl-radio
              >
              <sl-radio style="margin-top: 5px;" value="0"
                ><b>${msg('Unstewarded')}</b><br /><span style="opacity: 0.8; font-size: 0.9rem;"
                  >${msg('All members have full permissions.')}</span
                ></sl-radio
              >
            </sl-radio-group>

            <div class="flex flex-1"></div>

            <button
              class="moss-button"
              style="width: 310px; margin-bottom: 56px;"
              ?disabled=${!this.groupIcon || !this.groupName || this.creatingGroup}
              @click=${() => {
                const groupTypeRadio = this.shadowRoot?.getElementById(
                  'group-type-radio',
                ) as SlRadioGroup;
                this.useProgenitor = groupTypeRadio.value === '1' ? true : false;
                this.createGroupAndHeadToMain();
              }}
            >
              ${this.creatingGroup
                ? html`<div class="column center-content">
                    <div class="dot-carousel" style="margin: 5px 0;"></div>
                  </div>`
                : html`${msg('Create group space')}`}
            </button>

            <div class="row">
              <div class="dialog-dot" style="margin-right: 20px;"></div>
              <div class="dialog-dot bg-black"></div>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  // renderCreateGroupStep3() {
  //   return html`
  //     <div class="column center-content flex-1">
  //       <div class="moss-card" style="width: 630px; height: 466px;">
  //         <button
  //           class="moss-hover-icon-button"
  //           style="margin-left: -8px; margin-top: -8px;"
  //           @click=${() => {
  //             this.state = MossAppState.CreateGroupStep1;
  //           }}
  //         >
  //           <div class="row items-center">
  //             <div class="moss-hover-icon-button-icon" style="margin-right: 10px;">
  //               ${arrowLeftShortIcon(24)}
  //             </div>
  //             <div class="moss-hover-icon-button-text">${msg('back')}</div>
  //           </div>
  //         </button>
  //         <div class="column items-center">
  //           <span
  //             style="font-size: 28px; font-weight: 500; margin-bottom: 48px; margin-top: 30px; letter-spacing: -0.56px;"
  //             >${'My group will see me as'}</span
  //           >

  //           <sl-input
  //             id="nickname-input"
  //             class="moss-input"
  //             placeholder=${msg('name or nickname')}
  //             label=${msg('name or nickname')}
  //             size="medium"
  //             style="margin-bottom: 20px; width: 350px;"
  //             @input=${() => {
  //               const nickNameInput = this.shadowRoot?.getElementById('nickname-input') as SlInput;
  //               this.nickname = nickNameInput.value;
  //             }}
  //           >
  //           </sl-input>

  //           <moss-select-avatar
  //             label=""
  //             style="margin-bottom: 56px;"
  //             @avatar-selected=${(e) => {
  //               this.avatar = e.detail.avatar;
  //             }}
  //           ></moss-select-avatar>

  //           <button
  //             class="moss-button"
  //             style="width: 310px; margin-bottom: 56px;"
  //             ?disabled=${!this.avatar || !this.nickname}
  //           >
  //             Next
  //           </button>

  //           <div class="row">
  //             <div class="dialog-dot" style="margin-right: 20px;"></div>
  //             <div class="dialog-dot bg-black"></div>
  //           </div>
  //         </div>
  //       </div>
  //     </div>
  //   `;
  // }

  renderInstallingGroup(joining: boolean) {
    return html`
      <div class="column center-content flex-1 launch-bg">
        <div class="moss-card" style="width: 630px; height: 466px;">
          <div class="column items-center">
            <div class="card-title" style="margin-top: 30px;">
              ${joining ? msg('Joining group') : msg('Creating a new space')}
            </div>
            <div class="card-title medium-green" style="margin-bottom: 38px;">
              ${msg('in the beautiful p2p realm.')}
            </div>

            <img src="loading_animation.svg" />

            <div style="font-size: 18px; color: var(--moss-inactive-green); margin-top: 10px;">
              ${msg('may take up to 1-2 minutes')}
            </div>
            <!-- <div class="row">
            <div class="dialog-dot bg-black" style="margin-right: 20px;"></div>
            <div class="dialog-dot"></div>
          </div> -->
          </div>
        </div>
      </div>
    `;
  }

  /** Logo and greeting shown at the top of every first-launch page. */
  private renderWelcomeHeader() {
    return html`
      <div style="margin-bottom: 20px;">${mossIcon(58)}</div>
      <div class="dialog-title">${msg('Welcome to Moss.')}</div>
    `;
  }

  renderLegacyKeystoreImport() {
    return html`
      <div class="column items-center flex-1 launch-bg setup-page">
        <div class="column items-center" style="margin-bottom: 28px;">
          ${this.renderWelcomeHeader()}
        </div>
        <legacy-import-card
          .offer=${this._legacyImportOffer!}
          @import-profile=${async (e: CustomEvent<LegacyProfileInfo>) => {
            this._didImportLegacyProfile = true;
            this._legacyProfileCopied = await window.electronAPI.copyLegacyProfile(
              e.detail.keystorePath,
            );
            // Clear isFirstLaunch so subsequent startups don't show the group setup screen
            window.localStorage.removeItem('isFirstLaunch');
            this._legacyKeystoreResolve?.();
          }}
          @start-fresh=${() => this._legacyKeystoreResolve?.()}
        ></legacy-import-card>
      </div>
    `;
  }

  private renderSetupSwitch() {
    const tab = (pane: 'invite' | 'network' | 'create', label: string) => html`
      <button
        type="button"
        class="mode ${this._setupPane === pane ? 'selected' : ''}"
        @click=${() => {
          this._setupPane = pane;
          if (pane === 'network') this._networkVisited = true;
        }}
      >
        ${label}
      </button>
    `;
    return html`
      <div class="row mode-switch" style="margin-bottom: 20px;">
        ${tab('invite', msg('Invitation'))}${tab('network', msg('Local Network'))}${tab(
          'create',
          msg('Start a Group'),
        )}
      </div>
    `;
  }

  /** The title of the answer now showing. */
  private setupTitle(): string {
    switch (this._setupPane) {
      case 'network':
        return msg('I want to join a group on the local network');
      case 'create':
        return msg('I want to start a space for my group');
      default:
        return msg('I have an invite to join a group');
    }
  }

  /** The body of the answer now showing. It brings content, never layout. */
  private setupBody() {
    switch (this._setupPane) {
      case 'network':
        // Rendered outside this switch, so that it survives a change of answer.
        return html``;
      case 'create':
        return html`
          <button
            class="moss-button"
            style="align-self: center;"
            ?disabled=${this.creatingGroup}
            @click=${() => {
              this.state = MossAppState.CreateGroupStep1;
            }}
          >
            <div class="row center-content">
              ${createGroupIcon(20)}
              <div style="margin-left: 10px;">${msg('Create new group space')}</div>
            </div>
          </button>
        `;
      default:
        return html`
          <div class="column center-content hint" style="margin-bottom: 16px; align-self: center;">
            <div style="margin-bottom: 3px;">${msg('An invite looks like:')}</div>
            <div class="">${WEAVE_WEB_PREFIX}${WEAVE_URL_PREFIX}invite...</div>
            <div class="">${msg('or')} moss-${WEAVE_PROTOCOL_VERSION}-...</div>
          </div>

          <div class="row items-center">
            <sl-input
              class="moss-input"
              id="invite-link-input"
              placeholder=${msg('paste invite link or code here')}
              label=${msg('invite')}
              style="margin-right: 12px; flex: 1;"
              @input=${() => {
                const inviteLinkInput = this.shadowRoot?.getElementById(
                  'invite-link-input',
                ) as HTMLInputElement;
                this.inviteLink = inviteLinkInput.value;
              }}
            ></sl-input>
            <button
              id="join-group-btn"
              class="moss-button"
              ?disabled=${this.inviteLink === '' || this.creatingGroup}
              @click=${() => this.joinGroupAndHeadToMain()}
              style="width: 80px;"
            >
              ${this.creatingGroup
                ? html`<div class="column center-content">
                    <div class="dot-carousel" style="margin: 5px 0;"></div>
                  </div>`
                : html`${msg('Join')}`}
            </button>
          </div>
        `;
    }
  }

  renderInitialSetup() {
    return html`
      <div class="column items-center flex-1 launch-bg setup-page">
        <div class="column items-center" style="margin-bottom: 28px;">
          ${this.renderWelcomeHeader()}
          <div class="dialog-title">${msg('What brought you here today?')}</div>
        </div>

        ${this.renderSetupSwitch()}

        <div class="setup-card column">
          <div class="dialog-title setup-card-header">${this.setupTitle()}</div>
          <div class="setup-card-body column">
            ${this.setupBody()}
            ${this._networkVisited
              ? html`<local-network-join
                  ?hidden=${this._setupPane !== 'network'}
                  @local-invite-received=${(
                    e: CustomEvent<{ code: string; groupName: string }>,
                  ) => {
                    this.inviteLink = e.detail.code;
                    void this.joinGroupAndHeadToMain();
                  }}
                ></local-network-join>`
              : html``}
          </div>
        </div>

        <div class="row items-center" style="margin-top: 16px; gap: 12px;">
          <button
            @click=${() => {
              const pane = this.shadowRoot?.querySelector('local-network-join') as {
                announcing: boolean;
              } | null;
              if (pane?.announcing) {
                notify(msg('You are no longer announcing yourself on this network.'));
              }
              window.localStorage.removeItem('isFirstLaunch');
              this.state = MossAppState.Running;
            }}
            class="skip-button"
          >
            ${msg('Skip Setup')}
          </button>
          <language-picker
            @locale-changed=${() => {
              // @localized() should redraw this page on its own when the locale
              // changes. Asking for it explicitly costs nothing and means the
              // page cannot be left in the old language if that subscription
              // ever misses.
              this.requestUpdate();
            }}
          ></language-picker>
        </div>
      </div>
    `;
  }

  renderErrorPage() {
    return html`
      <div class="column center-content launch-bg" style="flex: 1;">
        <div class="dialog-title" style="margin-bottom: 30px;">
          ${msg('Holochain failed to start up and crashed :(')}
        </div>
        ${this.launchError ? html`<div class="launch-error">${this.launchError}</div>` : html``}
        <div style="max-width: 600px; text-align: center; margin-bottom: 40px;">
          <span
            >${msg(
              'If you want to support us in finding the problem, please export the logs and send them to ',
            )}</span
          >
          <a href="mailto:${FEEDBACK_EMAIL}">${FEEDBACK_EMAIL}</a>
        </div>
        <div class="row items-center">
          <button
            class="moss-button"
            style="margin: 0 4px;"
            @click=${async () => {
              try {
                await window.electronAPI.stopLeftoverProcesses();
              } catch (e) {
                this.launchError = `${msg('Could not stop leftover processes.')} ${e}`;
                return;
              }
              window.location.reload();
            }}
          >
            ${msg('Stop leftover processes and retry')}
          </button>
          <button
            class="moss-button"
            style="margin: 0 4px;"
            @click=${() => window.electronAPI.openLogs()}
          >
            ${msg('Open Logs')}
          </button>
          <button
            class="moss-button"
            style="margin: 0 4px;"
            @click=${() => window.electronAPI.exportLogs()}
          >
            ${msg('Export Logs')}
          </button>
          <button
            class="moss-button"
            style="margin: 0 4px;"
            @click=${() => window.location.reload()}
          >
            ${msg('Retry')}
          </button>
        </div>
      </div>
    `;
  }

  render() {
    switch (this.state) {
      case MossAppState.Loading:
        return html`<div class="column center-content launch-bg" style="flex: 1;">
          <img src="loading_animation.svg" />
          <div>${this.loadingText}</div>
          ${this._importGroupsProgress
            ? html`
                <div
                  style="margin-top: 16px; font-size: 13px; color: var(--moss-hint-green); text-align: center; max-width: 400px;"
                >
                  <div style="margin-bottom: 4px;">
                    ${msg('Group')} ${this._importGroupsProgress.current} /
                    ${this._importGroupsProgress.total}:
                    <b>${this._importGroupsProgress.groupName ?? ''}</b>
                  </div>
                  <div>
                    ${this._importGroupsProgress.step === 'installing'
                      ? msg('Installing group...')
                      : this._importGroupsProgress.step === 'waiting-for-sync'
                        ? html`${msg('Waiting for peers...')}
                          (${this._importGroupsProgress.secondsLeft}s)`
                        : this._importGroupsProgress.step === 'setting-profile'
                          ? msg('Setting group profile...')
                          : this._importGroupsProgress.step === 'installing-tool'
                            ? html`${msg('Joining Tool')} "${this._importGroupsProgress.toolName}"
                              (${this._importGroupsProgress.toolIndex}/${this._importGroupsProgress
                                .toolTotal})`
                            : this._importGroupsProgress.step === 'done'
                              ? msg('Done.')
                              : ''}
                  </div>
                </div>
              `
            : nothing}
        </div>`;
      case MossAppState.LegacyKeystoreImport:
        return this.renderLegacyKeystoreImport();
      case MossAppState.LegacyImportSummary:
        return html`<div class="column items-center flex-1 launch-bg setup-page">
          <div class="column items-center" style="margin-bottom: 28px;">
            ${this.renderWelcomeHeader()}
          </div>
          <legacy-import-summary
            .copied=${this._legacyProfileCopied}
            .results=${this._legacyImportResults}
            @continue=${() => this._legacyImportSummaryResolve?.()}
          ></legacy-import-summary>
        </div>`;
      case MossAppState.InitialSetup:
        return this.renderInitialSetup();
      case MossAppState.CreateGroupStep1:
        return this.renderCreateGroupStep1();
      case MossAppState.CreateGroupStep2:
        return this.renderCreateGroupStep2();
      case MossAppState.CreatingGroup:
        return this.renderInstallingGroup(false);
      case MossAppState.JoiningGroup:
        return this.renderInstallingGroup(true);
      case MossAppState.Error:
        return this.renderErrorPage();
      case MossAppState.Running:
        return html`
          <main-dashboard
            class="main-bg"
            id="main-dashboard"
            .initialGroup=${this.initialGroup}
          ></main-dashboard>
        `;
      default:
        return html`Unknown state`;
    }
  }

  static get styles() {
    return [
      mossStyles,
      css`
        :host {
          flex: 1;
          display: flex;
        }

        /* The welcome page. One card, one header, one body: an answer supplies
           content and never layout, so nothing about the page can differ
           between the three of them. */

        .setup-page {
          padding-top: 100px;
          padding-bottom: 40px;
          overflow-y: auto;
          /* Reserve the scrollbar's width always, or a taller answer brings one
             in and shifts the whole centred page sideways. */
          scrollbar-gutter: stable both-edges;
        }

        .setup-card {
          width: 560px;
          min-height: 220px;
          flex-shrink: 0;
          box-sizing: border-box;
          background: var(--moss-color-surface);
          color: var(--moss-color-text);
          border-radius: 20px;
        }

        .setup-card-header {
          padding: 32px 32px 0;
          text-align: center;
        }

        .setup-card-body {
          padding: 24px 42px 32px;
          gap: 12px;
          align-items: stretch;
        }

        .hint {
          font-size: 12px;
          color: var(--moss-hint-green);
          border-radius: 12px;
          background-color: var(--moss-light-green);
          padding: 10px 20px;
          width: 310px;
          font-weight: 500;
        }

        .launch-error {
          max-width: 600px;
          margin-bottom: 30px;
          padding: 12px 16px;
          border-radius: 8px;
          background: color-mix(in srgb, var(--moss-color-danger) 18%, var(--moss-color-surface));
          color: var(--moss-color-text);
          text-align: center;
        }

        .launch-bg {
          background: url(Moss-launch-background.png);
          background-size: cover;
        }

        /* The launch screen by night: a dark background and a light spinner. */
        :host-context(html[data-moss-color-scheme='dark']) .launch-bg {
          background-image: url(Moss-launch-background-dark.png);
        }
        :host-context(html[data-moss-color-scheme='dark']) img[src='loading_animation.svg'] {
          filter: invert(1);
        }

        /* The picture has the Moss colors, so a theme of the user draws its own background. */
        :host-context(html[data-moss-user-theme]) .launch-bg {
          background: var(--moss-color-app-bg);
          color: var(--moss-color-text);
        }

        .main-bg {
          /* The frame gradient of Moss, dark in both schemes. */
          --frame-top: #1c251e; /* color-check-ignore: the app frame */
          --frame-middle: #2c3a1c; /* color-check-ignore: the app frame */
          --frame-bottom: #4c461b; /* color-check-ignore: the app frame */
          background: linear-gradient(
            180deg,
            var(--frame-top) 0%,
            var(--frame-middle) 69.5%,
            var(--frame-bottom) 95%
          );
        }

        .loading {
          opacity: 0.5;
          cursor: default;
        }

        .card-title {
          font-size: 28px;
          font-weight: 500;
          letter-spacing: -0.56px;
        }

        .medium-green {
          color: var(--moss-medium-green);
        }

        .close-btn {
          position: absolute;
          right: 20px;
          cursor: pointer;
        }

        .close-btn:hover {
          color: var(--moss-color-text);
        }

        .skip-button {
          all: unset;
          font-size: 14px;
          text-decoration: underline;
          color: var(--moss-color-text-subtle);
          border-radius: 3px;
          cursor: pointer;
        }

        .skip-button:focus-visible {
          outline: 1px solid var(--moss-color-accent);
        }
      `,
    ];
  }
}

const handleHappMessage = async (message: MessageEvent<any>) => {
  if (!message.origin.startsWith('default-app://')) return null;
  if (message.data.type === 'sign-zome-call') {
    try {
      const signedZomeCall = await window.__HC_ZOME_CALL_SIGNER__.signZomeCall(
        message.data.payload,
      );
      message.ports[0].postMessage({ type: 'success', result: signedZomeCall });
    } catch (e) {
      return Promise.reject(`Failed to sign zome call: ${e}`);
    }
  }
  return null;
};
