/** Whether these hints differ from the last ones that the Tool was told. Remembers them. */
export function hintsChanged(sent: Map<string, string>, appletId: string, hints: unknown): boolean {
  const text = JSON.stringify(hints);
  if (sent.get(appletId) === text) return false;
  sent.set(appletId, text);
  return true;
}
