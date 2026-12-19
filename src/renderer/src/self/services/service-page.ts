import { html, nothing, type TemplateResult } from 'lit';
import { msg } from '@lit/localize';
import { notifyError } from '@holochain-open-dev/elements';
import type { ServiceDescription } from '@theweave/api';
import '@shoelace-style/shoelace/dist/components/switch/switch.js';

import { servicesState } from '../../services/services-state.js';

export type ServiceSwitch = {
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
};

/**
 * What a service page shows, in the order every page shows it. The note says
 * what the service does and where its data goes; it is what the person
 * consents to when they turn the switch on.
 */
export type ServicePage = {
  title: string;
  about?: { label: string; open: () => void };
  switch: ServiceSwitch;
  note: string;
  /** Short notices that belong under the note, such as a pending relaunch. */
  notices?: TemplateResult;
  setup?: TemplateResult;
  access: TemplateResult;
  activity?: TemplateResult;
};

function part(heading: string, body: TemplateResult | undefined) {
  if (!body) return nothing;
  return html`<section>
    <h4 class="service-part">${heading}</h4>
    ${body}
  </section>`;
}

/** One service in the Services dialog: heading with switch, note, then Setup, Tool access and Activity. */
export function renderServicePage(p: ServicePage) {
  return html`
    <div class="column service-pane">
      <section>
        <div class="row service-heading">
          <h3>${p.title}</h3>
          ${p.about
            ? html`<span
                class="info-icon"
                tabindex="0"
                role="button"
                aria-label=${p.about.label}
                @click=${p.about.open}
                @keypress=${(e: KeyboardEvent) => {
                  if (e.key === 'Enter') p.about!.open();
                }}
                >ⓘ</span
              >`
            : nothing}
          <sl-switch
            ?checked=${p.switch.checked}
            ?disabled=${p.switch.disabled ?? false}
            @sl-change=${(e: Event) => p.switch.onChange((e.target as HTMLInputElement).checked)}
          >
            ${p.switch.checked ? msg('Enabled') : msg('Disabled')}
          </sl-switch>
        </div>
        <p class="service-note">${p.note}</p>
        ${p.notices ?? nothing}
      </section>
      ${part(msg('Setup'), p.setup)} ${part(msg('Tool access'), p.access)}
      ${part(msg('Activity'), p.activity)}
    </div>
  `;
}

/** The switch of a service in the registry; main may refuse the change, and the error says so. */
export function registrySwitch(description: ServiceDescription | undefined): ServiceSwitch {
  return {
    checked: description?.enabled ?? false,
    disabled: !description,
    onChange: (checked) => {
      if (!description) return;
      servicesState()
        .setEnabled(description.id, checked)
        .catch(() => notifyError(msg('Failed to change the setting.')));
    },
  };
}
