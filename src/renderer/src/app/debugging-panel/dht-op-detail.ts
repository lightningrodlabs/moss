import { css, html, LitElement, TemplateResult } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { localized } from '@lit/localize';
import {
  Action,
  AgentPubKey,
  ChainOp,
  CreateLink,
  DhtOp,
  encodeHashToBase64,
  Entry,
  HoloHash,
  SignedAction,
  WarrantOp,
} from '@holochain/client';

import '@shoelace-style/shoelace/dist/components/button/button.js';

import { mossStyles } from '../../shared-styles.js';
import { dateStr } from '../../utils.js';
import { decode } from '@msgpack/msgpack';

@localized()
@customElement('dht-op-detail')
export class DhtOpDetail extends LitElement {
  @property()
  dhtOp!: DhtOp;

  renderCreateLink(createLink: CreateLink) {
    return html` Base: ${this.renderHash(createLink.base_address)}; Target:
    ${this.renderHash(createLink.target_address)}`;
  }

  renderDhtOp(op: DhtOp) {
    const opType = Object.keys(op)[0]; // ChainOp or WarrantOp
    if (opType === 'ChainOp') {
      const opContent: ChainOp = op[opType];
      const opName = Object.keys(opContent)[0];
      const opValue = Object.values(opContent)[0];
      // Most ChainOp variants carry a SignedAction first; CreateEntry carries only a signature.
      const first = opValue[0];
      const action: Action | undefined =
        first && typeof first === 'object' && 'data' in first
          ? (first as SignedAction).data
          : undefined;

      let entry: Entry | undefined;
      const opEntry = opValue[1];
      if (opEntry && typeof opEntry === 'object' && 'Present' in opEntry) {
        entry = opEntry['Present'];
      }

      return html`
        <div class="dht-op">
          ${opName}: ${action ? action.data.type : ''}
          <span class="date">${action ? dateStr(action.header.timestamp) : ''}</span>
          ${action ? html`by ${this.renderHash(action.header.author)}` : ''}
          ${action && action.data.type == 'CreateLink'
            ? this.renderCreateLink(action.data as CreateLink)
            : ''}
          ${entry ? this.renderEntry(entry) : ''}
        </div>
      `;
    } else {
      const opContent: WarrantOp = op[opType];
      return html`
        <div class="warrant-op column">
          <span style="font-weight: bold;">WARRANT</span>
          <span class="date">${dateStr(opContent.data.timestamp)}</span>
        </div>
      `;
    }
  }

  renderHash(hash: HoloHash) {
    const hashB64 = encodeHashToBase64(hash);
    return html` <span class="hash" title="${hashB64}">${hashB64.slice(0, 10)}</span> `;
  }

  renderObjectWithHashes(object: Object) {
    return Object.entries(object).map(
      ([key, value]) =>
        html`${key}:${value && value['0'] === 132 && value['1'] == '32' && value['2'] == 36
          ? this.renderHash(value)
          : JSON.stringify(value)}; `,
    );
  }

  renderUnknownSerializedObject(object: Object) {
    try {
      // @ts-ignore
      return JSON.stringify(decode(object));
    } catch (e) {
      // @ts-ignore
      const x = Array.from(object);
      // @ts-ignore
      return String.fromCharCode.apply(null, x);
    }
  }

  renderEntry(entry: Entry) {
    const entry_type = Object.keys(entry.entry_type)[0]; // Fixme in version 0.4
    const entry_data = entry.entry;
    let entryHtml: undefined | TemplateResult;
    if (entry_type === 'App') {
      const decoded = decode(entry_data as Uint8Array) as Object;
      if (decoded['document_hash'] && decoded['name'])
        entryHtml = html`<span class="syn"
          >Syn-Workspace Doc:${this.renderHash(decoded['document_hash'])}: ${decoded['name']}</span
        >`;
      else if (decoded['initial_state'] && decoded['meta']) {
        const state = decode(decoded['initial_state']) as Object;
        const meta = decode(decoded['meta']) as Object;
        entryHtml = html`<span class="syn"
          >Syn-Document
          Meta->${this.renderObjectWithHashes(
            meta,
          )}--InitialState:${this.renderUnknownSerializedObject(state)}</span
        >`;
      } else if (decoded['document_hash'] && decoded['state']) {
        const state = decode(decoded['state']) as object;
        entryHtml = html` <div class="syn">
          Syn-Commit Doc:${this.renderHash(decoded['document_hash'])}---
          <span
            >previous commits:
            ${decoded['previous_commit_hashes'].map((h) => this.renderHash(h))}</span
          >
          <div>${this.renderUnknownSerializedObject(state)}</div>
        </div>`;
      } else {
        entryHtml = html`<span class="app-entry">${JSON.stringify(decoded)}</span>`;
      }
    }
    return html`
      <div class="entry">
        ${entry_type}--${entry_type == 'Agent' ? this.renderHash(entry_data as AgentPubKey) : ''}
        ${entryHtml ? entryHtml : ''}
        ${entry_type === 'App' && !entryHtml ? JSON.stringify(entry_data) : ''}
      </div>
    `;
  }

  render() {
    return this.renderDhtOp(this.dhtOp);
  }

  static styles = [
    mossStyles,
    css`
      :host {
        display: flex;
      }

      .warrant-op {
        background: #b000007c; /* color-check-ignore: a status color of the debugging panel */
      }

      .long-list {
        border: solid 1px var(--moss-color-text-subtle);
        max-height: 1000px;
        overflow-y: auto;
        border-radius: 5px;
      }
      .list-item {
        margin-left: 5px;
        border-bottom: solid 1px var(--moss-color-border);
        padding: 2px;
        overflow-x: auto;
        line-break: anywhere;
      }
      .pager {
        margin-left: 5px;
        margin-right: 5px;
        display: flex;
        justify-content: center;
        align-items: center;
        background-color: lightgreen; /* color-check-ignore: a status color of the debugging panel */
        border-radius: 50%;
        cursor: pointer;
        height: 15px;
        width: 15px;
      }
      .pager:hover {
        background-color: green; /* color-check-ignore: a status color of the debugging panel */
        border-color: green; /* color-check-ignore: a status color of the debugging panel */
      }
      .action-type {
        font-weight: bold;
      }
      .entry {
        margin-left: 10px;
      }
      .syn {
        padding: 4px;
        background-color: lightcoral;
      }
      .app-entry {
        padding: 4px;
        background-color: lightblue; /* color-check-ignore: a status color of the debugging panel */
      }

      .hash {
        background-color: var(--moss-color-surface-muted);
        font-size: 80%;
        border-radius: 5px;
        padding: 2px;
      }
    `,
  ];
}
