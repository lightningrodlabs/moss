import { afterEach, describe, expect, it, vi } from 'vitest';
import { WeaveClient } from './api';
import type { ScreenSelection } from './types';

function fakeWindow(weaveApi: Record<string, unknown>) {
  vi.stubGlobal('window', {
    __WEAVE_RENDER_INFO__: { type: 'applet-view' },
    __WEAVE_API__: weaveApi,
    dispatchEvent: () => true,
  });
}

describe('WeaveClient optional host features', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('has no userSelectScreenArea when the host does not offer it', async () => {
    fakeWindow({});
    const client = await WeaveClient.connect();
    expect(client.userSelectScreenArea).toBeUndefined();
  });

  it('forwards userSelectScreenArea to the host when offered', async () => {
    const selection: ScreenSelection = {
      sourceId: 'screen:1:0',
      area: { x: 0.25, y: 0.25, width: 0.5, height: 0.5 },
    };
    const hostSelect = vi.fn(async () => selection);
    fakeWindow({ userSelectScreenArea: hostSelect });
    const client = await WeaveClient.connect();
    await expect(client.userSelectScreenArea!()).resolves.toEqual(selection);
    expect(hostSelect).toHaveBeenCalledOnce();
  });
});
