import { describe, expect, it } from 'vitest';
import { ToolHostUnavailableError, hostTimeoutMessage } from '../../applets/host-timeout.js';
import { walDisplayState } from './wal-state.js';

describe('walDisplayState', () => {
  it('maps pending to loading', () => {
    expect(walDisplayState({ status: 'pending' })).toEqual({ kind: 'loading' });
  });
  it('maps a complete value to ready', () => {
    expect(
      walDisplayState({ status: 'complete', value: { name: 'Card', icon_src: 'i' } }),
    ).toEqual({ kind: 'ready', name: 'Card', iconSrc: 'i' });
  });
  it('maps complete undefined to not-found', () => {
    expect(walDisplayState({ status: 'complete', value: undefined })).toEqual({
      kind: 'not-found',
    });
  });
  it('maps a host timeout to tool-not-responding with its text', () => {
    const message = hostTimeoutMessage('get-applet-asset-info', 'a', 20000, 'reported');
    const state = walDisplayState({ status: 'error', error: new Error(message) });
    expect(state).toEqual({ kind: 'tool-not-responding', detail: message });
  });
  it('maps an absent tool host to tool-unavailable', () => {
    const error = new ToolHostUnavailableError('a');
    expect(walDisplayState({ status: 'error', error })).toEqual({ kind: 'tool-unavailable' });
  });
  it('maps a cell-not-running error to tool-disabled', () => {
    const error = new Error(
      'Conductor returned an error while using a ConductorApi: CellNotRunning(CellId(..), AppDisabled)',
    );
    expect(walDisplayState({ status: 'error', error }).kind).toBe('tool-disabled');
  });
  it('maps any other error to error with its text', () => {
    expect(walDisplayState({ status: 'error', error: new Error('boom') })).toEqual({
      kind: 'error',
      detail: 'boom',
    });
  });
  it('uses String(error) for a non-Error value', () => {
    expect(walDisplayState({ status: 'error', error: 'plain' })).toEqual({
      kind: 'error',
      detail: 'plain',
    });
  });
});
