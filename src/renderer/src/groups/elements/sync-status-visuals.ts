import { css, html, svg } from 'lit';
import { msg } from '@lit/localize';
import type { DisplayStage } from '../stage-gate.js';

/**
 * A rounded label naming the connection stage. Colour, dot and word all
 * carry the stage, so it reads without relying on colour alone.
 */
export function syncStatusBadge(stage: DisplayStage) {
  const word = {
    'no-peers': msg('Searching'),
    found: msg('Connecting'),
    unreachable: msg('Cannot reach'),
    connected: msg('Connected'),
    synced: msg('Synced'),
  }[stage];
  return html`<span class="status-badge ${stage}"><span class="status-dot"></span>${word}</span>`;
}

/** A download arrow that moves only while data is arriving. */
export function dataFlowArrow(receiving: boolean) {
  return html`<svg
    class="flow-arrow ${receiving ? 'receiving' : ''}"
    viewBox="0 0 16 16"
    width="16"
    height="16"
    aria-hidden="true"
  >
    ${svg`<path d="M8 2 V11 M3.5 7 L8 11.5 L12.5 7 M3 14 H13"></path>`}
  </svg>`;
}

export const syncStatusStyles = css`
  .status-badge {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 3px 12px;
    border-radius: 999px;
    border: 1.5px solid currentColor;
    background: var(--moss-color-surface);
    font-size: 13px;
    font-weight: 600;
  }
  .status-dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: currentColor;
  }
  .status-badge.no-peers {
    color: var(--moss-color-text-muted);
  }
  .status-badge.found {
    color: var(--moss-color-warning);
  }
  .status-badge.unreachable {
    color: var(--moss-color-danger);
  }
  .status-badge.connected {
    color: var(--moss-color-success);
  }
  .status-badge.synced {
    color: var(--moss-color-success);
    background: color-mix(in srgb, var(--moss-color-success) 13%, var(--moss-color-surface));
  }
  .flow-arrow {
    fill: none;
    stroke: var(--moss-color-text-subtle);
    stroke-width: 2;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  .flow-arrow.receiving {
    stroke: var(--moss-color-success);
    animation: flow 1s ease-in-out infinite;
  }
  @keyframes flow {
    0%,
    100% {
      transform: translateY(-2px);
    }
    50% {
      transform: translateY(2px);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .flow-arrow.receiving {
      animation: none;
    }
  }
`;
