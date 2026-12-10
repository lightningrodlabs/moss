import type { AsyncStatus } from '@holochain-open-dev/stores';
import type { AssetInfo } from '@theweave/api';
import { ToolHostUnavailableError } from '../../applets/host-timeout.js';
import { isCellNotRunningError } from '@theweave/utils';

export type WalDisplayState =
  | { kind: 'loading' }
  | { kind: 'ready'; name: string; iconSrc: string }
  | { kind: 'tool-disabled' }
  | { kind: 'tool-unavailable' }
  | { kind: 'tool-not-responding'; detail: string }
  | { kind: 'not-found' }
  | { kind: 'error'; detail: string };

/**
 * Names why a pocket item can or cannot be shown, so the view can say what
 * is wrong instead of a generic error.
 */
export function walDisplayState(status: AsyncStatus<AssetInfo | undefined>): WalDisplayState {
  switch (status.status) {
    case 'pending':
      return { kind: 'loading' };
    case 'complete':
      return status.value
        ? { kind: 'ready', name: status.value.name, iconSrc: status.value.icon_src }
        : { kind: 'not-found' };
    case 'error': {
      if (status.error instanceof ToolHostUnavailableError) return { kind: 'tool-unavailable' };
      if (isCellNotRunningError(status.error)) return { kind: 'tool-disabled' };
      const detail = status.error instanceof Error ? status.error.message : String(status.error);
      if (detail.includes('timed out after')) return { kind: 'tool-not-responding', detail };
      return { kind: 'error', detail };
    }
  }
}
