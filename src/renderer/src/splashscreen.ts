import { LitElement, css, html } from 'lit';
import { customElement, query, state } from 'lit/decorators.js';
import { mossStyles } from './shared-styles';
import { followCachedTheme } from './theme/theme-colors-cache.js';

followCachedTheme();
import { wrapPathInSvg } from '@holochain-open-dev/elements';
import { mdiClose, mdiCog, mdiLockOpenOutline, mdiLockOpenVariantOutline } from '@mdi/js';
import '@shoelace-style/shoelace/dist/components/icon/icon.js';
import '@shoelace-style/shoelace/dist/components/icon-button/icon-button.js';
import '@shoelace-style/shoelace/dist/components/button/button.js';
import './ui/moss-dialog.js';
import { MossDialog } from './ui/moss-dialog.js';
import { msg } from '@lit/localize';
import { PasswordType } from '@theweave/moss-types';
// import { ipcRenderer } from 'electron';

enum SplashScreenMode {
  Loading,
  Setup,
  SetupPassword,
  SetupPasswordConfirm,
  EnterPassword,
  Launching,
  Error,
}

@customElement('splash-screen')
export class SplashScreen extends LitElement {
  @state()
  progressState: string = '';

  @state()
  profile: string | undefined;

  @state()
  passwordsDontMatch = false;

  @state()
  password: string | undefined;

  @state()
  passwordConfirmed: string | undefined;

  @state()
  launchError: string | undefined;

  @query('#password-input')
  passwordInput!: HTMLInputElement | undefined;

  @query('#confirm-password-input')
  confirmPasswordInput!: HTMLInputElement | undefined;

  @query('#settings-dialog')
  settingsDialog!: MossDialog;

  @state()
  view: SplashScreenMode = SplashScreenMode.Loading;

  @state()
  version: string | undefined;

  async firstUpdated() {
    (window as any).electronAPI.onProgressUpdate((e, payload) => {
      console.log('RECEIVED PROGRESS UPDATE: ', e, payload);
      this.progressState = payload;
    });
    await this.chooseView();
  }

  async chooseView() {
    const [lairSetupRequired, randomPwExists] = await (
      window as any
    ).electronAPI.lairSetupRequired();
    this.profile = await (window as any).electronAPI.getProfile();
    this.version = await (window as any).electronAPI.getVersion();
    if (lairSetupRequired) {
      this.view = SplashScreenMode.Setup;
    } else if (!lairSetupRequired && !randomPwExists) {
      this.view = SplashScreenMode.EnterPassword;
    } else if (!lairSetupRequired && randomPwExists) {
      this.view = SplashScreenMode.Launching;
      await this.launch({ type: 'random' });
    } else {
      throw new Error('Invalid lair setup state.');
    }
  }

  handleGoBack() {
    switch (this.view) {
      case SplashScreenMode.SetupPassword: {
        this.view = SplashScreenMode.Setup;
        this.password = undefined;
        break;
      }
      case SplashScreenMode.SetupPasswordConfirm: {
        this.view = SplashScreenMode.SetupPassword;
        break;
      }
      default:
        return;
    }
  }

  async setupAndLaunch() {
    const confirmPassword = this.confirmPasswordInput?.value;
    if (!confirmPassword || confirmPassword !== this.password) {
      this.passwordsDontMatch = true;
      return;
    }
    this.view = SplashScreenMode.Launching;
    try {
      await (window as any).electronAPI.launch({ type: 'user-provided', password: this.password });
    } catch (e) {
      console.error('Failed to launch: ', e);
      this.progressState = '';
      this.view = SplashScreenMode.Setup;
    }
  }

  async setupWithoutPassword() {
    this.view = SplashScreenMode.Launching;
    try {
      await (window as any).electronAPI.launch({ type: 'random' });
    } catch (e) {
      console.error('Failed to launch: ', e);
      this.progressState = '';
      this.view = SplashScreenMode.Setup;
    }
  }

  async launch(passwordType: PasswordType) {
    this.view = SplashScreenMode.Launching;
    try {
      await (window as any).electronAPI.launch(passwordType);
    } catch (e: any) {
      console.error('Failed to launch: ', e);
      this.progressState = '';
      if (e.toString().includes('Wrong password.')) {
        this.password = undefined;
        this.launchError = 'Wrong password.';
        setTimeout(() => {
          if (this.passwordInput) this.passwordInput!.focus();
        });
        setTimeout(() => {
          this.launchError = undefined;
        }, 3000);
        await this.chooseView();
      } else {
        this.launchError = e;
        setTimeout(() => {
          this.launchError = undefined;
        }, 6000);
        this.view = SplashScreenMode.Error;
      }
    }
  }

  checkPasswords() {
    const confirmPassword = this.confirmPasswordInput?.value;
    if (!confirmPassword || confirmPassword !== this.password) {
      this.passwordsDontMatch = true;
    } else {
      this.passwordsDontMatch = false;
    }
  }

  setupDisabled() {
    return !this.password || this.password === '' || this.passwordsDontMatch;
  }

  renderSetup() {
    return html`
      <div class="column items-center" style="font-size: 16px;">
        <h1>${msg('Moss Setup')}</h1>
        <div style="max-width: 700px; text-align: center; line-height: 1.5;">
          ${msg('Choose whether you want to set up Moss with or without a password.')}
        </div>
        <div style="max-width: 500px; text-align: center; line-height: 1.5;">
          ${msg('The password will be used to encrypt your data locally on your device.')}
        </div>
        <div
          style="max-width: 500px; text-align: center; line-height: 1.5; font-weight: bold; margin-bottom: 20px;"
        >
          ${msg('A password cannot be added, changed or removed later.')}
        </div>
        <button
          @click=${() => {
            this.view = SplashScreenMode.SetupPassword;
          }}
          tabindex="0"
          style="margin-top: 10px; margin-bottom: 6px;"
        >
          <div class="row items-center" style="font-size: 20px;">
            <sl-icon src="${wrapPathInSvg(mdiLockOpenOutline)}m" style="font-size: 24px;"></sl-icon>
            <div style="margin-left: 3px;">${msg('Setup With Password')}</div>
          </div>
        </button>
        <button
          @click=${() => this.setupWithoutPassword()}
          tabindex="0"
          style="margin-top: 10px; margin-bottom: 30px;"
        >
          <div class="row items-center" style="font-size: 20px;">
            <sl-icon
              src="${wrapPathInSvg(mdiLockOpenVariantOutline)}m"
              style="font-size: 24px;"
            ></sl-icon>
            <div style="margin-left: 3px;">${msg('Setup Without Password')}</div>
          </div>
        </button>
      </div>
    `;
  }

  renderSetupPassword() {
    return html`
      <div class="column center-content">
        <div class="row" style="align-items: center;">
          <h1>${msg('Choose Password')}</h1>
        </div>
        <div class="warning" style="font-size: 17px; max-width: 500px; text-align: center;">
          ${msg('This password cannot be reset. Write it down or store it somewhere safe.')}
        </div>
        <h3>${msg('Password:')}</h3>
        <input
          autofocus
          @input=${(_e: InputEvent) => {
            this.password = this.passwordInput!.value;
          }}
          id="password-input"
          type="password"
        />
        <div class="row">
          <button
            @click=${() => {
              this.view = SplashScreenMode.SetupPasswordConfirm;
            }}
            tabindex="0"
            style="margin-top: 10px; margin-bottom: 30px;"
            .disabled=${!this.passwordInput || this.passwordInput!.value.length === 0}
          >
            ${msg('Next')}
          </button>
        </div>
      </div>
    `;
  }

  renderSetupPasswordConfirm() {
    return html`
      <div class="column center-content">
        <div class="row" style="align-items: center;">
          <h1>${msg('Confirm Password')}</h1>
        </div>
        <h3>${msg('Password:')}</h3>
        <input
          @input=${(_e: InputEvent) => this.checkPasswords()}
          id="confirm-password-input"
          type="password"
          @keypress=${(e: KeyboardEvent) => {
            if (e.key === 'Enter') {
              if (!this.setupDisabled()) {
                this.setupAndLaunch();
              }
            }
          }}
        />
        <div class="input-error ${this.passwordsDontMatch ? '' : 'color-transparent'}">
          ${msg("Passwords don't match!")}
        </div>
        <button
          @click=${() => this.setupAndLaunch()}
          tabindex="0"
          style="margin-top: 10px; margin-bottom: 30px;"
          .disabled=${this.setupDisabled()}
        >
          ${msg('Setup and Launch')}
        </button>
      </div>
    `;
  }

  renderEnterPassword() {
    return html`
      <div class="column center-content">
        <h3>${msg('Enter Password:')}</h3>
        <input
          autofocus
          @input=${(_e: InputEvent) => {
            this.password = this.passwordInput!.value;
          }}
          @keypress=${(e: KeyboardEvent) => {
            if (e.key === 'Enter') {
              if (this.password) this.launch({ type: 'user-provided', password: this.password });
            }
          }}
          id="password-input"
          type="password"
        />
        <button
          @click=${() => {
            if (this.password) {
              this.launch({ type: 'user-provided', password: this.password });
            }
          }}
          tabindex="0"
          style="margin-top: 30px; margin-bottom: 30px;"
          .disabled=${!this.password || this.password === ''}
        >
          ${msg('Launch')}
        </button>
      </div>
    `;
  }

  renderError() {
    return html`
      <div class="column items-center">
        <h1 style="color: var(--moss-color-danger);">${msg('Holochain failed to start up :(')}</h1>
        <div class="row items-center">
          <button style="margin-right: 5px;" @click=${() => window.electronAPI.openLogs()}>
            ${msg('Open Logs')}
          </button>
          <button style="margin-right: 5px;" @click=${() => window.electronAPI.exportLogs()}>
            ${msg('Export Logs')}
          </button>
          <button
            style="margin-right: 5px;"
            @click=${() => {
              this.chooseView();
            }}
          >
            ${msg('Retry')}
          </button>
        </div>
      </div>
    `;
  }

  renderContent() {
    switch (this.view) {
      case SplashScreenMode.Loading:
        return html`${msg('loading')}`;
      case SplashScreenMode.Setup:
        return this.renderSetup();
      case SplashScreenMode.SetupPassword:
        return this.renderSetupPassword();
      case SplashScreenMode.SetupPasswordConfirm:
        return this.renderSetupPasswordConfirm();
      case SplashScreenMode.EnterPassword:
        return this.renderEnterPassword();
      case SplashScreenMode.Launching:
        return this.renderLaunching();
      case SplashScreenMode.Error:
        return this.renderError();
      default:
        return html``;
    }
  }

  renderLaunching() {
    return html` <h2>${this.progressState}</h2> `;
  }

  renderExitButton() {
    return html`
      <div class="top-right row" style="align-items: center;">
        <sl-icon
          tabindex="0"
          @click=${() => (window as any).electronAPI.exit()}
          @keypress=${(e: KeyboardEvent) => {
            if (e.key === 'Enter') {
              (window as any).electronAPI.exit();
            }
          }}
          title=${msg('Quit')}
          class="exit-icon"
          .src=${wrapPathInSvg(mdiClose)}
        ></sl-icon>
      </div>
    `;
  }

  render() {
    return html`
      <moss-dialog id="settings-dialog" width="31rem" contentPadding="24px 32px">
        <span slot="header">${msg('Settings')}</span>
        <div slot="content" class="column">
          <div><b>${msg('Factory Reset')}</b></div>
          <div
            class="row items-center"
            style="background: color-mix(in srgb, var(--moss-color-danger) 30%, var(--moss-color-surface)); padding: 10px 5px; border-radius: 5px;"
          >
            <span style="margin-right: 20px;"
              >${msg('Fully reset Moss and')} <b>${msg('delete all associated data')}</b></span
            >
            <sl-button
              variant="danger"
              @click=${async () => await (window as any).electronAPI.factoryReset()}
              >${msg('Factory Reset')}</sl-button
            >
          </div>
        </div>
        <sl-button slot="footer" variant="primary" @click=${() => this.settingsDialog.hide()}
          >${msg('Close')}</sl-button
        >
      </moss-dialog>
      <div class="background">
        ${this.renderContent()}
        <span class="bottom-left"
          >v${this.version}${this.profile ? ` (profile: "${this.profile}")` : ''}</span
        >
        ${this.view === SplashScreenMode.Setup ||
        this.view === SplashScreenMode.Launching ||
        this.view === SplashScreenMode.EnterPassword ||
        this.view === SplashScreenMode.Error
          ? html`<img
              class="top-left"
              src="icon.png"
              style="height: 60px; margin-right: 15px;"
              alt="Moss icon"
              title="Moss"
            />`
          : html`<button class="top-left" @click=${() => this.handleGoBack()}>
              < ${msg('Back')}
            </button>`}

        <sl-icon-button
          .src=${wrapPathInSvg(mdiCog)}
          ?disabled=${this.view === SplashScreenMode.Launching}
          class="top-right"
          style="font-size: 20px;"
          @click=${() => this.settingsDialog.show()}
        ></sl-icon-button>
        <div class="bottom-right">
          <div class="row" style="align-items: center;">
            <span style="margin-left: 6px;">Lightningrod Labs</span>
            <img src="lightningrodlabs_logo.png" style="height: 30px; margin-left: 6px" />
          </div>
        </div>
        <div class="top-right errorbar row " style="${this.launchError ? '' : 'display: none;'}">
          ${this.launchError}
        </div>
      </div>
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
          color: white; /* color-check-ignore: the splash screen window is not in use */
        }
        h2 {
          color: #ffffff; /* color-check-ignore: the splash screen window is not in use */
        }

        .errorbar {
          background: #990606; /* color-check-ignore: the splash screen window is not in use */
          color: #e6e3fc; /* color-check-ignore: the splash screen window is not in use */
          border-radius: 10px;
          font-weight: bold;
          align-items: center;
          justify-content: flex-end;
          padding: 18px;
          box-shadow: 0px 0px 3px 1px black; /* color-check-ignore: the splash screen window is not in use */
          font-size: 17px;
        }

        .input-error {
          margin-top: 3px;
          color: red; /* color-check-ignore: the splash screen window is not in use */
        }

        .color-transparent {
          color: transparent;
        }

        h3 {
          margin-bottom: 8px;
        }

        button {
          all: unset;
          cursor: pointer;
          background: #9b7429; /* color-check-ignore: the splash screen window is not in use */
          color: #ffffff; /* color-check-ignore: the splash screen window is not in use */
          padding: 10px;
          border-radius: 10px;
          font-weight: bold;
        }

        button:disabled {
          opacity: 0.7;
        }

        button:hover:not(:disabled) {
          background: #b7962b; /* color-check-ignore: the splash screen window is not in use */
        }

        button:focus {
          outline: 2px solid orange; /* color-check-ignore: the splash screen window is not in use */
        }

        input {
          height: 30px;
          width: 200px;
          font-size: 20px;
          border-radius: 8px;
        }

        .exit-icon {
          font-size: 30px;
          color: white; /* color-check-ignore: the splash screen window is not in use */
          cursor: pointer;
        }

        .loader {
          color: #e6e3fc; /* color-check-ignore: the splash screen window is not in use */
          font-size: 35px;
        }

        .bottom-left {
          position: absolute;
          bottom: 3px;
          left: 5px;
          color: #ffffff; /* color-check-ignore: the splash screen window is not in use */
          font-size: 15px;
        }

        .bottom-right {
          position: absolute;
          bottom: 5px;
          right: 10px;
          color: #ffffff; /* color-check-ignore: the splash screen window is not in use */
          font-size: 15px;
        }

        .top-left {
          position: absolute;
          top: 5px;
          left: 10px;
          color: #ffffff; /* color-check-ignore: the splash screen window is not in use */
        }

        .top-right {
          position: absolute;
          top: 5px;
          right: 5px;
          color: #ffffff; /* color-check-ignore: the splash screen window is not in use */
        }

        .background {
          position: relative;
          display: flex;
          flex: 1;
          justify-content: center;
          align-items: center;
          height: 100vh;
        }

        .warning {
          padding: 20px;
          border-radius: 10px;
          background: #ffcc00; /* color-check-ignore: the splash screen window is not in use */
          color: darkred; /* color-check-ignore: the splash screen window is not in use */
          font-weight: bold;
        }
      `,
    ];
  }
}
