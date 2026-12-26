'use client';

import { useState } from 'react';
import Link from 'next/link';
import type { OrderView } from '@/lib/commerce/orders';
import { OrderTracker } from '@/components/genie/OrderTracker';

function statusLabel(status: string): string {
  return status.replace(/_/g, ' ').toLowerCase();
}

export function OrderTrackClient({ initialOrder }: { initialOrder: OrderView }) {
  const [order, setOrder] = useState<OrderView>(initialOrder);

  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-7 sm:px-6">
      <Link href="/orders" className="text-sm font-medium text-ink-soft transition-colors hover:text-ink">
        ← All orders
      </Link>

      <div className="mt-4">
        <p className="font-mono text-[0.66rem] uppercase tracking-[0.14em] text-ink-soft">
          Order #{order.order_id.slice(0, 8)} · placed {order.placed_at.slice(0, 10)} {order.placed_at.slice(11, 16)} UTC
        </p>
        <h1 className="mt-2 font-display text-4xl font-semibold tracking-tight sm:text-5xl">{order.restaurant.name}</h1>
      </div>

      <div className="mt-7 grid gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="space-y-5">
          <OrderTracker key={order.order_id} orderId={order.order_id} initialOrder={order} onUpdate={setOrder} />

          <section className="slip overflow-hidden" aria-label="Order items">
            <div className="border-b border-line-soft px-5 py-4">
              <p className="font-mono text-[0.66rem] uppercase tracking-[0.14em] text-ink-soft">Items</p>
            </div>
            <ul className="divide-y divide-line-soft">
              {order.items.map((item) => (
                <li key={item.dish_id} className="flex items-baseline justify-between gap-4 px-5 py-3 text-[0.92rem]">
                  <span>
                    <span className="font-mono text-xs text-tomato">{item.qty} ×</span> {item.name}
                  </span>
                  <span className="font-mono text-sm">₹{item.line_total}</span>
                </li>
              ))}
            </ul>
            <dl className="space-y-1.5 border-t border-dashed border-line px-5 py-4 text-sm">
              <div className="flex justify-between text-ink-soft">
                <dt>Subtotal</dt>
                <dd className="font-mono">₹{order.subtotal}</dd>
              </div>
              <div className="flex justify-between text-ink-soft">
                <dt>Delivery</dt>
                <dd className="font-mono">₹{order.delivery_fee}</dd>
              </div>
              <div className="flex justify-between pt-1 font-display text-lg font-semibold">
                <dt>Total</dt>
                <dd>₹{order.total}</dd>
              </div>
            </dl>
          </section>
        </div>

        <aside className="space-y-4">
          <div className="slip p-5">
            <p className="font-mono text-[0.66rem] uppercase tracking-[0.14em] text-ink-soft">Delivery</p>
            <p className="mt-2 text-sm font-medium">{order.address}</p>
            <p className="mt-1 text-xs leading-relaxed text-ink-soft">
              ETA about {order.eta_minutes} min from the time it was placed.
            </p>
          </div>

          <div className="slip p-5">
            <p className="font-mono text-[0.66rem] uppercase tracking-[0.14em] text-ink-soft">Status history</p>
            <ol className="mt-3 space-y-2">
              {order.status_history.map((event, i) => (
                <li key={`${event.status}-${i}`} className="flex items-baseline justify-between gap-3 text-sm">
                  <span className="font-medium capitalize">{statusLabel(event.status)}</span>
                  <span className="font-mono text-[0.68rem] text-ink-soft">{event.at.slice(11, 16)} UTC</span>
                </li>
              ))}
            </ol>
          </div>

          <div className="flex flex-wrap gap-2">
            <Link href="/restaurants" className="btn btn-ghost text-sm">
              Order again
            </Link>
            <Link href="/app" className="btn btn-primary text-sm">
              Ask Genie
            </Link>
          </div>
        </aside>
      </div>
    </main>
  );
}
