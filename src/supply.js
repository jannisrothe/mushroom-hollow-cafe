// Which kitchens cook for a room, and at which hatch its dishes come out. Rooms and kitchens have the keys of covers.js.
// state.supply: { room: { from: [kitchens], out: a hatch or null } }. Whatever is not in it goes by itself:
// the closest kitchen cooks, and the dishes come out in the room they are for.
import { keyAt, surfaces } from './covers.js';
import { floorOf, hatches } from './grid.js';

const isKitchen = (key) => /^(back|side_)/.test(key);
export const kitchensOf = (catalog) => (catalog.room.kitchen ? surfaces(catalog).map((s) => s.key).filter(isKitchen) : []);
export const roomsOf = (catalog) => surfaces(catalog).map((s) => s.key).filter((key) => !isKitchen(key));
export const supplyOf = (state, room) => state.supply[room] ?? { from: [], out: null };
// The room or kitchen a hatch is in.
export function roomOfHatch(id) {
  const [kind, n] = id.split('_');
  return n ? `${kind === 'pass' ? 'side' : 'room'}_${n - 1}` : 'main';
}

function set(state, room, change) {
  const { [room]: old, ...others } = state.supply;
  const now = { ...supplyOf(state, room), ...change };
  state.supply = now.from.length || now.out ? { ...others, [room]: now } : others;
}
export function toggleKitchen(state, room, kitchen) {
  const { from } = supplyOf(state, room);
  set(state, room, { from: from.includes(kitchen) ? from.filter((k) => k !== kitchen) : [...from, kitchen] });
}
export const closest = (state, room) => set(state, room, { from: [] });
export const setOut = (state, room, out) => set(state, room, { out });

// The hatch of the room itself. The terrace has none and shares the one of the main room.
export const usualOut = (room) => (room.startsWith('room_') ? `hatch_${Number(room.slice(5)) + 1}` : 'hatch');

// Where the dishes for a table come out.
export function hatchFor(catalog, state, at) {
  const all = hatches(catalog.room);
  const { out } = supplyOf(state, keyAt(catalog, at));
  return all.find((h) => h.id === out) ?? all[floorOf(catalog.room, at)];
}
// Of some stations those in the kitchens chosen for this guest. When there is none among them any will do,
// so nobody waits for ever.
export function chosenFor(catalog, state, guest, stations) {
  const { from } = supplyOf(state, keyAt(catalog, guest));
  const own = from.length ? stations.filter((p) => from.includes(keyAt(catalog, p))) : [];
  return own.length ? own : stations;
}
// The stations for the recipes that no kitchen chosen for a room has.
export function missing(catalog, state, room) {
  const { from } = supplyOf(state, room);
  if (!from.length) return [];
  const there = new Set(state.placed.filter((p) => from.includes(keyAt(catalog, p))).map((p) => catalog.station(p.item)));
  return [...new Set(state.recipes.map((r) => catalog.recipe(r).station))].filter((s) => !there.has(s));
}

// Checks what a save says, because it can hold anything.
export function unpackSupply(catalog, raw) {
  const isObject = (v) => v !== null && typeof v === 'object';
  const [rooms, kitchens, outs] = [roomsOf(catalog), kitchensOf(catalog), hatches(catalog.room).map((h) => h.id)];
  return Object.fromEntries(Object.entries(isObject(raw.supply) ? raw.supply : {}).filter(([room, v]) => rooms.includes(room) && isObject(v)).map(([room, { from, out }]) => [room, {
    from: Array.isArray(from) ? kitchens.filter((k) => from.includes(k)) : [], out: outs.includes(out) ? out : null,
  }]).filter(([, v]) => v.from.length || v.out));
}
