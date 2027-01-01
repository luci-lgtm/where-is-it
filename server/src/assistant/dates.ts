import { z } from 'zod';

/** An expiry date as said. Working out the calendar is left to the server, not to the model. */
export const spokenDate = z.object({
  day: z.number().int().optional(),
  month: z.number().int().optional(),
  year: z.number().int().optional(),
  in_days: z.number().int().optional(),
});
export type SpokenDate = z.infer<typeof spokenDate>;

const plain = (date: Date) => date.toISOString().slice(0, 10);

/** "The 10th" is the next 10th; "March" alone is its last day. Null when it is not a real date. */
export function expiryDate({ day, month, year, in_days }: SpokenDate, today: string): string | null {
  const start = new Date(`${today}T00:00:00Z`);
  if (!day && !month) {
    if (in_days === undefined || in_days < 0 || in_days > 3660) return null;
    return plain(new Date(start.getTime() + in_days * 24 * 60 * 60 * 1000));
  }
  if ((month && (month < 1 || month > 12)) || (day && (day < 1 || day > 31))) return null;
  const fullYear = year && year < 100 ? 2000 + year : year;

  const thisYear = start.getUTCFullYear();
  const attempts = month
    ? (fullYear ? [fullYear] : [thisYear, thisYear + 1]).map((y) => [y, month - 1] as const)
    : Array.from({ length: 12 }, (_, i) => [thisYear, start.getUTCMonth() + i] as const);
  for (const [y, m] of attempts) {
    const lastDay = new Date(Date.UTC(y, m + 1, 0));
    if (day && day > lastDay.getUTCDate()) continue; // no 31st in this month
    const date = plain(new Date(Date.UTC(y, m, day ?? lastDay.getUTCDate())));
    // A year that was said is kept, even if it has passed.
    if (fullYear || date >= today) return date;
  }
  return null;
}
