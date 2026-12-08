// The library website as a Firebase function: the built Next.js site (npm run build:online), answering requests.
const { createHash } = require('node:crypto');
const { IncomingMessage } = require('node:http');
const { defineSecret } = require('firebase-functions/params');
const { onRequest } = require('firebase-functions/v2/https');

const ANTHROPIC_KEY = defineSecret('ANTHROPIC_KEY');
// to cancel the plan of someone who deletes their account
const STRIPE_KEY = defineSecret('STRIPE_KEY');
let ready;

async function start() {
  process.env.ANTHROPIC_API_KEY = ANTHROPIC_KEY.value();
  process.env.STRIPE_KEY = STRIPE_KEY.value();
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
exports.library = onRequest({ region: 'us-central1', secrets: [ANTHROPIC_KEY, STRIPE_KEY], memory: '1GiB', maxInstances: 4, concurrency: 30, timeoutSeconds: 120 }, async (req, res) => {
  ready ??= start();
  const handle = await ready.catch((e) => {
    ready = undefined;
    throw e;
  });
  await handle(unread(req), res);
});
