import type { Db } from '../src/lib/db';
import * as collections from '../src/lib/repo/collections';

/**
 * The Studio's looks as collections (repo/collections.ts): a look is what its themes' titles begin with, before
 * " for <website>". Each look that has two or more published themes gets a collection of that name. One that is there
 * already keeps its name, words and order, and is only given the themes it lacks; nothing is ever taken out here.
 * Used by the seed (seed.ts) and by itself (collections.ts).
 */
export async function bundleLooks(db: Db, studioId: string): Promise<{ made: number; looks: number; lines: string[] }> {
  const looks = new Map<string, string[]>();
  for (const t of (await db.find('themes', ['ownerId', '==', studioId])).filter((x) => x.status === 'published').sort((a, b) => a.title.localeCompare(b.title))) {
    if (!t.title.includes(' for ')) continue;
    const look = t.title.split(' for ')[0].trim();
    looks.set(look, [...(looks.get(look) ?? []), t.id]);
  }
  const had = await collections.listOwnCollections(db, studioId);
  const lines: string[] = [];
  let made = 0;
  for (const [look, ids] of looks) {
    if (ids.length < collections.SHOWN_FROM) continue;
    const c = had.find((x) => x.title === look);
    const inIt = c?.all.map((t) => t.id) ?? [];
    const next = [...inIt, ...ids.filter((id) => !inIt.includes(id))];
    if (c && next.length === inIt.length) {
      lines.push(`as it was   ${c.id}  /collections/${c.slug}  ${inIt.length} themes`);
      continue;
    }
    const saved = await collections.saveCollection(db, studioId, { title: c?.title ?? look, description: c?.description ?? `The ${look} look, made for ${ids.length} websites.`, themeIds: next }, c?.id);
    lines.push(`${c ? 'added to  ' : 'made      '}  ${saved.id}  /collections/${saved.slug}  ${next.length} themes${saved.listed ? '' : '  (NOT shown to others)'}`);
    made++;
  }
  return { made, looks: looks.size, lines };
}
