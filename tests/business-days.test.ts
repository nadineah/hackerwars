// The DMCA counter-notice window: business days, US federal holidays as observed, time zones.
import { addBusinessDays, dateIn, federalHolidays, isBusinessDay, restorationWindow, startOfDay, fromLocal } from '../web/src/lib/business-days';

let fails = 0;
const ok = (name: string, cond: boolean, extra?: unknown) => {
  if (!cond) fails++;
  console.log(cond ? 'ok  ' : 'FAIL', name, cond ? '' : JSON.stringify(extra));
};

// holidays (checked against OPM's published lists)
const h2026 = federalHolidays(2026);
for (const d of ['2026-01-01', '2026-01-19', '2026-02-16', '2026-05-25', '2026-06-19', '2026-07-03', '2026-09-07', '2026-10-12', '2026-11-11', '2026-11-26', '2026-12-25'])
  ok(`2026 holiday ${d}`, h2026.has(d), [...h2026]);
ok('Independence Day 2026 is a Saturday: observed Friday 3 July, not the 4th', h2026.has('2026-07-03') && !h2026.has('2026-07-04'));
ok('2027: Juneteenth on a Saturday is observed Friday 18 June', federalHolidays(2027).has('2027-06-18'));
ok('2027: Christmas on a Saturday is observed Friday 24 December', federalHolidays(2027).has('2027-12-24'));
ok('New Year 2028 is a Saturday: observed Friday 31 December 2027', federalHolidays(2027).has('2027-12-31'));
ok('2028: Christmas on a Monday stays the 25th', federalHolidays(2028).has('2028-12-25'));
ok('Thanksgiving 2027 is 25 November', federalHolidays(2027).has('2027-11-25'));

ok('weekends are not business days', !isBusinessDay('2026-12-12') && !isBusinessDay('2026-12-13'));
ok('a holiday is not a business day', !isBusinessDay('2026-12-25'));
ok('an ordinary weekday is', isBusinessDay('2026-12-14'));

// counting: the day of receipt does not count
ok('the 1st business day after a Friday is the Monday', addBusinessDays('2026-12-11', 1) === '2026-12-14');
ok('10 business days from Monday 14 Dec 2026 skip Christmas: Tuesday 29 Dec', addBusinessDays('2026-12-14', 10) === '2026-12-29', addBusinessDays('2026-12-14', 10));
ok('14 business days from Monday 14 Dec 2026 skip Christmas and New Year (both Fridays): Tuesday 5 Jan 2027', addBusinessDays('2026-12-14', 14) === '2027-01-05', addBusinessDays('2026-12-14', 14));
ok('across Thanksgiving: 10 business days from Monday 16 Nov 2026 is Tuesday 1 Dec', addBusinessDays('2026-11-16', 10) === '2026-12-01', addBusinessDays('2026-11-16', 10));

// time zones: the day of receipt is the day in the DMCA zone, not in UTC
const lateFriday = Date.UTC(2026, 11, 12, 3, 30); // Saturday 03:30 UTC = Friday 22:30 in New York
ok('a counter-notice at 22:30 Friday New York time was received on Friday there', dateIn(lateFriday) === '2026-12-11', dateIn(lateFriday));
ok('the same moment is Saturday in Tokyo', dateIn(lateFriday, 'Asia/Tokyo') === '2026-12-12');
const ny = startOfDay('2026-12-14');
ok('New York midnight 14 Dec 2026 is 05:00 UTC (standard time)', new Date(ny).toISOString() === '2026-12-14T05:00:00.000Z', new Date(ny).toISOString());
ok('New York midnight in July is 04:00 UTC (daylight time)', new Date(startOfDay('2026-07-14')).toISOString() === '2026-07-14T04:00:00.000Z');
ok('the day clocks change is handled (8 March 2026 starts at 05:00 UTC)', new Date(startOfDay('2026-03-08')).toISOString() === '2026-03-08T05:00:00.000Z', new Date(startOfDay('2026-03-08')).toISOString());

// the window
const w = restorationWindow(Date.UTC(2026, 11, 14, 15)); // Monday 14 Dec, 10:00 New York
ok('window: counted from the day of receipt', w.received === '2026-12-14');
ok('window: the 10th and 14th business days', w.tenth === '2026-12-29' && w.fourteenth === '2027-01-05', w);
ok('window: earliest is the start of the day after the 10th (Wed 30 Dec, New York)', new Date(w.earliest).toISOString() === '2026-12-30T05:00:00.000Z', new Date(w.earliest).toISOString());
ok('window: latest is the end of the 14th (Tue 5 Jan, New York)', new Date(w.latest).toISOString() === '2027-01-06T04:59:59.999Z', new Date(w.latest).toISOString());
ok('window: earliest comes before latest', w.earliest < w.latest);
const weekendReceipt = restorationWindow(Date.UTC(2026, 11, 13, 15)); // Sunday
ok('received on a Sunday: counting starts with Monday (the 10th is Mon 28 Dec)', weekendReceipt.received === '2026-12-13' && weekendReceipt.tenth === '2026-12-28', weekendReceipt);
ok('the day clocks go back (1 Nov 2026) starts at 04:00 UTC', new Date(startOfDay('2026-11-01')).toISOString() === '2026-11-01T04:00:00.000Z', new Date(startOfDay('2026-11-01')).toISOString());
ok('the day after starts at 05:00 UTC', new Date(startOfDay('2026-11-02')).toISOString() === '2026-11-02T05:00:00.000Z');
ok('a typed time is read as New York time (winter)', new Date(fromLocal('2026-12-14T23:30')).toISOString() === '2026-12-15T04:30:00.000Z', new Date(fromLocal('2026-12-14T23:30')).toISOString());
ok('a typed time is read as New York time (summer)', new Date(fromLocal('2026-07-01T00:00')).toISOString() === '2026-07-01T04:00:00.000Z');
ok('a typed time that is not one is NaN', Number.isNaN(fromLocal('yesterday')));

if (fails) {
  console.log(`\n${fails} failed`);
  process.exit(1);
}
console.log('\nall passed');
