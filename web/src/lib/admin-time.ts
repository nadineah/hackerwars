import { DEFAULT_TIME_ZONE } from './business-days';

/**
 * Times on the admin pages, where the business is: US Eastern (the zone the copyright deadlines are counted in,
 * DMCA_TIME_ZONE to change both), with EST or EDT after them so it is never mistaken for another zone.
 */
export const ADMIN_ZONE = process.env.DMCA_TIME_ZONE || DEFAULT_TIME_ZONE;

const parts = (ms: number, opts: Intl.DateTimeFormatOptions) => {
  const p = new Intl.DateTimeFormat('en-US', { timeZone: ADMIN_ZONE, hourCycle: 'h23', ...opts }).formatToParts(new Date(ms));
  return (t: string) => p.find((x) => x.type === t)?.value ?? '';
};

/** 2026-12-17 19:40 EST */
export const when = (ms: number): string => {
  const g = parts(ms, { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', timeZoneName: 'short' });
  return `${g('year')}-${g('month')}-${g('day')} ${g('hour')}:${g('minute')} ${g('timeZoneName')}`;
};
/** 2026-12-17 19:40:05 EST */
export const whenExact = (ms: number): string => {
  const g = parts(ms, { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', timeZoneName: 'short' });
  return `${g('year')}-${g('month')}-${g('day')} ${g('hour')}:${g('minute')}:${g('second')} ${g('timeZoneName')}`;
};
/** 2026-12-17 */
export const dayOf = (ms: number): string => {
  const g = parts(ms, { year: 'numeric', month: '2-digit', day: '2-digit' });
  return `${g('year')}-${g('month')}-${g('day')}`;
};
