import Link from 'next/link';
import { redirect } from 'next/navigation';
import { AppHeader } from '@/components/AppHeader';
import { getSessionUser } from '@/lib/auth/session';
import { toPublicUser } from '@/lib/auth/service';
import { searchRestaurants } from '@/lib/commerce/restaurants';
import { getDb } from '@/lib/db';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Restaurants: Twiggy Genie' };

const CUISINES = ['Biryani', 'Chinese', 'Desserts', 'Healthy', 'North Indian', 'Seafood', 'South Indian', 'Street Food'];

type SP = Record<string, string | string[] | undefined>;

function first(v?: string | string[]): string {
  return (Array.isArray(v) ? v[0] : v) ?? '';
}

export default async function RestaurantsPage({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await getSessionUser();
  if (!user) redirect('/login');

  const sp = await searchParams;
  const query = first(sp.q).trim();
  const cuisine = first(sp.cuisine);
  const open = first(sp.open) === 'all' ? 'all' : 'open';
  const maxPriceNum = Number(first(sp.max_price));
  const minRatingNum = Number(first(sp.min_rating));
  const maxPrice = Number.isFinite(maxPriceNum) && maxPriceNum > 0 ? maxPriceNum : undefined;
  const minRating = Number.isFinite(minRatingNum) && minRatingNum > 0 ? minRatingNum : undefined;

  const db = await getDb();
  const result = await searchRestaurants(db, user, {
    query: query || undefined,
    city: user.city,
    cuisine: cuisine || undefined,
    open_only: open !== 'all',
    max_dish_price: maxPrice,
    min_rating: minRating,
    limit: 20,
  });

  const hasFilters = Boolean(query || cuisine || open === 'all' || maxPrice || minRating);

  return (
    <div className="min-h-dvh">
      <AppHeader user={toPublicUser(user)} />
      <main className="mx-auto w-full max-w-6xl px-4 py-7 sm:px-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="font-mono text-[0.66rem] uppercase tracking-[0.14em] text-ink-soft">
              {user.city} · {user.diet === 'nonveg' ? 'non-veg' : user.diet}
              {user.allergens.length > 0 ? ` · no ${user.allergens.map((a) => a.replace(/_/g, ' ')).join(', ')}` : ''}
            </p>
            <h1 className="mt-2 font-display text-4xl font-semibold tracking-tight sm:text-5xl">Restaurants</h1>
            <p className="mt-2 max-w-[56ch] text-[0.95rem] text-ink-soft">
              Every dish is checked against your diet and allergens before you can add it. Closed kitchens cannot take orders.
            </p>
          </div>
          <Link href="/app" className="btn btn-ghost text-sm">
            Ask Genie instead
          </Link>
        </div>

        <form method="get" action="/restaurants" className="slip mt-7 grid gap-3 p-4 sm:grid-cols-[minmax(0,1.6fr)_repeat(4,minmax(0,1fr))_auto] sm:items-end sm:p-5">
          <div>
            <label htmlFor="f-q" className="mb-1.5 block text-xs font-medium text-ink-soft">
              Dish or restaurant
            </label>
            <input id="f-q" name="q" defaultValue={query} className="field" placeholder="biryani, dosa, Chaat Hub" />
          </div>
          <div>
            <label htmlFor="f-cuisine" className="mb-1.5 block text-xs font-medium text-ink-soft">
              Cuisine
            </label>
            <select id="f-cuisine" name="cuisine" defaultValue={cuisine} className="field">
              <option value="">All</option>
              {CUISINES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="f-open" className="mb-1.5 block text-xs font-medium text-ink-soft">
              Status
            </label>
            <select id="f-open" name="open" defaultValue={open} className="field">
              <option value="open">Open now</option>
              <option value="all">Open and closed</option>
            </select>
          </div>
          <div>
            <label htmlFor="f-max" className="mb-1.5 block text-xs font-medium text-ink-soft">
              Dish price up to (₹)
            </label>
            <input id="f-max" name="max_price" type="number" min={1} step={50} defaultValue={maxPrice ?? ''} className="field" placeholder="Any" />
          </div>
          <div>
            <label htmlFor="f-rating" className="mb-1.5 block text-xs font-medium text-ink-soft">
              Rating
            </label>
            <select id="f-rating" name="min_rating" defaultValue={minRating ? String(minRating) : ''} className="field">
              <option value="">Any</option>
              <option value="4">4.0+</option>
              <option value="4.3">4.3+</option>
              <option value="4.5">4.5+</option>
            </select>
          </div>
          <button type="submit" className="btn btn-primary py-3 text-sm sm:py-2.5">
            Filter
          </button>
        </form>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-2 text-sm text-ink-soft">
          <p>
            <strong className="font-semibold text-ink">{result.count}</strong> {result.count === 1 ? 'restaurant' : 'restaurants'} found
            {result.count > result.restaurants.length ? ` · showing the top ${result.restaurants.length}` : ''}
          </p>
          {hasFilters && (
            <Link href="/restaurants" className="font-medium text-leaf underline decoration-turmeric decoration-2 underline-offset-4 hover:text-leaf-deep">
              Clear filters
            </Link>
          )}
        </div>

        {result.restaurants.length === 0 ? (
          <div className="mt-6 rounded-3xl border border-dashed border-line bg-paper-3 px-6 py-12 text-center">
            <p className="font-display text-2xl font-semibold">No matches.</p>
            <p className="mx-auto mt-2 max-w-[48ch] text-sm text-ink-soft">
              {result.note ?? 'Try a wider price, a different cuisine, or show closed restaurants too.'}
            </p>
            <div className="mt-5 flex justify-center gap-2">
              <Link href="/restaurants" className="btn btn-ghost text-sm">
                Reset filters
              </Link>
              <Link href="/app" className="btn btn-primary text-sm">
                Ask Genie
              </Link>
            </div>
          </div>
        ) : (
          <ul className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {result.restaurants.map((r) => (
              <li key={r.id} className="min-w-0">
                <Link
                  href={`/restaurants/${r.id}`}
                  className="slip group flex h-full flex-col p-5 transition-transform duration-200 hover:-translate-y-0.5"
                >
                  <div className="flex items-center justify-between gap-3">
                    <span className="font-mono text-[0.66rem] uppercase tracking-[0.12em] text-ink-soft">{r.cuisine}</span>
                    <span
                      className={`rounded-full px-2 py-0.5 font-mono text-[0.62rem] uppercase tracking-[0.1em] ${
                        r.is_open ? 'bg-leaf-deep/10 text-leaf' : 'bg-tomato-soft text-tomato'
                      }`}
                    >
                      {r.is_open ? 'Open' : 'Closed'}
                    </span>
                  </div>
                  <h2 className="mt-2 font-display text-xl font-semibold leading-tight group-hover:text-leaf">{r.name}</h2>
                  <p className="mt-1 text-xs text-ink-soft">
                    ★ {r.rating.toFixed(1)} · {r.eta_minutes} min · {r.distance_km} km · {r.open_hours}
                  </p>

                  {r.matching_dishes && r.matching_dishes.length > 0 && (
                    <ul className="mt-3 space-y-1 border-t border-dashed border-line pt-3 text-[0.85rem]">
                      {r.matching_dishes.slice(0, 3).map((d) => (
                        <li key={d.id} className="flex items-baseline justify-between gap-3">
                          <span className="truncate">{d.name}</span>
                          <span className="shrink-0 font-mono text-xs text-ink-soft">₹{d.price}</span>
                        </li>
                      ))}
                    </ul>
                  )}

                  <div className="mt-auto flex items-center justify-between gap-2 pt-4 text-xs">
                    <span className="font-mono text-[0.66rem] text-ink-soft">{r.safe_dish_count ?? 0} dishes safe for you</span>
                    <span className="font-medium text-leaf">View menu →</span>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </main>
    </div>
  );
}
