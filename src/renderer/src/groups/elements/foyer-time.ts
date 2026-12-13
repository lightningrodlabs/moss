/** A clock time, with the weekday when it is not on the same day as `now`. */
export function foyerTime(time: number, now: number = Date.now(), locale?: string): string {
  const date = new Date(time);
  const sameDay = date.toDateString() === new Date(now).toDateString();
  return date.toLocaleTimeString(locale, {
    hour: 'numeric',
    minute: '2-digit',
    ...(sameDay ? {} : { weekday: 'short' }),
  });
}
