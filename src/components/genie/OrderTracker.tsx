'use client';

import { useEffect, useState } from 'react';
import type { OrderView } from '@/lib/commerce/orders';

const STEPS: { key: string; label: string }[] = [
  { key: 'PLACED', label: 'Placed' },
  { key: 'ACCEPTED', label: 'Accepted' },
  { key: 'PREPARING', label: 'Preparing' },
  { key: 'OUT_FOR_DELIVERY', label: 'Out for delivery' },
  { key: 'DELIVERED', label: 'Delivered' },
];

export function OrderTracker({
  orderId,
  initialOrder,
  onUpdate,
}: {
  orderId: string;
  initialOrder: OrderView | null;
  onUpdate: (order: OrderView) => void;
}) {
  const [order, setOrder] = useState<OrderView | null>(initialOrder);
  const [cancelError, setCancelError] = useState('');
  const [cancelling, setCancelling] = useState(false);

  // Keep the tracker in sync when the parent refresh finds a newer state.
  useEffect(() => {
    if (initialOrder && initialOrder.order_id === orderId) setOrder(initialOrder);
  }, [initialOrder, orderId]);

  // Live updates over Server-Sent Events. EventSource sends the session cookie.
  useEffect(() => {
    setOrder((prev) => (prev?.order_id === orderId ? prev : initialOrder));
    setCancelError('');
    const source = new EventSource(`/api/orders/${orderId}/events`);
    const onStatus = (event: MessageEvent<string>) => {
      try {
        const next = JSON.parse(event.data) as OrderView;
        setOrder(next);
        onUpdate(next);
      } catch {
        /* ignore malformed frame */
      }
    };
    const onDone = () => source.close();
    source.addEventListener('status', onStatus as EventListener);
    source.addEventListener('done', onDone);
    source.addEventListener('failed', onDone);
    source.onerror = () => {
      // Browser reconnects by itself; nothing to show unless it never opened.
    };
    return () => {
      source.close();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orderId]);

  async function cancel() {
    if (!order || cancelling) return;
    setCancelling(true);
    setCancelError('');
    try {
      const res = await fetch(`/api/orders/${orderId}/cancel`, { method: 'POST' });
      const data = (await res.json()) as { ok?: boolean; order?: OrderView; error?: { message?: string } };
      if (!res.ok || !data.ok || !data.order) {
        setCancelError(data.error?.message ?? 'Could not cancel this order.');
      } else {
        setOrder(data.order);
        onUpdate(data.order);
      }
    } catch {
      setCancelError('Could not reach Twiggy. Try again.');
    } finally {
      setCancelling(false);
    }
  }

  if (!order) {
    return (
      <div className="slip p-5">
        <div className="flex items-center gap-2 text-sm text-ink-soft">
          <span className="live-dot" aria-hidden="true" /> Loading live status…
        </div>
      </div>
    );
  }

  const cancelled = order.status === 'CANCELLED';
  const currentIdx = cancelled ? -1 : STEPS.findIndex((s) => s.key === order.status);
  const delivered = order.status === 'DELIVERED';

  return (
    <div className="slip overflow-hidden">
      <div className="flex items-start justify-between gap-3 border-b border-line-soft px-5 py-4">
        <div>
          <p className="font-mono text-[0.66rem] uppercase tracking-[0.14em] text-ink-soft">Live order</p>
          <p className="mt-1 font-display text-lg font-semibold leading-tight">{order.restaurant.name}</p>
          <p className="mt-0.5 font-mono text-[0.7rem] text-ink-soft">
            #{order.order_id.slice(0, 8)} · ₹{order.total} · ETA {order.eta_minutes} min
          </p>
        </div>
        {!cancelled && !delivered && (
          <span className="inline-flex shrink-0 items-center gap-2 rounded-full bg-paper-2 px-2.5 py-1 font-mono text-[0.64rem] uppercase tracking-[0.1em] text-ink-soft">
            <span className="live-dot" aria-hidden="true" /> live
          </span>
        )}
      </div>

      <div className="px-5 py-4">
        {cancelled ? (
          <p className="rounded-xl border border-tomato/30 bg-tomato-soft px-3.5 py-3 text-sm text-ink">
            This order was cancelled. You were not charged ₹{order.total}.
          </p>
        ) : (
          <ol className="space-y-0">
            {STEPS.map((step, i) => {
              const done = i < currentIdx || delivered;
              const current = i === currentIdx && !delivered;
              return (
                <li key={step.key} className="flex gap-3">
                  <div className="flex flex-col items-center">
                    <span
                      aria-hidden="true"
                      className={`mt-1 flex h-3.5 w-3.5 items-center justify-center rounded-full border transition-colors duration-300 ${
                        done ? 'border-leaf bg-leaf' : current ? 'border-tomato bg-tomato-soft' : 'border-line bg-paper-3'
                      }`}
                    >
                      {current && <span className="live-dot scale-75" />}
                    </span>
                    {i < STEPS.length - 1 && <span aria-hidden="true" className={`w-px flex-1 ${done ? 'bg-leaf' : 'bg-line'} transition-colors duration-300`} />}
                  </div>
                  <p className={`pb-4 text-sm leading-none ${current ? 'font-semibold text-ink' : done ? 'text-ink-soft' : 'text-ink-soft/60'} ${i === STEPS.length - 1 ? 'pb-0' : ''}`}>
                    {step.label}
                    {current && order.next_update_in_seconds ? (
                      <span className="ml-2 font-mono text-[0.66rem] font-normal text-ink-soft">next change in ~{order.next_update_in_seconds}s</span>
                    ) : null}
                  </p>
                </li>
              );
            })}
          </ol>
        )}

        {order.can_cancel && (
          <div className="mt-4 border-t border-dashed border-line pt-3.5">
            <button type="button" onClick={cancel} disabled={cancelling} className="btn btn-ghost px-4 py-2 text-sm">
              {cancelling ? 'Cancelling…' : 'Cancel order'}
            </button>
            <p className="mt-2 text-xs text-ink-soft">You can cancel until the kitchen starts preparing it.</p>
            {cancelError && (
              <p role="alert" className="mt-2 text-xs text-tomato">
                {cancelError}
              </p>
            )}
          </div>
        )}

        <p className="mt-4 text-xs leading-relaxed text-ink-soft">
          Delivering to {order.address}. Status updates arrive live from the server.
        </p>
      </div>
    </div>
  );
}
