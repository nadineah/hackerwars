// Bundles the Web Whimsy Studio's looks into collections, and nothing else: no theme is made, changed or taken
// offline (that is the seed's work: seed.ts, which also does this at its end). Repeatable: a collection that is there
// keeps its name, words and order, and is only given the themes it lacks.
//   node scripts/run.mjs collections        (against the emulator: FIRESTORE_EMULATOR_HOST set; or the live database)
import { db as openDb } from '../src/lib/server';
import { bundleLooks } from './studio-collections';

(async () => {
  const db = openDb();
  // (the Studio's account as it is: never made here)
  const studio = (await db.find('people', ['username', '==', 'whimsyweb-studio']))[0];
  if (!studio?.official) throw new Error('The Web Whimsy Studio account was not found.');
  const done = await bundleLooks(db, studio.id);
  for (const line of done.lines) console.log(line);
  console.log(`Collections: ${done.made} made or added to, ${done.looks} looks in all.`);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
