// The Transcription page of the Services dialog: on-device speech recognition.
//   - The switch, and an info icon that opens an about dialog: what runs
//     locally, and the current capabilities (model, languages, latency tier)
//     behind a technical-details turn-down.
//   - Setup: the available speech models with download, resume, cancel,
//     delete and select. Switching the active model stops open sessions, so
//     it asks for confirmation when any are open.
//   - Tool access: the tools the person allowed or denied, with revoke.

import { css, html, LitElement } from 'lit';
import { customElement, property, query, state } from 'lit/decorators.js';
import { localized, msg, str } from '@lit/localize';

import '@shoelace-style/shoelace/dist/components/details/details.js';
import './asr-model-list.js';
import '../../ui/moss-dialog.js';
import type { MossDialog } from '../../ui/moss-dialog.js';
import '@shoelace-style/shoelace/dist/components/button/button.js';

import type { LocalModelCapabilities, ServiceDescription } from '@theweave/api';
import type {
  AsrModelDownloadEnded,
  AsrModelDownloadProgress,
  AsrModelListEntry,
} from '@theweave/moss-types';

import { SERVICES_STATE_CHANGED } from '../../services/services-state.js';
import { mossServices } from '../../services/singletons.js';
import { mossStyles } from '../../shared-styles.js';
import { serviceStyles } from './service-styles.js';
import { registrySwitch, renderServicePage } from './service-page.js';
import './service-access.js';

@localized()
@customElement('moss-transcription-service')
export class MossTranscriptionService extends LitElement {
  /** The registry's description of the service, with its switch. */
  @property({ attribute: false }) description: ServiceDescription | undefined;
  @state() private capabilities: LocalModelCapabilities | null = null;
  @state() private capabilitiesError: string | null = null;
  @state() private models: AsrModelListEntry[] = [];
  @state() private progress: Map<string, AsrModelDownloadProgress> = new Map();
  @state() private modelErrors: Map<string, string> = new Map();
  @state() private pendingSwitch: {
    id: string;
    sessions: number;
    action: 'select' | 'delete';
  } | null = null;

  @query('#switch-dialog')
  private _switchDialog!: MossDialog;

  private onDownloadProgress = (_e: Electron.IpcRendererEvent, p: AsrModelDownloadProgress) => {
    const next = new Map(this.progress);
    next.set(p.id, p);
    this.progress = next;
  };

  private onDownloadEnded = (_e: Electron.IpcRendererEvent, ended: AsrModelDownloadEnded) => {
    this.clearProgress(ended.id);
    this.setModelError(ended.id, ended.outcome === 'error' ? (ended.error ?? null) : null);
    void Promise.all([this.refreshModels(), this.refreshCapabilities()]);
  };

  private unsubscribeProgress: (() => void) | null = null;
  private unsubscribeEnded: (() => void) | null = null;

  private onStateChanged = () => void this.refreshCapabilities();

  connectedCallback(): void {
    super.connectedCallback();
    void this.refresh();
    window.addEventListener(SERVICES_STATE_CHANGED, this.onStateChanged);
    this.unsubscribeProgress = window.electronAPI.onAsrModelDownloadProgress(
      this.onDownloadProgress,
    );
    this.unsubscribeEnded = window.electronAPI.onAsrModelDownloadEnded(this.onDownloadEnded);
  }

  disconnectedCallback(): void {
    super.disconnectedCallback();
    window.removeEventListener(SERVICES_STATE_CHANGED, this.onStateChanged);
    this.unsubscribeProgress?.();
    this.unsubscribeProgress = null;
    this.unsubscribeEnded?.();
    this.unsubscribeEnded = null;
  }

  private async refresh(): Promise<void> {
    await Promise.all([this.refreshCapabilities(), this.refreshModels()]);
  }

  private async refreshModels(): Promise<void> {
    try {
      this.models = await window.electronAPI.asrModelsList();
    } catch (e) {
      this.capabilitiesError = (e as Error).message;
    }
  }

  private setModelError(id: string, message: string | null): void {
    const next = new Map(this.modelErrors);
    if (message === null) next.delete(id);
    else next.set(id, message);
    this.modelErrors = next;
  }

  private clearProgress(id: string): void {
    const next = new Map(this.progress);
    next.delete(id);
    this.progress = next;
  }

  private async downloadModel(id: string): Promise<void> {
    this.setModelError(id, null);
    try {
      await window.electronAPI.asrModelDownload({ id });
    } catch (e) {
      this.setModelError(id, (e as Error).message);
    } finally {
      this.clearProgress(id);
      await Promise.all([this.refreshModels(), this.refreshCapabilities()]);
    }
  }

  private async cancelDownload(id: string): Promise<void> {
    await window.electronAPI.asrModelCancelDownload({ id });
  }

  /** Deleting the active model stops every open tool session, so ask first when there are any. */
  private async requestDelete(id: string): Promise<void> {
    const active = this.models.find((m) => m.id === id)?.active ?? false;
    if (active && (await this.confirmIfSessionsOpen(id, 'delete'))) return;
    await this.deleteModel(id);
  }

  private async deleteModel(id: string): Promise<void> {
    this.setModelError(id, null);
    try {
      await window.electronAPI.asrModelDelete({ id });
    } catch (e) {
      this.setModelError(id, (e as Error).message);
    }
    await Promise.all([this.refreshModels(), this.refreshCapabilities()]);
  }

  /** Switching stops every open tool session, so ask first when there are any. */
  private async requestSelect(id: string): Promise<void> {
    if (await this.confirmIfSessionsOpen(id, 'select')) return;
    await this.selectModel(id);
  }

  /** Opens the confirm dialog and returns true when sessions are open. */
  private async confirmIfSessionsOpen(id: string, action: 'select' | 'delete'): Promise<boolean> {
    const sessions = await window.electronAPI.asrOpenSessionCount();
    if (sessions === 0) return false;
    this.pendingSwitch = { id, sessions, action };
    await this.updateComplete;
    this._switchDialog.show();
    return true;
  }

  private async confirmSwitch(): Promise<void> {
    const pending = this.pendingSwitch;
    this.pendingSwitch = null;
    this._switchDialog.hide();
    if (!pending) return;
    if (pending.action === 'delete') await this.deleteModel(pending.id);
    else await this.selectModel(pending.id);
  }

  private async selectModel(id: string): Promise<void> {
    this.setModelError(id, null);
    try {
      await window.electronAPI.asrModelSelect({ id });
    } catch (e) {
      this.setModelError(id, (e as Error).message);
    }
    await Promise.all([this.refreshModels(), this.refreshCapabilities()]);
  }

  private async refreshCapabilities(): Promise<void> {
    this.capabilitiesError = null;
    try {
      this.capabilities = (await mossServices().call(
        'asr',
        'capabilities',
      )) as LocalModelCapabilities;
    } catch (e) {
      this.capabilitiesError = (e as Error).message;
      this.capabilities = null;
    }
  }

  @query('#about-dialog')
  private _aboutDialog!: MossDialog;

  private renderTechnicalDetails() {
    if (this.capabilitiesError) {
      return html`<div class="service-error">${this.capabilitiesError}</div>`;
    }
    const caps = this.capabilities?.asr;
    if (!caps) return html`<div>${msg('No capabilities reported.')}</div>`;
    const langs =
      caps.languages.length === 0
        ? msg('(none)')
        : caps.languages.slice(0, 20).join(', ') +
          (caps.languages.length > 20 ? ` …+${caps.languages.length - 20} more` : '');
    return html`
      <div class="service-details">
        <div><b>${msg('Runtime:')}</b> whisper.cpp (whisper-server)</div>
        <div><b>${msg('Available:')}</b> ${caps.available ? msg('yes') : msg('no')}</div>
        <div><b>${msg('Model:')}</b> ${caps.model || msg('(none)')}</div>
        <div><b>${msg('Streaming partials:')}</b> ${caps.streaming ? msg('yes') : msg('no')}</div>
        <div><b>${msg('Latency tier:')}</b> ${caps.latencyTier}</div>
        <div><b>${msg('Languages:')}</b> ${caps.languages.length} — ${langs}</div>
      </div>
    `;
  }

  private renderSetup() {
    return html`
      <p class="service-note" style="margin: 0 0 8px 0;">
        ${msg(
          'Choose which speech model Moss runs. Larger models are more accurate but slower and use more memory.',
        )}
      </p>
      <asr-model-list
        .models=${this.models}
        .progress=${this.progress}
        .errors=${this.modelErrors}
        @model-download=${(e: CustomEvent<{ id: string }>) => void this.downloadModel(e.detail.id)}
        @model-cancel=${(e: CustomEvent<{ id: string }>) => void this.cancelDownload(e.detail.id)}
        @model-delete=${(e: CustomEvent<{ id: string }>) => void this.requestDelete(e.detail.id)}
        @model-select=${(e: CustomEvent<{ id: string }>) => void this.requestSelect(e.detail.id)}
      ></asr-model-list>
      <sl-details class="model-help" summary=${msg('Which model should I use?')}>
        <div class="column" style="gap: 10px;">
          <p>
            ${msg(
              'An English-only model (.en) and the multilingual model of the same name are the same size because they are the same design, trained on different speech. For English, tiny.en and base.en are noticeably more accurate than tiny and base. From small upward the difference is slight.',
            )}
          </p>
          <p>
            ${msg(
              'Choose a multilingual model if anyone will speak a language other than English. An English-only model turns other languages into nonsense.',
            )}
          </p>
          <p>
            ${msg(
              'A bigger model is more accurate, but each step up is several times slower and needs more memory: roughly 0.4 GB for base, 0.9 GB for small, 2 GB for medium and 4 GB for large. On most laptops medium and large cannot keep up with live speech, so captions arrive late. Pick the largest model that still keeps up.',
            )}
          </p>
          <p>
            ${msg(
              'large-v3-turbo is nearly as accurate as large-v3 and several times faster. Try it before large-v3.',
            )}
          </p>
        </div>
      </sl-details>
    `;
  }

  render() {
    return html`
      ${renderServicePage({
        title: msg('Transcription'),
        about: { label: msg('About transcription'), open: () => this._aboutDialog.show() },
        switch: registrySwitch(this.description),
        note: msg(
          'Moss runs speech-to-text on this computer. Your audio does not leave this device. Tools ask for access the first time they need it.',
        ),
        setup: this.renderSetup(),
        access: html`<moss-service-access serviceId="asr"></moss-service-access>`,
      })}
      ${this.renderAboutDialog()} ${this.renderSwitchDialog()}
    `;
  }

  private renderSwitchDialog() {
    const n = this.pendingSwitch?.sessions ?? 0;
    return html`
      <moss-dialog id="switch-dialog" width="520px" headerAlign="left">
        <span slot="header">${msg('Switch speech model?')}</span>
        <div slot="content" class="column" style="gap: 16px;">
          <p>
            ${n === 1
              ? msg(
                  '1 transcription session is active. Switching the model stops it now. Tools will need to start transcription again, for example by rejoining a room.',
                )
              : msg(
                  str`${n} transcription sessions are active. Switching the model stops them now. Tools will need to start transcription again, for example by rejoining a room.`,
                )}
          </p>
          <div class="row" style="justify-content: flex-end; gap: 8px;">
            <sl-button
              @click=${() => {
                this.pendingSwitch = null;
                this._switchDialog.hide();
              }}
              >${msg('Cancel')}</sl-button
            >
            <sl-button variant="primary" @click=${() => void this.confirmSwitch()}
              >${msg('Switch')}</sl-button
            >
          </div>
        </div>
      </moss-dialog>
    `;
  }

  private renderAboutDialog() {
    return html`
      <moss-dialog id="about-dialog" width="780px" headerAlign="left">
        <span slot="header">${msg('About transcription')}</span>
        <div slot="content" class="column info-about" style="gap: 16px;">
          <p>
            ${msg(
              'All transcription happens on this computer. Your audio is turned into text by a speech model that runs locally, and nothing is sent to a server for processing.',
            )}
          </p>
          <p>
            ${msg(
              html`Moss uses
                <a
                  href="https://en.wikipedia.org/wiki/Whisper_(speech_recognition_system)"
                  target="_blank"
                  rel="noopener noreferrer"
                  >Whisper</a
                >, an open speech recognition model, running through whisper.cpp.`,
            )}
          </p>
          <p>
            ${msg(
              'A tool only gets access after you allow it, the first time it asks. You can withdraw that under Tool access, and turning Transcription off stops every tool at once.',
            )}
          </p>
          <sl-details summary=${msg('Technical details')}>
            ${this.renderTechnicalDetails()}
          </sl-details>
        </div>
      </moss-dialog>
    `;
  }

  static styles = [
    mossStyles,
    serviceStyles,
    css`
      :host {
        display: flex;
      }
      .model-help {
        margin-top: 8px;
      }
      .model-help p {
        margin: 0;
        font-size: 13px;
        line-height: 1.5;
      }
    `,
  ];
}
