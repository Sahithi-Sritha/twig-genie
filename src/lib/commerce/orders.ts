import { and, asc, desc, eq } from 'drizzle-orm';
import type { Db } from '@/lib/db';
import { orderEvents, orders, type CartSnapshotItem, type Order, type User } from '@/lib/db/schema';
import { CommerceError } from './errors';

export type OrderStatusEvent = { status: string; at: string };

/**
 * Order-status simulator. Status is derived from `placed_at`, not from timers,
 * because serverless functions freeze between requests. Times are compressed
 * so a full lifecycle is visible in about two and a half minutes in the demo.
 */
export const SIM_STEPS: { status: string; afterMs: number }[] = [
  { status: 'ACCEPTED', afterMs: 15_000 },
  { status: 'PREPARING', afterMs: 40_000 },
  { status: 'OUT_FOR_DELIVERY', afterMs: 80_000 },
  { status: 'DELIVERED', afterMs: 140_000 },
];

export const ORDER_STATUSES = ['PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED', 'CANCELLED'] as const;

export type OrderView = {
  order_id: string;
  status: string;
  restaurant: { id: string; name: string };
  items: CartSnapshotItem[];
  item_count: number;
  subtotal: number;
  delivery_fee: number;
  total: number;
  address: string;
  eta_minutes: number;
  placed_at: string;
  cancelled_at: string | null;
  can_cancel: boolean;
  status_history: OrderStatusEvent[];
  next_status: string | null;
  next_update_in_seconds: number | null;
};

export function canCancelStatus(status: string): boolean {
  return status === 'PLACED' || status === 'ACCEPTED';
}

export function serializeOrder(order: Order, history: OrderStatusEvent[]): OrderView {
  const now = Date.now();
  const elapsed = now - order.placedAt.getTime();
  const next = SIM_STEPS.find((s) => s.afterMs > elapsed && order.status !== 'CANCELLED' && order.status !== 'DELIVERED');
  return {
    order_id: order.id,
    status: order.status,
    restaurant: { id: order.restaurantId, name: order.restaurantName },
    items: order.items,
    item_count: order.items.reduce((s, i) => s + i.qty, 0),
    subtotal: order.subtotal,
    delivery_fee: order.deliveryFee,
    total: order.total,
    address: order.addressText,
    eta_minutes: order.etaMinutes,
    placed_at: order.placedAt.toISOString(),
    cancelled_at: order.cancelledAt ? order.cancelledAt.toISOString() : null,
    can_cancel: canCancelStatus(order.status),
    status_history: history,
    next_status: next?.status ?? null,
    next_update_in_seconds: next ? Math.max(1, Math.ceil((next.afterMs - elapsed) / 1000)) : null,
  };
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Advances an order along the simulated lifecycle based on elapsed time. */
export async function advanceOrder(db: Db, order: Order): Promise<Order> {
  if (order.status === 'CANCELLED' || order.status === 'DELIVERED') return order;
  const elapsed = Date.now() - order.placedAt.getTime();
  const passed = SIM_STEPS.filter((s) => s.afterMs <= elapsed);
  if (passed.length === 0) return order;
  const target = passed[passed.length - 1].status;
  if (order.status === target) return order;

  const currentIdx = SIM_STEPS.findIndex((s) => s.status === order.status);
  const targetIdx = SIM_STEPS.findIndex((s) => s.status === target);
  const now = new Date();
  // Conditional update ensures only one concurrent caller wins the transition
  // and appends order_events for it.
  const [updated] = await db
    .update(orders)
    .set({ status: target, updatedAt: now })
    .where(and(eq(orders.id, order.id), eq(orders.status, order.status)))
    .returning();
  if (!updated) {
    const [latest] = await db.select().from(orders).where(eq(orders.id, order.id)).limit(1);
    return latest ?? order;
  }
  for (let i = currentIdx + 1; i <= targetIdx; i++) {
    await db.insert(orderEvents).values({ orderId: order.id, status: SIM_STEPS[i].status, at: now });
  }
  return updated;
}

async function historyFor(db: Db, orderId: string): Promise<OrderStatusEvent[]> {
  const rows = await db.select().from(orderEvents).where(eq(orderEvents.orderId, orderId)).orderBy(asc(orderEvents.id));
  return rows.map((r) => ({ status: r.status, at: r.at.toISOString() }));
}

async function findUserOrder(db: Db, user: User, orderId?: string): Promise<Order | null> {
  if (orderId) {
    const id = orderId.trim();
    if (!UUID_RE.test(id)) return null;
    const [row] = await db
      .select()
      .from(orders)
      .where(and(eq(orders.id, id), eq(orders.userId, user.id)))
      .limit(1);
    return row ?? null;
  }
  const active = await db
    .select()
    .from(orders)
    .where(and(eq(orders.userId, user.id), eq(orders.status, 'PLACED')))
    .orderBy(desc(orders.placedAt))
    .limit(1);
  if (active[0]) return active[0];
  const anyActiveStatuses = ['ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY'];
  for (const status of anyActiveStatuses) {
    const rows = await db
      .select()
      .from(orders)
      .where(and(eq(orders.userId, user.id), eq(orders.status, status)))
      .orderBy(desc(orders.placedAt))
      .limit(1);
    if (rows[0]) return rows[0];
  }
  const [latest] = await db.select().from(orders).where(eq(orders.userId, user.id)).orderBy(desc(orders.placedAt)).limit(1);
  return latest ?? null;
}

/** Track one order (or the user's latest active order) with a fresh simulator tick. */
export async function trackOrder(db: Db, user: User, orderId?: string): Promise<OrderView> {
  const found = await findUserOrder(db, user, orderId);
  if (!found) {
    throw new CommerceError(
      'ORDER_NOT_FOUND',
      orderId ? `Order ${orderId} was not found for this user.` : 'You have no orders yet.',
    );
  }
  const order = await advanceOrder(db, found);
  const history = await historyFor(db, order.id);
  return serializeOrder(order, history);
}

/** Cancels an order only while it is PLACED or ACCEPTED (before the kitchen starts). */
export async function cancelOrder(db: Db, user: User, orderId?: string): Promise<OrderView> {
  return db.transaction(async (txRaw) => {
    const tx = txRaw as unknown as Db;
    const found = await findUserOrder(tx, user, orderId);
    if (!found) {
      throw new CommerceError(
        'ORDER_NOT_FOUND',
        orderId ? `Order ${orderId} was not found for this user.` : 'You have no orders yet.',
      );
    }
    const order = await advanceOrder(tx, found);
    if (!canCancelStatus(order.status)) {
      throw new CommerceError(
        'CANNOT_CANCEL',
        `Order ${order.id} is already ${order.status} and can no longer be cancelled.`,
        { order_id: order.id, status: order.status },
      );
    }
    const now = new Date();
    const [updated] = await tx
      .update(orders)
      .set({ status: 'CANCELLED', cancelledAt: now, updatedAt: now })
      .where(eq(orders.id, order.id))
      .returning();
    await tx.insert(orderEvents).values({ orderId: order.id, status: 'CANCELLED', at: now });
    const history = await historyFor(tx, order.id);
    return serializeOrder(updated, history);
  });
}

/** All orders for the UI, newest first, each advanced one simulator tick. */
export async function listOrders(db: Db, user: User, limit = 5): Promise<OrderView[]> {
  const rows = await db.select().from(orders).where(eq(orders.userId, user.id)).orderBy(desc(orders.placedAt)).limit(limit);
  const out: OrderView[] = [];
  for (const row of rows) {
    const order = await advanceOrder(db, row);
    out.push(serializeOrder(order, await historyFor(db, order.id)));
  }
  return out;
}

/** Latest active order for the chat UI (null when none is in progress). */
export async function getActiveOrder(db: Db, user: User): Promise<OrderView | null> {
  const rows = await db.select().from(orders).where(eq(orders.userId, user.id)).orderBy(desc(orders.placedAt)).limit(5);
  for (const row of rows) {
    if (row.status === 'CANCELLED' || row.status === 'DELIVERED') continue;
    const order = await advanceOrder(db, row);
    if (order.status !== 'CANCELLED' && order.status !== 'DELIVERED') {
      return serializeOrder(order, await historyFor(db, order.id));
    }
  }
  return null;
}
