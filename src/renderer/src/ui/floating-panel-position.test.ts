import { describe, expect, it } from 'vitest';
import { clampPanelPosition } from './floating-panel-position';

const viewport = { width: 1000, height: 700 };
const panel = { width: 360, height: 500 };

describe('clampPanelPosition', () => {
  it('leaves a position inside the window alone', () => {
    expect(clampPanelPosition({ x: 100, y: 50 }, panel, viewport)).toEqual({ x: 100, y: 50 });
  });

  it('keeps the whole panel inside the window', () => {
    expect(clampPanelPosition({ x: -40, y: -10 }, panel, viewport)).toEqual({ x: 0, y: 0 });
    expect(clampPanelPosition({ x: 900, y: 650 }, panel, viewport)).toEqual({ x: 640, y: 200 });
  });

  it('keeps the header of a panel that is larger than the window in reach', () => {
    const small = { width: 300, height: 200 };
    expect(clampPanelPosition({ x: 50, y: 80 }, panel, small)).toEqual({ x: 0, y: 0 });
  });
});
