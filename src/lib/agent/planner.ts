import type { User } from '@/lib/db/schema';
import { isConfirmationText } from './confirm';
import type { GenieMcp } from './mcp';
import { HIGH_VALUE_THRESHOLD } from '@/lib/commerce/geo';

/* eslint-disable @typescript-eslint/no-explicit-any */
type AnyRecord = Record<string, any>;

export type TraceEntry = { name: string; input: Record<string, unknown>; output: unknown };
export type PlannerResult = { text: string; trace: TraceEntry[]; model: 'offline-planner' };

const DESSERT_RE = /gulab|jamun|rasmalai|brownie|kulfi|halwa|kheer|custard|chikki|ladoo|laddu|ice cream|cake|sweet|dessert|meetha|mithai/i;
const HINGLISH_RE = /\b(mujhe|chahiye|kuch|teekha|tikha|meetha|mithai|bhookh|bhook|mangwa|bhej|kahan|mera|ke\s+andar|se\s+kam|bhai|yaar|haan|theek|thik|kar\s+do|bilkul|jaldi|sasta|khana)\b/i;

const DISH_PHRASES: [RegExp, string][] = [
  [/paneer\s+biryanis?/, 'paneer biryani'],
  [/chicken\s+biryanis?/, 'chicken biryani'],
  [/mutton\s+biryanis?/, 'mutton biryani'],
  [/veg\s+(?:dum\s+)?biryanis?/, 'veg biryani'],
  [/egg\s+biryanis?/, 'egg biryani'],
  [/prawn\s+curry/, 'prawn curry'],
  [/egg\s+fried\s+rice/, 'egg fried rice'],
  [/\bpaneer\b/, 'paneer'],
  [/\bbiryani\b/, 'biryani'],
  [/\bdosa\b/, 'dosa'],
  [/\bidli\b/, 'idli'],
  [/\bmomos?\b/, 'momo'],
  [/\bnoodles?\b/, 'noodles'],
  [/\bmanchurian\b/, 'manchurian'],
  [/\bthali\b/, 'thali'],
  [/\bsalad\b/, 'salad'],
  [/\bchaat\b/, 'chaat'],
  [/\bkathi\s*roll\b|\brolls?\b/, 'roll'],
  [/\bpav\b/, 'vada pav'],
  [/\bchicken\b/, 'chicken'],
  [/\bfish\b/, 'fish'],
  [/\bcrab\b/, 'crab'],
];

const CUISINES: [RegExp, string][] = [
  [/\bchinese\b/, 'Chinese'],
  [/\bsouth\s*indian\b/, 'South Indian'],
  [/\bnorth\s*indian\b/, 'North Indian'],
  [/\bstreet\s*food\b/, 'Street Food'],
  [/\bseafood\b/, 'Seafood'],
  [/\bhealthy\b/, 'Healthy'],
];

function norm(s: string): string {
  return String(s ?? '')
    .toLowerCase()
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function shortId(id: unknown): string {
  return typeof id === 'string' ? id.slice(0, 8) : 'order';
}

function parseMaxTotal(t: string): number | undefined {
  const m =
    /(?:under|below|less than|within|upto|up to|max(?:imum)?(?: of)?|budget(?: of| is)?|at most)\s*(?:₹|rs\.?|inr)?\s*(\d{2,5})/.exec(t) ??
    /(?:₹|rs\.?|inr)?\s*(\d{2,5})\s*(?:ke\s+andar|tak|se\s+kam|rupees?\s+ke\s+andar)/.exec(t) ??
    /(?:₹|rs\.?|inr)\s*(\d{2,5})/.exec(t);
  if (!m) return undefined;
  const n = Number(m[1]);
  return Number.isFinite(n) && n >= 50 && n <= 100000 ? n : undefined;
}

function parseMaxEta(t: string): number | undefined {
  const m = /(?:arrives?|arrive|delivered?|delivery|in|within)\s*(?:in|within|under)?\s*(\d{1,3})\s*(?:min|mins|minutes)/.exec(t);
  if (!m) return undefined;
  const n = Number(m[1]);
  return Number.isFinite(n) && n >= 5 && n <= 240 ? n : undefined;
}

function parseQty(t: string): number {
  const clamp = (n: number) => Math.min(20, Math.max(1, n));
  const m = /\b(?:order|add|get|buy|send)\s+(\d{1,2})\b/.exec(t);
  if (m) return clamp(Number(m[1]));
  const m2 =
    /\b(\d{1,2})\s+(?:x\s+)?(?:paneer|chicken|veg|egg|prawn|mutton|fish|crab|biryani|naan|dosa|idli|momos?|rolls?|cakes?|pizzas?|burgers?|thalis?|gulab|jamun|brownie|rasmalai|kulfi|halwa|vada|pav)\b/.exec(t);
  if (m2) return clamp(Number(m2[1]));
  if (/\bfor two\b|\bfor 2\b|\b2 people\b|\btwo people\b/.test(t)) return 2;
  if (/\bfor three\b|\bfor 3\b|\b3 people\b/.test(t)) return 3;
  return 1;
}

function parseRestaurantQuery(t: string): string | undefined {
  const m = /\bfrom\s+([a-z0-9][a-z0-9\s'&-]{1,40}?)(?=,|\.|\s+whatever\b|\s+and\b|\s+with\b|\s+under\b|\s+for\b|\s+please\b|$)/i.exec(t);
  return m ? m[1].trim() : undefined;
}

function extractDishQuery(t: string, restaurantQuery?: string): string | undefined {
  let s = t;
  if (restaurantQuery) s = s.replace(restaurantQuery.toLowerCase(), ' ');
  for (const [re, q] of DISH_PHRASES) {
    if (re.test(s)) return q;
  }
  return undefined;
}

function dishRelevant(name: string, dishQuery: string | undefined, isDessert: boolean, relax: boolean): boolean {
  if (isDessert && !dishQuery) return DESSERT_RE.test(name);
  if (!dishQuery) return true;
  const n = norm(name);
  const tokens = dishQuery.split(' ').filter(Boolean);
  if (!relax) return tokens.every((tok) => n.includes(tok));
  return tokens.length > 0 && n.includes(tokens[0]);
}

const SAFE_ALTERNATIVE_LINE = 'Want me to pick one of these for you?';

/**
 * Deterministic agent used when no OPENROUTER_API_KEY is set (and for tests).
 * It drives the SAME MCP tools over the same /mcp endpoint as the LLM agent,
 * applies the same guardrails and confirmation flow, and returns its text plus
 * a tool trace so the UI shows the same tool cards.
 */
export async function runOfflinePlanner(
  mcp: GenieMcp,
  user: Pick<User, 'diet' | 'allergens' | 'city' | 'addressText' | 'name' | 'defaultBudget'>,
  userTexts: string[],
): Promise<PlannerResult> {
  const trace: TraceEntry[] = [];
  const call = async (name: string, input: AnyRecord = {}): Promise<AnyRecord> => {
    const out = await mcp.call(name, input);
    trace.push({ name, input, output: out });
    return out as AnyRecord;
  };

  const latestRaw = userTexts[userTexts.length - 1] ?? '';
  const t = latestRaw.toLowerCase().trim();
  const isHinglish = HINGLISH_RE.test(t);
  const reply = (text: string): PlannerResult => ({ text, trace, model: 'offline-planner' });

  const allergenList = user.allergens.map((a) => a.toLowerCase()).join(', ');
  const dietLabel = user.diet === 'nonveg' ? 'non-veg' : user.diet;

  // ---- order status helpers ------------------------------------------------
  if ((/\bcancel\b/.test(t) && /\b(order|it)\b/.test(t)) || /^cancel\b/.test(t)) {
    const res = await call('cancel_order', {});
    if (res.ok) {
      return reply(`Cancelled order ${shortId(res.order_id)} from ${res.restaurant?.name ?? 'Twiggy'}. I've updated the status to CANCELLED.`);
    }
    if (res.error?.code === 'ORDER_NOT_FOUND') return reply("You don't have an active order to cancel right now.");
    return reply(`I couldn't cancel that: ${res.error?.message ?? 'please try again.'}`);
  }
  if (/\b(where('s| is) my order|track (my |the )?order|order status|track it|mera order kahan|order kahan hai|status kya hai)\b/.test(t)) {
    const res = await call('track_order', {});
    if (!res.ok) return reply(res.error?.code === 'ORDER_NOT_FOUND' ? (isHinglish ? 'Abhi aapka koi order nahi hai. Kuch mangwana hai?' : "You don't have an order yet. Want me to find something to eat?") : `I couldn't find that order: ${res.error?.message ?? ''}`);
    const statusText = String(res.status ?? '').replace(/_/g, ' ').toLowerCase();
    return reply(
      isHinglish
        ? `Aapka order ${shortId(res.order_id)} (${res.restaurant?.name ?? 'Twiggy'}) abhi ${statusText} hai. Total ₹${res.total}, ETA lagbhag ${res.eta_minutes} min.`
        : `Your order ${shortId(res.order_id)} from ${res.restaurant?.name ?? 'Twiggy'} is ${statusText}. Total ₹${res.total}, ETA about ${res.eta_minutes} min. I'll update you as it moves.`,
    );
  }

  const previewMessage = (p: AnyRecord, notes: string[] = []): string => {
    const lines: string[] = [];
    if (notes.length > 0) lines.push(notes.join(' '));
    lines.push(`Here's your order from ${p.restaurant?.name ?? 'Twiggy'}:`);
    for (const it of p.items ?? []) lines.push(`- ${it.qty} x ${it.name}: ₹${it.line_total}`);
    lines.push(`Subtotal ₹${p.subtotal} + delivery ₹${p.delivery_fee} = ₹${p.total}`);
    lines.push(`ETA about ${p.eta_minutes} min. Deliver to ${p.address ?? user.addressText}.`);
    if (p.stage === 'pending_high_value') {
      lines.push(
        isHinglish
          ? `Ye total ₹${HIGH_VALUE_THRESHOLD} se upar hai, toh ek aur baar confirm karna hoga. Place karne ke liye dobara "haan" ya "yes" likhein.`
          : `This total is above ₹${HIGH_VALUE_THRESHOLD}, so I need one more confirmation. Reply yes again to place it.`,
      );
    } else {
      lines.push(isHinglish ? 'Order place kar du? Confirm karne ke liye "haan" ya "yes" likhein.' : 'Shall I place the order? Reply yes to confirm.');
    }
    return lines.join('\n');
  };

  // ---- clear "yes" to a shown preview --------------------------------------
  if (isConfirmationText(t)) {
    const cart = await call('view_cart', {});
    if (!cart.ok || !cart.cart || cart.cart.item_count === 0) {
      return reply('Your cart is empty right now. Tell me what you would like to order.');
    }
    const previousTexts = userTexts.slice(0, -1).filter((x) => !isConfirmationText(x));
    const lastRequest = previousTexts[previousTexts.length - 1] ?? '';
    const maxTotal = parseMaxTotal(lastRequest.toLowerCase());
    const preview = await call('preview_order', { high_value_ack: true, ...(maxTotal !== undefined ? { max_total: maxTotal } : {}) });
    if (!preview.ok) {
      const e = preview.error ?? {};
      if (e.code === 'BUDGET_EXCEEDED') {
        return reply(`That comes to ₹${e.total}, above your ₹${e.max_total} limit. Tell me a cheaper dish and I'll swap it in.`);
      }
      return reply(`I couldn't confirm the order: ${e.message ?? 'please try again.'}`);
    }
    if (preview.stage !== 'ready') {
      return reply(`This order totals ₹${preview.total}. Reply yes again to confirm it.`);
    }
    const placed = await call('place_order', { confirmation_id: preview.confirmation_id });
    if (!placed.ok) return reply(`I couldn't place the order: ${placed.error?.message ?? 'please try again.'}`);
    const o = placed.order;
    const items = (o.items ?? []).map((i: AnyRecord) => `${i.qty} x ${i.name}`).join(', ');
    return reply(
      [
        `Order placed! ${shortId(o.order_id)} from ${o.restaurant.name}.`,
        `${items}. Total ₹${o.total}.`,
        `ETA about ${o.eta_minutes} min. Deliver to ${o.address}. Status: ${o.status}.`,
        'You can watch the live status in the order panel.',
      ].join('\n'),
    );
  }

  // ---- multi-turn edits ----------------------------------------------------
  const makeTwo = /make (?:it|that) (?:two|2|double)\b/.test(t) || /\badd one more\b|\bone more\b/.test(t);
  if (makeTwo) {
    const cart = await call('view_cart', {});
    const items: AnyRecord[] = cart.ok ? (cart.cart?.items ?? []) : [];
    if (items.length === 0) {
      return reply("What would you like me to make two of? Tell me the dish and I'll add it.");
    }
    if (items.length > 1) {
      return reply(`Which dish should I make two of: ${items.map((i) => i.name).join(', ')}?`);
    }
    const item = items[0];
    const added = await call('add_to_cart', { dish_id: item.dish_id, qty: Math.max(1, 2 - item.qty) });
    if (!added.ok) return reply(`I couldn't add another ${item.name}: ${added.error?.message ?? 'please try again.'}`);
    const preview = await call('preview_order', {});
    if (!preview.ok) return reply(`I couldn't preview that: ${preview.error?.message ?? 'please try again.'}`);
    return reply(previewMessage(preview, [`Added one more ${item.name}.`]));
  }

  const swap = /swap (?:the |out )?(.+?) (?:for|with) (.+)/.exec(t);
  if (swap) {
    const cart = await call('view_cart', {});
    const items: AnyRecord[] = cart.ok ? (cart.cart?.items ?? []) : [];
    if (items.length === 0) return reply('Your cart is empty, so there is nothing to swap yet.');
    const targetTokens = norm(swap[1]).split(' ').filter(Boolean);
    const old =
      items.find((i) => targetTokens.every((tok) => norm(i.name).includes(tok))) ??
      items.find((i) => targetTokens.some((tok) => norm(i.name).includes(tok)));
    if (!old) {
      return reply(`I don't see ${swap[1].trim()} in your cart. Your cart has: ${items.map((i) => i.name).join(', ')}.`);
    }
    const restaurantId = cart.cart?.restaurant?.id;
    const menu = await call('get_menu', { restaurant_id: restaurantId });
    const lessSpicy = /less spicy|milder|not spicy/.test(t);
    const base = targetTokens[0] ?? '';
    const candidates: AnyRecord[] = (menu.ok ? (menu.dishes ?? []) : []).filter(
      (d: AnyRecord) =>
        d.safe_for_user &&
        d.id !== old.dish_id &&
        (!lessSpicy || d.spice_level < old.spice_level) &&
        (norm(d.name).includes(base) || targetTokens.some((tok) => norm(d.name).includes(tok))),
    );
    if (candidates.length === 0) {
      return reply(`I couldn't find a safer or milder swap for ${old.name} at ${menu.restaurant?.name ?? 'that restaurant'}.`);
    }
    candidates.sort((a, b) => a.spice_level - b.spice_level || b.rating - a.rating);
    const pick = candidates[0];
    const removed = await call('add_to_cart', { dish_id: old.dish_id, qty: 0 });
    const added = await call('add_to_cart', { dish_id: pick.id, qty: old.qty });
    if (!added.ok) {
      await call('add_to_cart', { dish_id: old.dish_id, qty: old.qty });
      return reply(`I couldn't swap ${old.name}: ${added.error?.message ?? 'please try again.'}`);
    }
    const preview = await call('preview_order', {});
    if (!preview.ok) return reply(`I couldn't preview the swap: ${preview.error?.message ?? 'please try again.'}`);
    const note = removed.ok
      ? `Swapped ${old.name} for ${pick.name} (spice level ${pick.spice_level}).`
      : `Added ${pick.name}.`;
    return reply(previewMessage(preview, [note]));
  }

  // ---- new order request ---------------------------------------------------
  const restaurantQuery = parseRestaurantQuery(t);
  const dishQuery = extractDishQuery(t, restaurantQuery);
  let cuisine: string | undefined;
  for (const [re, name] of CUISINES) {
    if (re.test(t)) {
      cuisine = name;
      break;
    }
  }
  const isDessert = !dishQuery && !cuisine && DESSERT_RE.test(t);
  if (isDessert) cuisine = 'Desserts';
  const wantsSpicy = /\b(spicy|teekha|tikha|masaledar)\b/.test(t) && !/less spicy|not spicy|mild|kam teekha/.test(t);
  const wantsLight = /\b(light|halka)\b/.test(t);
  const maxTotal = parseMaxTotal(t);
  const maxEta = parseMaxEta(t);
  const qty = parseQty(t);
  const profileFoodWords = /\b(jain|gluten|vegan|vegetarian|dairy|allerg\w*|healthy|protein|meal|combo)\b/.test(t);

  // Ambiguous request: ask exactly one question, do not add or preview.
  const concrete =
    Boolean(dishQuery) || Boolean(cuisine) || Boolean(restaurantQuery) || wantsSpicy || wantsLight || maxTotal !== undefined || profileFoodWords;
  if (!concrete) {
    if (/^(hi|hello|hey|namaste|hola)\b/.test(t) || /\bwhat can you do\b|\bhelp\b/.test(t)) {
      return reply(
        `Hi ${user.name.split(' ')[0]}! I'm Genie. Tell me what you're craving, your budget if you have one, and anything to avoid (${allergenList || 'no allergies on file'}). I'll find safe dishes, show the cart, and only order after you say yes.`,
      );
    }
    return reply('Happy to help! What are you in the mood for: a cuisine, a dish, or a budget?');
  }

  const searchBase: AnyRecord = { limit: 8 };
  if (cuisine) searchBase.cuisine = cuisine;
  if (maxEta !== undefined) searchBase.max_eta_minutes = maxEta;
  if (user.diet === 'veg' || user.diet === 'jain') searchBase.veg = true;

  const menus = new Map<string, AnyRecord>();
  const getMenuCached = async (id: string): Promise<AnyRecord> => {
    if (!menus.has(id)) menus.set(id, await call('get_menu', { restaurant_id: id }));
    return menus.get(id) as AnyRecord;
  };

  const runSearch = async (query: string | undefined): Promise<AnyRecord[]> => {
    const args: AnyRecord = { ...searchBase };
    if (query) args.query = query;
    const res = await call('search_restaurants', args);
    return res.ok ? ((res.restaurants ?? []) as AnyRecord[]) : [];
  };

  let effectiveQuery: string | undefined = restaurantQuery ?? dishQuery;
  let restaurants = await runSearch(effectiveQuery);
  let relaxedDishQuery = false;

  // "paneer biryani" not found: relax to "paneer" (or first word) before giving up.
  if (restaurants.length === 0 && dishQuery && effectiveQuery && dishQuery.includes(' ') && !restaurantQuery) {
    effectiveQuery = dishQuery.split(' ')[0];
    relaxedDishQuery = true;
    restaurants = await runSearch(effectiveQuery);
  }
  // Restaurant "Spice House 7" style: retry without a trailing number.
  if (restaurants.length === 0 && restaurantQuery && /\s\d+$/.test(restaurantQuery)) {
    effectiveQuery = restaurantQuery.replace(/\s*\d+$/, '');
    restaurants = await runSearch(effectiveQuery);
  }
  if (restaurants.length === 0 && restaurantQuery && !/\s\d+$/.test(restaurantQuery)) {
    effectiveQuery = restaurantQuery.split(' ').slice(0, 2).join(' ');
    restaurants = await runSearch(effectiveQuery);
  }

  // A restaurant name must share at least two words with the query (or its
  // only long word). "Spice House 7" must not silently match "Chaat House 49".
  if (restaurantQuery) {
    const wants = norm(restaurantQuery)
      .split(' ')
      .filter((x) => x.length >= 3);
    const need = Math.min(2, wants.length);
    if (need > 0) {
      restaurants = restaurants.filter((r) => wants.filter((tok) => norm(r.name).includes(tok)).length >= need);
    }
  }

  const limitText =
    maxTotal !== undefined
      ? ` within ₹${maxTotal}`
      : maxEta !== undefined
        ? ` that arrives in ${maxEta} minutes`
        : wantsSpicy
          ? ' that is spicy'
          : wantsLight
            ? ' that is light'
            : '';
  const allergenFree = user.allergens.length > 0 ? `${allergenList.replace(/_/g, ' ')}-free` : 'safe';

  const safeAlternatives = async (count = 3): Promise<string> => {
    const searchArgs: AnyRecord = { limit: 6 };
    if (maxTotal !== undefined) searchArgs.max_dish_price = Math.max(1, maxTotal - 25);
    const res = await call('search_restaurants', searchArgs);
    const list = (res.ok ? (res.restaurants ?? []) : []) as AnyRecord[];
    const picks: string[] = [];
    const seen = new Set<string>();
    const add = (r: AnyRecord, d: AnyRecord) => {
      if (seen.has(d.id) || picks.length >= count) return;
      seen.add(d.id);
      picks.push(`${d.name} at ${r.name} (₹${d.price}, ${d.rating}★)`);
    };
    for (const r of list) {
      for (const d of (r.matching_dishes ?? []) as AnyRecord[]) {
        if (isDessert && !DESSERT_RE.test(d.name)) continue;
        add(r, d);
      }
    }
    // No safe dessert under the budget: offer other safe dishes in budget.
    if (picks.length === 0) {
      for (const r of list) for (const d of (r.matching_dishes ?? []) as AnyRecord[]) add(r, d);
    }
    return picks.join('; ');
  };

  if (restaurants.length === 0) {
    const alts = await safeAlternatives();
    let first: string;
    if (restaurantQuery) first = `I couldn't find "${restaurantQuery}" in ${user.city}.`;
    else if (isDessert) first = `I couldn't find a ${allergenFree} dessert${limitText} in ${user.city}.`;
    else if (cuisine) first = `I couldn't find ${cuisine} food that is ${allergenFree}${limitText} in ${user.city}.`;
    else if (dishQuery) first = `I couldn't find ${dishQuery}${limitText} that is ${allergenFree} in ${user.city}.`;
    else first = `I couldn't find anything${limitText} that is ${allergenFree} in ${user.city}.`;
    const parts = [first];
    if (alts) {
      parts.push(`Safe picks for you: ${alts}.`);
      parts.push('Want me to try one of these?');
    } else {
      parts.push('Try a different dish, a higher budget, or a broader cuisine.');
    }
    return reply(parts.join(' '));
  }

  // Pick the best safe dish. Try exact dish match first, then a relaxed match.
  const choose = async (relax: boolean): Promise<{ rest: AnyRecord; dish: AnyRecord } | null> => {
    let best: { rest: AnyRecord; dish: AnyRecord; score: number } | null = null;
    for (const r of restaurants.slice(0, 6)) {
      const menu = await getMenuCached(r.id);
      if (!menu.ok) continue;
      for (const d of (menu.dishes ?? []) as AnyRecord[]) {
        if (!dishRelevant(d.name, dishQuery, isDessert, relax)) continue;
        if (wantsSpicy && (d.spice_level ?? 0) < 3) continue;
        if (wantsLight && (d.spice_level ?? 9) > 2) continue;
        if (maxEta !== undefined && (d.eta_minutes ?? 999) > maxEta) continue;
        if (maxTotal !== undefined && d.price * qty + 25 > maxTotal) continue;
        if (!d.safe_for_user) continue;
        const score = wantsSpicy ? d.spice_level * 10 + d.rating : d.rating * 10 - d.price / 1000;
        if (!best || score > best.score) best = { rest: r, dish: d, score };
      }
    }
    return best ? { rest: best.rest, dish: best.dish } : null;
  };

  let pick = await choose(Boolean(relaxedDishQuery));
  if (!pick && dishQuery && dishQuery.includes(' ') && !relaxedDishQuery) {
    relaxedDishQuery = true;
    pick = await choose(true);
  }

  if (!pick) {
    // Explain why: unsafe matches, or constraints.
    const unsafe: { rest: AnyRecord; dish: AnyRecord }[] = [];
    for (const r of restaurants.slice(0, 6)) {
      const menu = await getMenuCached(r.id);
      if (!menu.ok) continue;
      for (const d of (menu.dishes ?? []) as AnyRecord[]) {
        if (!dishRelevant(d.name, dishQuery, isDessert, relaxedDishQuery)) continue;
        if (!d.safe_for_user) unsafe.push({ rest: r, dish: d });
      }
    }
    const alts = await safeAlternatives();
    if (unsafe.length > 0) {
      const u = unsafe[0];
      const violations: string[] = u.dish.violations ?? [];
      let why = 'it does not fit your profile';
      if (violations.includes('ALLERGEN_VIOLATION')) {
        why = `it contains ${(u.dish.allergens ?? []).join(', ')}, which is on your allergen list (${allergenList})`;
      } else if (violations.includes('DIET_VIOLATION')) {
        why = `it doesn't fit your ${dietLabel} diet`;
      }
      const what = dishQuery ?? (isDessert ? 'a dessert' : cuisine ? `${cuisine} food` : u.dish.name);
      const first = `I can't add ${dishQuery ? dishQuery.replace(/\b\w/g, (c) => c.toUpperCase()) : u.dish.name} because ${why}.`;
      const second = alts ? `Safe ${isDessert ? 'alternatives' : 'picks'} for you: ${alts}.` : `I didn't find a safe ${what} in ${user.city}.`;
      return reply(`${first} ${second} ${SAFE_ALTERNATIVE_LINE}`);
    }
    let first: string;
    if (isDessert) first = `I couldn't find a ${allergenFree} dessert${limitText} in ${user.city}.`;
    else if (cuisine) first = `I couldn't find ${cuisine} food that is ${allergenFree}${limitText} in ${user.city}.`;
    else if (dishQuery && !relaxedDishQuery) first = `I couldn't find ${dishQuery}${limitText} that is ${allergenFree} in ${user.city}.`;
    else first = `I couldn't find a dish${limitText} that is ${allergenFree} in ${user.city}.`;
    const second = alts ? `Closest safe picks: ${alts}.` : 'Try a different dish or a slightly higher budget.';
    return reply(`${first} ${second}`);
  }

  const { rest, dish } = pick;
  const notes: string[] = [];

  if (restaurantQuery && !new RegExp(restaurantQuery.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i').test(String(rest.name))) {
    notes.push(`I couldn't find "${restaurantQuery}" in ${user.city}, so I picked ${rest.name} instead.`);
  }
  if (dishQuery && !dishRelevant(dish.name, dishQuery, isDessert, false)) {
    notes.push(`I couldn't find ${dishQuery}${cuisine ? '' : ` in ${user.city}`}, so I chose the closest safe match, ${dish.name}.`);
  }

  const addArgs: AnyRecord = { dish_id: dish.id, qty };
  let added = await call('add_to_cart', addArgs);
  if (!added.ok && added.error?.code === 'CART_RESTAURANT_CONFLICT') {
    added = await call('add_to_cart', { ...addArgs, replace_cart: true });
    notes.push('I replaced your earlier cart so the order comes from one restaurant.');
  }
  if (!added.ok) {
    return reply(`I couldn't add ${dish.name}: ${added.error?.message ?? 'please try again.'}`);
  }

  const preview = await call('preview_order', { ...(maxTotal !== undefined ? { max_total: maxTotal } : {}) });
  if (!preview.ok) {
    const e = preview.error ?? {};
    if (e.code === 'BUDGET_EXCEEDED') {
      return reply(`That comes to ₹${e.total}, above your ₹${e.max_total} limit. Want me to swap it for a cheaper safe dish?`);
    }
    return reply(`I couldn't prepare the preview: ${e.message ?? 'please try again.'}`);
  }
  if (wantsSpicy && dish.spice_level >= 3) notes.push(`${dish.name} is spice level ${dish.spice_level} of 5.`);
  return reply(previewMessage(preview, notes));
}
