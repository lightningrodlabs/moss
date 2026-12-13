const UNITS = ['B', 'KB', 'MB', 'GB'];

/** A file size in the decimal units that file managers show, such as `2.4 MB`. */
export function fileSize(bytes: number): string {
  let value = bytes;
  let unit = 0;
  // 999.95 and up would round to 1000 of the same unit.
  while (value >= 999.95 && unit < UNITS.length - 1) {
    value /= 1000;
    unit++;
  }
  return `${Math.round(value * 10) / 10} ${UNITS[unit]}`;
}
