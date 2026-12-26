import { inArray } from 'drizzle-orm';
import type { Db } from '@/lib/db';
import { dishes, restaurants, type Dish, type Restaurant, type User } from '@/lib/db/schema';
import { CommerceError } from './errors';
import { DELIVERY_FEE, etaMinutes, haversineKm, normalizeCity, travelMinutes } from './geo';
import { dietViolation, allergenViolation, dishViolations } from './policy';
import { sanitizeUntrusted } from './sanitize';

export type SearchRestaurantsInput = {
  query?: string;
  city?: string;
  cuisine?: string;
  veg?: boolean;
  max_dish_price?: number;
  min_rating?: number;
  max_eta_minutes?: number;
  open_only?: boolean;
  limit?: number;
};

export type DishView = {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: string;
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price: number;
  prep_minutes: number;
  rating: number;
  eta_minutes?: number;
  safe_for_user?: boolean;
  violations?: string[];
};

export type RestaurantView = {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  rating: number;
  price_band: number;
  is_open: boolean;
  open_hours: string;
  distance_km: number;
  travel_minutes: number;
  eta_minutes: number;
  delivery_fee: number;
  matching_dishes?: DishView[];
  safe_dish_count?: number;
};

function norm(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
}

const STOP_WORDS = new Set(['the', 'and', 'with', 'from', 'for', 'some', 'something', 'food', 'order', 'please', 'near', 'me', 'best', 'good', 'nice']);

/** Loose text match used for search. Also lets "Spice House 7" find "Spice House 64". */
export function textMatches(text: string, query: string | undefined): boolean {
  if (!query?.trim()) return true;
  const hay = norm(text);
  const q = norm(query);
  if (!q) return true;
  if (hay.includes(q)) return true;
  const tokens = q.split(' ').filter((t) => t.length >= 3 && !STOP_WORDS.has(t));
  if (tokens.length === 0) return false;
  return tokens.some((t) => hay.includes(t));
}

function toDishView(d: Dish, user: User, eta?: number): DishView {
  const view: DishView = {
    id: d.id,
    restaurant_id: d.restaurantId,
    name: d.name,
    veg_type: d.vegType,
    jain_friendly: d.jainFriendly,
    spice_level: d.spiceLevel,
    allergens: d.allergens,
    price: d.price,
    prep_minutes: d.prepMinutes,
    rating: d.rating,
  };
  if (eta !== undefined) view.eta_minutes = eta;
  view.safe_for_user = !dietViolation(user, d) && !allergenViolation(user, d);
  view.violations = dishViolations(user, d).map((v) => v.code);
  return view;
}

export function restaurantView(r: Restaurant, user: User): Omit<RestaurantView, 'eta_minutes'> {
  const distance_km = Number(haversineKm(r.lat, r.lng, user.lat, user.lng).toFixed(2));
  return {
    id: r.id,
    name: r.name,
    city: r.city,
    cuisine: r.cuisine,
    description: sanitizeUntrusted(r.description),
    rating: r.rating,
    price_band: r.priceBand,
    is_open: r.isOpen,
    open_hours: r.openHours,
    distance_km,
    travel_minutes: travelMinutes(r, user),
    delivery_fee: DELIVERY_FEE,
  };
}

/**
 * Search restaurants in a city with filters. ETA is prep time + travel time
 * from the restaurant to the user's saved address. Closed restaurants are
 * hidden by default because they cannot take orders.
 */
export async function searchRestaurants(db: Db, user: User, input: SearchRestaurantsInput = {}) {
  const city = normalizeCity(input.city ?? user.city);
  const openOnly = input.open_only !== false;
  const limit = Math.min(20, Math.max(1, Math.trunc(input.limit ?? 10)));
  const minRating = input.min_rating ?? 0;
  const maxEta = input.max_eta_minutes ?? Infinity;
  const maxDishPrice = input.max_dish_price ?? Infinity;

  const candidates = await db.select().from(restaurants).where(inArray(restaurants.city, city === 'Bengaluru' ? ['Bengaluru', 'Bangalore'] : [city]));
  const restById = new Map(candidates.map((r) => [r.id, r]));
  const allDishes = candidates.length
    ? await db.select().from(dishes).where(inArray(dishes.restaurantId, candidates.map((r) => r.id)))
    : [];
  const dishesByRest = new Map<string, Dish[]>();
  for (const d of allDishes) {
    const list = dishesByRest.get(d.restaurantId) ?? [];
    list.push(d);
    dishesByRest.set(d.restaurantId, list);
  }

  const out: RestaurantView[] = [];
  for (const r of candidates) {
    const rv = restaurantView(r, user);
    const menu = dishesByRest.get(r.id) ?? [];

    const mapped: DishView[] = menu
      .map((d) => toDishView(d, user, d.prepMinutes + rv.travel_minutes))
      .filter((d) => d.price <= maxDishPrice)
      .filter((d) => textMatches(`${d.name} ${rv.cuisine} ${rv.name}`, input.query) || (!input.query && true));

    if (openOnly && !r.isOpen) continue;
    if (input.cuisine && norm(r.cuisine) !== norm(input.cuisine)) continue;
    if (r.rating < minRating) continue;
    if (input.veg && !menu.some((d) => d.vegType === 'veg')) continue;
    if (input.query && !(textMatches(`${r.name} ${r.cuisine}`, input.query) || mapped.length > 0)) continue;

    const relevant = mapped.length > 0 ? mapped : menu.map((d) => toDishView(d, user));
    if (relevant.length === 0) continue;

    const eta = Math.min(...relevant.map((d) => d.eta_minutes ?? d.prep_minutes + rv.travel_minutes));
    if (eta > maxEta) continue;

    const matching = mapped
      .filter((d) => d.safe_for_user)
      .sort((a, b) => b.rating - a.rating || a.price - b.price)
      .slice(0, 5);
    const safeCount = menu.filter((d) => !dietViolation(user, d) && !allergenViolation(user, d)).length;

    out.push({ ...rv, eta_minutes: eta, matching_dishes: matching, safe_dish_count: safeCount });
  }

  out.sort((a, b) => b.rating - a.rating || a.eta_minutes - b.eta_minutes || a.name.localeCompare(b.name));
  const top = out.slice(0, limit);
  return {
    ok: true as const,
    city,
    count: out.length,
    restaurants: top,
    note: top.length === 0 ? 'No restaurant matches these filters. Try a wider budget, a different cuisine, or a higher ETA.' : undefined,
  };
}

/** Full menu for one restaurant, marked with per-dish safety for this user. */
export async function getMenu(db: Db, user: User, restaurantIdInput: string) {
  const restaurantId = String(restaurantIdInput ?? '').trim().toUpperCase();
  const [r] = await db.select().from(restaurants).where(inArray(restaurants.id, [restaurantId]));
  if (!r) throw new CommerceError('RESTAURANT_NOT_FOUND', `Restaurant ${restaurantId} was not found.`);
  const menu = await db.select().from(dishes).where(inArray(dishes.restaurantId, [r.id]));
  const rv = restaurantView(r, user);
  const list = menu
    .map((d) => toDishView(d, user, d.prepMinutes + rv.travel_minutes))
    .sort((a, b) => a.id.localeCompare(b.id));
  const safe = list.filter((d) => d.safe_for_user);

  return {
    ok: true as const,
    restaurant: {
      ...rv,
      eta_minutes: safe.length ? Math.min(...safe.map((d) => d.eta_minutes ?? 999)) : Math.min(...list.map((d) => d.eta_minutes ?? 999)),
      safe_dish_count: safe.length,
    },
    dishes: list,
    safe_dish_ids: safe.map((d) => d.id),
    unsafe_dish_ids: list.filter((d) => !d.safe_for_user).map((d) => d.id),
  };
}

export function dishEtaForUser(dish: Pick<Dish, 'prepMinutes'>, r: Pick<Restaurant, 'lat' | 'lng'>, user: Pick<User, 'lat' | 'lng'>) {
  return etaMinutes(dish.prepMinutes, r, user);
}
