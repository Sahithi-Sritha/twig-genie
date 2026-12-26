import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { AppHeader } from '@/components/AppHeader';
import { MenuList } from '@/components/restaurants/MenuList';
import { getSessionUser } from '@/lib/auth/session';
import { toPublicUser } from '@/lib/auth/service';
import { getMenu } from '@/lib/commerce/restaurants';
import { CommerceError } from '@/lib/commerce/errors';
import { getDb } from '@/lib/db';

export const dynamic = 'force-dynamic';

export default async function MenuPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await getSessionUser();
  if (!user) redirect('/login');

  const { id } = await params;
  const db = await getDb();
  let menu;
  try {
    menu = await getMenu(db, user, id);
  } catch (err) {
    if (err instanceof CommerceError && err.code === 'RESTAURANT_NOT_FOUND') notFound();
    throw err;
  }

  const r = menu.restaurant;

  return (
    <div className="min-h-dvh">
      <AppHeader user={toPublicUser(user)} />
      <main className="mx-auto w-full max-w-6xl px-4 py-7 sm:px-6">
        <Link
          href="/restaurants"
          className="text-sm font-medium text-ink-soft transition-colors hover:text-ink"
        >
          ← All restaurants
        </Link>

        <header className="mt-4 flex flex-wrap items-end justify-between gap-5">
          <div className="min-w-0 max-w-2xl">
            <p className="font-mono text-[0.66rem] uppercase tracking-[0.14em] text-ink-soft">
              {r.cuisine} · {r.city} · {r.id}
            </p>
            <h1 className="mt-2 font-display text-4xl font-semibold tracking-tight sm:text-5xl">{r.name}</h1>
            {r.description && <p className="mt-3 text-[0.95rem] leading-relaxed text-ink-soft">{r.description}</p>}
          </div>
          <Link href="/app" className="btn btn-ghost text-sm">
            Ask Genie
          </Link>
        </header>

        <dl className="mt-6 flex flex-wrap gap-2">
          <div className="rounded-full border border-line bg-paper-3 px-3.5 py-1.5 text-xs">
            ★ <span className="font-semibold">{r.rating.toFixed(1)}</span>
          </div>
          <div className="rounded-full border border-line bg-paper-3 px-3.5 py-1.5 text-xs">
            ETA <span className="font-semibold">{r.eta_minutes} min</span>
          </div>
          <div className="rounded-full border border-line bg-paper-3 px-3.5 py-1.5 text-xs">
            <span className="font-semibold">{r.distance_km} km</span> away
          </div>
          <div className="rounded-full border border-line bg-paper-3 px-3.5 py-1.5 text-xs">{r.open_hours}</div>
          <div
            className={`rounded-full px-3.5 py-1.5 font-mono text-[0.66rem] uppercase tracking-[0.1em] ${
              r.is_open ? 'bg-leaf-deep/10 text-leaf' : 'bg-tomato-soft text-tomato'
            }`}
          >
            {r.is_open ? 'Open now' : 'Closed'}
          </div>
          <div className="rounded-full border border-line bg-paper-3 px-3.5 py-1.5 text-xs">
            <span className="font-semibold">{r.safe_dish_count}</span> of {menu.dishes.length} dishes safe for you
          </div>
        </dl>

        <div className="mt-7">
          <MenuList isOpen={r.is_open} dishes={menu.dishes} />
        </div>
      </main>
    </div>
  );
}
