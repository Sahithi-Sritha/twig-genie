'use client';

import { useState } from 'react';
import type { PublicUser } from '@/lib/auth/service';
import type { CartView } from '@/lib/commerce/cart';
import type { OrderView } from '@/lib/commerce/orders';
import { OrderTracker } from './OrderTracker';

function dietLabel(diet: string): string {
  return diet === 'nonveg' ? 'Non-veg' : diet === 'veg' ? 'Veg' : diet === 'jain' ? 'Jain' : diet === 'eggetarian' ? 'Eggetarian' : diet;
}

function allergenLabel(a: string): string {
  return a.replace(/_/g, ' ');
}

export function CartPanel({
  user,
  cart,
  warnings,
  liveOrderId,
  liveOrder,
  onRefresh,
  onOpenProfile,
  onOrderUpdate,
}: {
  user: PublicUser;
  cart: CartView | null;
  warnings: string[];
  liveOrderId: string | null;
  liveOrder: OrderView | null;
  onRefresh: () => Promise<void>;
  onOpenProfile: () => void;
  onOrderUpdate: (order: OrderView) => void;
}) {
  const [busyDish, setBusyDish] = useState<string | null>(null);
  const [clearing, setClearing] = useState(false);
  const [creatingGroup, setCreatingGroup] = useState(false);
  const [groupUrl, setGroupUrl] = useState('');
  const [panelError, setPanelError] = useState('');

  async function startGroupOrder() {
    if (creatingGroup || !cart?.restaurant) return;
    setCreatingGroup(true);
    setPanelError('');
    try {
      const res = await fetch('/api/group', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ restaurant_id: cart.restaurant.id }),
      });
      const data = (await res.json()) as { ok?: boolean; url?: string; error?: { message?: string } };
      if (!res.ok || !data.ok || !data.url) {
        setPanelError(data.error?.message ?? 'Could not create group order link.');
      } else {
        setGroupUrl(data.url);
      }
    } catch {
      setPanelError('Could not reach Twiggy. Try again.');
    } finally {
      setCreatingGroup(false);
    }
  }

  async function removeItem(dishId: string) {
    if (busyDish) return;
    setBusyDish(dishId);
    setPanelError('');
    try {
      const res = await fetch('/api/cart/items', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dish_id: dishId, qty: 0 }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: { message?: string } };
      if (!res.ok || !data.ok) setPanelError(data.error?.message ?? 'Could not remove that dish.');
      await onRefresh();
    } catch {
      setPanelError('Could not reach Twiggy. Try again.');
    } finally {
      setBusyDish(null);
    }
  }

  async function clearAll() {
    if (clearing) return;
    setClearing(true);
    setPanelError('');
    try {
      await fetch('/api/cart', { method: 'DELETE' });
      await onRefresh();
    } catch {
      setPanelError('Could not clear the cart. Try again.');
    } finally {
      setClearing(false);
    }
  }

  const items = cart?.items ?? [];

  return (
    <>
      {liveOrderId && (
        <OrderTracker key={liveOrderId} orderId={liveOrderId} initialOrder={liveOrder} onUpdate={onOrderUpdate} />
      )}

      <div className="slip overflow-hidden">
        <div className="flex items-start justify-between gap-3 border-b border-line-soft px-5 py-4">
          <div>
            <p className="font-mono text-[0.66rem] uppercase tracking-[0.14em] text-ink-soft">Your order</p>
            <p className="mt-1 font-display text-xl font-semibold leading-tight">
              {cart?.restaurant ? cart.restaurant.name : 'Nothing yet'}
            </p>
            {cart?.restaurant && (
              <p className="mt-0.5 text-xs text-ink-soft">
                {cart.restaurant.cuisine} · {cart.restaurant.city}
                {!cart.restaurant.is_open && <span className="text-tomato"> · closed</span>}
              </p>
            )}
          </div>
          {cart?.restaurant && (
            <button type="button" onClick={clearAll} disabled={clearing} className="shrink-0 text-xs font-medium text-ink-soft underline decoration-line underline-offset-4 transition-colors hover:text-tomato">
              {clearing ? 'Clearing…' : 'Clear'}
            </button>
          )}
        </div>

        {items.length === 0 ? (
          <div className="px-5 py-6">
            <p className="text-sm leading-relaxed text-ink-soft">
              Your cart is empty. Ask Genie for a dish, a cuisine or a budget on the left. You will see the full preview here before anything is placed.
            </p>
          </div>
        ) : (
          <div className="px-5 py-4">
            <ul className="space-y-3">
              {items.map((item) => (
                <li key={item.dish_id} className="flex items-start justify-between gap-3 text-[0.92rem]">
                  <div className="min-w-0">
                    <p className="leading-snug">
                      <span className="font-mono text-xs text-tomato">{item.qty} ×</span> {item.name}
                    </p>
                    <p className="mt-0.5 font-mono text-[0.66rem] text-ink-soft">
                      {item.veg_type === 'veg' ? 'veg' : item.veg_type} · spice {item.spice_level}/5
                      {item.allergens.length > 0 ? ` · ${item.allergens.map(allergenLabel).join(', ')}` : ' · no listed allergens'}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <span className="font-mono text-sm">₹{item.line_total}</span>
                    <button
                      type="button"
                      aria-label={`Remove ${item.name} from cart`}
                      onClick={() => removeItem(item.dish_id)}
                      disabled={busyDish === item.dish_id}
                      className="grid h-6 w-6 place-items-center rounded-full border border-line text-ink-soft transition-colors duration-150 hover:border-tomato hover:text-tomato active:scale-95 disabled:opacity-40"
                    >
                      <svg viewBox="0 0 12 12" className="h-2.5 w-2.5" aria-hidden="true" fill="none">
                        <path d="M2.5 2.5l7 7m0-7l-7 7" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                      </svg>
                    </button>
                  </div>
                </li>
              ))}
            </ul>

            <div className="mt-4 space-y-1.5 border-t border-dashed border-line pt-3 text-sm">
              <div className="flex justify-between text-ink-soft">
                <span>Subtotal</span>
                <span className="font-mono">₹{cart?.subtotal ?? 0}</span>
              </div>
              <div className="flex justify-between text-ink-soft">
                <span>Delivery</span>
                <span className="font-mono">₹{cart?.delivery_fee ?? 0}</span>
              </div>
              <div className="flex justify-between pt-1 font-display text-lg font-semibold">
                <span>Total</span>
                <span>₹{cart?.total ?? 0}</span>
              </div>
              {cart && cart.eta_minutes > 0 && (
                <p className="pt-1 font-mono text-[0.68rem] text-ink-soft">ETA about {cart.eta_minutes} min · {user.address}</p>
              )}
            </div>

            {cart?.high_value && (
              <p className="mt-3 rounded-xl border border-tomato/30 bg-tomato-soft px-3 py-2 text-xs leading-relaxed text-ink">
                Above ₹2,000: this order needs a second yes before it can be placed.
              </p>
            )}

            {warnings.filter((w) => !w.includes('₹2000')).length > 0 && (
              <ul className="mt-2 space-y-1">
                {warnings
                  .filter((w) => !w.includes('₹2000'))
                  .map((w) => (
                    <li key={w} className="text-xs leading-relaxed text-ink-soft">
                      {w}
                    </li>
                  ))}
              </ul>
            )}

            {panelError && (
              <p role="alert" className="mt-3 text-xs text-tomato">
                {panelError}
              </p>
            )}

            <p className="mt-3 text-xs leading-relaxed text-ink-soft">
              Nothing is ordered from this panel. Say yes to Genie in the chat and the order is placed with your preview id.
            </p>

            {cart?.restaurant && (
              <div className="mt-3 border-t border-dashed border-line pt-3">
                <button
                  type="button"
                  onClick={startGroupOrder}
                  disabled={creatingGroup}
                  className="btn btn-ghost w-full py-2 text-xs"
                >
                  {creatingGroup ? 'Creating share link…' : 'Start group order (share link)'}
                </button>
                {groupUrl && (
                  <a
                    href={groupUrl}
                    className="mt-2 block break-all rounded-lg bg-paper-2 px-3 py-2 font-mono text-[0.68rem] text-leaf underline underline-offset-4"
                  >
                    {groupUrl}
                  </a>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      <div className="rounded-2xl border border-line bg-paper-2/50 px-5 py-4">
        <div className="flex items-center justify-between gap-3">
          <p className="font-mono text-[0.66rem] uppercase tracking-[0.14em] text-ink-soft">Ordering as</p>
          <button type="button" onClick={onOpenProfile} className="text-xs font-medium text-leaf underline decoration-turmeric decoration-2 underline-offset-4 transition-colors hover:text-leaf-deep">
            Edit profile
          </button>
        </div>
        <p className="mt-2 text-sm font-medium">
          {user.name} · {dietLabel(user.diet)} · budget ₹{user.budget}
        </p>
        <p className="mt-1 text-xs leading-relaxed text-ink-soft">
          {user.allergens.length > 0 ? `Allergens blocked in code: ${user.allergens.map(allergenLabel).join(', ')}.` : 'No allergens on file.'} Delivery: {user.address}, {user.city}.
        </p>
      </div>
    </>
  );
}
