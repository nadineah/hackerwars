import { AppError, REPORT_DETAIL, validateReportDetail } from '../web/src/lib/validation';

let failed = 0;
const ok = (name: string, cond: boolean) => { console.log(`${cond ? 'ok  ' : 'FAIL'} ${name}`); if (!cond) failed++; };
const status = (input: unknown) => { try { validateReportDetail(input); return 200; } catch (e) { return e instanceof AppError ? e.status : 500; } };

ok('an empty description is refused', status('') === 400);
ok('spaces alone do not count', status(' '.repeat(40)) === 400);
ok('a few words are enough', status('It hides the menu.') === 200);
ok(`exactly ${REPORT_DETAIL.max} characters is fine`, status('a'.repeat(REPORT_DETAIL.max)) === 200);
ok('one more is refused, not cut short', status('a'.repeat(REPORT_DETAIL.max + 1)) === 400);
ok('the text comes back trimmed', validateReportDetail('  It hides the menu.  ') === 'It hides the menu.');

if (failed) { console.log(`${failed} failed`); process.exit(1); }
