'use server';

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { saveDmca } from '@/lib/dmca';
import { db } from '@/lib/server';
import { requireUserOrThrow } from '@/lib/session';

const field = (fd: FormData, k: string) => String(fd.get(k) ?? '');

/** The DMCA agent and registration, as an admin entered them (lib/dmca.ts checks each field). */
export async function saveDmcaAction(fd: FormData): Promise<void> {
  const user = await requireUserOrThrow();
  const today = new Date().toISOString().slice(0, 10);
  const postal = (p: string) => ({ street: field(fd, `${p}.street`), city: field(fd, `${p}.city`), state: field(fd, `${p}.state`), zip: field(fd, `${p}.zip`), country: field(fd, `${p}.country`) });
  await saveDmca(db(), user.id, {
    provider: { legalName: field(fd, 'provider.legalName'), ...postal('provider') },
    agent: { name: field(fd, 'agent.name'), organization: field(fd, 'agent.organization'), phone: field(fd, 'agent.phone'), email: field(fd, 'agent.email'), ...postal('agent') },
    registration: {
      number: field(fd, 'registration.number'),
      effectiveDate: field(fd, 'registration.effectiveDate'),
      status: field(fd, 'registration.status'),
      // (ticking "I checked the directory today" records today)
      verifiedOn: fd.get('checkedToday') === 'on' ? today : field(fd, 'registration.verifiedOn'),
      renewBy: field(fd, 'registration.renewBy'),
      alternateNames: field(fd, 'registration.alternateNames').split(/\r?\n|,/).map((n) => n.trim()).filter(Boolean),
      directoryUrl: field(fd, 'registration.directoryUrl'),
    },
    notes: field(fd, 'notes'),
  });
  revalidatePath('/copyright');
  revalidatePath('/moderation/dmca');
  redirect('/moderation/dmca?saved=1');
}
