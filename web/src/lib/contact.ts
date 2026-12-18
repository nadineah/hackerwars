import { contactFrom, type Contact } from '../../../server/src/core/contact';
import type { Reads } from './db';
import { agentText, dmca } from './dmca';

/**
 * Where people can write to us, as set in the admin dashboard. The copyright address and the agent's details come from the
 * DMCA registration (lib/dmca.ts, Moderation → Copyright agent), so the policy, the forms and the inbox all say the same.
 */
export const contact = async (db: Reads): Promise<Contact> => {
  const [c, d] = await Promise.all([db.get('config', 'contact'), dmca(db)]);
  return { ...contactFrom(c), copyright: d.agent.email, agent: agentText(d) };
};
