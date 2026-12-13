import { css, html, nothing } from 'lit';
import { msg, str } from '@lit/localize';

import type { ThemeUse } from '../theme-catalog.js';
import { themeSchemes, type LibraryTheme } from '../theme-library.js';
import { renderContrastWarning, renderThemeSamples } from './theme-sample.js';

export function schemesLabel(theme: LibraryTheme): string {
  const schemes = themeSchemes(theme.definition);
  if (schemes.length === 2) return msg('Light and dark');
  return schemes[0] === 'light' ? msg('Light only') : msg('Dark only');
}

/**
/** The user of this device, as the member who shared a theme. */
export const SHARED_BY_ME = Symbol('shared by me');

/**
 * A line for each group that uses a theme. `sharer` gives the name to show
 * for the member who shared it, if Moss knows one.
 */
export function renderThemeUses(
  uses: ThemeUse[],
  sharer: (use: ThemeUse) => string | typeof SHARED_BY_ME | undefined,
) {
  return uses.map((use) => {
    const name = use.type === 'shared' ? sharer(use) : undefined;
    const text =
      use.type === 'group-theme'
        ? msg(str`Group theme of ${use.groupName}`)
        : name === SHARED_BY_ME
          ? msg(str`Shared by you in ${use.groupName}`)
          : name
            ? msg(str`Shared by ${name} in ${use.groupName}`)
            : msg(str`Shared in ${use.groupName}`);
    return html`<div class="use">${text}</div>`;
  });
}

/**
 * A theme in the Library: its picture, name and description, where it comes
 * from, and the buttons for what the user can do with it. The styles are
 * `themeCardStyles`, with `themeSampleStyles`.
 */
export function renderThemeCard(
  theme: LibraryTheme,
  source: unknown,
  buttons: unknown,
  uses: unknown = nothing,
  badge: unknown = nothing,
) {
  return html`<div class="theme column">
    ${renderThemeSamples(theme)}
    ${badge === nothing ? nothing : html`<div class="badge">${badge}</div>`}
    <div class="name">${theme.definition.name} ${renderContrastWarning(theme)}</div>
    <div class="description">${theme.definition.description ?? ''}</div>
    <div class="details">
      ${schemesLabel(theme)}${source === nothing ? nothing : html` · ${source}`} ${uses}
    </div>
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
    position: relative;
    width: 240px;
    padding: 12px;
    border-radius: 12px;
    background: var(--moss-color-surface);
    border: 1px solid var(--moss-color-border);
  }
  .samples {
    height: 90px;
  }
  .badge {
    position: absolute;
    top: 18px;
    right: 18px;
    padding: 2px 8px;
    border-radius: 10px;
    font-size: 12px;
    font-weight: 600;
    background: var(--moss-color-accent);
    color: var(--moss-color-text-on-accent);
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
    gap: 8px;
    /* The cards of a row have one height, and the buttons sit at its bottom. */
    margin-top: auto;
  }
  .buttons button {
    flex: 1;
  }
  .buttons moss-theme-menu {
    margin-left: auto;
  }
  .use {
    margin-top: 2px;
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
