'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ChartIcon, EyeIcon, GearIcon, LibraryIcon, PageIcon, SparkleIcon } from '../../../src/sidepanel/Icons';

const ICONS = { explore: PageIcon, library: LibraryIcon, publish: SparkleIcon, moderation: EyeIcon, dashboard: ChartIcon, account: GearIcon };

/** The pages, as tabs like the extension's. */
export default function Nav({ links }: { links: { href: string; label: string; icon: keyof typeof ICONS; count?: number; /** A page outside this app (the admin dashboard): an ordinary link, loaded whole. */ outside?: boolean }[] }) {
  const path = usePathname();
  return (
    <nav className="nav" aria-label="Main">
      {links.map(({ href, label, icon, count, outside }) => {
        const Icon = ICONS[icon];
        if (outside)
          return (
            <a key={href} href={href}>
              <Icon size={19} />
              <span>{label}</span>
            </a>
          );
        // (a theme's own page, a maker's and a collection's belong to exploring)
        const here = path === href || path.startsWith(`${href}/`) || (icon === 'explore' && /^\/(themes\/[^/]+|creators\/[^/]+|collections(\/[^/]+)?)$/.test(path));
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
