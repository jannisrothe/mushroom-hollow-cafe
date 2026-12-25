// How nice every seat is, from its chair and table to what stands and hangs around it.
import { keyAt, lookOf, worthOf } from './covers.js';
import { area, remembered, seatArea, seatPiece, seats, zoneOf } from './grid.js';

export const COMFORT = ['bare', 'plain', 'nice', 'cosy', 'lovely'];
// The score every step after the first starts at, and what each step is worth when a guest leaves.
const FROM = [2, 5, 9, 14];
const WORTH = [-0.5, 0, 0.5, 1, 1.5];
// So many cells around a seat are close by.
export const NEAR = 6;

const find = (state, id) => state.placed.find((p) => p.id === id);
// Rugs, plants, pictures and the like: everything but seats, tables and what stands on them.
const isDecor = (item) => item.pleasant && item.layer !== 'top' && !item.seat && !item.table;

// Everything that makes a seat nicer: its chair, its table, what is on it, and the decor close by in the same room.
// Remembered for as long as nothing moves.
export function around(catalog, state, { seat, table }) {
  const known = remembered(catalog, state.placed);
  if (!known.decor) {
    known.decor = Map.groupBy(state.placed.filter((p) => isDecor(catalog.item(p.item))), (p) => zoneOf(catalog.room, p));
    known.tops = Map.groupBy(state.placed.filter((p) => catalog.item(p.item).layer === 'top'), (p) => p.on);
    known.around = new Map();
  }
  const id = `${seat} ${table}`;
  if (!known.around.has(id)) {
    const chair = find(state, seatPiece(seat));
    const own = seatArea(catalog, chair, seat);
    const [x, y] = [own.x + own.w / 2, own.y + own.d / 2];
    const near = (known.decor.get(zoneOf(catalog.room, chair)) ?? []).filter((p) => {
      const o = area(catalog, p);
      return Math.hypot(Math.max(o.x - x, x - o.x - o.w, 0), Math.max(o.y - y, y - o.y - o.d, 0)) <= NEAR;
    });
    known.around.set(id, [chair, find(state, table), ...(known.tops.get(table) ?? []), ...near]);
  }
  return known.around.get(id);
}

// What a thing counts as, and how much there can be of each. So a good seat needs a bit of everything.
const GROUPS = { seat: 3, table: 3, plants: 5, light: 5, decor: 8, floor: 3, wall: 3 };
export const groupOf = (item) => (item.seat ? 'seat' : item.table ? 'table' : item.floor ? 'floor' : item.wallpaper ? 'wall' : item.light ? 'light' : item.group === 'plants' ? 'plants' : 'decor');

// { score, step, groups }. groups: { id, points, most }. The second of the same thing counts half, the third nothing.
export function comfort(catalog, state, pair) {
  const counts = {};
  const sums = {};
  const add = (group, worth) => { sums[group] = (sums[group] ?? 0) + worth; };
  for (const p of around(catalog, state, pair)) {
    const item = catalog.item(p.item);
    counts[item.id] = (counts[item.id] ?? 0) + 1;
    if (item.pleasant && counts[item.id] < 3) add(groupOf(item), item.pleasant / counts[item.id]);
  }
  // Of the room the seat is in.
  const { floor, wallpaper } = lookOf(catalog, state, keyAt(catalog, find(state, seatPiece(pair.seat))));
  add('floor', worthOf(catalog, 'floor', floor));
  add('wall', worthOf(catalog, 'wallpaper', wallpaper));
  const groups = Object.entries(GROUPS).map(([id, most]) => ({ id, points: Math.min(most, sums[id] ?? 0), most }));
  const score = groups.reduce((sum, g) => sum + g.points, 0);
  return { score, step: FROM.filter((n) => score >= n).length, groups };
}

// Every seat with its step, as it would be with the piece in the hand put down where it is.
// change: how much better or worse than now.
export function seatSigns(catalog, state, ghost = null, bad = false) {
  const now = new Map(seats(catalog, state.placed).map((s) => [s.seat, comfort(catalog, state, s)]));
  if (!ghost || bad) return seats(catalog, state.placed).map((s) => ({ ...s, step: now.get(s.seat).step, change: 0 }));
  const old = state.placed.find((p) => p.id === ghost.id);
  const rest = state.placed.filter((p) => p !== old).map((p) => (old && p.on === old.id ? { ...p, x: p.x + ghost.x - old.x, y: p.y + ghost.y - old.y } : p));
  const then = { ...state, placed: [...rest, { ...ghost }] };
  return seats(catalog, then.placed).map((s) => {
    const { score, step } = comfort(catalog, then, s);
    return { ...s, step, change: score - (now.get(s.seat)?.score ?? 0) };
  });
}

// On the first days of a café a bare seat costs nothing.
export const visitWorth = (state, step) => (step || state.day > state.spared ? WORTH[step] : 0);

// Whether a kind of thing is there already, for a seat or for the whole café. See data/wishes.json.
export function has(catalog, state, { where, items }, pair) {
  const good = (p) => items.includes(catalog.item(p.item));
  if (where === 'cafe') return state.placed.some(good);
  if (where === 'floor' || where === 'wallpaper') return worthOf(catalog, where, lookOf(catalog, state, keyAt(catalog, find(state, seatPiece(pair.seat))))[where]) > 0;
  if (where === 'seat') return good(find(state, seatPiece(pair.seat)));
  if (where === 'top') return good(find(state, pair.table));
  return around(catalog, state, pair).some((p) => good(p) && (where !== 'table' || p.on === pair.table));
}
