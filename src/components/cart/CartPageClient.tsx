'use client';

import { useState } from 'react';
import Link from 'next/link';
import type { PublicUser } from '@/lib/auth/service';
import type { CartView } from '@/lib/commerce/cart';

function allergenLabel(a: string): string {
  return a.replace(/_/g, ' ');
}

export function CartPageClient({
  user,
  initialCart,
  initialWarnings,
}: {
  user: PublicUser;
  initialCart: CartView;
  initialWarnings: string[];
}) {
  const [cart, setCart] = useState<CartView>(initialCart);
  const [warnings, setWarnings] = useState<string[]>(initialWarnings);
  const [pending, setPending] = useState<string | null>(null);
  const [clearing, setClearing] = useState(false);
  const [error, setError] = useState('');

  async function reload() {
    const res = await fetch('/api/cart', { cache: 'no-store' });
    const data = (await res.json()) as { ok?: boolean; cart?: CartView; warnings?: string[] };
    if (data.ok && data.cart) {
      setCart(data.cart);
      setWarnings(data.warnings ?? []);
    }
  }

  /**
   * The API only adds (positive qty) or removes (qty 0). To lower a line from
   * one amount to another, remove it first and add the wanted count back.
   */
  async function setQty(dishId: string, current: number, target: number) {
    if (pending) return;
    setPending(dishId);
    setError('');
    try {
      if (target < current) {
        const del = await fetch('/api/cart/items', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ dish_id: dishId, qty: 0 }),
        });
        const delData = (await del.json()) as { ok?: boolean; error?: { message?: string } };
        if (!del.ok || !delData.ok) setError(delData.error?.message ?? 'Could not update the cart.');
        if (target > 0) {
          const add = await fetch('/api/cart/items', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ dish_id: dishId, qty: target }),
          });
          const addData = (await add.json()) as { ok?: boolean; error?: { message?: string } };
          if (!add.ok || !addData.ok) setError(addData.error?.message ?? 'Could not update the cart.');
        }
      } else {
        const add = await fetch('/api/cart/items', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ dish_id: dishId, qty: target - current }),
        });
        const addData = (await add.json()) as { ok?: boolean; error?: { message?: string } };
        if (!add.ok || !addData.ok) setError(addData.error?.message ?? 'Could not update the cart.');
      }
      await reload();
    } catch {
      setError('Could not reach Twiggy. Try again.');
    } finally {
      setPending(null);
    }
  }

  async function clearAll() {
    if (clearing) return;
    setClearing(true);
    setError('');
    try {
      const res = await fetch('/api/cart', { method: 'DELETE' });
      const data = (await res.json()) as { ok?: boolean; cart?: CartView };
      if (data.ok && data.cart) setCart(data.cart);
      setWarnings([]);
      await reload();
    } catch {
      setError('Could not clear the cart. Try again.');
    } finally {
      setClearing(false);
    }
  }

  const items = cart.items;
  const restaurant = cart.restaurant;

  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-7 sm:px-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-mono text-[0.66rem] uppercase tracking-[0.14em] text-ink-soft">Checkout</p>
          <h1 className="mt-2 font-display text-4xl font-semibold tracking-tight sm:text-5xl">Your cart</h1>
          <p className="mt-2 max-w-[56ch] text-[0.95rem] text-ink-soft">
            One order comes from one kitchen. Genie uses this exact cart when you ask it to preview and place the order.
          </p>
        </div>
        <Link href="/restaurants" className="btn btn-ghost text-sm">
          Add more dishes
        </Link>
      </div>

      {items.length === 0 ? (
        <div className="mt-7 rounded-3xl border border-dashed border-line bg-paper-3 px-6 py-14 text-center">
          <p className="font-display text-2xl font-semibold">Nothing in the cart yet.</p>
          <p className="mx-auto mt-2 max-w-[46ch] text-sm text-ink-soft">
            Pick a restaurant and add a dish, or tell Genie what you want in the chat. You will always see the full preview before anything is placed.
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-2">
            <Link href="/restaurants" className="btn btn-primary text-sm">
              Browse restaurants
            </Link>
            <Link href="/app" className="btn btn-ghost text-sm">
              Ask Genie
            </Link>
          </div>
        </div>
      ) : (
        <div className="mt-7 grid gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
          <section className="slip overflow-hidden" aria-label="Cart items">
            <div className="flex items-start justify-between gap-3 border-b border-line-soft px-5 py-4">
              <div>
                <p className="font-mono text-[0.66rem] uppercase tracking-[0.14em] text-ink-soft">Kitchen</p>
                <p className="mt-1 font-display text-xl font-semibold leading-tight">
                  {restaurant ? (
                    <Link href={`/restaurants/${restaurant.id}`} className="hover:text-leaf">
                      {restaurant.name}
                    </Link>
                  ) : (
                    'No restaurant yet'
                  )}
                </p>
                {restaurant && (
                  <p className="mt-0.5 text-xs text-ink-soft">
                    {restaurant.cuisine} · {restaurant.city}
                    {!restaurant.is_open && <span className="text-tomato"> · closed</span>}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={clearAll}
                disabled={clearing}
                className="shrink-0 text-xs font-medium text-ink-soft underline decoration-line underline-offset-4 transition-colors hover:text-tomato disabled:opacity-50"
              >
                {clearing ? 'Clearing…' : 'Clear cart'}
              </button>
            </div>

            <ul className="divide-y divide-line-soft">
              {items.map((item) => (
                <li key={item.dish_id} className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <p className="leading-snug">
                      <span className="font-mono text-xs text-tomato">{item.qty} ×</span> <span className="font-medium">{item.name}</span>
                    </p>
                    <p className="mt-1 font-mono text-[0.66rem] text-ink-soft">
                      {item.veg_type === 'veg' ? 'veg' : item.veg_type} · spice {item.spice_level}/5 · prep {item.prep_minutes} min
                      {item.allergens.length > 0 ? ` · ${item.allergens.map(allergenLabel).join(', ')}` : ' · no listed allergens'}
                    </p>
                    <p className="mt-1 font-mono text-[0.66rem] text-ink-soft">₹{item.unit_price} each</p>
                  </div>
                  <div className="flex shrink-0 items-center gap-3">
                    <div className="inline-flex items-center rounded-full border border-line bg-paper">
                      <button
                        type="button"
                        aria-label={`One less ${item.name}`}
                        onClick={() => setQty(item.dish_id, item.qty, item.qty - 1)}
                        disabled={pending !== null}
                        className="grid h-8 w-8 place-items-center rounded-full text-ink transition-colors hover:text-tomato disabled:opacity-40"
                      >
                        −
                      </button>
                      <span className="w-6 text-center font-mono text-sm">{item.qty}</span>
                      <button
                        type="button"
                        aria-label={`One more ${item.name}`}
                        onClick={() => setQty(item.dish_id, item.qty, item.qty + 1)}
                        disabled={pending !== null || item.qty >= 20}
                        className="grid h-8 w-8 place-items-center rounded-full text-ink transition-colors hover:text-leaf disabled:opacity-40"
                      >
                        +
                      </button>
                    </div>
                    <span className="w-14 text-right font-mono text-sm">₹{item.line_total}</span>
                    <button
                      type="button"
                      aria-label={`Remove ${item.name} from cart`}
                      onClick={() => setQty(item.dish_id, item.qty, 0)}
                      disabled={pending !== null}
                      className="grid h-7 w-7 place-items-center rounded-full border border-line text-ink-soft transition-colors duration-150 hover:border-tomato hover:text-tomato active:scale-95 disabled:opacity-40"
                    >
                      <svg viewBox="0 0 12 12" className="h-2.5 w-2.5" aria-hidden="true" fill="none">
                        <path d="M2.5 2.5l7 7m0-7l-7 7" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                      </svg>
                    </button>
                  </div>
                </li>
              ))}
            </ul>

            {error && (
              <p role="alert" className="mx-5 mb-4 rounded-xl border border-tomato/40 bg-tomato-soft px-3.5 py-2.5 text-sm text-ink">
                {error}
              </p>
            )}
          </section>

          <aside className="space-y-4">
            <div className="slip p-5">
              <p className="font-mono text-[0.66rem] uppercase tracking-[0.14em] text-ink-soft">Summary</p>
              <dl className="mt-4 space-y-1.5 text-sm">
                <div className="flex justify-between text-ink-soft">
                  <dt>Subtotal ({cart.item_count} {cart.item_count === 1 ? 'item' : 'items'})</dt>
                  <dd className="font-mono">₹{cart.subtotal}</dd>
                </div>
                <div className="flex justify-between text-ink-soft">
                  <dt>Delivery</dt>
                  <dd className="font-mono">₹{cart.delivery_fee}</dd>
                </div>
                <div className="flex justify-between border-t border-dashed border-line pt-2 font-display text-lg font-semibold">
                  <dt>Total</dt>
                  <dd>₹{cart.total}</dd>
                </div>
              </dl>
              {cart.eta_minutes > 0 && (
                <p className="mt-3 font-mono text-[0.68rem] text-ink-soft">
                  ETA about {cart.eta_minutes} min · {user.address}, {user.city}
                </p>
              )}

              {cart.high_value && (
                <p className="mt-4 rounded-xl border border-tomato/30 bg-tomato-soft px-3 py-2 text-xs leading-relaxed text-ink">
                  Above ₹2,000: this order needs a second yes before it can be placed.
                </p>
              )}

              {warnings.filter((w) => !w.includes('₹2000')).length > 0 && (
                <ul className="mt-3 space-y-1">
                  {warnings
                    .filter((w) => !w.includes('₹2000'))
                    .map((w) => (
                      <li key={w} className="text-xs leading-relaxed text-ink-soft">
                        {w}
                      </li>
                    ))}
                </ul>
              )}

              <Link href="/app" className="btn btn-tomato mt-5 w-full py-3">
                Place with Genie
              </Link>
              <p className="mt-3 text-xs leading-relaxed text-ink-soft">
                Nothing is ordered from this page. Tell Genie in the chat to place this order: it shows the preview, asks for your yes, and only then calls place_order.
              </p>
            </div>

            <div className="rounded-2xl border border-line bg-paper-2/50 px-5 py-4">
              <p className="font-mono text-[0.66rem] uppercase tracking-[0.14em] text-ink-soft">Guardrails on</p>
              <p className="mt-2 text-xs leading-relaxed text-ink-soft">
                {user.allergens.length > 0
                  ? `Blocked for you: ${user.allergens.map(allergenLabel).join(', ')}.`
                  : 'No allergens on file.'}{' '}
                Diet: {user.diet === 'nonveg' ? 'non-veg' : user.diet}. Default budget: ₹{user.budget}.
              </p>
            </div>
          </aside>
        </div>
      )}
    </main>
  );
}
