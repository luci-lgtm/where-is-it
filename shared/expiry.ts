/** How many days ahead food counts as expiring soon. */
export const SOON_DAYS = 3;

const DAY_MS = 24 * 60 * 60 * 1000;

/** Whole days between two plain dates; negative once `date` has passed. */
export function daysUntil(date: string, today: string) {
  return Math.round((Date.parse(date) - Date.parse(today)) / DAY_MS);
}
