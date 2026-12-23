// How guests feel about their visit, and what that does to the café's stars.
import { priceLevel } from './menu.js';

// Seconds before a guest gets restless, and before it costs reputation.
const PATIENCE = { seated: [25, 40], waiting: [55, 80] };
// So many seconds past the limit take one point.
const SLOWER = { seated: 20, waiting: 25 };
const PRICE = { low: 0.5, fair: 0, high: -1.5 };
const WORST = -4;
const STEP = 1.4;

export const stars = (mood) => Math.round(mood / 10) / 2;

// 0 all is well, 1 getting restless, 2 too long.
export const late = ({ state, waited }) => (PATIENCE[state] ?? []).filter((limit) => waited > limit).length;

const cost = (state, waited) => Math.max(WORST, Math.min(0, (PATIENCE[state][1] - waited) / SLOWER[state]));

// Everything here is in points, and rate() turns points into stars. Nothing leaves a guest cold.
// The end of a wait: for somebody to take the order, or for the order itself.
export const waitOver = (g) => [0.5, 0.2, Math.min(-0.3, cost(g.state, g.waited))][late(g)];
export const tasted = (state, recipe, good) => (good ? 0.8 : 0.2) + PRICE[priceLevel(state, recipe)];
export const CHAT = 1.5;
export const SOOTHED = 0.5;

// What is left to say on the way out: the room, and a wait that never ended. missed: what the guest would rather have had.
export function goodbye(catalog, g, pleasant) {
  let joy = Math.min(1, pleasant / 20);
  if (PATIENCE[g.state]) joy += cost(g.state, g.waited);
  if (g.missed) joy -= g.had.some((r) => catalog.recipe(r).station === catalog.recipe(g.missed).station) ? 0.5 : 2;
  return joy;
}

// The closer to five stars, the harder to win more. Returns the change.
export function rate(state, joy) {
  const before = state.mood;
  const change = joy * STEP * (joy > 0 ? 1 - before / 100 : 0.4 + before / 100);
  state.mood = Math.max(0, Math.min(100, before + change));
  return state.mood - before;
}
