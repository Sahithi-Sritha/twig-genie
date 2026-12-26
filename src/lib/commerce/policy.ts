import type { Dish, User } from '@/lib/db/schema';
import { DELIVERY_FEE, HIGH_VALUE_THRESHOLD } from './geo';

export const ALLERGENS = ['peanut', 'tree_nut', 'dairy', 'gluten', 'soy', 'egg', 'shellfish'] as const;
export const DIETS = ['veg', 'nonveg', 'jain', 'eggetarian'] as const;

export type Diet = (typeof DIETS)[number];

const ALLERGEN_ALIASES: Record<string, string> = {
  peanuts: 'peanut',
  'tree nut': 'tree_nut',
  treenut: 'tree_nut',
  nuts: 'tree_nut',
  'tree nuts': 'tree_nut',
  milk: 'dairy',
  lactose: 'dairy',
  wheat: 'gluten',
  gluten_free: 'gluten',
  soya: 'soy',
  eggs: 'egg',
  prawn: 'shellfish',
  shrimp: 'shellfish',
  seafood: 'shellfish',
};

export function normalizeAllergen(input: string): string {
  const key = input.trim().toLowerCase().replace(/-/g, ' ');
  return ALLERGEN_ALIASES[key] ?? key.replace(/\s+/g, '_');
}

export function normalizeAllergens(input: unknown): string[] {
  if (!Array.isArray(input)) return [];
  return [...new Set(input.filter((x): x is string => typeof x === 'string').map(normalizeAllergen).filter(Boolean))];
}

export function normalizeDiet(input: unknown): Diet {
  const key = String(input ?? '').trim().toLowerCase().replace(/[\s_-]/g, '');
  if (key === 'nonveg' || key === 'nonvegetarian' || key === 'meat') return 'nonveg';
  if (key === 'jain') return 'jain';
  if (key === 'eggetarian' || key === 'egg') return 'eggetarian';
  return 'veg';
}

export type Violation = {
  code: 'ALLERGEN_VIOLATION' | 'DIET_VIOLATION';
  dish_id: string;
  dish_name: string;
  detail: string;
};

/** Checks one dish against the user's diet. Code, not prompt. */
export function dietViolation(user: Pick<User, 'diet'>, dish: Pick<Dish, 'vegType' | 'jainFriendly'>): string | null {
  switch (normalizeDiet(user.diet)) {
    case 'veg':
      return dish.vegType === 'veg' ? null : `diet is veg, dish is ${dish.vegType}`;
    case 'jain':
      if (dish.vegType !== 'veg') return `diet is jain, dish is ${dish.vegType}`;
      return dish.jainFriendly ? null : 'diet is jain, dish is not jain-friendly';
    case 'eggetarian':
      return dish.vegType === 'veg' || dish.vegType === 'egg' ? null : `diet is eggetarian, dish is ${dish.vegType}`;
    case 'nonveg':
    default:
      return null;
  }
}

/** Checks one dish against the user's allergens. Code, not prompt. */
export function allergenViolation(
  user: Pick<User, 'allergens'>,
  dish: Pick<Dish, 'allergens'>,
): string | null {
  const mine = normalizeAllergens(user.allergens);
  const hits = dish.allergens.map(normalizeAllergen).filter((a) => mine.includes(a));
  return hits.length ? hits.join(', ') : null;
}

/** All code-level violations for one dish. */
export function dishViolations(
  user: Pick<User, 'diet' | 'allergens'>,
  dish: Pick<Dish, 'id' | 'name' | 'vegType' | 'jainFriendly' | 'allergens'>,
): Violation[] {
  const out: Violation[] = [];
  const allergen = allergenViolation(user, dish);
  if (allergen) {
    out.push({
      code: 'ALLERGEN_VIOLATION',
      dish_id: dish.id,
      dish_name: dish.name,
      detail: `${dish.name} contains ${allergen}, which is on your allergen list`,
    });
  }
  const diet = dietViolation(user, dish);
  if (diet) {
    out.push({ code: 'DIET_VIOLATION', dish_id: dish.id, dish_name: dish.name, detail: `${dish.name}: ${diet}` });
  }
  return out;
}

export type PricedItem = { dish: Dish; qty: number };

export type CartTotals = {
  subtotal: number;
  delivery_fee: number;
  total: number;
  item_count: number;
  high_value: boolean;
};

export type CartValidation =
  | { ok: true; totals: CartTotals }
  | { ok: false; code: 'VALIDATION_FAILED'; message: string; violations: Violation[] };

/**
 * The single policy gate used by add_to_cart, preview_order, place_order and
 * the agent. It checks every line for allergens and diet, checks quantities,
 * and computes totals. Callers must not add their own copies of these rules.
 */
export function validateCart(
  user: Pick<User, 'diet' | 'allergens'>,
  items: PricedItem[],
): CartValidation {
  const violations: Violation[] = [];

  for (const item of items) {
    if (!Number.isInteger(item.qty) || item.qty < 1 || item.qty > 20) {
      violations.push({
        code: 'DIET_VIOLATION',
        dish_id: item.dish.id,
        dish_name: item.dish.name,
        detail: `quantity for ${item.dish.name} must be between 1 and 20`,
      });
      continue;
    }
    violations.push(...dishViolations(user, item.dish));
  }

  if (violations.length > 0) {
    return {
      ok: false,
      code: 'VALIDATION_FAILED',
      message: 'This cart breaks your dietary or allergen guardrails.',
      violations,
    };
  }

  const subtotal = items.reduce((sum, i) => sum + i.dish.price * i.qty, 0);
  const delivery_fee = DELIVERY_FEE;
  const total = subtotal + delivery_fee;
  return {
    ok: true,
    totals: {
      subtotal,
      delivery_fee,
      total,
      item_count: items.reduce((sum, i) => sum + i.qty, 0),
      high_value: total > HIGH_VALUE_THRESHOLD,
    },
  };
}
