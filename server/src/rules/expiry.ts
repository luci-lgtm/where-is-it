import { daysUntil, SOON_DAYS } from '../../../shared/expiry.ts';

export const SEND_FROM_HOUR = 9;
const TIME_ZONE = 'Europe/Bucharest';

const format = new Intl.DateTimeFormat('en-CA', {
  timeZone: TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  hourCycle: 'h23',
});

/** The date and hour at home. */
export function localTime(now: Date) {
  const part = Object.fromEntries(format.formatToParts(now).map((p) => [p.type, p.value]));
  return { date: `${part.year}-${part.month}-${part.day}`, hour: Number(part.hour) };
}

export type Kind = 'soon' | 'expired';

/** Which message an expiry date calls for today; only one applies at a time. */
export function dueKind(expiresOn: string, today: string): Kind | null {
  const days = daysUntil(expiresOn, today);
  if (days <= 0) return 'expired';
  return days <= SOON_DAYS ? 'soon' : null;
}
