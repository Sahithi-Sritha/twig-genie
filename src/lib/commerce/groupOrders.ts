import { randomBytes } from 'node:crypto';
import { asc, eq } from 'drizzle-orm';
import type { Db } from '@/lib/db';
import { dishes, groupOrderItems, groupOrders, restaurants, users, type User } from '@/lib/db/schema';
import { addToCart, getOpenCart } from './cart';
import { CommerceError } from './errors';
import { DELIVERY_FEE } from './geo';
import { dishViolations } from './policy';

export type GroupOrderItemView = {
  id: string;
  participant_name: string;
  dish_id: string;
  dish_name: string;
  veg_type: string;
  qty: number;
  unit_price: number;
  line_total: number;
};

export type GroupOrderView = {
  code: string;
  title: string;
  status: string;
  host_name: string;
  restaurant: { id: string; name: string; city: string; cuisine: string; is_open: boolean } | null;
  items: GroupOrderItemView[];
  subtotal: number;
  delivery_fee: number;
  total: number;
  item_count: number;
};

function makeShareCode(): string {
  return randomBytes(4).toString('hex');
}

export async function createGroupOrder(
  db: Db,
  host: User,
  input: { restaurant_id?: string; title?: string } = {},
): Promise<GroupOrderView> {
  let restaurantId = input.restaurant_id?.trim().toUpperCase() || null;
  if (!restaurantId) {
    const cart = await getOpenCart(db, host.id);
    if (cart?.restaurantId) restaurantId = cart.restaurantId;
  }
  if (restaurantId) {
    const [rest] = await db.select().from(restaurants).where(eq(restaurants.id, restaurantId)).limit(1);
    if (!rest) throw new CommerceError('RESTAURANT_NOT_FOUND', `Restaurant ${restaurantId} was not found.`);
    if (!rest.isOpen) throw new CommerceError('RESTAURANT_CLOSED', `${rest.name} is closed right now.`);
  }
  const code = makeShareCode();
  const title = (input.title?.trim() || `${host.name.split(' ')[0] || 'Twiggy'}'s group order`).slice(0, 80);
  await db.insert(groupOrders).values({
    code,
    hostUserId: host.id,
    restaurantId,
    title,
    status: 'open',
  });
  return getGroupOrderView(db, code);
}

export async function getGroupOrderView(db: Db, codeRaw: string): Promise<GroupOrderView> {
  const code = codeRaw.trim().toLowerCase();
  const [group] = await db.select().from(groupOrders).where(eq(groupOrders.code, code)).limit(1);
  if (!group) throw new CommerceError('ORDER_NOT_FOUND', `Group order ${code} was not found.`);

  const [host] = await db.select({ name: users.name }).from(users).where(eq(users.id, group.hostUserId)).limit(1);
  const [rest] = group.restaurantId
    ? await db.select().from(restaurants).where(eq(restaurants.id, group.restaurantId)).limit(1)
    : [];

  const rows = await db
    .select({ item: groupOrderItems, dish: dishes })
    .from(groupOrderItems)
    .innerJoin(dishes, eq(dishes.id, groupOrderItems.dishId))
    .where(eq(groupOrderItems.groupOrderId, group.id))
    .orderBy(asc(groupOrderItems.addedAt));

  const items: GroupOrderItemView[] = rows.map(({ item, dish }) => ({
    id: item.id,
    participant_name: item.participantName,
    dish_id: dish.id,
    dish_name: dish.name,
    veg_type: dish.vegType,
    qty: item.qty,
    unit_price: dish.price,
    line_total: dish.price * item.qty,
  }));

  const subtotal = items.reduce((s, i) => s + i.line_total, 0);
  const deliveryFee = items.length > 0 ? DELIVERY_FEE : 0;

  return {
    code: group.code,
    title: group.title,
    status: group.status,
    host_name: host?.name ?? 'Host',
    restaurant: rest
      ? { id: rest.id, name: rest.name, city: rest.city, cuisine: rest.cuisine, is_open: rest.isOpen }
      : null,
    items,
    subtotal,
    delivery_fee: deliveryFee,
    total: subtotal + deliveryFee,
    item_count: items.reduce((s, i) => s + i.qty, 0),
  };
}

export async function addGroupOrderItem(
  db: Db,
  codeRaw: string,
  input: { participant_name: string; dish_id: string; qty?: number },
): Promise<GroupOrderView> {
  const code = codeRaw.trim().toLowerCase();
  const participant = input.participant_name.trim().slice(0, 40);
  if (!participant) throw new CommerceError('BAD_REQUEST', 'Enter your name to add an item.');
  const qty = Math.trunc(input.qty ?? 1);
  if (!Number.isInteger(qty) || qty < 1 || qty > 10) {
    throw new CommerceError('INVALID_QTY', 'qty must be between 1 and 10.');
  }
  const dishId = input.dish_id.trim().toUpperCase();

  const [group] = await db.select().from(groupOrders).where(eq(groupOrders.code, code)).limit(1);
  if (!group) throw new CommerceError('ORDER_NOT_FOUND', `Group order ${code} was not found.`);
  if (group.status !== 'open') throw new CommerceError('BAD_REQUEST', 'This group order is already closed.');

  const [host] = await db.select().from(users).where(eq(users.id, group.hostUserId)).limit(1);
  const [dishRow] = await db
    .select({ dish: dishes, restaurant: restaurants })
    .from(dishes)
    .innerJoin(restaurants, eq(restaurants.id, dishes.restaurantId))
    .where(eq(dishes.id, dishId))
    .limit(1);
  if (!dishRow) throw new CommerceError('DISH_NOT_FOUND', `Dish ${dishId} was not found.`);
  const { dish, restaurant } = dishRow;

  if (!restaurant.isOpen) {
    throw new CommerceError('RESTAURANT_CLOSED', `${restaurant.name} is closed right now.`);
  }
  if (host) {
    const violations = dishViolations(host, dish);
    if (violations.length > 0) {
      throw new CommerceError(
        violations[0].code === 'ALLERGEN_VIOLATION' ? 'ALLERGEN_VIOLATION' : 'DIET_VIOLATION',
        violations.map((v) => v.detail).join('. '),
      );
    }
  }
  if (group.restaurantId && group.restaurantId !== restaurant.id) {
    throw new CommerceError(
      'CART_RESTAURANT_CONFLICT',
      `This group order is from a different restaurant. Pick a dish from the same kitchen.`,
    );
  }
  if (!group.restaurantId) {
    await db.update(groupOrders).set({ restaurantId: restaurant.id }).where(eq(groupOrders.id, group.id));
  }

  await db.insert(groupOrderItems).values({
    groupOrderId: group.id,
    participantName: participant,
    dishId: dish.id,
    qty,
  });

  return getGroupOrderView(db, code);
}

/** Loads all group items into the host's cart so the normal preview + confirmation flow runs. */
export async function importGroupOrderToHostCart(db: Db, host: User, codeRaw: string) {
  const code = codeRaw.trim().toLowerCase();
  const [group] = await db.select().from(groupOrders).where(eq(groupOrders.code, code)).limit(1);
  if (!group || group.hostUserId !== host.id) {
    throw new CommerceError('ORDER_NOT_FOUND', 'Only the host can import this group order.');
  }
  const view = await getGroupOrderView(db, code);
  if (view.items.length === 0) {
    throw new CommerceError('CART_EMPTY', 'Add at least one item before loading into your cart.');
  }
  const totalsByDish = new Map<string, number>();
  for (const item of view.items) {
    totalsByDish.set(item.dish_id, (totalsByDish.get(item.dish_id) ?? 0) + item.qty);
  }
  let first = true;
  for (const [dish_id, qty] of totalsByDish.entries()) {
    await addToCart(db, host, { dish_id, qty: Math.min(20, qty), replace_cart: first });
    first = false;
  }
  await db.update(groupOrders).set({ status: 'imported' }).where(eq(groupOrders.id, group.id));
  return { ok: true as const, code, imported_items: view.items.length };
}
