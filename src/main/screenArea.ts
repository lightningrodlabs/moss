/**
 * Geometry for "Portion of screen": maps a rectangle the user drags on the
 * overlay window to fractions of the captured display frame. Pure, so it runs
 * in unit tests without Electron.
 */

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Same shape as `ShareArea` in `@theweave/api`: fractions of the frame, 0..1. */
export interface ShareAreaFractions {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface DisplayLike {
  id: number;
  bounds: Rect;
}

/**
 * The smallest side, in DIP, the overlay accepts. Tools reject an area under
 * 32 frame pixels on a side, and a Tool may capture below the display's
 * resolution, so this leaves room for a capture at half the DIP size.
 */
export const MIN_AREA_SIDE_DIP = 64;

/**
 * The display a screen source captures. `display_id` can be empty on Linux;
 * then the source is only trusted to be the whole desktop when there is a
 * single display.
 */
export function displayForSource<D extends DisplayLike>(
  displayId: string,
  displays: D[],
): D | undefined {
  if (displayId) {
    const match = displays.find((d) => String(d.id) === displayId);
    if (match) return match;
  }
  return displays.length === 1 ? displays[0] : undefined;
}

/**
 * Converts a drag in overlay-window coordinates to fractions of the display.
 *
 * @param drag the dragged rectangle, relative to the overlay window's content;
 *   width and height may be negative when the user dragged up or left
 * @param windowBounds where the overlay window actually is, in screen DIP
 * @param displayBounds the captured display, in screen DIP
 * @returns the area, clamped to the display, or null when it is smaller than
 *   `MIN_AREA_SIDE_DIP` on a side
 */
export function dragToShareArea(
  drag: Rect,
  windowBounds: Rect,
  displayBounds: Rect,
): ShareAreaFractions | null {
  const values = [drag.x, drag.y, drag.width, drag.height];
  if (!values.every(Number.isFinite)) return null;

  const left = windowBounds.x + Math.min(drag.x, drag.x + drag.width);
  const top = windowBounds.y + Math.min(drag.y, drag.y + drag.height);
  const right = left + Math.abs(drag.width);
  const bottom = top + Math.abs(drag.height);

  const x0 = Math.max(left, displayBounds.x);
  const y0 = Math.max(top, displayBounds.y);
  const x1 = Math.min(right, displayBounds.x + displayBounds.width);
  const y1 = Math.min(bottom, displayBounds.y + displayBounds.height);
  if (x1 - x0 < MIN_AREA_SIDE_DIP || y1 - y0 < MIN_AREA_SIDE_DIP) return null;

  return {
    x: (x0 - displayBounds.x) / displayBounds.width,
    y: (y0 - displayBounds.y) / displayBounds.height,
    width: (x1 - x0) / displayBounds.width,
    height: (y1 - y0) / displayBounds.height,
  };
}
