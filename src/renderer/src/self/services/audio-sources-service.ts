import { css, html, LitElement } from 'lit';
import { customElement, property, query, state } from 'lit/decorators.js';
import type { ServiceDescription } from '@theweave/api';
import { localized, msg } from '@lit/localize';
import { StoreSubscriber } from '@holochain-open-dev/stores';
import type { AudioCapabilities } from '@theweave/moss-types';
import '@shoelace-style/shoelace/dist/components/button/button.js';
import '@shoelace-style/shoelace/dist/components/details/details.js';
import '../../ui/moss-dialog.js';
import type { MossDialog } from '../../ui/moss-dialog.js';

import { mossStyles } from '../../shared-styles.js';
import { serviceStyles } from './service-styles.js';
import { getAudioCapabilities, stopAudioSources } from '../../electron-api.js';
import { audioSourceGrants } from '../../audio-sources/grants-store.js';
import { formatGrantSummary } from '../../audio-sources/grant-summary.js';
import { audioAvailabilityState } from './audio-availability-state.js';
import { registrySwitch, renderServicePage } from './service-page.js';
import { activeCaptures } from './access-rows.js';

/**
 * The Audio Sources page of the Services dialog. The person picks a source
 * each time a tool asks, so no decision is stored and the page's Activity,
 * the captures running now, is where each permission lives.
 */
@localized()
@customElement('moss-audio-sources-service')
export class MossAudioSourcesService extends LitElement {
  /** The registry's description of the service, with its switch. */
  @property({ attribute: false }) description: ServiceDescription | undefined;

  _grants = new StoreSubscriber(
    this,
    () => audioSourceGrants,
    () => [],
  );

  @state() _capabilities: AudioCapabilities | undefined;
  @state() _checking = false;

  @query('#about-dialog')
  private _aboutDialog!: MossDialog;

  // Probing loads the native audio addon, so it runs only when the user asks.
  private async checkAvailability() {
    this._checking = true;
    try {
      this._capabilities = await getAudioCapabilities();
    } finally {
      this._checking = false;
    }
  }

  private yesNo(v: boolean) {
    return v ? msg('yes') : msg('no');
  }

  private renderTechnicalDetails() {
    const a = audioAvailabilityState({
      checking: this._checking,
      capabilities: this._capabilities,
    });
    return html`
      <div class="column service-details" style="gap: 8px;">
        <div class="row" style="align-items: center; gap: 12px;">
          <sl-button
            size="small"
            variant="default"
            ?loading=${a.kind === 'checking'}
            @click=${() => void this.checkAvailability()}
            >${msg('Check availability')}</sl-button
          >
          <span
            >${msg('Moss asks the system about audio capture only when you run this check.')}</span
          >
        </div>
        ${this.renderAvailability(a)}
      </div>
    `;
  }

  private renderAvailability(a: ReturnType<typeof audioAvailabilityState>) {
    switch (a.kind) {
      case 'unchecked':
      case 'checking':
        return html``;
      case 'unavailable':
        return html`<div>
          ${msg('Audio capture is not available on this system.')}${a.reason
            ? html` (${a.reason})`
            : ''}
        </div>`;
      case 'available':
        return html`
          <div><b>${msg('Backend:')}</b> ${a.backend}</div>
          <div>
            <b>${msg('Per-app capture:')}</b> ${this.yesNo(a.perApp)}${a.perAppReason
              ? html` (${a.perAppReason})`
              : ''}
          </div>
          <div><b>${msg('Excludes Moss playback:')}</b> ${this.yesNo(a.canExcludeSelf)}</div>
        `;
    }
  }

  private renderCaptures() {
    const grants = activeCaptures(this._grants.value);
    if (grants.length === 0) {
      return html`<p class="service-empty">${msg('No tool is capturing audio right now.')}</p>`;
    }
    const now = Date.now();
    return html`
      <div class="column service-rows">
        ${grants.map((g) => {
          const s = formatGrantSummary(g, now);
          const dropped = g.counters.chunksDropped + g.counters.backlogDropped;
          return html`
            <div class="row service-row">
              <div class="column" style="flex: 1; min-width: 0;">
                <span class="service-row-name">${s.title}</span>
                <span class="service-row-meta">
                  ${msg('Capturing')} ${s.elapsed} · ${msg('started')}
                  ${new Date(g.startedAt).toLocaleTimeString()} · ${msg('dropped')} ${dropped} ·
                  ${msg('stalls')} ${g.counters.stalls}
                </span>
              </div>
              <sl-button
                size="small"
                variant="default"
                @click=${() => stopAudioSources(g.grantId, 'user-stopped')}
                >${msg('Stop')}</sl-button
              >
            </div>
          `;
        })}
      </div>
    `;
  }

  render() {
    return html`
      ${renderServicePage({
        title: msg('Audio Sources'),
        about: { label: msg('About audio capture'), open: () => this._aboutDialog.show() },
        switch: registrySwitch(this.description),
        note: msg(
          'Tools can ask to capture audio playing on this computer. You choose the source each time a tool asks. Moss does not send the audio anywhere itself.',
        ),
        access: html`<p class="service-empty">
          ${msg(
            'Tools get no lasting access. Each time a tool asks, you pick the source it may capture.',
          )}
        </p>`,
        activity: this.renderCaptures(),
      })}
      ${this.renderAboutDialog()}
    `;
  }

  private renderAboutDialog() {
    return html`
      <moss-dialog id="about-dialog" width="780px" headerAlign="left">
        <span slot="header">${msg('About audio capture')}</span>
        <div slot="content" class="column info-about" style="gap: 16px;">
          <p>
            ${msg(
              'Moss can pass audio that is playing on this computer to a tool — the sound of a meeting app, for example, or everything coming out of your speakers.',
            )}
          </p>
          <p>
            ${msg(
              'Every request opens a picker where you choose exactly which source that tool may capture. Moss does not send the audio anywhere itself; what a tool does with the audio it receives is up to that tool.',
            )}
          </p>
          <p>
            ${msg(
              'Turning Audio Sources off stops tools from asking at all. A capture that is already running can be stopped under Activity.',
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
    `,
  ];
}
