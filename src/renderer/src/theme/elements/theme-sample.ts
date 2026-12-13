import { css, html } from 'lit';
import { styleMap } from 'lit/directives/style-map.js';
import type { ColorScheme } from '@theweave/api';

import { resolveLibraryTheme, themeSchemes, type LibraryTheme } from '../theme-library.js';

function renderSample(theme: LibraryTheme, scheme: ColorScheme) {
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

/** A small picture of a theme: one half for each color scheme it has. */
export function renderThemeSamples(theme: LibraryTheme) {
  return html`<div class="samples" aria-hidden="true">
    ${themeSchemes(theme.definition).map((scheme) => renderSample(theme, scheme))}
  </div>`;
}

export const themeSampleStyles = css`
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
`;
