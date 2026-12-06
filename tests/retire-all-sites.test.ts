// "All sites" designs were removed: any saved before become whole-site designs on their own site, and their chats follow.
const mem: Record<string, any> = {};
(globalThis as any).chrome = {
  storage: {
    local: {
      get: async (k: string | null) => (k === null ? { ...mem } : { [k]: mem[k] }),
      set: async (o: Record<string, unknown>) => void Object.assign(mem, JSON.parse(JSON.stringify(o))),
      remove: async (k: string | string[]) => void (Array.isArray(k) ? k : [k]).forEach((x) => delete mem[x]),
    },
  },
};
import { retireAllSitesDesigns } from '../src/shared/storage';

let fails = 0;
const ok = (name: string, cond: boolean, extra?: unknown) => {
  if (!cond) fails++;
  console.log(cond ? 'ok  ' : 'FAIL', name, cond ? '' : JSON.stringify(extra)?.slice(0, 400));
};
const D = (id: string, host: string, extra: Record<string, unknown> = {}) => ({ id, host, name: id, prompt: '', css: 'a{color:red}', ops: [], enabled: true, createdAt: 1, updatedAt: 1, ...extra });

(async () => {
  mem['site:b.com'] = [D('mine', 'b.com', { scope: 'site' })];
  mem['site:*'] = [
    D('copied', '*', { scope: 'global', excludedHosts: ['x.com'], copiedFrom: { host: 'a.com', name: 'copied' } }),
    D('made', '*', { scope: 'global' }),
    D('lost', '*', { scope: 'global' }),
  ];
  mem['convo:c1'] = { id: 'c1', host: 'b.com', scope: 'global', designId: 'made', title: 'x', messages: [], createdAt: 1, updatedAt: 1 };
  await retireAllSitesDesigns();

  const a = mem['site:a.com']?.find((d: any) => d.id === 'copied');
  ok('a copy goes back to the site it was copied from, whole-site, switched on (nothing else on there)', a?.host === 'a.com' && a.scope === 'site' && a.enabled && !('excludedHosts' in a), a);
  const b = mem['site:b.com']?.find((d: any) => d.id === 'made');
  ok('one made in a chat goes to that chat’s site, switched off where a design is already on', b?.host === 'b.com' && b.scope === 'site' && !b.enabled && mem['site:b.com'].find((d: any) => d.id === 'mine').enabled, mem['site:b.com']);
  ok('its chat follows, now whole-site', mem['convo:c1'].host === 'b.com' && mem['convo:c1'].scope === 'site', mem['convo:c1']);
  ok('nothing is left under "*"', !('site:*' in mem), mem['site:*']);
  await retireAllSitesDesigns();
  ok('running again changes nothing', mem['site:a.com'].length === 1 && mem['site:b.com'].length === 2);

  // skipped on its own site: it stays off there
  mem['site:*'] = [D('skipped', '*', { scope: 'global', excludedHosts: ['c.com'], copiedFrom: { host: 'c.com', name: 'skipped' } })];
  await retireAllSitesDesigns();
  ok('one that was skipped on its site comes back switched off there', mem['site:c.com']?.[0]?.id === 'skipped' && mem['site:c.com'][0].enabled === false, mem['site:c.com']);

  // a run cut short (the design was moved, "*" not yet removed): the next run does not add it twice
  mem['site:d.com'] = [D('half', 'd.com', { scope: 'site', enabled: true })];
  mem['site:*'] = [D('half', '*', { scope: 'global', copiedFrom: { host: 'd.com', name: 'half' } })];
  await retireAllSitesDesigns();
  ok('a run that was cut short: no second copy, and the first keeps its state', mem['site:d.com'].length === 1 && mem['site:d.com'][0].enabled === true && !('site:*' in mem), mem['site:d.com']);

  console.log(fails ? `${fails} FAILED` : 'ALL OK');
  process.exit(fails ? 1 : 0);
})();
