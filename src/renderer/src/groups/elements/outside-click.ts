/**
 * Whether a click, given by its composed path, landed outside all of the given
 * elements. A listener on the document sees the shadow host as the event
 * target, so the path is the only way to tell where in a shadow root the click
 * landed.
 */
export function clickIsOutside(
  path: readonly unknown[],
  elements: readonly (unknown | null | undefined)[],
): boolean {
  return !elements.some((el) => el != null && path.includes(el));
}
