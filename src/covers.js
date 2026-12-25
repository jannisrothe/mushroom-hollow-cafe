// The floor and the wall of every room, terrace and kitchen.
import { floors, zoneOf } from './grid.js';

export const keyOf = ({ kind, nth }) => (nth === undefined ? kind : `${kind}_${nth}`);
export const surfaces = (catalog) => floors(catalog.room).map((zone) => ({ key: keyOf(zone), wall: zone.kind !== 'terrace' }));
export const keyAt = (catalog, at) => keyOf(zoneOf(catalog.room, at));
// What a room is called: they count on from the main one, and so do the kitchens.
export function roomName(catalog, key) {
  const [kind, nth] = key.split('_');
  return catalog.text(`plan_${kind === 'side' ? 'kitchen' : kind}`, { n: Number(nth) + 2 });
}

// How it was built, before anybody chose something else.
function built(catalog, state, key) {
  const [kind, nth] = key.split('_');
  if (kind === 'terrace') return { floor: 'paving', wallpaper: 'garden' };
  if (kind === 'room') {
    const { floor, r } = catalog.room.lowers[nth] ?? catalog.start;
    // Down among the roots, or beside the main room and papered like it.
    return { floor, wallpaper: r > 0 ? 'roots' : state.wallpaper };
  }
  return kind === 'main' ? { floor: state.floor, wallpaper: state.wallpaper } : { floor: 'clay_tiles', wallpaper: 'kitchen_wall' };
}
// { floor, wallpaper } of one room.
export const lookOf = (catalog, state, key) => ({ ...built(catalog, state, key), ...state.covers[key] });

// What a floor or a wall is worth for the seats in front of it.
const NATURAL = { roots: 2, root: 2, garden: 3, paving: 1 };
export const worthOf = (catalog, kind, name) => catalog.covers.find((i) => i[kind] === name)?.pleasant ?? NATURAL[name] ?? 0;

// Puts a floor or wallpaper into a room, or takes it out again when it is there already.
export function paint(catalog, state, item, key) {
  const kind = item.floor ? 'floor' : 'wallpaper';
  if (kind === 'wallpaper' && key === 'terrace') return;
  const there = lookOf(catalog, state, key)[kind] === item[kind];
  if (key === 'main') {
    state[kind] = there ? catalog.start[kind] : item[kind];
    return;
  }
  const { [kind]: old, ...rest } = state.covers[key] ?? {};
  const { [key]: gone, ...others } = state.covers;
  const now = there && old ? rest : { ...rest, [kind]: item[kind] };
  state.covers = Object.keys(now).length ? { ...others, [key]: now } : others;
}

// Checks what a save says, because it can hold anything.
export function unpackCovers(catalog, raw) {
  const isObject = (v) => v !== null && typeof v === 'object';
  const good = (look) => Object.fromEntries(['floor', 'wallpaper'].filter((kind) => isObject(look) && catalog.covers.some((i) => i[kind] && i[kind] === look[kind])).map((kind) => [kind, look[kind]]));
  return Object.fromEntries(Object.entries(isObject(raw.covers) ? raw.covers : {}).filter(([key]) => /^(terrace|back|(room|side)_\d{1,3})$/.test(key)).map(([key, look]) => [key, good(look)]).filter(([, look]) => Object.keys(look).length));
}
