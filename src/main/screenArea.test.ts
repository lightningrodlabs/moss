import { describe, expect, it } from 'vitest';
import { displayForSource, dragToShareArea, MIN_AREA_SIDE_DIP } from './screenArea';

const primary = { id: 1, bounds: { x: 0, y: 0, width: 1920, height: 1080 } };
// A second monitor to the right of the primary: the origin is not (0, 0).
const secondary = { id: 2, bounds: { x: 1920, y: 0, width: 2560, height: 1440 } };
// A monitor above and to the left: negative origin.
const leftAbove = { id: 3, bounds: { x: -1280, y: -1024, width: 1280, height: 1024 } };

describe('dragToShareArea', () => {
  it('maps a drag on the primary display to fractions of the display', () => {
    const area = dragToShareArea(
      { x: 480, y: 270, width: 960, height: 540 },
      primary.bounds,
      primary.bounds,
    );
    expect(area).toEqual({ x: 0.25, y: 0.25, width: 0.5, height: 0.5 });
  });

  it('uses the overlay window position, not the display origin, as the frame of the drag', () => {
    // Overlay covers the secondary display; drag is in window-local coordinates.
    const area = dragToShareArea(
      { x: 640, y: 360, width: 1280, height: 720 },
      secondary.bounds,
      secondary.bounds,
    );
    expect(area).toEqual({ x: 0.25, y: 0.25, width: 0.5, height: 0.5 });
  });

  it('corrects for an overlay that the window manager placed away from the display origin', () => {
    // Negative control for an implementation that ignores the display origin:
    // the overlay landed at (1920, 100) instead of (1920, 0), so a drag at
    // local y=260 is at display y=360.
    const window = { x: 1920, y: 100, width: 2560, height: 1340 };
    const area = dragToShareArea(
      { x: 640, y: 260, width: 1280, height: 720 },
      window,
      secondary.bounds,
    );
    expect(area).toEqual({ x: 0.25, y: 0.25, width: 0.5, height: 0.5 });
  });

  it('handles a display at a negative origin', () => {
    const window = { ...leftAbove.bounds };
    const area = dragToShareArea(
      { x: 0, y: 512, width: 640, height: 512 },
      window,
      leftAbove.bounds,
    );
    expect(area).toEqual({ x: 0, y: 0.5, width: 0.5, height: 0.5 });
  });

  it('clamps a drag that extends past the display edge', () => {
    const area = dragToShareArea(
      { x: 960, y: 540, width: 2000, height: 2000 },
      primary.bounds,
      primary.bounds,
    );
    expect(area).toEqual({ x: 0.5, y: 0.5, width: 0.5, height: 0.5 });
    expect(area!.x + area!.width).toBeLessThanOrEqual(1);
    expect(area!.y + area!.height).toBeLessThanOrEqual(1);
  });

  it('normalizes a drag with negative width and height', () => {
    const area = dragToShareArea(
      { x: 1440, y: 810, width: -960, height: -540 },
      primary.bounds,
      primary.bounds,
    );
    expect(area).toEqual({ x: 0.25, y: 0.25, width: 0.5, height: 0.5 });
  });

  it('rejects an area smaller than the minimum side', () => {
    const tiny = MIN_AREA_SIDE_DIP - 1;
    expect(
      dragToShareArea({ x: 10, y: 10, width: tiny, height: 500 }, primary.bounds, primary.bounds),
    ).toBeNull();
    expect(
      dragToShareArea({ x: 10, y: 10, width: 500, height: tiny }, primary.bounds, primary.bounds),
    ).toBeNull();
  });

  it('rejects an area that is only large because it lies off the display', () => {
    const area = dragToShareArea(
      { x: 1900, y: 0, width: 500, height: 500 },
      primary.bounds,
      primary.bounds,
    );
    expect(area).toBeNull();
  });

  it('rejects non-finite input', () => {
    expect(
      dragToShareArea({ x: NaN, y: 0, width: 500, height: 500 }, primary.bounds, primary.bounds),
    ).toBeNull();
  });
});

describe('displayForSource', () => {
  it('matches the source display_id to the display id', () => {
    expect(displayForSource('2', [primary, secondary])).toBe(secondary);
  });

  it('falls back to the only display when display_id is empty', () => {
    expect(displayForSource('', [primary])).toBe(primary);
  });

  it('gives no display when display_id is empty and there are several displays', () => {
    expect(displayForSource('', [primary, secondary])).toBeUndefined();
  });

  it('gives no display when display_id matches none of several displays', () => {
    expect(displayForSource('99', [primary, secondary])).toBeUndefined();
  });
});
