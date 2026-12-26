'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { DishView } from '@/lib/commerce/restaurants';

function dietLabel(vegType: string): string {
  return vegType === 'veg' ? 'Veg' : vegType === 'egg' ? 'Egg' : vegType === 'nonveg' ? 'Non-veg' : vegType;
}

function allergenLabel(a: string): string {
  return a.replace(/_/g, ' ');
}

function violationLabel(code: string): string {
  if (code === 'ALLERGEN_VIOLATION') return 'Contains your allergen';
  if (code === 'DIET_VIOLATION') return 'Not in your diet';
  return code.replace(/_/g, ' ');
}

function DietMark({ vegType }: { vegType: string }) {
  const color = vegType === 'veg' ? 'border-leaf' : vegType === 'egg' ? 'border-turmeric' : 'border-tomato';
  const dot = vegType === 'veg' ? 'bg-leaf' : vegType === 'egg' ? 'bg-turmeric' : 'bg-tomato';
  return (
    <span aria-hidden="true" className={`grid h-4 w-4 shrink-0 place-items-center rounded-[3px] border ${color}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${dot}`} />
    </span>
  );
}

export function MenuList({ isOpen, dishes }: { isOpen: boolean; dishes: DishView[] }) {
  const router = useRouter();
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [conflict, setConflict] = useState<{ dishId: string; text: string } | null>(null);
  const [onlySafe, setOnlySafe] = useState(true);

  const safeCount = useMemo(() => dishes.filter((d) => d.safe_for_user).length, [dishes]);
  const visible = useMemo(() => (onlySafe ? dishes.filter((d) => d.safe_for_user) : dishes), [dishes, onlySafe]);

  async function add(dishId: string, replace = false) {
    if (pendingId) return;
    setPendingId(dishId);
    setMessage(null);
    try {
      const res = await fetch('/api/cart/items', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dish_id: dishId, qty: 1, replace_cart: replace || undefined }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        added?: { name: string };
        error?: { code?: string; message?: string };
      };
      if (res.ok && data.ok) {
        setConflict(null);
        setMessage({ kind: 'ok', text: `${data.added?.name ?? dishId} added to your cart.` });
        router.refresh();
      } else if (data.error?.code === 'CART_RESTAURANT_CONFLICT') {
        setConflict({ dishId, text: data.error.message ?? 'Your cart has items from another restaurant.' });
      } else {
        setMessage({ kind: 'error', text: data.error?.message ?? 'Could not add that dish.' });
      }
    } catch {
      setMessage({ kind: 'error', text: 'Could not reach Twiggy. Try again.' });
    } finally {
      setPendingId(null);
    }
  }

  if (!isOpen) {
    return (
      <div className="rounded-2xl border border-tomato/30 bg-tomato-soft px-4 py-3 text-sm text-ink">
        This restaurant is closed right now. You can read the menu, but dishes cannot be added to a cart until it opens.
      </div>
    );
  }

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-full border border-line bg-paper-3 p-1" role="tablist" aria-label="Menu filter">
          <button
            type="button"
            role="tab"
            aria-selected={onlySafe}
            onClick={() => setOnlySafe(true)}
            className={`rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors duration-150 ${
              onlySafe ? 'bg-leaf-deep text-paper-3' : 'text-ink-soft hover:text-ink'
            }`}
          >
            Safe for me ({safeCount})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={!onlySafe}
            onClick={() => setOnlySafe(false)}
            className={`rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors duration-150 ${
              !onlySafe ? 'bg-leaf-deep text-paper-3' : 'text-ink-soft hover:text-ink'
            }`}
          >
            Full menu ({dishes.length})
          </button>
        </div>
        <Link
          href="/cart"
          className="text-sm font-medium text-leaf underline decoration-turmeric decoration-2 underline-offset-4 hover:text-leaf-deep"
        >
          View cart →
        </Link>
      </div>

      {conflict && (
        <div role="alert" className="mt-4 rounded-2xl border border-turmeric/60 bg-paper-2 px-4 py-3 text-sm text-ink">
          <p>{conflict.text}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => add(conflict.dishId, true)}
              disabled={pendingId !== null}
              className="btn btn-primary px-4 py-2 text-sm disabled:opacity-50"
            >
              {pendingId ? 'Replacing…' : 'Start a new cart here'}
            </button>
            <button type="button" onClick={() => setConflict(null)} className="btn btn-ghost px-4 py-2 text-sm">
              Keep my cart
            </button>
          </div>
        </div>
      )}

      {message && (
        <p
          role={message.kind === 'error' ? 'alert' : 'status'}
          className={`mt-4 rounded-2xl px-4 py-3 text-sm ${
            message.kind === 'error' ? 'border border-tomato/40 bg-tomato-soft text-ink' : 'border border-leaf/30 bg-paper-2 text-ink'
          }`}
        >
          {message.text}{' '}
          {message.kind === 'ok' && (
            <Link href="/cart" className="font-medium text-leaf underline decoration-turmeric decoration-2 underline-offset-4">
              Open cart
            </Link>
          )}
        </p>
      )}

      <ul className="mt-5 divide-y divide-line-soft overflow-hidden rounded-3xl border border-line bg-paper-3">
        {visible.map((d) => {
          const blocked = !d.safe_for_user;
          return (
            <li key={d.id} className={`flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between ${blocked ? 'bg-paper-2/50' : ''}`}>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <DietMark vegType={d.veg_type} />
                  <p className="font-medium leading-snug">{d.name}</p>
                  {d.jain_friendly && (
                    <span className="rounded-full border border-line bg-paper px-2 py-0.5 font-mono text-[0.6rem] uppercase tracking-[0.08em] text-ink-soft">
                      Jain
                    </span>
                  )}
                </div>
                <p className="mt-1.5 pl-6 font-mono text-[0.68rem] text-ink-soft">
                  {dietLabel(d.veg_type)} · spice {d.spice_level}/5 · prep {d.prep_minutes} min · ★ {d.rating.toFixed(1)}
                  {d.allergens.length > 0 ? ` · ${d.allergens.map(allergenLabel).join(', ')}` : ' · no listed allergens'}
                </p>
                {blocked && (
                  <div className="mt-2 flex flex-wrap gap-1.5 pl-6">
                    {(d.violations ?? []).map((v) => (
                      <span
                        key={v}
                        className="rounded-full border border-tomato/40 bg-tomato-soft px-2 py-0.5 font-mono text-[0.6rem] uppercase tracking-[0.08em] text-ink"
                      >
                        {violationLabel(v)}
                      </span>
                    ))}
                  </div>
                )}
              </div>
              <div className="flex shrink-0 items-center gap-3 pl-6 sm:pl-0">
                <span className="w-14 text-right font-mono text-sm">₹{d.price}</span>
                {blocked ? (
                  <span className="inline-flex h-9 items-center rounded-full border border-line px-4 text-xs font-medium text-ink-soft">
                    Blocked for you
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => add(d.id)}
                    disabled={pendingId !== null}
                    className="btn btn-primary h-9 px-4 py-0 text-sm disabled:opacity-50"
                  >
                    {pendingId === d.id ? 'Adding…' : 'Add'}
                  </button>
                )}
              </div>
            </li>
          );
        })}
        {visible.length === 0 && (
          <li className="px-5 py-8 text-center text-sm text-ink-soft">
            No dishes match this filter. Show the full menu to see what is on offer.
          </li>
        )}
      </ul>
      <p className="mt-3 text-xs leading-relaxed text-ink-soft">
        Prices are per dish. A flat ₹25 delivery fee is added at checkout. Genie uses the same checks when it orders for you.
      </p>
    </div>
  );
}
