import { css, html } from 'lit';
import { msg } from '@lit/localize';

import { themeSchemes, type LibraryTheme } from '../theme-library.js';
import { renderContrastWarning, renderThemeSamples } from './theme-sample.js';

export function schemesLabel(theme: LibraryTheme): string {
  const schemes = themeSchemes(theme.definition);
  if (schemes.length === 2) return msg('Light and dark');
  return schemes[0] === 'light' ? msg('Light only') : msg('Dark only');
}

/**
 * A theme in the Library: its picture, name and description, where it comes
 * from, and the buttons for what the user can do with it. The styles are
 * `themeCardStyles`, with `themeSampleStyles`.
 */
export function renderThemeCard(theme: LibraryTheme, source: unknown, buttons: unknown) {
  return html`<div class="theme column">
    ${renderThemeSamples(theme)}
    <div class="name">${theme.definition.name} ${renderContrastWarning(theme)}</div>
    <div class="description">${theme.definition.description ?? ''}</div>
    <div class="details">${schemesLabel(theme)} · ${source}</div>
    <div class="buttons">${buttons}</div>
  </div>`;
}

export const themeCardStyles = css`
  .title {
    margin-top: 16px;
    font-size: 18px;
    font-weight: 600;
  }
  .hint {
    margin: 8px 0 16px 0;
    color: var(--moss-color-text-muted);
  }
  .themes {
    display: flex;
    flex-wrap: wrap;
    gap: 16px;
  }
  .theme {
    width: 240px;
    padding: 12px;
    border-radius: 12px;
    background: var(--moss-color-surface);
    border: 1px solid var(--moss-color-border);
  }
  .samples {
    height: 90px;
  }
  .name {
    margin-top: 10px;
    font-size: 16px;
    font-weight: 600;
  }
  .description {
    margin-top: 4px;
    min-height: 38px;
    font-size: 14px;
  }
  .buttons {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
  .buttons button,
  .buttons moss-theme-export {
    flex: 1;
  }
  .theme button {
    font-size: 14px;
    padding: 8px 12px;
    text-align: center;
  }
  .details a {
    color: inherit;
  }
  .details {
    margin: 8px 0 12px 0;
    font-size: 12px;
    color: var(--moss-color-text-muted);
  }
`;
