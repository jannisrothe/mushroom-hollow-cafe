// The plan of a café: tiles beside and below each other, counted from the main room at 0,0.
// The terrace is the tile to its right, and the back kitchen lies above it. Every further room
// or kitchen gets a tile next to a room that is there already.
export const TILE = { w: 43, d: 22, room: 42, wall: 6 };
// How far a café may spread. Whatever was built before that may stay.
const REACH = { c: [-2, 4], r: [-2, 6] };

const name = ([c, r]) => `${c},${r}`;
const around = ([c, r]) => [[c - 1, r], [c, r - 1], [c + 1, r], [c, r + 1]];
const FIRST = [[0, 0], [1, 0]];
// The street with the front door, the back kitchen and the garden above the terrace stay free.
const allowed = ([c, r]) => r > 0 || c > 1;

// The tiles nobody can walk to: [kind, which one]. A way through a kitchen does not count.
export function loose({ rooms, kitchens }) {
  const reached = new Set(FIRST.map(name));
  const queue = [...FIRST];
  const all = new Set(rooms.map(name));
  for (const spot of queue) for (const next of around(spot)) if (all.has(name(next)) && !reached.has(name(next))) {
    reached.add(name(next));
    queue.push(next);
  }
  return [
    ...rooms.flatMap((s, i) => (reached.has(name(s)) ? [] : [['rooms', i]])),
    ...kitchens.flatMap((s, i) => (around(s).some((n) => reached.has(name(n))) ? [] : [['kitchens', i]])),
  ];
}
export function sound(plan) {
  const all = [...plan.rooms, ...plan.kitchens];
  return all.every(allowed) && new Set(all.map(name)).size === all.length && !loose(plan).length;
}
// Where the next one could go. any: beside anything at all, while things are still being moved about.
export function free({ rooms, kitchens }, any = false) {
  const taken = new Set([...rooms, ...kitchens].map(name));
  const spots = new Map([...FIRST, ...rooms, ...(any ? kitchens : [])].flatMap(around).map((s) => [name(s), s]));
  return [...spots.values()].filter((s) => allowed(s) && !taken.has(name(s)) && s[0] >= REACH.c[0] && s[0] <= REACH.c[1] && s[1] >= REACH.r[0] && s[1] <= REACH.r[1]);
}

// The first choice for one more: a room below the others, a kitchen to the right of a room.
export function usual(kind, plan) {
  const spots = free(plan);
  const first = kind === 'rooms' ? spots.filter(([c]) => !c).sort((a, b) => a[1] - b[1])[0]
    : plan.rooms.map(([c, r]) => spots.find((s) => s[0] === c + 1 && s[1] === r)).find(Boolean);
  return first ?? spots[0] ?? null;
}
// So many rooms and kitchens. Without a plan that fits they are where they always used to be:
// the rooms below each other, each with its kitchen to the right.
export function fill(rooms, kitchens, spots) {
  if (spots?.rooms.length === rooms && spots.kitchens.length === kitchens && sound(spots)) return spots;
  return { rooms: Array.from({ length: rooms }, (_, i) => [0, i + 1]), kitchens: Array.from({ length: Math.min(rooms, kitchens) }, (_, i) => [1, i + 1]) };
}

// The doors and stairs between the tiles. Rooms open to every room beside them. A kitchen has one door,
// to the oldest room it touches, so that no guest walks through.
export function links({ rooms, kitchens }) {
  const is = (a) => (b) => a[0] === b[0] && a[1] === b[1];
  const link = (a, b, kitchen = null) => {
    const [from, to] = a[0] < b[0] || a[1] < b[1] ? [a, b] : [b, a];
    const [x, y] = [to[0] * TILE.w, to[1] * TILE.d];
    return from[1] === to[1] ? { dir: 'across', x: x - 1, y: y + TILE.wall + 7, w: 1, d: 5, from, to, kitchen } : { dir: 'down', x: x + 18, y, w: 6, d: TILE.wall, from, to, kitchen };
  };
  const inOrder = [[0, 0], ...rooms, [1, 0]];
  return [
    ...rooms.flatMap((s) => around(s).slice(0, 2).filter((n) => inOrder.some(is(n))).map((n) => link(n, s))),
    ...kitchens.map((s, i) => link(inOrder.find((o) => around(s).some(is(o))), s, i)),
  ];
}
