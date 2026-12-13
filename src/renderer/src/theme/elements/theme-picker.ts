import { css, html, LitElement } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { localized, msg } from '@lit/localize';

import { mossStyles } from '../../shared-styles.js';
import { themeKey, themeSchemes, type LibraryTheme } from '../theme-library.js';
import { renderContrastWarning, renderThemeSamples, themeSampleStyles } from './theme-sample.js';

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

  /** The key of a theme that carries a badge, and the text of the badge. */
  @property({ attribute: false })
  marked: string | undefined;

  @property({ attribute: 'mark-label' })
  markLabel: string | undefined;

  @property({ type: Boolean })
  disabled = false;

  private select(theme: LibraryTheme | undefined) {
    this.dispatchEvent(
      new CustomEvent('theme-selected', { detail: { theme }, bubbles: true, composed: true }),
    );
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
      ${renderThemeSamples(theme)}
      ${this.markLabel && this.marked === themeKey(theme)
        ? html`<div class="mark">${this.markLabel}</div>`
        : html``}
      <div class="name">${theme.definition.name} ${renderContrastWarning(theme)}</div>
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
    themeSampleStyles,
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
      .card {
        position: relative;
      }
      .mark {
        position: absolute;
        top: 10px;
        right: 10px;
        padding: 1px 6px;
        border-radius: 10px;
        font-size: 11px;
        font-weight: 600;
        background: var(--moss-color-accent);
        color: var(--moss-color-text-on-accent);
      }
      .card[disabled] {
        cursor: not-allowed;
        opacity: 0.7;
      }
      .sample.none {
        background: repeating-linear-gradient(
          135deg,
          var(--moss-color-surface-sunken) 0 8px,
          var(--moss-color-surface-muted) 8px 16px
        );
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
