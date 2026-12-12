import { css, html, LitElement } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { styleMap } from 'lit/directives/style-map.js';
import { localized, msg } from '@lit/localize';
import type { ColorScheme } from '@theweave/api';

import { mossStyles } from '../../shared-styles.js';
import {
  resolveLibraryTheme,
  themeKey,
  themeSchemes,
  type LibraryTheme,
} from '../theme-library.js';

export type ThemeSelectedEvent = CustomEvent<{ theme: LibraryTheme | undefined }>;

/**
 * A row of theme cards, one of them selected. Each card shows a sample of the
 * theme in every color scheme it has.
 *
 * @fires theme-selected - the theme the user picked, or `undefined` for the "none" card
 */
@localized()
@customElement('moss-theme-picker')
export class MossThemePicker extends LitElement {
  @property({ attribute: false })
  themes: LibraryTheme[] = [];

  /** The key of the selected theme. `undefined` selects the "none" card. */
  @property({ attribute: false })
  selected: string | undefined;

  /** With a label, the picker offers a first card that stands for no theme. */
  @property({ attribute: 'none-label' })
  noneLabel: string | undefined;

  @property({ type: Boolean })
  disabled = false;

  private select(theme: LibraryTheme | undefined) {
    this.dispatchEvent(
      new CustomEvent('theme-selected', { detail: { theme }, bubbles: true, composed: true }),
    );
  }

  private renderSample(theme: LibraryTheme, scheme: ColorScheme) {
    const colors = resolveLibraryTheme(theme, scheme)?.colors ?? {};
    return html`<div
      class="sample"
      style=${styleMap({
        '--sample-bg': colors['app-bg'],
        '--sample-surface': colors.surface,
        '--sample-text': colors.text,
        '--sample-border': colors.border,
        '--sample-accent': colors.accent,
        '--sample-button': colors['button-bg'],
      })}
    >
      <div class="sample-surface">
        <span>Aa</span>
        <span class="sample-accent"></span>
        <span class="sample-button"></span>
      </div>
    </div>`;
  }

  private renderCard(theme: LibraryTheme) {
    const schemes = themeSchemes(theme.definition);
    const selected = this.selected === themeKey(theme);
    const only =
      schemes.length === 2
        ? undefined
        : schemes[0] === 'light'
          ? msg('Light only')
          : msg('Dark only');
    return html`<button
      type="button"
      class="card ${selected ? 'selected' : ''}"
      aria-pressed=${selected ? 'true' : 'false'}
      title=${theme.definition.description ?? ''}
      ?disabled=${this.disabled}
      @click=${() => this.select(theme)}
    >
      <div class="samples" aria-hidden="true">
        ${schemes.map((scheme) => this.renderSample(theme, scheme))}
      </div>
      <div class="name">${theme.definition.name}</div>
      <div class="note">${only}</div>
    </button>`;
  }

  render() {
    const noneSelected = this.selected === undefined;
    return html`<div class="cards">
      ${this.noneLabel
        ? html`<button
            type="button"
            class="card ${noneSelected ? 'selected' : ''}"
            aria-pressed=${noneSelected ? 'true' : 'false'}
            ?disabled=${this.disabled}
            @click=${() => this.select(undefined)}
          >
            <div class="samples" aria-hidden="true"><div class="sample none"></div></div>
            <div class="name">${this.noneLabel}</div>
            <div class="note"></div>
          </button>`
        : html``}
      ${this.themes.map((theme) => this.renderCard(theme))}
    </div>`;
  }

  static styles = [
    mossStyles,
    css`
      .cards {
        display: flex;
        flex-wrap: wrap;
        gap: 12px;
      }
      .card {
        all: unset;
        cursor: pointer;
        width: 132px;
        padding: 6px;
        border-radius: 12px;
        border: 2px solid var(--moss-color-border);
        background: var(--moss-color-surface);
        color: var(--moss-color-text);
      }
      .card:hover:not([disabled]),
      .card:focus-visible {
        border-color: var(--moss-color-border-strong);
      }
      .card.selected,
      .card.selected:hover:not([disabled]) {
        border-color: var(--moss-color-accent);
      }
      .card[disabled] {
        cursor: not-allowed;
        opacity: 0.7;
      }
      .samples {
        display: flex;
        height: 56px;
        border-radius: 8px;
        overflow: hidden;
        border: 1px solid var(--moss-color-border);
      }
      .sample {
        flex: 1;
        display: flex;
        align-items: center;
        justify-content: center;
        background: var(--sample-bg);
      }
      .sample.none {
        background: repeating-linear-gradient(
          135deg,
          var(--moss-color-surface-sunken) 0 8px,
          var(--moss-color-surface-muted) 8px 16px
        );
      }
      .sample-surface {
        display: flex;
        align-items: center;
        gap: 4px;
        padding: 4px 6px;
        border-radius: 6px;
        font-size: 13px;
        font-weight: 600;
        background: var(--sample-surface);
        color: var(--sample-text);
        border: 1px solid var(--sample-border);
      }
      .sample-accent,
      .sample-button {
        width: 9px;
        height: 9px;
        border-radius: 50%;
        background: var(--sample-accent);
      }
      .sample-button {
        background: var(--sample-button);
      }
      .name {
        margin-top: 6px;
        font-size: 14px;
        font-weight: 600;
        text-align: center;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .note {
        min-height: 16px;
        font-size: 12px;
        text-align: center;
        color: var(--moss-color-text-muted);
      }
    `,
  ];
}
