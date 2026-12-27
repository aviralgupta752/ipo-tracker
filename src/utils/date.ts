const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

/** Today's calendar date in India (YYYY-MM-DD), regardless of the runner's timezone. */
export function istDateString(now = new Date()): string {
  return new Date(now.getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);
}

/** Current IST wall-clock time as HH:MM. */
export function istTimeString(now = new Date()): string {
  return new Date(now.getTime() + IST_OFFSET_MS).toISOString().slice(11, 16);
}

/** Minutes elapsed since IST midnight (0-1439). */
export function istMinutesOfDay(now = new Date()): number {
  const d = new Date(now.getTime() + IST_OFFSET_MS);
  return d.getUTCHours() * 60 + d.getUTCMinutes();
}
