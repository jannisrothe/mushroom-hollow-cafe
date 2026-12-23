// What is on offer, what it costs, what guests feel like and how they feel about it.
import { feastOf } from './feasts.js';
import { level } from './layout.js';

const PRICES = { low: 0.8, fair: 1, high: 1.25 };
const ASKS = 0.15;
const BOTH = 0.35;
const LIKED = 3;
const FAVOURITE = 0.3;

export const priceLevel = (state, id) => state.prices[id] ?? 'fair';
export const priceOf = (catalog, state, id) => Math.round(catalog.recipe(id).price * PRICES[priceLevel(state, id)]);
export const onMenu = (state) => state.recipes.filter((id) => !state.off.includes(id));
// A festival is all the news there is.
export const newsOf = (catalog, state) => feastOf(catalog, state) ?? catalog.news.find((n) => n.id === state.news) ?? null;

const placed = (catalog, state, station) => state.placed.some((p) => catalog.station(p.item) === station);
// empty: also what only the ingredients are missing for.
export const available = (catalog, state, empty = false) => onMenu(state).map(catalog.recipe).filter((r) => placed(catalog, state, r.station) && (empty || r.uses.every((s) => state.stock[s] > 0)));

function pickFrom(catalog, state, random, list) {
  const likes = newsOf(catalog, state)?.likes ?? [];
  const weights = list.map((r) => (likes.includes(r.station) ? LIKED : 1));
  let left = random() * weights.reduce((sum, w) => sum + w, 0);
  return list.find((_, i) => (left -= weights[i]) < 0) ?? list.at(-1);
}

// What a guest orders, and what they would rather have had. In the first round some take food and a drink.
export function choose(catalog, state, random, round = 1, who = null) {
  const can = available(catalog, state);
  if (!can.length) return { recipes: [], missed: null };
  const favourite = who && can.find((r) => r.id === catalog.guest(who).favourite);
  const recipes = [favourite && random() < FAVOURITE ? favourite : pickFrom(catalog, state, random, can)];
  const [first] = recipes;
  const enough = (r) => r.uses.every((s) => state.stock[s] > Number(first.uses.includes(s)));
  const beside = can.filter((r) => Boolean(r.food) !== Boolean(first.food) && enough(r));
  if (round === 1 && beside.length && random() < BOTH) recipes.push(pickFrom(catalog, state, random, beside));
  if (!state.size || round > 1 || random() >= ASKS) return { recipes, missed: null };
  const now = level(catalog, state.renown);
  const wished = catalog.items.filter((i) => i.recipe && i.level <= now && !can.some((r) => r.id === i.id));
  return { recipes, missed: wished[Math.floor(random() * wished.length)]?.id ?? null };
}

const busy = (catalog, state) => newsOf(catalog, state)?.busy ?? 1;
// How much more or less often guests come. state.mood is the reputation, from 0 to 100.
export const bustle = (catalog, state) => (0.55 + (state.mood / 100) * 0.8) * busy(catalog, state);
// The part of all seats that fills up before others walk on by: a third with no stars, most of them with five.
export const share = (catalog, state) => Math.min(0.9, (0.3 + (state.mood / 100) * 0.55) * busy(catalog, state));

export function createMenu(state) {
  return {
    toggle(id) {
      if (state.off.includes(id)) state.off = state.off.filter((r) => r !== id);
      else if (onMenu(state).length === 1) return { ok: false, why: 'last_one' };
      else state.off = [...state.off, id];
      delete state.asked[id];
      state.did.menu = true;
      return { ok: true };
    },
    setPrice(id, price) {
      if (price === 'fair') delete state.prices[id];
      else state.prices[id] = price;
      state.did.menu = true;
      return { ok: true };
    },
  };
}
