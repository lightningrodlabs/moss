export type Point = { x: number; y: number };
export type Size = { width: number; height: number };

/**
 * The nearest position at which the whole panel is inside the window. A panel
 * that is larger than the window goes to the top left, so that its header,
 * which drags and closes it, stays in reach.
 */
export function clampPanelPosition(position: Point, panel: Size, viewport: Size): Point {
  const clamp = (value: number, max: number) => Math.min(Math.max(value, 0), Math.max(max, 0));
  return {
    x: clamp(position.x, viewport.width - panel.width),
    y: clamp(position.y, viewport.height - panel.height),
  };
}
