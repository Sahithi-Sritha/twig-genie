'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { GroupOrderView } from '@/lib/commerce/groupOrders';

type MenuItem = {
  id: string;
  name: string;
  price: number;
  veg_type: string;
  spice_level: number;
};

export function GroupOrderClient({
  initialGroup,
  menu,
}: {
  initialGroup: GroupOrderView;
  menu: MenuItem[];
}) {
  const router = useRouter();
  const [group, setGroup] = useState<GroupOrderView>(initialGroup);
  const [name, setName] = useState('');
  const [dishId, setDishId] = useState(menu[0]?.id ?? '');
  const [qty, setQty] = useState(1);
  const [busy, setBusy] = useState(false);
  const [importing, setImporting] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');

  async function addItem(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim() || !dishId || busy) return;
    setBusy(true);
    setError('');
    setNote('');
    try {
      const res = await fetch(`/api/group/${group.code}/items`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ participant_name: name.trim(), dish_id: dishId, qty }),
      });
      const data = (await res.json()) as { ok?: boolean; group?: GroupOrderView; error?: { message?: string } };
      if (!res.ok || !data.ok || !data.group) {
        setError(data.error?.message ?? 'Could not add that item.');
      } else {
        setGroup(data.group);
        setNote(`Added to ${group.title}.`);
      }
    } catch {
      setError('Could not reach Twiggy. Try again.');
    } finally {
      setBusy(false);
    }
  }

  async function importToCart() {
    if (importing) return;
    setImporting(true);
    setError('');
    try {
      const res = await fetch(`/api/group/${group.code}/checkout`, { method: 'POST' });
      const data = (await res.json()) as { ok?: boolean; error?: { message?: string } };
      if (!res.ok || !data.ok) {
        setError(data.error?.message ?? 'Only the host can import this group order.');
      } else {
        router.push('/app');
      }
    } catch {
      setError('Could not reach Twiggy. Try again.');
    } finally {
      setImporting(false);
    }
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className="mx-auto grid w-full max-w-5xl gap-6 px-4 py-8 sm:px-6 lg:grid-cols-[minmax(0,1fr)_360px]">
      <section className="space-y-5">
        <div className="rounded-3xl border border-line bg-paper-3 p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="font-mono text-[0.66rem] uppercase tracking-[0.14em] text-ink-soft">
                Group order · {group.status}
              </p>
              <h1 className="mt-1 font-display text-3xl font-semibold">{group.title}</h1>
              <p className="mt-1 text-sm text-ink-soft">
                Hosted by {group.host_name}
                {group.restaurant ? ` · ${group.restaurant.name} (${group.restaurant.cuisine}, ${group.restaurant.city})` : ''}
              </p>
            </div>
            <button type="button" onClick={copyLink} className="btn btn-ghost px-4 py-2 text-sm">
              {copied ? 'Link copied' : 'Copy share link'}
            </button>
          </div>
          <p className="mt-3 text-xs leading-relaxed text-ink-soft">
            Anyone with this link can add dishes. Items are checked against the host&apos;s saved diet and allergen guardrails in code.
          </p>
        </div>

        {group.status === 'open' && menu.length > 0 && (
          <form onSubmit={addItem} className="rounded-3xl border border-line bg-paper-3 p-6 space-y-4">
            <h2 className="font-display text-xl font-semibold">Add your item</h2>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="go-name" className="mb-1.5 block text-sm font-medium">
                  Your name
                </label>
                <input
                  id="go-name"
                  className="field"
                  placeholder="e.g. Aarav"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  maxLength={40}
                  required
                />
              </div>
              <div>
                <label htmlFor="go-qty" className="mb-1.5 block text-sm font-medium">
                  Quantity
                </label>
                <input
                  id="go-qty"
                  type="number"
                  min={1}
                  max={10}
                  className="field"
                  value={qty}
                  onChange={(e) => setQty(Math.min(10, Math.max(1, Number(e.target.value) || 1)))}
                />
              </div>
            </div>
            <div>
              <label htmlFor="go-dish" className="mb-1.5 block text-sm font-medium">
                Dish from {group.restaurant?.name}
              </label>
              <select id="go-dish" className="field" value={dishId} onChange={(e) => setDishId(e.target.value)}>
                {menu.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name} — ₹{d.price} ({d.veg_type}, spice {d.spice_level}/5)
                  </option>
                ))}
              </select>
            </div>
            {error && (
              <p role="alert" className="rounded-xl border border-tomato/40 bg-tomato-soft px-3.5 py-2.5 text-sm">
                {error}
              </p>
            )}
            {note && (
              <p role="status" className="rounded-xl border border-leaf/30 bg-paper-2 px-3.5 py-2.5 text-sm">
                {note}
              </p>
            )}
            <button type="submit" disabled={busy || !name.trim()} className="btn btn-tomato px-5 py-2.5 text-sm">
              {busy ? 'Adding…' : 'Add to group order'}
            </button>
          </form>
        )}

        {group.status === 'open' && menu.length === 0 && (
          <div className="rounded-3xl border border-line bg-paper-3 p-6 text-sm text-ink-soft">
            No restaurant is locked yet. Start a group order from a restaurant or after adding an item to your cart in{' '}
            <Link href="/app" className="text-leaf underline underline-offset-4">
              Genie
            </Link>
            .
          </div>
        )}
      </section>

      <aside className="slip h-fit p-5">
        <p className="font-mono text-[0.66rem] uppercase tracking-[0.14em] text-ink-soft">Group cart</p>
        <p className="mt-1 font-display text-xl font-semibold">
          {group.item_count} item{group.item_count === 1 ? '' : 's'}
        </p>

        {group.items.length === 0 ? (
          <p className="mt-3 text-sm text-ink-soft">No items yet. Share this link with friends to start adding dishes.</p>
        ) : (
          <>
            <ul className="mt-4 space-y-3">
              {group.items.map((item) => (
                <li key={item.id} className="flex items-start justify-between gap-3 text-sm">
                  <div>
                    <p className="font-medium leading-snug">
                      <span className="font-mono text-xs text-tomato">{item.qty} ×</span> {item.dish_name}
                    </p>
                    <p className="font-mono text-[0.66rem] text-ink-soft">added by {item.participant_name}</p>
                  </div>
                  <span className="font-mono text-sm">₹{item.line_total}</span>
                </li>
              ))}
            </ul>
            <div className="mt-4 space-y-1.5 border-t border-dashed border-line pt-3 text-sm">
              <div className="flex justify-between text-ink-soft">
                <span>Subtotal</span>
                <span className="font-mono">₹{group.subtotal}</span>
              </div>
              <div className="flex justify-between text-ink-soft">
                <span>Delivery</span>
                <span className="font-mono">₹{group.delivery_fee}</span>
              </div>
              <div className="flex justify-between pt-1 font-display text-lg font-semibold">
                <span>Total</span>
                <span>₹{group.total}</span>
              </div>
            </div>
            <button
              type="button"
              onClick={importToCart}
              disabled={importing || group.status !== 'open'}
              className="btn btn-primary mt-4 w-full py-2.5 text-sm"
            >
              {importing ? 'Loading into cart…' : group.status === 'imported' ? 'Already loaded in host cart' : 'Host: load into my cart'}
            </button>
          </>
        )}
      </aside>
    </div>
  );
}
