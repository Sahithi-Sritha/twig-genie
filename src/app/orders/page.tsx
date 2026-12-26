import Link from 'next/link';
import { redirect } from 'next/navigation';
import { AppHeader } from '@/components/AppHeader';
import { getSessionUser } from '@/lib/auth/session';
import { toPublicUser } from '@/lib/auth/service';
import { getActiveOrder, listOrders } from '@/lib/commerce/orders';
import { getDb } from '@/lib/db';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Orders: Twiggy Genie' };

function statusTone(status: string): string {
  if (status === 'CANCELLED') return 'border-tomato/40 bg-tomato-soft text-tomato';
  if (status === 'DELIVERED') return 'border-line bg-paper-2 text-ink-soft';
  if (status === 'PLACED') return 'border-turmeric/60 bg-paper-2 text-ink';
  return 'border-leaf/40 bg-leaf-deep/10 text-leaf';
}

function statusLabel(status: string): string {
  return status.replace(/_/g, ' ').toLowerCase();
}

export default async function OrdersPage() {
  const user = await getSessionUser();
  if (!user) redirect('/login');

  const db = await getDb();
  const [orders, active] = await Promise.all([listOrders(db, user, 20), getActiveOrder(db, user)]);

  return (
    <div className="min-h-dvh">
      <AppHeader user={toPublicUser(user)} />
      <main className="mx-auto w-full max-w-6xl px-4 py-7 sm:px-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="font-mono text-[0.66rem] uppercase tracking-[0.14em] text-ink-soft">History</p>
            <h1 className="mt-2 font-display text-4xl font-semibold tracking-tight sm:text-5xl">Orders</h1>
            <p className="mt-2 max-w-[56ch] text-[0.95rem] text-ink-soft">
              Every order placed through Genie, the chat or an MCP client shows here. Open one to see live status and cancel it while it is still early.
            </p>
          </div>
          <Link href="/app" className="btn btn-ghost text-sm">
            Order with Genie
          </Link>
        </div>

        {active && (
          <Link
            href={`/orders/${active.order_id}`}
            className="mt-7 flex flex-wrap items-center justify-between gap-3 rounded-3xl bg-leaf-deep px-5 py-4 text-paper-3 transition-colors hover:bg-leaf sm:px-6"
          >
            <div className="flex items-center gap-3">
              <span className="live-dot" aria-hidden="true" />
              <div>
                <p className="font-mono text-[0.64rem] uppercase tracking-[0.14em] text-paper-3/60">In progress</p>
                <p className="font-display text-lg font-semibold leading-tight">{active.restaurant.name}</p>
              </div>
            </div>
            <div className="flex items-center gap-4 text-sm">
              <span className="font-mono text-[0.7rem] uppercase tracking-[0.1em] text-paper-3/80">{statusLabel(active.status)}</span>
              <span className="font-medium text-turmeric">Track live →</span>
            </div>
          </Link>
        )}

        {orders.length === 0 ? (
          <div className="mt-7 rounded-3xl border border-dashed border-line bg-paper-3 px-6 py-14 text-center">
            <p className="font-display text-2xl font-semibold">No orders yet.</p>
            <p className="mx-auto mt-2 max-w-[46ch] text-sm text-ink-soft">
              Ask Genie for a dish, say yes to the preview, and the order will appear here with live tracking.
            </p>
            <div className="mt-5 flex flex-wrap justify-center gap-2">
              <Link href="/app" className="btn btn-primary text-sm">
                Open Genie
              </Link>
              <Link href="/restaurants" className="btn btn-ghost text-sm">
                Browse restaurants
              </Link>
            </div>
          </div>
        ) : (
          <ul className="mt-7 space-y-3">
            {orders.map((o) => (
              <li key={o.order_id}>
                <Link
                  href={`/orders/${o.order_id}`}
                  className="slip group flex flex-col gap-3 p-5 transition-transform duration-200 hover:-translate-y-0.5 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-display text-xl font-semibold leading-tight group-hover:text-leaf">{o.restaurant.name}</p>
                      <span className={`rounded-full border px-2 py-0.5 font-mono text-[0.62rem] uppercase tracking-[0.1em] ${statusTone(o.status)}`}>
                        {statusLabel(o.status)}
                      </span>
                    </div>
                    <p className="mt-1 font-mono text-[0.68rem] text-ink-soft">
                      #{o.order_id.slice(0, 8)} · {o.placed_at.slice(0, 10)} {o.placed_at.slice(11, 16)} UTC
                    </p>
                    <p className="mt-1 truncate text-sm text-ink-soft">
                      {o.items.map((i) => `${i.qty} × ${i.name}`).join(', ')}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-4 sm:flex-col sm:items-end sm:gap-1">
                    <span className="font-mono text-sm">₹{o.total}</span>
                    <span className="text-xs font-medium text-leaf">View order →</span>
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
