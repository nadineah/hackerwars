'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { EyeIcon, GearIcon, LibraryIcon, PageIcon, SparkleIcon } from '../../../src/sidepanel/Icons';

const ICONS = { explore: PageIcon, library: LibraryIcon, publish: SparkleIcon, moderation: EyeIcon, account: GearIcon };

/** The pages, as tabs like the extension's. */
export default function Nav({ links }: { links: { href: string; label: string; icon: keyof typeof ICONS; count?: number }[] }) {
  const path = usePathname();
  return (
    <nav className="nav" aria-label="Main">
      {links.map(({ href, label, icon, count }) => {
        const Icon = ICONS[icon];
        // (a theme's own page belongs to exploring)
        const here = path === href || path.startsWith(`${href}/`) || (icon === 'explore' && /^\/(themes\/[^/]+|creators\/[^/]+)$/.test(path));
        return (
          <Link key={href} href={href} aria-current={here ? 'page' : undefined}>
            <Icon size={19} />
            <span>{label}</span>
            {!!count && (
              <span className="nav-count" aria-label={`${count} new`}>
                {count > 9 ? '9+' : count}
              </span>
            )}
          </Link>
        );
      })}
    </nav>
  );
}
