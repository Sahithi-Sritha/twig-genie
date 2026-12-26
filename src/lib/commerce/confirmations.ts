import { and, eq, isNull } from 'drizzle-orm';
import type { Db } from '@/lib/db';
import {
  cartItems,
  carts,
  confirmations,
  dishes,
  orderEvents,
  orders,
  restaurants,
  type CartSnapshotItem,
  type User,
} from '@/lib/db/schema';
import { newConfirmationId, sha256 } from '@/lib/auth/crypto';
import { CommerceError } from './errors';
import { CONFIRMATION_TTL_MINUTES, HIGH_VALUE_THRESHOLD, travelMinutes } from './geo';
import { validateCart } from './policy';
import { buildCartView, getOpenCart } from './cart';
import { serializeOrder, type OrderView } from './orders';

export type PreviewInput = {
  /** Set on the second preview after the user confirms an order above ₹2,000. */
  high_value_ack?: boolean;
  /** Optional request-level cap ("under ₹300"). Stored on the confirmation. */
  max_total?: number;
};

export type PreviewView = {
  ok: true;
  confirmation_id: string;
  stage: 'pending_high_value' | 'ready';
  requires_second_confirmation: boolean;
  high_value: boolean;
  restaurant: { id: string; name: string; city: string; is_open: boolean };
  items: CartSnapshotItem[];
  subtotal: number;
  delivery_fee: number;
  total: number;
  eta_minutes: number;
  address: string;
  budget: { default_budget: number; within_budget: boolean };
  max_total: number | null;
  expires_at: string;
  message: string;
  cart: Awaited<ReturnType<typeof buildCartView>>;
};

/**
 * Validates the whole cart, then issues a single-use confirmation id.
 * Only a SHA-256 hash of the id is stored. The id is bound to the user, the
 * cart version and a snapshot of the exact items and totals.
 *
 * Orders above ₹2,000 get a `pending_high_value` id. `place_order` always
 * rejects that id; a second preview with `high_value_ack: true` is required.
 */
export async function previewOrder(db: Db, user: User, input: PreviewInput = {}): Promise<PreviewView> {
  const cart = await getOpenCart(db, user.id);
  if (!cart || !cart.restaurantId) {
    throw new CommerceError('CART_EMPTY', 'Your cart is empty. Add a dish before previewing an order.');
  }

  const rows = await db
    .select({ dish: dishes, qty: cartItems.qty })
    .from(cartItems)
    .innerJoin(dishes, eq(dishes.id, cartItems.dishId))
    .where(eq(cartItems.cartId, cart.id));
  if (rows.length === 0) {
    throw new CommerceError('CART_EMPTY', 'Your cart is empty. Add a dish before previewing an order.');
  }

  const [restaurant] = await db.select().from(restaurants).where(eq(restaurants.id, cart.restaurantId)).limit(1);
  if (!restaurant) throw new CommerceError('RESTAURANT_NOT_FOUND', 'The cart restaurant was not found.');
  if (!restaurant.isOpen) {
    throw new CommerceError('RESTAURANT_CLOSED', `${restaurant.name} is closed right now and cannot take orders.`, {
      restaurant_id: restaurant.id,
    });
  }

  // Re-check every guardrail at preview time (profile may have changed).
  const validation = validateCart(user, rows);
  if (!validation.ok) {
    throw new CommerceError('VALIDATION_FAILED', validation.message, { violations: validation.violations });
  }
  const totals = validation.totals;

  const fromInput = input.max_total !== undefined ? Math.round(input.max_total) : undefined;
  const fromCart = cart.constraints?.max_total;
  const maxTotal =
    fromInput !== undefined && fromCart !== undefined
      ? Math.min(fromInput, fromCart)
      : (fromInput ?? fromCart ?? null);

  if (maxTotal !== null && totals.total > maxTotal) {
    throw new CommerceError(
      'BUDGET_EXCEEDED',
      `Order total ₹${totals.total} is above the maximum of ₹${maxTotal}. Remove an item or pick a cheaper dish.`,
      { total: totals.total, max_total: maxTotal },
    );
  }

  const eta = Math.max(...rows.map((r) => r.dish.prepMinutes)) + travelMinutes(restaurant, user);
  const snapshot: CartSnapshotItem[] = rows
    .slice()
    .sort((a, b) => a.dish.id.localeCompare(b.dish.id))
    .map((r) => ({
      dish_id: r.dish.id,
      name: r.dish.name,
      qty: r.qty,
      unit_price: r.dish.price,
      line_total: r.dish.price * r.qty,
    }));

  const highValue = totals.total > HIGH_VALUE_THRESHOLD;
  const stage: 'pending_high_value' | 'ready' = highValue && !input.high_value_ack ? 'pending_high_value' : 'ready';

  // Invalidate every older unused confirmation for this cart.
  await db
    .update(confirmations)
    .set({ supersededAt: new Date() })
    .where(and(eq(confirmations.cartId, cart.id), isNull(confirmations.usedAt), isNull(confirmations.supersededAt)));

  const rawId = newConfirmationId();
  const expiresAt = new Date(Date.now() + CONFIRMATION_TTL_MINUTES * 60 * 1000);
  await db.insert(confirmations).values({
    tokenHash: sha256(rawId),
    userId: user.id,
    cartId: cart.id,
    cartVersion: cart.version,
    snapshot,
    subtotal: totals.subtotal,
    deliveryFee: totals.delivery_fee,
    total: totals.total,
    etaMinutes: eta,
    highValue,
    highValueAck: Boolean(input.high_value_ack),
    maxTotal,
    stage,
    expiresAt,
  });

  const cartView = await buildCartView(db, user, cart);
  const message =
    stage === 'pending_high_value'
      ? `This order totals ₹${totals.total}, above ₹${HIGH_VALUE_THRESHOLD}. Show the cart and ask the user to confirm again. Then call preview_order with high_value_ack: true to get a placeable id.`
      : `Preview ready. Show the cart and total ₹${totals.total} to the user. Call place_order with this confirmation id only after the user says yes.`;

  return {
    ok: true,
    confirmation_id: rawId,
    stage,
    requires_second_confirmation: stage === 'pending_high_value',
    high_value: highValue,
    restaurant: { id: restaurant.id, name: restaurant.name, city: restaurant.city, is_open: restaurant.isOpen },
    items: snapshot,
    subtotal: totals.subtotal,
    delivery_fee: totals.delivery_fee,
    total: totals.total,
    eta_minutes: eta,
    address: user.addressText,
    budget: { default_budget: user.defaultBudget, within_budget: totals.total <= user.defaultBudget },
    max_total: maxTotal,
    expires_at: expiresAt.toISOString(),
    message,
    cart: cartView,
  };
}

export type PlaceOrderInput = { confirmation_id: string };

/**
 * Places an order. The ONLY thing that authorizes an order is a confirmation
 * id that preview_order issued. Everything is checked again inside one
 * transaction: owner, unused, not superseded, not expired, ready stage, same
 * cart version, identical snapshot and totals, guardrails, open restaurant.
 */
export async function placeOrder(db: Db, user: User, input: PlaceOrderInput): Promise<{ ok: true; order: OrderView; order_id: string; status: string }> {
  const raw = String(input.confirmation_id ?? '').trim();
  if (!raw) throw new CommerceError('CONFIRMATION_INVALID', 'confirmation_id is required. Call preview_order first.');
  const tokenHash = sha256(raw);

  return db.transaction(async (txRaw) => {
    const tx = txRaw as unknown as Db;
    const [row] = await tx.select().from(confirmations).where(eq(confirmations.tokenHash, tokenHash)).limit(1).for('update');
    if (!row || row.userId !== user.id) {
      throw new CommerceError('CONFIRMATION_INVALID', 'This confirmation id is not valid for this user. Call preview_order to get one.');
    }
    if (row.usedAt) throw new CommerceError('CONFIRMATION_USED', 'This confirmation id was already used to place an order.');
    if (row.supersededAt) {
      throw new CommerceError('CONFIRMATION_SUPERSEDED', 'The cart changed after this preview. Call preview_order again.');
    }
    const now = new Date();
    if (row.expiresAt.getTime() <= now.getTime()) {
      throw new CommerceError('CONFIRMATION_EXPIRED', 'This confirmation id has expired. Call preview_order again.');
    }
    if (row.stage === 'pending_high_value') {
      throw new CommerceError(
        'HIGH_VALUE_CONFIRMATION_REQUIRED',
        `This order totals ₹${row.total}, above ₹${HIGH_VALUE_THRESHOLD}. Ask the user to confirm again, then call preview_order with high_value_ack: true.`,
        { total: row.total, threshold: HIGH_VALUE_THRESHOLD },
      );
    }

    const cart = await getOpenCart(tx, user.id);
    if (!cart || cart.id !== row.cartId) {
      throw new CommerceError('CART_CHANGED', 'The cart is no longer open. Call preview_order again.');
    }
    if (cart.version !== row.cartVersion) {
      throw new CommerceError('CART_CHANGED', 'The cart changed after this preview. Call preview_order again.', {
        preview_version: row.cartVersion,
        cart_version: cart.version,
      });
    }

    const rows = await tx
      .select({ dish: dishes, qty: cartItems.qty })
      .from(cartItems)
      .innerJoin(dishes, eq(dishes.id, cartItems.dishId))
      .where(eq(cartItems.cartId, cart.id));
    if (rows.length === 0) throw new CommerceError('CART_EMPTY', 'Your cart is empty.');

    const validation = validateCart(user, rows);
    if (!validation.ok) {
      throw new CommerceError('VALIDATION_FAILED', validation.message, { violations: validation.violations });
    }
    const totals = validation.totals;

    const currentSnapshot: CartSnapshotItem[] = rows
      .slice()
      .sort((a, b) => a.dish.id.localeCompare(b.dish.id))
      .map((r) => ({
        dish_id: r.dish.id,
        name: r.dish.name,
        qty: r.qty,
        unit_price: r.dish.price,
        line_total: r.dish.price * r.qty,
      }));
    // Compare item by item: Postgres jsonb returns object keys in its own order.
    const sameItems =
      currentSnapshot.length === row.snapshot.length &&
      currentSnapshot.every((item, i) => {
        const prev = row.snapshot[i];
        return (
          prev.dish_id === item.dish_id &&
          prev.qty === item.qty &&
          prev.unit_price === item.unit_price &&
          prev.line_total === item.line_total
        );
      });
    if (!sameItems || totals.subtotal !== row.subtotal || totals.total !== row.total) {
      throw new CommerceError('CART_CHANGED', 'Cart contents or prices changed after this preview. Call preview_order again.');
    }

    const maxTotal = [row.maxTotal, cart.constraints?.max_total].filter((v): v is number => v !== null && v !== undefined);
    if (maxTotal.length > 0 && totals.total > Math.min(...maxTotal)) {
      throw new CommerceError('BUDGET_EXCEEDED', `Order total ₹${totals.total} is above the maximum of ₹${Math.min(...maxTotal)}.`, {
        total: totals.total,
        max_total: Math.min(...maxTotal),
      });
    }

    const [restaurant] = await tx.select().from(restaurants).where(eq(restaurants.id, cart.restaurantId!)).limit(1);
    if (!restaurant) throw new CommerceError('RESTAURANT_NOT_FOUND', 'The cart restaurant was not found.');
    if (!restaurant.isOpen) {
      throw new CommerceError('RESTAURANT_CLOSED', `${restaurant.name} is closed right now and cannot take orders.`, {
        restaurant_id: restaurant.id,
      });
    }

    await tx.update(confirmations).set({ usedAt: now }).where(eq(confirmations.id, row.id));

    const [order] = await tx
      .insert(orders)
      .values({
        userId: user.id,
        restaurantId: restaurant.id,
        restaurantName: restaurant.name,
        status: 'PLACED',
        items: currentSnapshot,
        subtotal: totals.subtotal,
        deliveryFee: totals.delivery_fee,
        total: totals.total,
        // The delivery address always comes from the user's profile, never from tool input.
        addressText: user.addressText,
        lat: user.lat,
        lng: user.lng,
        etaMinutes: row.etaMinutes,
        confirmationId: row.id,
        placedAt: now,
      })
      .returning();
    await tx.insert(orderEvents).values({ orderId: order.id, status: 'PLACED', at: now });

    // Close the cart and invalidate any other pending ids for it.
    await tx.update(carts).set({ status: 'converted', version: cart.version + 1, updatedAt: now }).where(eq(carts.id, cart.id));
    await tx
      .update(confirmations)
      .set({ supersededAt: now })
      .where(and(eq(confirmations.cartId, cart.id), isNull(confirmations.usedAt), isNull(confirmations.supersededAt)));

    const view = serializeOrder(order, [{ status: 'PLACED', at: now.toISOString() }]);
    return { ok: true as const, order: view, order_id: order.id, status: order.status };
  });
}
