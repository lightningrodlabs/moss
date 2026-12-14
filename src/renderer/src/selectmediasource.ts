import { LitElement, css, html } from 'lit';
import { customElement, state } from 'lit/decorators.js';
import { localized, msg } from '@lit/localize';
import { mossStyles } from './shared-styles';
import { followCachedTheme } from './theme/theme-colors-cache.js';

followCachedTheme();
import '@shoelace-style/shoelace/dist/components/icon/icon.js';

@localized()
@customElement('select-media-source')
export class SelectMediaSource extends LitElement {
  @state()
  _allSources: {
    name: string;
    id: string;
    thumbnail: string;
    aspectRatio: number;
    portionAvailable: boolean;
  }[] = [];

  async firstUpdated() {
    this._allSources = await (window as any).electronAPI.getMediaSources();
    console.log('Got media sources: ', this._allSources);
  }

  async sourceSelected(id: string) {
    console.log('Selected source: ', id);
    await (window as any).electronAPI.sourceSelected(id);
  }

  async portionSelected(id: string) {
    await (window as any).electronAPI.portionSelected(id);
  }

  render() {
    return html`
      <div class="column" style="align-items: center;">
        <h1>${msg('Entire Screen')}</h1>
        <div class="row" style="flex-wrap: wrap; justify-content: center; margin-bottom: 20px;">
          ${this._allSources
            .filter((source) => source.id.startsWith('screen'))
            .map((source) => {
              return html`
                <div class="column" style="align-items: center;">
                  <div style="font-weight: bold; font-size: 20px; margin-bottom: 5px;">
                    ${source.name}
                  </div>
                  <img
                    class="thumbnail"
                    tabindex="0"
                    @click=${async () => this.sourceSelected(source.id)}
                    @keypress=${async (e: KeyboardEvent) => {
                      if (e.key === 'Enter') {
                        this.sourceSelected(source.id);
                      }
                    }}
                    src=${source.thumbnail}
                    style="aspec-ratio: ${source.aspectRatio}; height: 200px; margin: 0 10px;"
                  />
                  ${source.portionAvailable
                    ? html`<button
                        class="moss-button portion-button"
                        @click=${() => this.portionSelected(source.id)}
                      >
                        ${msg('Portion of screen')}
                      </button>`
                    : ''}
                </div>
              `;
            })}
        </div>
        <h1>${msg('Window')}</h1>
        <div class="row" style="flex-wrap: wrap; justify-content: center;">
          ${this._allSources
            .filter(
              (source) =>
                source.id.startsWith('window') && source.name !== 'Select Screen or Window',
            )
            .map((source) => {
              return html`
                <div class="column" style="align-items: center; height: 300px;">
                  <img
                    class="thumbnail"
                    tabindex="0"
                    @click=${async () => this.sourceSelected(source.id)}
                    @keypress=${async (e: KeyboardEvent) => {
                      if (e.key === 'Enter') {
                        this.sourceSelected(source.id);
                      }
                    }}
                    src=${source.thumbnail}
                    style="aspec-ratio: ${source.aspectRatio}; height: 200px; margin: 0 10px;"
                  />
                  <div
                    style="font-weight: bold; font-size: 20px; margin-bottom: 5px; max-width: 360px;"
                  >
                    ${source.name}
                  </div>
                </div>
              `;
            })}
        </div>
      </div>
    `;
  }

  static get styles() {
    return [
      mossStyles,
      css`
        :host {
          color: var(--moss-color-text);
        }

        .thumbnail {
          border-radius: 5px;
          border: 2px solid var(--moss-color-border-strong);
          cursor: pointer;
        }

        .thumbnail:hover {
          outline: 6px solid var(--moss-color-accent);
        }

        .thumbnail:focus {
          outline: 6px solid var(--moss-color-accent);
        }

        .portion-button {
          margin-top: 12px;
          padding: 10px 16px;
          font-size: 16px;
        }
      `,
    ];
  }
}
