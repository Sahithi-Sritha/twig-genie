'use client';

import { useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { Wordmark } from '@/components/Logo';
import type { PublicUser } from '@/lib/auth/service';

const NAV: { href: string; label: string }[] = [
  { href: '/app', label: 'Genie' },
  { href: '/restaurants', label: 'Restaurants' },
  { href: '/cart', label: 'Cart' },
  { href: '/orders', label: 'Orders' },
  { href: '/profile', label: 'Profile' },
  { href: '/developers', label: 'Developers' },
];

export function AppHeader({ user }: { user: PublicUser }) {
  const pathname = usePathname();
  const router = useRouter();
  const [leaving, setLeaving] = useState(false);
  const firstName = user.name.split(' ')[0] || 'there';

  async function logout() {
    if (leaving) return;
    setLeaving(true);
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
    } finally {
      router.replace('/');
      router.refresh();
    }
  }

  return (
    <header className="sticky top-0 z-30 border-b border-line bg-paper/95 backdrop-blur-sm">
      <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <Link href="/" aria-label="Twiggy Genie home">
          <Wordmark />
        </Link>
        <div className="flex items-center gap-1.5 sm:gap-3">
          <span className="hidden text-sm text-ink-soft sm:inline">
            {user.city} · {user.diet === 'nonveg' ? 'non-veg' : user.diet}
          </span>
          <button
            type="button"
            onClick={logout}
            disabled={leaving}
            className="rounded-full px-2.5 py-1.5 text-sm text-ink-soft transition-colors duration-150 hover:text-ink disabled:opacity-50"
          >
            {leaving ? 'Leaving…' : 'Log out'}
          </button>
        </div>
      </div>
      <nav
        aria-label="App pages"
        className="scroll-thin mx-auto flex w-full max-w-6xl items-center gap-1 overflow-x-auto px-4 pb-2.5 sm:px-6"
      >
        {NAV.map((item) => {
          const active = pathname === item.href || (item.href !== '/app' && pathname.startsWith(`${item.href}/`));
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? 'page' : undefined}
              className={`shrink-0 rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors duration-150 ${
                active ? 'bg-leaf-deep text-paper-3' : 'text-ink-soft hover:bg-paper-2 hover:text-ink'
              }`}
            >
              {item.label}
            </Link>
          );
        })}
        <span className="ml-auto hidden shrink-0 pl-4 font-mono text-[0.66rem] uppercase tracking-[0.12em] text-ink-soft md:inline">
          {firstName}
        </span>
      </nav>
    </header>
  );
}
