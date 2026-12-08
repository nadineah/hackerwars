import { contactFrom, type Contact } from '../../../server/src/core/contact';
import type { Reads } from './db';

/** Where people can write to us, as set in the admin dashboard. */
export const contact = async (db: Reads): Promise<Contact> => contactFrom(await db.get('config', 'contact'));
