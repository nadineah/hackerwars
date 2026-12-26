// The library website as a Firebase function: the built Next.js site (npm run build:online), answering requests.
const { createHash } = require('node:crypto');
const { IncomingMessage } = require('node:http');
const { defineSecret } = require('firebase-functions/params');
const { onRequest } = require('firebase-functions/v2/https');
const { onSchedule } = require('firebase-functions/v2/scheduler');
const safety = require('./safety.config.json');

const ANTHROPIC_KEY = defineSecret('ANTHROPIC_KEY');
// to cancel the plan of someone who deletes their account
const STRIPE_KEY = defineSecret('STRIPE_KEY');
// theme review: OpenAI Moderation, with a key of its own (a separate OpenAI project; never the theme-generation key)
const OPENAI_MODERATION_KEY = defineSecret('OPENAI_MODERATION_KEY');
// theme review: the AI security review of a shared theme's JavaScript (script-review.ts) uses the OpenAI key the
// extension's server already has (owner, 2026-12-26), in the worker only, where the checks run
const OPENAI_KEY = defineSecret('OPENAI_KEY');
/** Child safety (docs/child-safety.md): only secrets that exist, each only where it is needed. */
const secrets = Object.fromEntries(safety.secrets.map((name) => [name, defineSecret(name)]));
const use = (...names) => names.filter((n) => secrets[n]).map((n) => secrets[n]);
Object.assign(process.env, { SAFETY_SECRETS: safety.secrets.join(','), SAFETY_NCMEC: safety.ncmec, SAFETY_NCMEC_AUTO: safety.ncmecAutomatic === true ? 'on' : '', SAFETY_WORKER: safety.workerAccount ? 'own' : '' });
if (safety.evidenceBucket) process.env.EVIDENCE_BUCKET = safety.evidenceBucket;
let ready;

async function start() {
  process.env.ANTHROPIC_API_KEY = ANTHROPIC_KEY.value();
  process.env.STRIPE_KEY = STRIPE_KEY.value();
  process.env.OPENAI_MODERATION_KEY = OPENAI_MODERATION_KEY.value();
  // makes the marks that visitors' addresses are counted by impossible to trace back
  process.env.AUTH_SECRET = createHash('sha256').update(`visitors|${ANTHROPIC_KEY.value()}`).digest('hex');
  const app = require('next')({ dev: false, dir: __dirname });
  await app.prepare();
  return app.getRequestHandler();
}

/** Firebase has read the request's body already; Next.js wants to read it itself. */
function unread(req) {
  const r = new IncomingMessage(req.socket);
  Object.assign(r, { method: req.method, url: req.originalUrl ?? req.url, headers: req.headers, rawHeaders: req.rawHeaders, httpVersion: req.httpVersion, httpVersionMajor: req.httpVersionMajor, httpVersionMinor: req.httpVersionMinor });
  r.complete = true; // (or Node takes the visitor for gone, and hangs up)
  if (req.rawBody?.length) r.push(req.rawBody);
  r.push(null);
  return r;
}

// maxInstances is the ceiling on what a rush (or an attack) can cost: beyond it, people wait
exports.library = onRequest({ region: 'us-central1', secrets: [ANTHROPIC_KEY, STRIPE_KEY, OPENAI_MODERATION_KEY, ...use('PHOTODNA_KEY', 'ARACHNID_SHIELD_USERNAME', 'ARACHNID_SHIELD_PASSWORD', 'RESEND_API_KEY')], memory: '1GiB', maxInstances: 4, concurrency: 30, timeoutSeconds: 120 }, async (req, res) => {
  ready ??= start();
  const handle = await ready.catch((e) => {
    ready = undefined;
    throw e;
  });
  await handle(unread(req), res);
});

/**
 * What has to be done about child safety incidents, and the automated checks of submitted themes (every minute, so a
 * submission is looked at soon: the website itself does not run them, as its CPU is slowed once a page is answered). One at a time; it alone can report, and read evidence. (The NCMEC
 * credentials and the reporting contact are bound here only: the website never has them.)
 */
exports.safety = onSchedule(
  { schedule: 'every 1 minutes', region: 'us-central1', secrets: [OPENAI_MODERATION_KEY, OPENAI_KEY, ...use('PHOTODNA_KEY', 'ARACHNID_SHIELD_USERNAME', 'ARACHNID_SHIELD_PASSWORD', 'NCMEC_PROD_USERNAME', 'NCMEC_PROD_PASSWORD', 'NCMEC_TEST_USERNAME', 'NCMEC_TEST_PASSWORD', 'NCMEC_REPORTER', 'RESEND_API_KEY')], memory: '1GiB', maxInstances: 1, timeoutSeconds: 540, ...(safety.workerAccount ? { serviceAccount: safety.workerAccount } : {}) },
  () => {
    process.env.OPENAI_MODERATION_KEY = OPENAI_MODERATION_KEY.value();
    process.env.OPENAI_SCRIPT_REVIEW_KEY = OPENAI_KEY.value();
    return require('./worker.cjs').run();
  },
);
