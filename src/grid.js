import { TILE } from './plan.js';

// Where things may stand. The floor is a grid of half tiles, called cells.
export const CELL = 24;
export const key = (x, y) => y * 4096 + x;
// What each direction looks at: 0 the viewer, 1 left, 2 away, 3 right.
export const STEPS = [[0, 1], [-1, 0], [0, -1], [1, 0]];

export function area(catalog, { item, x, y, dir }) {
  const [w, d] = catalog.item(item).size;
  return dir % 2 ? { x, y, w: d, d: w } : { x, y, w, d };
}

// Asked for many times a second, so a plain loop.
function cellsOf({ x, y, w, d }) {
  const cells = [];
  for (let cy = y; cy < y + d; cy++) for (let cx = x; cx < x + w; cx++) cells.push([cx, cy]);
  return cells;
}
const overlaps = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.d && b.y < a.y + a.d;
const contains = (a, b) => b.x >= a.x && b.y >= a.y && b.x + b.w <= a.x + a.w && b.y + b.d <= a.y + a.d;
const layerOf = (catalog, piece) => catalog.item(piece.item).layer;

// The row of cells just outside one side.
function strip({ x, y, w, d }, dir) {
  if (dir === 0) return cellsOf({ x, y: y + d, w, d: 1 });
  if (dir === 1) return cellsOf({ x: x - 1, y, w: 1, d });
  if (dir === 2) return cellsOf({ x, y: y - 1, w, d: 1 });
  return cellsOf({ x: x + w, y, w: 1, d });
}
const around = (box) => [0, 1, 2, 3].flatMap((dir) => strip(box, dir));

// ---------- the house ----------
// Every floor somebody can stand on, and the openings between them. All else is wall, earth or garden.
// kind: main, back (the kitchen behind the wall), terrace, room, side (another kitchen) or gap (a door or stairs).
// floor: which hatch is closest, 0 for the main room and then one for every further room.
// Asked for at every step, so the last answer is kept at hand.
const houses = new WeakMap();
let last = [];
function house(room) {
  if (last[0] !== room) last = [room, houses.get(room) ?? build(room)];
  return last[1];
}
function build(room) {
  const { kitchen, wall, lowers, sides, depth } = room;
  const zones = [{ kind: 'main', x: 0, y: 0, w: indoors(room), d: depth, floor: 0 }];
  const add = (zone) => zones.push(zone) - 1;
  if (kitchen) {
    const back = add({ kind: 'back', x: 0, y: kitchen.top, w: kitchen.w, d: kitchen.wall - kitchen.top, floor: 0 });
    for (const o of kitchen.doors) add({ kind: 'gap', why: 'doorway', x: o.x, y: kitchen.wall, w: o.w, d: -kitchen.wall, floor: 0, joins: [back, 0] });
  }
  if (wall) {
    const terrace = add({ kind: 'terrace', x: wall.x + 1, y: 0, w: TILE.room, d: depth, floor: 0 });
    add({ kind: 'gap', why: 'wall', x: wall.x, y: wall.y, w: 1, d: wall.d, floor: 0, joins: [0, terrace] });
  }
  const box = ({ x, y, w, end }) => ({ x, y, w, d: end - y });
  const tiles = new Map([['0,0', 0], ['1,0', zones.findIndex((z) => z.kind === 'terrace')]]);
  for (const [i, l] of lowers.entries()) tiles.set(`${l.c},${l.r}`, add({ kind: 'room', nth: i, ...box(l), floor: i + 1 }));
  for (const [i, s] of sides.entries()) tiles.set(`${s.c},${s.r}`, add({ kind: 'side', nth: i, ...box(s), floor: 0 }));
  for (const { dir, x, y, w, d, from, to } of room.links) {
    const joins = [from, to].map((s) => tiles.get(s.join()));
    // A kitchen belongs to the room its door leads to.
    const [own, other] = joins.map((n) => zones[n]);
    if (own.kind === 'side') own.floor = other.floor;
    if (other.kind === 'side') other.floor = own.floor;
    add({ kind: 'gap', why: dir === 'down' ? 'stairs' : 'wall', x, y, w, d, floor: other.floor, joins });
  }
  // Which of them every cell belongs to, counted from 1. 0 is none.
  const [wide, high] = [room.w - room.left, room.d - room.top];
  const map = new Uint16Array(wide * high);
  for (const [n, z] of zones.entries()) for (let y = z.y; y < z.y + z.d; y++) for (let x = z.x; x < z.x + z.w; x++) map[(y - room.top) * wide + x - room.left] = n + 1;
  const known = { zones, map, wide };
  houses.set(room, known);
  return known;
}
function nthAt(room, x, y) {
  if (x < room.left || y < room.top || x >= room.w || y >= room.d) return -1;
  const { map, wide } = house(room);
  return map[(y - room.top) * wide + x - room.left] - 1;
}
const zoneAt = (room, x, y) => house(room).zones[nthAt(room, x, y)] ?? null;
// Of a person or a piece, also when it hangs on the wall just above. In doubt the main room.
function nthOf(room, { x, y }) {
  const [cx, cy] = [Math.round(x), Math.round(y)];
  const n = nthAt(room, cx, cy);
  return n < 0 ? Math.max(0, nthAt(room, cx, cy + 1)) : n;
}
export const zoneOf = (room, at) => house(room).zones[nthOf(room, at)];
// The floors themselves, without doors and stairs.
export const floors = (room) => house(room).zones.filter((z) => z.kind !== 'gap');
export const inside = (room, x, y) => nthAt(room, x, y) >= 0;

const HANGS = ['main', 'back', 'room'];
const hanging = (room) => floors(room).filter((z) => HANGS.includes(z.kind));
// The rows where things can hang on a wall.
export const wallRows = (room) => [...new Set(hanging(room).map((z) => z.y))];
// The wall that belongs to the room somebody points at.
export function wallAt(room, x, y) {
  const off = (z) => Math.max(z.x - x, x - z.x - z.w, 0);
  const least = Math.min(...hanging(room).map(off));
  const here = hanging(room).filter((z) => off(z) === least).sort((a, b) => a.y - b.y);
  return (here.findLast((z) => y > z.y - TILE.wall) ?? here[0]).y;
}
// Which room something is in: 0 is the main one, with the terrace and the back kitchen.
export const floorOf = (room, at) => zoneOf(room, at).floor;
// Where the kitchen passes dishes out to the café. Part of the house, so it is not among the placed things.
// Every further room has one too, with a little lift behind it: hatch_1, hatch_2 and so on.
const openings = new WeakMap();
export function hatches(room) {
  const { kitchen, lowers } = room;
  if (!openings.has(room)) openings.set(room, !kitchen ? [] : [{ x: kitchen.hatch.x, y: -1 }, ...lowers.map((l) => ({ x: l.hatch.x, y: l.y - 1 }))].map((at, i) => ({ id: i ? `hatch_${i}` : 'hatch', item: 'hatch', ...at, dir: 0, on: null })));
  return openings.get(room);
}
// Where the kitchens hand their dishes in. The first one has the same hatch on both sides of the wall. In the
// others a dish goes in here and comes out at the hatch of the room its guest sits in.
const inner = new WeakMap();
export function passes(room) {
  if (!inner.has(room)) inner.set(room, room.kitchen ? room.sides.map((s, i) => ({ id: `pass_${i + 1}`, item: 'hatch', x: s.hatch.x, y: s.y - 1, dir: 0, on: null })) : []);
  return inner.get(room);
}
// The kitchen something is in: which floor it belongs to, and where to stand to hand something in. Null outside.
export function kitchenAt(room, at) {
  const { kind, floor, nth, y } = zoneOf(room, at);
  if (kind === 'back') return { floor, pass: hatches(room)[0], row: room.kitchen.wall - 1, dir: 0 };
  return kind === 'side' && room.kitchen ? { floor, pass: passes(room)[nth], row: y, dir: 2 } : null;
}
// About how many cells somebody walks from a to b, by doors and stairs. A guess, but a quick one.
export function way(room, a, b) {
  const known = house(room);
  const { zones } = known;
  const apart = (p, q) => Math.abs(p.x - q.x) + Math.abs(p.y - q.y);
  if (!known.doors) {
    // The middle of every opening, and how far it is from each to each.
    const doors = zones.filter((z) => z.kind === 'gap').map((z) => ({ x: z.x + z.w / 2, y: z.y + z.d / 2, joins: z.joins }));
    const far = doors.map((p) => doors.map((q) => (p === q ? 0 : p.joins.some((n) => q.joins.includes(n)) ? apart(p, q) : Infinity)));
    for (const k of doors.keys()) for (const i of doors.keys()) for (const j of doors.keys()) far[i][j] = Math.min(far[i][j], far[i][k] + far[k][j]);
    known.doors = zones.map((z, n) => doors.flatMap((o, i) => (z.kind === 'gap' ? z.joins.some((m) => o.joins.includes(m)) : o.joins.includes(n)) ? [{ ...o, i }] : []));
    known.far = far;
  }
  const [from, to] = [nthOf(room, a), nthOf(room, b)];
  if (from === to || zones[from].joins?.includes(to) || zones[to].joins?.includes(from)) return Math.hypot(a.x - b.x, a.y - b.y);
  let least = Infinity;
  for (const p of known.doors[from]) for (const q of known.doors[to]) least = Math.min(least, apart(a, p) + known.far[p.i][q.i] + apart(q, b));
  return least;
}
export const isHatch = (id) => String(id).startsWith('hatch');
// How wide the room itself is, without the terrace.
export const indoors = (room) => room.wall?.x ?? room.w;

// A bench has two places. The second one counts as half a seat further: 12 and 12.5.
export const seatPiece = (seat) => Math.floor(seat);
export function seatArea(catalog, piece, seat) {
  const box = area(catalog, piece);
  if ((catalog.item(piece.item).places ?? 1) < 2) return box;
  const second = Number(seat % 1 > 0);
  return box.w > box.d ? { ...box, x: box.x + (second * box.w) / 2, w: box.w / 2 } : { ...box, y: box.y + (second * box.d) / 2, d: box.d / 2 };
}

// What was found out about an arrangement, for as long as nothing in it moves. Everybody asks all the time.
const found = new WeakMap();
export function remembered(catalog, placed) {
  const old = found.get(placed);
  if (old?.room === catalog.room && old.was.length === placed.length && placed.every((p, i) => old.was[i][0] === p && old.was[i][1] === p.x && old.was[i][2] === p.y && old.was[i][3] === p.dir)) return old;
  const now = { room: catalog.room, was: placed.map((p) => [p, p.x, p.y, p.dir]) };
  found.set(placed, now);
  return now;
}

// Every cell with furniture on it. Walls are not among them, see inside().
// The answer is remembered, so nobody may change it.
export function solid(catalog, placed) {
  const known = remembered(catalog, placed);
  if (known.filled) return known.filled;
  const filled = new Set();
  for (const piece of placed) if (layerOf(catalog, piece) === 'furniture') for (const [x, y] of cellsOf(area(catalog, piece))) filled.add(key(x, y));
  known.filled = filled;
  return filled;
}

// Every cell a guest can get to from the door.
function reachable({ room }, filled) {
  const start = [room.door.x, room.door.y + 1];
  const found = new Set([key(...start)]);
  const queue = [start];
  for (const [x, y] of queue) {
    for (const [dx, dy] of STEPS) {
      const next = [x + dx, y + dy];
      if (!inside(room, ...next) || filled.has(key(...next)) || found.has(key(...next))) continue;
      found.add(key(...next));
      queue.push(next);
    }
  }
  return found;
}

const middleFirst = (cells) => cells.toSorted((a, b) => {
  const [mx, my] = [cells.reduce((s, c) => s + c[0], 0) / cells.length, cells.reduce((s, c) => s + c[1], 0) / cells.length];
  return Math.hypot(a[0] - mx, a[1] - my) - Math.hypot(b[0] - mx, b[1] - my);
});

// kept: { seat id: table id }, so an occupied seat stays with its guest's table.
function look(catalog, placed, kept = {}) {
  const known = remembered(catalog, placed);
  known.seen ??= lookAgain(catalog, placed);
  const { stations, places } = known.seen;
  return { stations, pairs: places.map((options) => options.find((o) => o.table === kept[o.seat]) ?? options[0]) };
}
// places: for every seat the tables it could belong to, the best one first.
function lookAgain(catalog, placed) {
  const free = reachable(catalog, solid(catalog, placed));
  const open = (cells) => cells.filter((c) => inside(catalog.room, ...c) && free.has(key(...c)));
  const tables = placed.filter((p) => catalog.item(p.item).table);
  const stations = [...placed, ...hatches(catalog.room), ...passes(catalog.room)].filter((p) => catalog.item(p.item).hatch || catalog.item(p.item).station || catalog.item(p.item).store || catalog.item(p.item).wardrobe)
    .map((p) => ({ id: p.id, at: middleFirst(open(strip(area(catalog, p), p.dir)))[0] ?? null }));
  const places = [];
  const cellsOfTables = new Map(tables.flatMap((table) => cellsOf(area(catalog, table)).map((c) => [key(...c), table])));
  for (const p of placed) {
    const item = catalog.item(p.item);
    if (!item.seat) continue;
    const box = area(catalog, p);
    for (const seat of item.places === 2 ? [p.id, p.id + 0.5] : [p.id]) {
      const options = (item.turns ? [p.dir] : [3, 1, 0, 2]).flatMap((dir) => {
        const ahead = strip(seatArea(catalog, p, seat), dir);
        const near = new Set(ahead.map((c) => cellsOfTables.get(key(...c))));
        return tables.filter((t) => near.has(t)).map((table) => ({ dir, table }));
      });
      if (!options.length) continue;
      const cell = open(around(box))[0] ?? null;
      // Behind the table first, so Pip hides nothing. With no room there, beside the guest.
      places.push(options.map(({ dir, table }) => {
        const sides = [2, 3, 1, 0].flatMap((side) => middleFirst(open(strip(area(catalog, table), side))));
        const stands = [...sides, ...open(around(box))];
        const stand = stands.find((c) => c[0] !== cell?.[0] || c[1] !== cell?.[1]) ?? stands[0] ?? null;
        return { seat, table: table.id, dir, cell, stand };
      }));
    }
  }
  return { stations, places };
}

export const seats = (catalog, placed, kept) => look(catalog, placed, kept).pairs.filter((s) => s.cell && s.stand);
export const front = (catalog, placed, piece) => look(catalog, placed).stations.find((s) => s.id === piece.id)?.at ?? null;

// Every cell somebody can get to from the door.
export const within = (catalog, placed) => reachable(catalog, solid(catalog, placed));

// Stations and seats that nobody can get to.
export function cutOff(catalog, placed) {
  const { stations, pairs } = look(catalog, placed);
  return [...stations.filter((s) => !s.at).map((s) => s.id), ...pairs.filter((s) => !s.cell || !s.stand).map((s) => s.seat)];
}

// Why a piece can't go somewhere, or null when it can.
// ways: whether to look if everybody still gets everywhere, which takes longest.
export function problem(catalog, placed, piece, ways = true) {
  const { room } = catalog;
  const box = area(catalog, piece);
  const layer = layerOf(catalog, piece);
  const others = placed.filter((p) => p.id !== piece.id);
  const item = catalog.item(piece.item);
  const over = (o) => box.x < o.x + o.w && o.x < box.x + box.w;
  if (layer === 'wall') {
    const row = floors(room).filter((z) => z.y === box.y && z.kind !== 'side');
    if (!row.length) return 'wall';
    const at = row.find((z) => contains(z, { ...box, d: 1 }));
    if (!at) return 'outside';
    if (at.kind === 'terrace') return 'only_inside';
    if (at.kind === 'main' && room.windows.some(over)) return 'window';
    const openings = house(room).zones.filter((z) => z.kind === 'gap' && z.why !== 'wall' && z.y + z.d === box.y);
    if (openings.some(over)) return openings[0].why;
    if (at.kind !== 'back' && hatches(room).some((h) => h.y + 1 === box.y && over({ x: h.x, w: catalog.item(h.item).size[0] }))) return 'doorway';
  } else {
    if (box.x < room.left || box.y < room.top || box.x + box.w > room.w || box.y + box.d > room.d) return 'outside';
    const on = cellsOf(box).map(([x, y]) => zoneAt(room, x, y));
    const gap = on.find((z) => z?.kind === 'gap');
    if (gap) return gap.why;
    if (!on.every((z) => z && z === on[0])) return 'wall';
    const [{ kind }] = on;
    const holes = [...hatches(room).map((h) => ({ ...h, row: h.y + 1 })), ...passes(room).map((h) => ({ ...h, row: h.y + 1 })), ...(room.kitchen ? [{ ...room.kitchen.hatch, row: room.kitchen.wall - 1 }] : [])];
    if (layer === 'furniture' && holes.some((h) => over({ x: h.x, w: h.w ?? catalog.item(h.item).size[0] }) && h.row >= box.y && h.row < box.y + box.d)) return 'hatch';
    if (['back', 'side'].includes(kind) && (item.seat || item.table || item.outdoor)) return 'no_guests';
    if (item.outdoor && kind !== 'terrace') return 'only_outside';
    if (kind === 'terrace' && (item.station || item.store)) return 'only_inside';
  }
  if (layer === 'top') {
    const table = others.find((p) => p.id === piece.on);
    if (!table || !contains(area(catalog, table), box)) return 'needs_table';
  }
  if (layer === 'furniture' && overlaps(box, room.door)) return 'door';
  if (others.some((p) => layerOf(catalog, p) === layer && overlaps(area(catalog, p), box))) return 'overlap';
  if (layer === 'furniture' && ways) {
    const before = new Set(cutOff(catalog, placed));
    if (cutOff(catalog, [...others, piece]).some((id) => !before.has(id))) return 'unreachable';
  }
  return null;
}
