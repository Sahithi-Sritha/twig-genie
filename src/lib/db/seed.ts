import fs from 'node:fs';
import path from 'node:path';
import type { Db } from '@/lib/db';
import { dishes, restaurants } from '@/lib/db/schema';

/**
 * Loads the Twiggy dataset (120 restaurants, 3000 dishes) and seeds the
 * database when it is empty. Runs inside the app process on first boot, so a
 * fresh deploy (local PGlite or a new Postgres) needs no separate seed step.
 *
 * Only one process may own an embedded PGlite directory. Running
 * `npm run seed` while the dev server is up is unnecessary: the server seeds
 * itself. `npm run seed` remains for explicit top-ups on an external Postgres.
 */

export type SeedRestaurant = {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  lat: number;
  lng: number;
  rating: number;
  open_hours: string;
  is_open: boolean;
  price_band: number;
};

export type SeedDish = {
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
};

export function datasetDir(): string {
  const candidates = [
    process.env.TWIGGY_DATASET_DIR,
    path.join(process.cwd(), 'twiggy_dataset', 'twiggy_genie_v1'),
    path.join(process.cwd(), 'data', 'twiggy_genie_v1'),
  ].filter((p): p is string => Boolean(p));
  for (const p of candidates) {
    if (fs.existsSync(path.join(p, 'restaurants.json'))) return p;
  }
  throw new Error(
    `Twiggy dataset not found. Looked in: ${candidates.join(', ')}. Put restaurants.json and dishes.json in twiggy_dataset/twiggy_genie_v1/.`,
  );
}

export function readDataset(): { restaurants: SeedRestaurant[]; dishes: SeedDish[] } {
  const dir = datasetDir();
  const restaurants = JSON.parse(fs.readFileSync(path.join(dir, 'restaurants.json'), 'utf8')) as SeedRestaurant[];
  const dishes = JSON.parse(fs.readFileSync(path.join(dir, 'dishes.json'), 'utf8')) as SeedDish[];
  return { restaurants, dishes };
}

function chunk<T>(arr: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, size + i));
  return out;
}

function toRows(data: ReturnType<typeof readDataset>) {
  const restRows = data.restaurants.map((r) => ({
    id: r.id,
    name: r.name,
    city: r.city,
    cuisine: r.cuisine,
    description: r.description ?? '',
    lat: r.lat,
    lng: r.lng,
    rating: r.rating,
    openHours: r.open_hours,
    isOpen: Boolean(r.is_open),
    priceBand: r.price_band,
  }));
  const dishRows = data.dishes.map((d) => ({
    id: d.id,
    restaurantId: d.restaurant_id,
    name: d.name,
    vegType: d.veg_type,
    jainFriendly: Boolean(d.jain_friendly),
    spiceLevel: d.spice_level,
    allergens: d.allergens ?? [],
    price: d.price,
    prepMinutes: d.prep_minutes,
    rating: d.rating,
  }));
  return { restRows, dishRows };
}

/**
 * Seeds every dataset row that is missing (idempotent). Set `onlyIfEmpty` to
 * skip entirely when the catalog already has data — that is the fast path the
 * app uses on boot.
 */
export async function seedCatalog(
  db: Db,
  opts: { onlyIfEmpty?: boolean; log?: (message: string) => void } = {},
): Promise<{ seeded: boolean; restaurants: number; dishes: number }> {
  const existing = await db.select({ id: restaurants.id }).from(restaurants).limit(1);
  if (opts.onlyIfEmpty && existing[0]) {
    return { seeded: false, restaurants: -1, dishes: -1 };
  }

  const { restRows, dishRows } = toRows(readDataset());
  for (const part of chunk(restRows, 60)) {
    await db.insert(restaurants).values(part).onConflictDoNothing();
  }
  for (const part of chunk(dishRows, 200)) {
    await db.insert(dishes).values(part).onConflictDoNothing();
  }
  opts.log?.(`Seeded dataset: ${restRows.length} restaurants, ${dishRows.length} dishes.`);
  return { seeded: true, restaurants: restRows.length, dishes: dishRows.length };
}

let bootSeed: Promise<void> | null = null;

/** Runs once per process: seeds the catalog if the database has no restaurants. */
export function ensureSeeded(db: Db, log?: (message: string) => void): Promise<void> {
  if (!bootSeed) {
    bootSeed = seedCatalog(db, { onlyIfEmpty: true, log }).then(
      () => undefined,
      (err) => {
        bootSeed = null;
        throw err;
      },
    );
  }
  return bootSeed;
}
