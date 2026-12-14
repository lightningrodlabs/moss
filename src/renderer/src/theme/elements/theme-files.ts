import { css, html, LitElement } from 'lit';
import { customElement, property, query } from 'lit/decorators.js';
import { localized, msg, str } from '@lit/localize';
import { notifyError } from '@holochain-open-dev/elements';
import { THEME_COLOR_ROLES, type ColorScheme } from '@theweave/api';
import '@shoelace-style/shoelace/dist/components/dropdown/dropdown.js';
import '@shoelace-style/shoelace/dist/components/menu/menu.js';
import '@shoelace-style/shoelace/dist/components/menu-item/menu-item.js';

import { mossStyles } from '../../shared-styles.js';
import {
  exportMossTheme,
  exportTokens,
  MAX_IMPORT_BYTES,
  type ImportError,
  type ImportResult,
  type ThemeFile,
} from '../theme-file.js';
import { themeSchemes, type LibraryTheme } from '../theme-library.js';

/** Hands a file to the browser, which asks the user where to save it. */
export function downloadThemeFile(file: ThemeFile) {
  const url = URL.createObjectURL(new Blob([file.text], { type: file.mediaType }));
  const link = document.createElement('a');
  link.href = url;
  link.download = file.name;
  link.click();
  // The download starts from the URL after the click returns.
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export function importErrorMessage(error: ImportError): string {
  switch (error) {
    case 'too-large':
      return msg('The file is too large. The limit is 1 MB.');
    case 'not-json':
      return msg('The file is not a JSON file.');
    case 'not-a-theme':
      return msg('Moss cannot use this theme file.');
    case 'no-roles':
      return msg('The file has no color for a role of a theme.');
    case 'no-scheme':
      return msg('The file does not say if its colors are light or dark.');
  }
}

/** How many roles of the vocabulary an import found, as a sentence for the user. */
export function rolesFoundMessage(result: Extract<ImportResult, { ok: true }>): string {
  const roles: readonly string[] = THEME_COLOR_ROLES;
  const found = result.found.filter((role) => roles.includes(role)).length;
  return msg(str`${found} of ${roles.length} roles found.`);
}

const buttonStyles = css`
  :host {
    display: flex;
  }
  button.moss-button-secondary {
    flex: 1;
    font-size: 14px;
    padding: 8px 12px;
    text-align: center;
  }
`;

/** A file that the user picked, as the import functions take it. */
export type PickedThemeFile = { name: string; text: string };

/**
 * A button that lets the user pick a JSON file. Fires `theme-file-picked`
 * with the name and the text of the file.
 */
@localized()
@customElement('moss-theme-import')
export class MossThemeImport extends LitElement {
  @property()
  label = '';

  @query('input')
  private _input!: HTMLInputElement;

  private async read() {
    const file = this._input.files?.[0];
    // The same file can be picked again after a failed import.
    this._input.value = '';
    if (!file) return;
    if (file.size > MAX_IMPORT_BYTES) {
      notifyError(importErrorMessage('too-large'));
      return;
    }
    const detail: PickedThemeFile = { name: file.name, text: await file.text() };
    this.dispatchEvent(
      new CustomEvent<PickedThemeFile>('theme-file-picked', {
        detail,
        bubbles: true,
        composed: true,
      }),
    );
  }

  render() {
    return html`<input
        type="file"
        accept=".json,application/json,application/design-tokens+json"
        hidden
        @change=${() => this.read()}
      />
      <button type="button" class="moss-button-secondary" @click=${() => this._input.click()}>
        ${this.label}
      </button>`;
  }

  static styles = [mossStyles, buttonStyles];
}

/** A button with a menu of the files that Moss can write for a theme. */
@localized()
@customElement('moss-theme-export')
export class MossThemeExport extends LitElement {
  @property({ attribute: false })
  theme: LibraryTheme | undefined;

  private export(kind: string) {
    if (!this.theme) return;
    const scheme = themeSchemes(this.theme.definition).find((s: ColorScheme) => s === kind);
    downloadThemeFile(scheme ? exportTokens(this.theme, scheme) : exportMossTheme(this.theme));
  }

  render() {
    if (!this.theme) return html``;
    return html`<sl-dropdown hoist>
      <button
        slot="trigger"
        type="button"
        class="moss-button-secondary"
        aria-label=${msg(str`Export ${this.theme.definition.name}`)}
      >
        ${msg('Export')}
      </button>
      <sl-menu @sl-select=${(e: CustomEvent) => this.export(e.detail.item.value as string)}>
        <sl-menu-item value="theme">${msg('Moss theme file')}</sl-menu-item>
        ${themeSchemes(this.theme.definition).map(
          (scheme) =>
            html`<sl-menu-item value=${scheme}>
              ${scheme === 'dark' ? msg('Design tokens, dark') : msg('Design tokens, light')}
            </sl-menu-item>`,
        )}
      </sl-menu>
    </sl-dropdown>`;
  }

  static styles = [
    mossStyles,
    buttonStyles,
    css`
      sl-dropdown {
        flex: 1;
        display: flex;
      }
    `,
  ];
}
