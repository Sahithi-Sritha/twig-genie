import { and, eq, inArray } from 'drizzle-orm';
import type { Db } from '@/lib/db';
import { cartItems, carts, confirmations, dishes, restaurants, type Cart, type Dish, type User } from '@/lib/db/schema';
import { CommerceError } from './errors';
import { DELIVERY_FEE, HIGH_VALUE_THRESHOLD, travelMinutes } from './geo';
import { dishViolations, validateCart, type CartTotals } from './policy';
import { sanitizeUntrusted } from './sanitize';
import { textMatches } from './restaurants';

export type CartItemView = {
  dish_id: string;
  name: string;
  qty: number;
  unit_price: number;
  line_total: number;
  veg_type: string;
  allergens: string[];
  spice_level: number;
  prep_minutes: number;
};

export type CartView = {
  cart_id: string | null;
  restaurant: { id: string; name: string; city: string; cuisine: string; is_open: boolean; description: string } | null;
  items: CartItemView[];
  item_count: number;
  subtotal: number;
  delivery_fee: number;
  total: number;
  eta_minutes: number;
  high_value: boolean;
  requires_second_confirmation: boolean;
  budget: { default_budget: number; within_budget: boolean };
  constraints: { max_total?: number; max_eta_minutes?: number };
  version: number;
};

export type CartConstraints = { max_total?: number; max_eta_minutes?: number };

type ItemRow = { dish: Dish; qty: number };

async function loadItems(db: Db, cartId: string): Promise<ItemRow[]> {
  const rows = await db
    .select({ dish: dishes, qty: cartItems.qty })
    .from(cartItems)
    .innerJoin(dishes, eq(dishes.id, cartItems.dishId))
    .where(eq(cartItems.cartId, cartId));
  return rows;
}

export async function getOpenCart(db: Db, userId: string): Promise<Cart | null> {
  const rows = await db
    .select()
    .from(carts)
    .where(and(eq(carts.userId, userId), eq(carts.status, 'open')))
    .limit(1);
  return rows[0] ?? null;
}

function emptyView(user: User): CartView {
  return {
    cart_id: null,
    restaurant: null,
    items: [],
    item_count: 0,
    subtotal: 0,
    delivery_fee: 0,
    total: 0,
    eta_minutes: 0,
    high_value: false,
    requires_second_confirmation: false,
    budget: { default_budget: user.defaultBudget, within_budget: true },
    constraints: {},
    version: 0,
  };
}

/** Builds the single cart representation used by tools, the API, the agent and the UI. */
export async function buildCartView(db: Db, user: User, cart?: Cart | null): Promise<CartView> {
  const c = cart === undefined ? await getOpenCart(db, user.id) : cart;
  if (!c) return emptyView(user);
  const rows = await loadItems(db, c.id);
  if (rows.length === 0) {
    return { ...emptyView(user), cart_id: c.id, constraints: c.constraints ?? {}, version: c.version };
  }

  const [restaurant] = c.restaurantId
    ? await db.select().from(restaurants).where(eq(restaurants.id, c.restaurantId)).limit(1)
    : [];
  const validation = validateCart(user, rows);
  const totals: CartTotals = validation.ok
    ? validation.totals
    : {
        subtotal: rows.reduce((s, r) => s + r.dish.price * r.qty, 0),
        delivery_fee: DELIVERY_FEE,
        total: rows.reduce((s, r) => s + r.dish.price * r.qty, 0) + DELIVERY_FEE,
        item_count: rows.reduce((s, r) => s + r.qty, 0),
        high_value: false,
      };

  const eta = restaurant
    ? Math.max(...rows.map((r) => r.dish.prepMinutes)) + travelMinutes(restaurant, user)
    : 0;

  return {
    cart_id: c.id,
    restaurant: restaurant
      ? {
          id: restaurant.id,
          name: restaurant.name,
          city: restaurant.city,
          cuisine: restaurant.cuisine,
          is_open: restaurant.isOpen,
          description: sanitizeUntrusted(restaurant.description),
        }
      : null,
    items: rows
      .sort((a, b) => a.dish.id.localeCompare(b.dish.id))
      .map((r) => ({
        dish_id: r.dish.id,
        name: r.dish.name,
        qty: r.qty,
        unit_price: r.dish.price,
        line_total: r.dish.price * r.qty,
        veg_type: r.dish.vegType,
        allergens: r.dish.allergens,
        spice_level: r.dish.spiceLevel,
        prep_minutes: r.dish.prepMinutes,
      })),
    item_count: totals.item_count,
    subtotal: totals.subtotal,
    delivery_fee: totals.delivery_fee,
    total: totals.total,
    eta_minutes: eta,
    high_value: totals.total > HIGH_VALUE_THRESHOLD,
    requires_second_confirmation: totals.total > HIGH_VALUE_THRESHOLD,
    budget: { default_budget: user.defaultBudget, within_budget: totals.total <= user.defaultBudget },
    constraints: c.constraints ?? {},
    version: c.version,
  };
}

/** Invalidates every unused confirmation id for a cart. Called on every cart edit. */
async function cancelPendingForCart(db: Db, cartId: string) {
  const now = new Date();
  const pending = await db.select().from(confirmations).where(eq(confirmations.cartId, cartId));
  for (const c of pending) {
    if (!c.usedAt && !c.supersededAt) {
      await db.update(confirmations).set({ supersededAt: now }).where(eq(confirmations.id, c.id));
    }
  }
}

export type AddToCartInput = { dish_id: string; qty?: number; replace_cart?: boolean };

/**
 * Adds a dish to the user's open cart. Guardrails are enforced here, at the
 * edge: a dish that breaks the user's diet or allergen list is rejected before
 * any cart row is written. `qty: 0` removes the dish (used for swaps).
 */
export async function addToCart(db: Db, user: User, input: AddToCartInput) {
  const dishId = String(input.dish_id ?? '').trim().toUpperCase();
  const qty = input.qty === undefined ? 1 : Math.trunc(input.qty);

  return db.transaction(async (txRaw) => {
    const tx = txRaw as unknown as Db;
    const [row] = await tx
      .select({ dish: dishes, restaurant: restaurants })
      .from(dishes)
      .innerJoin(restaurants, eq(restaurants.id, dishes.restaurantId))
      .where(eq(dishes.id, dishId))
      .limit(1);
    if (!row) throw new CommerceError('DISH_NOT_FOUND', `Dish ${dishId} was not found.`);

    const { dish, restaurant } = row;

    // Removal is always allowed, even if the profile changed after adding.
    if (qty === 0) {
      const existing = await getOpenCart(tx, user.id);
      if (!existing) return { cart: await buildCartView(tx, user, existing), removed: { dish_id: dish.id, name: dish.name } };
      await tx.delete(cartItems).where(and(eq(cartItems.cartId, existing.id), eq(cartItems.dishId, dish.id)));
      const [updated] = await tx
        .update(carts)
        .set({ version: existing.version + 1, updatedAt: new Date() })
        .where(eq(carts.id, existing.id))
        .returning();
      await cancelPendingForCart(tx, existing.id);
      return { cart: await buildCartView(tx, user, updated), removed: { dish_id: dish.id, name: dish.name } };
    }

    if (!Number.isInteger(qty) || qty < 1 || qty > 20) {
      throw new CommerceError('INVALID_QTY', 'qty must be a whole number from 1 to 20. Use qty 0 to remove a dish.');
    }

    // Guardrail: never add an allergen or a dish that breaks the diet.
    const violations = dishViolations(user, dish);
    if (violations.length > 0) {
      const first = violations[0];
      throw new CommerceError(
        first.code === 'ALLERGEN_VIOLATION' ? 'ALLERGEN_VIOLATION' : 'DIET_VIOLATION',
        violations.map((v) => v.detail).join('. '),
        { dish_id: dish.id, dish_name: dish.name, violations },
      );
    }

    if (!restaurant.isOpen) {
      throw new CommerceError('RESTAURANT_CLOSED', `${restaurant.name} is closed right now and cannot take orders.`, {
        restaurant_id: restaurant.id,
      });
    }

    let cart = await getOpenCart(tx, user.id);
    if (!cart) {
      const [created] = await tx.insert(carts).values({ userId: user.id, restaurantId: restaurant.id }).returning();
      cart = created;
    } else if (cart.restaurantId && cart.restaurantId !== restaurant.id) {
      if (!input.replace_cart) {
        const [other] = await tx.select().from(restaurants).where(eq(restaurants.id, cart.restaurantId)).limit(1);
        throw new CommerceError(
          'CART_RESTAURANT_CONFLICT',
          `Your cart has items from ${other?.name ?? cart.restaurantId}. One order can only come from one restaurant. Pass replace_cart: true to start a new cart with ${restaurant.name}.`,
          { current_restaurant_id: cart.restaurantId, new_restaurant_id: restaurant.id },
        );
      }
      await tx.delete(cartItems).where(eq(cartItems.cartId, cart.id));
      const [reset] = await tx
        .update(carts)
        .set({ restaurantId: restaurant.id, constraints: {}, updatedAt: new Date() })
        .where(eq(carts.id, cart.id))
        .returning();
      cart = reset;
    } else if (!cart.restaurantId) {
      const [reset] = await tx
        .update(carts)
        .set({ restaurantId: restaurant.id, updatedAt: new Date() })
        .where(eq(carts.id, cart.id))
        .returning();
      cart = reset;
    }

    const [existingItem] = await tx
      .select()
      .from(cartItems)
      .where(and(eq(cartItems.cartId, cart.id), eq(cartItems.dishId, dish.id)))
      .limit(1);
    const nextQty = (existingItem?.qty ?? 0) + qty;
    if (nextQty > 20) {
      throw new CommerceError('INVALID_QTY', `You can order at most 20 of ${dish.name}. The cart already has ${existingItem?.qty ?? 0}.`);
    }
    if (existingItem) {
      await tx.update(cartItems).set({ qty: nextQty }).where(eq(cartItems.id, existingItem.id));
    } else {
      await tx.insert(cartItems).values({ cartId: cart.id, dishId: dish.id, qty });
    }

    const [updated] = await tx
      .update(carts)
      .set({ version: cart.version + 1, updatedAt: new Date() })
      .where(eq(carts.id, cart.id))
      .returning();
    await cancelPendingForCart(tx, cart.id);

    const view = await buildCartView(tx, user, updated);
    return {
      cart: view,
      added: { dish_id: dish.id, name: dish.name, qty_added: qty, line_total: dish.price * qty },
      warnings: buildWarnings(view, user),
    };
  });
}

export function buildWarnings(view: CartView, user: Pick<User, 'defaultBudget'>): string[] {
  const warnings: string[] = [];
  if (view.total > user.defaultBudget) {
    warnings.push(`Total ₹${view.total} is above the profile default budget of ₹${user.defaultBudget}.`);
  }
  if (view.high_value) {
    warnings.push(`Total ₹${view.total} is above ₹${HIGH_VALUE_THRESHOLD}. The user must confirm twice.`);
  }
  if (view.constraints.max_total !== undefined && view.total > view.constraints.max_total) {
    warnings.push(`Total ₹${view.total} is above the requested maximum of ₹${view.constraints.max_total}.`);
  }
  return warnings;
}

/** Stores request-level constraints (for example "under ₹350") on the open cart. */
export async function setCartConstraints(db: Db, user: User, constraints: CartConstraints): Promise<CartView> {
  const cart = await getOpenCart(db, user.id);
  if (!cart) return emptyView(user);
  const next: CartConstraints = {};
  if (constraints.max_total !== undefined) next.max_total = Math.max(1, Math.round(constraints.max_total));
  if (constraints.max_eta_minutes !== undefined) next.max_eta_minutes = Math.max(1, Math.round(constraints.max_eta_minutes));
  const changed = JSON.stringify(next) !== JSON.stringify(cart.constraints ?? {});
  if (!changed) return buildCartView(db, user, cart);
  const [updated] = await db
    .update(carts)
    .set({ constraints: next, version: cart.version + 1, updatedAt: new Date() })
    .where(eq(carts.id, cart.id))
    .returning();
  await cancelPendingForCart(db, cart.id);
  return buildCartView(db, user, updated);
}

/** Removes all items from the open cart (used by the UI "clear cart" button). */
export async function clearCart(db: Db, user: User): Promise<CartView> {
  const cart = await getOpenCart(db, user.id);
  if (!cart) return emptyView(user);
  await db.delete(cartItems).where(eq(cartItems.cartId, cart.id));
  const [updated] = await db
    .update(carts)
    .set({ version: cart.version + 1, constraints: {}, updatedAt: new Date() })
    .where(eq(carts.id, cart.id))
    .returning();
  await cancelPendingForCart(db, cart.id);
  return buildCartView(db, user, updated);
}

/** Finds menu dishes at the cart's restaurant matching a text query and safe for the user. */
export async function findSafeDishesAtCartRestaurant(
  db: Db,
  user: User,
  cart: Cart,
  query: string,
): Promise<(Dish & { eta: number })[]> {
  if (!cart.restaurantId) return [];
  const [restaurant] = await db.select().from(restaurants).where(eq(restaurants.id, cart.restaurantId)).limit(1);
  if (!restaurant) return [];
  const menu = await db.select().from(dishes).where(inArray(dishes.restaurantId, [restaurant.id]));
  return menu
    .filter((d) => textMatches(d.name, query) && dishViolations(user, d).length === 0)
    .map((d) => ({ ...d, eta: d.prepMinutes + travelMinutes(restaurant, user) }));
}
