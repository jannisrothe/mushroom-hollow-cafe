// Draws the café. It reads the state and never changes it.
import { lookOf } from './covers.js';
import { hasStar, questOf } from './quests.js';
import { isAsking, seekOf } from './moves.js';
import { pictureOf, requestBy } from './requests.js';
import { CELL, area, floors, hatches, indoors, isHatch, passes, seatArea, seatPiece } from './grid.js';
import { feastOf } from './feasts.js';
import { TILE } from './plan.js';
import { createWardrobe } from './looks.js';
import { dressHelper, pieceDirs } from './pictures.js';
import { late } from './reputation.js';
import { borrowed, calling, isVisitor } from './visitors.js';
import { buffet, fairOf } from './fair.js';
import { MAKERS, absent, hasPlace, tablesOf, workers } from './staff.js';

const WALL = 150;
const LEFT = -84;
// How big one painted part of the building is, how many are kept, and how much of it fits on the screen at once.
const PART = [1100, 640];
const PARTS = 8;
const TALL = 2900;
// On a small screen a wide café is not made any smaller than this.
const LEAST = 0.13;
// One step of zooming, and how many there are closer than usual.
const STEP = 1.3;
const CLOSER = 2;
// How far a station trembles while it is in use.
const SHAKE = { coffee_machine: 1, tea_station: 0.5, bread_counter: 0, oven: 0 };
// Decor on a table where somebody eats.
const SMALLER = 0.8;
// The signs on the seats while decorating, from bare to lovely: red to green.
const SIGNS = ['#f0958a', '#f6bd84', '#fbe38f', '#cfe08c', '#8fcb74'];
// How tall the pangolin is, rolled up and halfway out, as part of the usual height.
const BALL = [0.74, 0.74, 0.9];
const WOOD = { dark: '#4a2916', mid: '#7a4526', light: '#b06c3a' };

const bottomOf = (catalog, piece) => {
  const box = area(catalog, piece);
  return (box.y + box.d) * CELL;
};
// How high above the foot of its table a dish stands. deep: 0 at the far edge of the table, 1 at the near one.
export const dishHeight = ({ lift, back }, deep) => Math.min(back - 14, lift - 3 + (back - lift) * Math.max(0, 1 - deep));
export const working = (h) => h.task?.kind === 'make' && !h.moving;
const feet = (person) => (person.y + 0.5) * CELL + 8;

// The guests Pip has something for on the tray.
export const carriedFor = (state) => new Set(state.pip.tray.map((d) => d.guest));

// How large everything is drawn at a level of zooming. 0 is the usual size (base), the lowest shows the whole building.
export function zoomAt(level, whole, base, near) {
  const low = whole < base ? Math.min(-1, Math.round(Math.log(whole / base) / Math.log(STEP))) : 0;
  const high = Math.round(Math.log(near / base) / Math.log(STEP)) + CLOSER;
  const now = Math.max(low, Math.min(high, level));
  return { level: now, low, high, scale: now === low && low < 0 ? whole : base * STEP ** now };
}

// Everything in the room from back to front.
export function drawOrder(catalog, state) {
  const list = [];
  const add = (y, kind, ref) => list.push({ y, kind, ref });
  const { kitchen } = catalog.room;
  const holes = hatches(catalog.room);
  const byId = new Map([...state.placed, ...holes].map((p) => [p.id, p]));
  if (kitchen) for (const o of kitchen.doors) add(-0.5, 'doorway', o);
  for (const o of holes) add((o.y + 1) * CELL - 0.5, 'piece', o);
  for (const o of passes(catalog.room)) add((o.y + 1) * CELL - 0.5, 'pass', o);
  for (const p of state.placed) {
    const { layer } = catalog.item(p.item);
    if (layer === 'floor') add(-2000, 'piece', p);
    else if (layer === 'wall') add(-1000, 'piece', p);
    else if (layer === 'top') add(bottomOf(catalog, byId.get(p.on)) + 0.3, 'piece', p);
    else add(bottomOf(catalog, p), 'piece', p);
  }
  // Whoever sits further away has the dishes further back.
  const onTable = (table, setting) => {
    const seat = byId.get(seatPiece(setting.seat));
    add(bottomOf(catalog, byId.get(table)) + 0.4 + (seat ? bottomOf(catalog, seat) / 1e4 : 0), 'setting', { ...setting, table });
  };
  for (const g of state.guests) {
    if (g.state === 'arriving' || g.state === 'leaving') add(feet(g), 'guest', g);
    else add(bottomOf(catalog, byId.get(seatPiece(g.seat))) + (g.face === 2 ? -0.1 : 0.1) + (g.seat % 1) / 10, 'guest', g);
    const dishes = g.had.slice(g.cleared ?? 0);
    if (['waiting', 'enjoying'].includes(g.state) && dishes.length) onTable(g.table, { seat: g.seat, dishes, coins: 0 });
  }
  for (const [id, left] of Object.entries(state.tables)) for (const t of left) onTable(Number(id), t);
  const fair = fairOf(state);
  if (fair) for (const p of buffet(catalog, state)) add(bottomOf(catalog, p) + 0.35, 'laid', { piece: p, dishes: fair.plates.filter((x) => x.table === p.id && x.state === 'there').map((x) => x.recipe) });
  for (const [i, r] of state.ready.entries()) {
    const nth = state.ready.slice(0, i).filter((x) => x.at === r.at).length;
    add(isHatch(r.at) ? (byId.get(r.at).y + 1) * CELL - 0.3 : bottomOf(catalog, byId.get(r.at)) + 0.2, 'ready', { ...r, nth });
  }
  for (const h of state.staff) if (!absent(h)) add(feet(h), 'helper', h);
  if (state.courier) add(feet(state.courier), 'courier', state.courier);
  add(feet(state.pip), 'pip', state.pip);
  return list.sort((a, b) => a.y - b.y);
}

export function createView(canvas, catalog, sprites, art) {
  const c = canvas.getContext('2d');
  let { room } = catalog;
  // The roof grows with the room.
  const roofHeight = () => ((indoors(room) * CELL + 60) * art.roof.height) / art.roof.width;
  const world = () => ({ left: Math.min(LEFT, room.left * CELL - 84), top: Math.min((room.kitchen?.top ?? 0) * CELL - roofHeight() + 14, room.top * CELL - 34) - WALL, right: room.w * CELL + 84, bottom: room.d * CELL + 60 });
  let WORLD = world();
  const cam = { x: 0, y: 0, scale: 1, free: false, ready: false, inset: 74, fit: false, level: 0, fitLevel: 0 };
  // While zooming: the point on the screen that stays where it is.
  let gliding = null;
  const flips = new Map();
  const wardrobe = createWardrobe(catalog, art);
  const pops = [];
  let size = { w: 0, h: 0, dpr: 1 };
  // The empty rooms, painted in parts when they come into view, so a big building needs no huge picture.
  let backdrop = null;
  let boxes = [];
  // What stands on which table to eat, from the last picture drawn.
  let laid = new Map();

  // ---------- pictures ----------
  function picture(piece) {
    const item = catalog.item(piece.item);
    const side = piece.dir === 1 ? 3 : piece.dir;
    const image = art[`${piece.item}_${pieceDirs(item).includes(side) ? side : 0}`];
    const { height, width } = sprites.pieces[piece.item];
    const h = Array.isArray(height) ? height[piece.dir] : height;
    return { image, h, w: width ?? (image.width / image.height) * h, flip: piece.dir === 1 };
  }

  function put(image, x, y, w, h, flip = false, frame = 0, frames = 1) {
    const fw = image.width / frames;
    if (!flip) return c.drawImage(image, frame * fw, 0, fw, image.height, x, y, w, h);
    c.save();
    c.translate(x + w, y);
    c.scale(-1, 1);
    c.drawImage(image, frame * fw, 0, fw, image.height, 0, 0, w, h);
    return c.restore();
  }

  function pieceBox(state, piece) {
    const { layer } = catalog.item(piece.item);
    const { w, h } = picture(piece);
    const box = area(catalog, piece);
    const middle = (box.x + box.w / 2) * CELL;
    let bottom = (box.y + box.d) * CELL;
    if (layer === 'wall') bottom = box.y * CELL - 92 + h / 2;
    if (layer === 'floor') bottom -= (box.d * CELL - h) / 2;
    if (piece.item === 'hatch') bottom -= 16;
    if (layer === 'furniture') bottom -= 2;
    if (layer === 'top') {
      const table = state.placed.find((p) => p.id === piece.on);
      if (table && laid.has(table.id)) return aside(state, table, laid.get(table.id), { w, h });
      bottom -= table ? sprites.pieces[table.item].lift + 4 : 0;
    }
    return { x: middle - w / 2, y: bottom - h, w, h };
  }

  // Once there is something to eat, what decorates a table moves to where it is freest and takes less room.
  function aside(state, table, settings, { w, h }) {
    const box = area(catalog, table);
    const { lift, top } = sprites.pieces[table.item];
    const back = top ?? picture(table).h;
    const foot = (box.y + box.d) * CELL - 2;
    const [left, right] = [box.x * CELL + 7, (box.x + box.w) * CELL - 7];
    const spots = settings.map((s) => settingSpot(state, s));
    const free = ([x, y]) => Math.min(...spots.map((s) => Math.hypot(s.x - x, s.y - y)));
    const [middle, far] = [foot - (lift + back) / 2, foot - back + 7];
    const [x, y] = [[(left + right) / 2, middle], [(left + right) / 2, far], [right, far], [left, far]].reduce((a, b) => (free(b) > free(a) + 1 ? b : a));
    return { x: x - (w * SMALLER) / 2, y: y - h * SMALLER, w: w * SMALLER, h: h * SMALLER };
  }

  function personBox(state, g) {
    const height = sprites.people[g.job ? 'helper' : g.crates ? 'courier' : g.who ?? 'pip'];
    if (g.who && g.state !== 'arriving' && g.state !== 'leaving') {
      const seat = state.placed.find((p) => p.id === seatPiece(g.seat));
      const image = wardrobe.picture(g, g.face === 1 ? 3 : g.face);
      const box = seatArea(catalog, seat, g.seat);
      const tall = height.sit * (BALL[g.ball] ?? 1);
      const w = (image.width / image.height) * (1 + (image.headroom ?? 0)) * tall;
      const bottom = (box.y + box.d) * CELL - (g.face % 2 && sprites.pieces[seat.item].deep?.lift || sprites.pieces[seat.item].lift) + 8;
      return { image, x: (box.x + box.w / 2) * CELL - w / 2, y: bottom - tall, w, h: tall, flip: g.face === 1, frames: 1 };
    }
    if (g.dir === 1 || g.dir === 3) flips.set(g.id ?? 0, g.dir === 1);
    // At work the hedgehog faces the station and uses both paws.
    if (g.job) dressHelper(catalog, art, g.id, state.uniform);
    if (g.job && g.dir && working(g)) {
      const walk = art[`staff_walk_${g.dir === 1 ? 3 : g.dir}`];
      const image = art[`${g.id}_work_${g.dir === 1 ? 3 : g.dir}`];
      const plain = image.height / (1 + image.headroom);
      const h = (height.stand * plain) / walk.height;
      const w = (image.width / 4 / plain) * h;
      return { image, x: (g.x + 0.5) * CELL - w / 2, y: feet(g) - h, w, h, flip: g.dir === 1, frames: 4 };
    }
    if (g.ball !== undefined) {
      const image = wardrobe.picture(g, 'walk');
      const tall = height.sit * BALL[g.ball];
      const w = (image.width / image.height) * tall;
      return { image, x: (g.x + 0.5) * CELL - w / 2, y: feet(g) - tall, w, h: tall, flip: false, frames: 1, roll: (g.x * CELL) / (w / 2) };
    }
    const image = g.who ? wardrobe.picture(g, 'walk') : art[`${g.job ? g.id : g.crates ? 'courier' : 'pip'}_walk_${g.dir === 1 ? 3 : g.dir}`];
    const w = (image.width / 4 / image.height) * (1 + (image.headroom ?? 0)) * height.stand;
    return { image, x: (g.x + 0.5) * CELL - w / 2, y: feet(g) - height.stand, w, h: height.stand, flip: g.who ? flips.get(g.id) ?? false : g.dir === 1, frames: 4 };
  }

  function settingSpot(state, { table, seat }) {
    const t = state.placed.find((p) => p.id === table);
    const s = state.placed.find((p) => p.id === seatPiece(seat));
    const box = area(catalog, t);
    const near = s ? seatArea(catalog, s, seat) : box;
    const clamp = (v, low, high) => Math.max(low, Math.min(high, v));
    // Several around a small table: smaller plates further apart, so that everybody's can be seen.
    const eating = Math.max(box.w, box.d) === 2 ? laid.get(table)?.length ?? 0 : 0;
    const edge = eating > 1 ? 7 : 14;
    const x = clamp((near.x + near.w / 2) * CELL, box.x * CELL + edge, (box.x + box.w) * CELL - edge);
    const { h } = picture(t);
    const { lift, top } = sprites.pieces[t.item];
    const up = dishHeight({ lift, back: top ?? h }, (near.y + near.d / 2 - box.y) / box.d);
    // From the side, things stand one behind the other, otherwise next to each other.
    const side = near.x + near.w <= box.x || near.x >= box.x + box.w;
    return { x, y: (box.y + box.d) * CELL - 2 - up, side, eating };
  }

  // The buffet: two rows of plates, the same ones next to each other.
  function drawLaid(state, { piece, dishes }) {
    const box = area(catalog, piece);
    const wide = (box.w * 3) / 2;
    const { h } = picture(piece);
    const { lift, top } = sprites.pieces[piece.item];
    dishes.toSorted().slice(0, wide * 2).forEach((id, i, all) => {
      const back = i < all.length - wide || (all.length <= wide && i % 2 === 0);
      const nth = all.length <= wide ? i : back ? i : i - Math.max(0, all.length - wide);
      const row = all.length <= wide ? all.length : back ? all.length - wide : wide;
      const x = (box.x + box.w / 2) * CELL + (nth - (row - 1) / 2) * ((box.w * CELL - 8) / wide);
      const up = dishHeight({ lift, back: top ?? h }, back ? 0.35 : 0.8);
      dish(id, 18)(x, (box.y + box.d) * CELL - 11 - up);
    });
  }

  // ---------- the empty room ----------
  function paintBackdrop(state, [fromX, fromY], k) {
    const page = document.createElement('canvas');
    page.width = PART[0] * k;
    page.height = PART[1] * k;
    const b = page.getContext('2d');
    b.imageSmoothingEnabled = false;
    b.scale(k, k);
    b.translate(-fromX, -fromY);
    const [w, d] = [indoors(room) * CELL, room.depth * CELL];
    const cover = (image, x, y, width, height, scale = 2) => {
      const pattern = b.createPattern(image, 'repeat');
      pattern.setTransform(new DOMMatrix([scale, 0, 0, scale, x, y]));
      b.fillStyle = pattern;
      b.fillRect(x, y, width, height);
    };
    const wood = (x, y, width, height) => {
      b.fillStyle = WOOD.dark;
      b.fillRect(x, y, width, height);
      b.fillStyle = WOOD.mid;
      b.fillRect(x + 2, y + 2, width - 4, height - 4);
      b.fillStyle = WOOD.light;
      b.fillRect(x + 2, y + 2, width - 4, 2);
    };
    const { door } = room;
    const { water } = room.look;
    if (water) cover(art.floor_pale_oak, WORLD.left, door.y * CELL + 8, -WORLD.left, door.d * CELL - 16);
    else b.drawImage(art.stones, -82, (door.y + door.d / 2) * CELL - 24, 72, 48);
    if (room.kitchen) kitchenFloor(state, b, w, cover, wood);
    const { floorIn, wallIn } = coats(state, b, cover);
    floorIn('main', 0, 0, w, d);
    wallIn('main', 0, -WALL, w, WALL);
    b.fillStyle = 'rgb(60 30 14 / .18)';
    b.fillRect(0, 0, w, 6);
    b.fillRect(0, 0, 4, d);
    if (room.kitchen) {
      wood(-12, -WALL - 6, w + 24, 10);
      for (const o of room.kitchen.doors) {
        floorIn('back', o.x * CELL, -WALL - 6, o.w * CELL, WALL + 6);
        b.fillStyle = 'rgb(30 16 8 / .3)';
        b.fillRect(o.x * CELL, -WALL + 4, o.w * CELL, WALL - 4);
      }
    }
    for (const win of room.windows) b.drawImage(art.window, (win.x + win.w / 2) * CELL - 42, -134, 84, 83);
    // Low walls all round, open at the door.
    wood(-12, -WALL, 12, WALL + door.y * CELL);
    wood(-12, (door.y + door.d) * CELL, 12, d - (door.y + door.d) * CELL + 12);
    if (room.wall) terrace(state, b, w, d, cover, wood);
    else wood(w, -WALL, 12, WALL + d + 12);
    wood(-12, d, w + 24, 12);
    for (const y of [door.y * CELL - 8, (door.y + door.d) * CELL]) wood(-15, y - 26, 18, 34);
    b.drawImage(art.doormat, 4, (door.y + door.d / 2) * CELL - 17, 56, 35);
    tiles(state, b, cover, wood);
    const roof = roofHeight();
    b.drawImage(art[room.look.roof], -30, (room.kitchen?.top ?? 0) * CELL - WALL - roof + 22, w + 60, roof);
    return page;
  }

  // What paints the floor and the wall of a room, see covers.js.
  function coats(state, b, cover) {
    const look = (key) => lookOf(catalog, state, key);
    return {
      floorIn(key, x, y, wide, high) {
        const { floor } = look(key);
        if (floor !== 'paving') cover(art[`floor_${floor}`], x, y, wide, high);
        else if (room.look.water) cover(art.floor_pale_oak, x, y, wide, high);
        else cover(art.paving, x, y, wide, high, 1);
      },
      wallIn(key, x, y, wide, high) {
        const { wallpaper } = look(key);
        const earth = art[room.look.earth];
        if (wallpaper === 'roots') cover(earth, x, y, wide, high, room.look.water ? 2 : high / earth.height);
        else if (wallpaper !== 'kitchen_wall') cover(art[`wall_${wallpaper}`], x, y, wide, high);
        else {
          const pans = art.kitchen_wall;
          const each = (pans.width / pans.height) * WALL;
          for (let at = 0; at < wide; at += each) {
            const part = Math.min(1, (wide - at) / each);
            b.drawImage(pans, 0, 0, pans.width * part, pans.height, x + at, y + high - WALL, each * part, WALL);
          }
        }
      },
    };
  }

  // Behind the back wall: tiles, pans, and low walls on both sides.
  function kitchenFloor(state, b, w, cover, wood) {
    const { floorIn, wallIn } = coats(state, b, cover);
    const from = room.kitchen.top * CELL;
    floorIn('back', 0, from, w, -from);
    wallIn('back', 0, from - WALL, w, WALL);
    b.fillStyle = 'rgb(60 30 14 / .18)';
    b.fillRect(0, from, w, 6);
    wood(-12, from - WALL, 12, WALL - from);
    wood(w, from - WALL, 12, WALL - from);
  }

  // Every further room and kitchen: first all floors and back walls, then what stands between them.
  function tiles(state, b, cover, wood) {
    const { floorIn, wallIn } = coats(state, b, cover);
    const all = [...room.lowers.map((t, i) => ({ ...t, side: false, key: `room_${i}` })), ...room.sides.map((t, i) => ({ ...t, side: true, key: `side_${i}` }))];
    const taken = new Set(['0,0', '1,0', ...all.map((t) => `${t.c},${t.r}`)]);
    for (const { x, top, y, end, w, r, side, key } of all) {
      const [left, from, to, wide, deep] = [x, top, y, w, end - y].map((n) => n * CELL);
      wallIn(key, left, from, wide, to - from);
      floorIn(key, left, to, wide, deep);
      b.fillStyle = side || r < 1 ? 'rgb(60 30 14 / .18)' : 'rgb(30 16 8 / .28)';
      b.fillRect(left, to, wide, 6);
      b.fillRect(left, to, 4, deep);
    }
    for (const { c: col, r, x, top, end, w } of all) {
      const [left, from, bottom, right] = [x, top, end, x + w].map((n) => n * CELL);
      const beside = taken.has(`${col - 1},${r}`);
      if (beside) wood(left - CELL, from, CELL, bottom - from + 12);
      else wood(left - 12, from, 12, bottom - from + 12);
      if (!taken.has(`${col + 1},${r}`)) wood(right, from, 12, bottom - from + 12);
      wood(left - 12, from, right - left + 24, 12);
      if (!taken.has(`${col},${r + 1}`)) wood(left - 12, bottom, right - left + 24, 12);
    }
    for (const l of room.links) (l.dir === 'down' ? stairs(b, wood, l) : opening(b, floorIn, wood, l));
  }

  // A doorway in the wall between two tiles.
  function opening(b, floorIn, wood, { x, y, d, kitchen, to }) {
    const [left, from, until] = [x * CELL, y * CELL, (y + d) * CELL];
    const lower = room.lowers.findIndex((l) => l.c === to[0] && l.r === to[1]);
    floorIn(kitchen !== null ? `side_${kitchen}` : lower < 0 ? 'terrace' : `room_${lower}`, left, from, CELL, until - from);
    for (const at of [from - 8, until]) wood(left - 3, at - 26, CELL + 6, 34);
  }

  // Stairs down through the earth. Further down there is less light.
  function stairs(b, wood, l) {
    const [x, from, wide, high] = [l.x * CELL, l.y * CELL, l.w * CELL, (l.d * CELL) / 9];
    for (let i = 0; i < 9; i++) {
      const dark = 1 - i * 0.045;
      b.fillStyle = `rgb(${176 * dark} ${108 * dark} ${58 * dark})`;
      b.fillRect(x, from + i * high, wide, high);
      b.fillStyle = `rgb(${206 * dark} ${136 * dark} ${78 * dark})`;
      b.fillRect(x, from + i * high, wide, 3);
      b.fillStyle = WOOD.dark;
      b.fillRect(x, from + (i + 1) * high - 3, wide, 3);
    }
    for (const side of [x - 9, x + wide]) wood(side, from - 22, 9, l.d * CELL + 26);
  }

  // Paving behind a hedge, and a wall with a wide opening towards the room.
  function terrace(state, b, w, d, cover, wood) {
    const { wall } = room;
    const right = (room.wall.x + TILE.w) * CELL;
    const { water } = room.look;
    const { floorIn } = coats(state, b, cover);
    floorIn('terrace', w + CELL, 0, right - w - CELL, d);
    floorIn('main', w, wall.y * CELL, CELL, wall.d * CELL);
    const hedge = art.hedge;
    const [hw, hh] = [(hedge.width / hedge.height) * 52, 52];
    b.save();
    b.beginPath();
    b.rect(w + CELL, -hh, right - w - CELL + 14, hh + 4);
    b.clip();
    if (water) wood(w + CELL, -8, right - w - CELL + 8, 8);
    else for (let x = w + CELL; x < right + 14; x += hw) b.drawImage(hedge, x, -hh + 4, hw, hh);
    b.restore();
    wood(w, -WALL, CELL, WALL + wall.y * CELL);
    wood(w, (wall.y + wall.d) * CELL, CELL, d - (wall.y + wall.d) * CELL + 12);
    for (const y of [wall.y * CELL - 8, (wall.y + wall.d) * CELL]) wood(w - 3, y - 26, CELL + 6, 34);
    // A low fence on the two open sides.
    wood(right, -8, 8, d + 16);
    wood(w + CELL, d, right - w - CELL + 8, 8);
  }

  // ---------- camera ----------
  function resize() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const [w, h] = [canvas.clientWidth, canvas.clientHeight];
    if (w === size.w && h === size.h && dpr === size.dpr) return;
    size = { w, h, dpr };
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
  }

  function zoomNow() {
    // With very many rooms below each other, the whole building would be too small to see anything.
    const whole = Math.max(LEAST, Math.min(size.w / (WORLD.right - WORLD.left), (size.h - 60) / Math.min(TALL, WORLD.bottom - WORLD.top)));
    const near = Math.max(1.1, Math.min(2, size.w / 420, size.h / 520));
    // While decorating, the room should fit between the top bar and the storeroom.
    const base = cam.fit ? Math.min(near, Math.max(0.8, (size.h - cam.inset - 70) / (WALL + room.d * CELL + 14))) : near;
    return zoomAt(cam.fit ? cam.fitLevel : cam.level, whole, base, near);
  }

  function rescale(dt, still) {
    const { scale } = zoomNow();
    if (!gliding || still || Math.abs(scale / cam.scale - 1) < 0.005) {
      if (gliding) scaleTo(scale);
      gliding = null;
      cam.scale = scale;
    } else scaleTo(cam.scale + (scale - cam.scale) * (1 - Math.exp(-dt * 12)));
  }

  function scaleTo(scale) {
    const [x, y] = gliding;
    cam.x += x / cam.scale - x / scale;
    cam.y += y / cam.scale - y / scale;
    cam.scale = scale;
  }

  function limits() {
    const keep = (value, low, high, view) => (high - low <= view ? (low + high - view) / 2 : Math.max(low, Math.min(high - view, value)));
    const [vw, vh] = [size.w / cam.scale, size.h / cam.scale];
    cam.x = keep(cam.x, WORLD.left, WORLD.right, vw);
    // Room for the buttons under the lowest row.
    cam.y = keep(cam.y, WORLD.top - 20 / cam.scale, room.d * CELL + 14 + cam.inset / cam.scale, vh);
  }

  function follow([px, py], dt) {
    const x = px * CELL - size.w / cam.scale / 2;
    const y = py * CELL - 40 - (size.h - cam.inset + 74) / cam.scale / 2;
    const step = cam.ready ? 1 - Math.exp(-dt * 5) : 1;
    cam.x += (x - cam.x) * step;
    cam.y += (y - cam.y) * step;
    cam.ready = true;
  }

  const toWorld = (clientX, clientY) => {
    const r = canvas.getBoundingClientRect();
    return [(clientX - r.left) / cam.scale + cam.x, (clientY - r.top) / cam.scale + cam.y];
  };

  // ---------- small drawings ----------
  // The longer the wait, the redder.
  const HONEY = '#f3b63c';
  const CALM = ['#fdf6e6', '#ffdd97', '#f4a78f'];
  function bubble(x, y, paint, wide = 30, wait = 0, fill = CALM[wait]) {
    c.fillStyle = WOOD.dark;
    c.fillRect(x - wide / 2, y - 32, wide, 26);
    c.fillRect(x - wide / 2 - 2, y - 30, wide + 4, 22);
    c.fillRect(x - 4, y - 7, 8, 4);
    c.fillRect(x - 2, y - 4, 4, 4);
    c.fillStyle = fill;
    c.fillRect(x - wide / 2, y - 30, wide, 22);
    c.fillRect(x - 2, y - 8, 4, 4);
    paint(x, y - 19);
  }
  const mark = (color) => (x, y) => {
    c.fillStyle = color;
    c.fillRect(x - 2, y - 8, 4, 10);
    c.fillRect(x - 2, y + 4, 4, 4);
  };
  // Somebody unusual, and nobody knows yet what for.
  const query = (x, y) => {
    c.fillStyle = WOOD.dark;
    for (const [dx, dy, w, h] of [[-5, -8, 10, 3], [4, -6, 3, 5], [-1, -1, 6, 3], [-1, 1, 3, 2], [-1, 5, 3, 3], [-7, -6, 3, 3]]) c.fillRect(x + dx, y + dy, w, h);
  };
  const asleep = (x, y) => {
    c.fillStyle = WOOD.dark;
    for (const [dx, dy, n] of [[-9, -4, 5], [1, -8, 4]]) for (const [px, py, w] of [[0, 0, n * 2], [n - 1, 2, 3], [n - 3, n, 3], [0, n + 2, n * 2]]) c.fillRect(x + dx + px, y + dy + py, w, 2);
  };
  // Over whoever is unusual, for as long as they are here.
  function unusualSign(g, x, y) {
    if (g.asleep) bubble(x, y, asleep, 28, 0, HONEY);
    else if (calling(g) || g.state === 'seated') bubble(x, y, mark(WOOD.dark), 24, 0, HONEY);
    else if (g.state === 'waiting') bubble(x, y, dishes(g.wants), 8 + 26 * g.wants.length, 0, HONEY);
    else if (g.state !== 'leaving') bubble(x, y, query, 24, 0, HONEY);
  }
  const tick = (x, y) => {
    c.fillStyle = '#4f7d33';
    for (const [dx, dy] of [[-8, -1], [-5, 2], [-2, 5], [1, 2], [4, -1], [7, -4]]) c.fillRect(x + dx - 1, y + dy - 3, 4, 5);
  };
  const star = (x, y) => {
    c.fillStyle = WOOD.dark;
    // Row by row: how far it reaches to either side.
    for (const [i, wide] of [1, 1, 2, 8, 6, 4, 4, 5].entries()) c.fillRect(x - wide, y - 9 + i * 2, wide * 2, 2);
    c.fillRect(x - 6, y + 7, 4, 2);
    c.fillRect(x + 2, y + 7, 4, 2);
  };
  // Something small on the floor that catches the light.
  function glint(o, time) {
    const { spot, id } = o;
    const [x, y] = [(spot.x + 0.5) * CELL, (spot.y + 0.5) * CELL];
    const image = art[questOf(catalog, o).steps[o.step].thing];
    c.drawImage(image, x - 9, y - 7, 18, (18 * image.height) / image.width);
    const long = Math.round(4 + 5 * Math.max(0, Math.sin(time * 2.6)));
    c.fillStyle = '#fff6d2';
    c.fillRect(x + 4, y - 8 - long, 2, long * 2);
    c.fillRect(x + 5 - long, y - 9, long * 2, 2);
    boxes.push({ kind: 'find', ref: { id: `find_${id}` }, box: { x: x - 14, y: y - 18, w: 28, h: 32 } });
  }
  const dots = (x, y) => {
    c.fillStyle = WOOD.mid;
    for (const dx of [-8, -2, 4]) c.fillRect(x + dx, y - 2, 4, 4);
  };
  const dish = (id, height = 20) => (x, y) => {
    const image = art[`dish_${id}`];
    const w = (image.width / image.height) * height;
    c.drawImage(image, x - w / 2, y - height / 2, w, height);
  };
  // A small picture that fits into a bubble.
  const thing = (name) => (x, y) => {
    const image = art[name];
    const k = 21 / Math.max(image.width, image.height);
    c.drawImage(image, x - (image.width * k) / 2, y - (image.height * k) / 2, image.width * k, image.height * k);
  };
  const dishes = (ids) => (x, y) => ids.forEach((id, i) => dish(id)(x + (i - (ids.length - 1) / 2) * 26, y));
  // Would rather sit on another seat: an armchair, and what it should have beside it.
  function seatWish({ picture, where }, x, y) {
    if (where === 'seat') bubble(x, y, thing(picture), 30);
    else bubble(x, y, (bx, by) => { thing('cushioned_chair_0')(bx - 13, by); thing(picture)(bx + 13, by); }, 56);
  }
  function arrow(x, y, time, still) {
    const lift = still ? 0 : Math.round(Math.abs(Math.sin(time * 3)) * 8);
    // Out of view: wait at the edge and point the way.
    const [low, high] = [cam.y + 74 / cam.scale, cam.y + size.h / cam.scale - 90 / cam.scale];
    const [left, right] = [cam.x + 24 / cam.scale, cam.x + (size.w - 24) / cam.scale];
    x = Math.max(left, Math.min(right, x));
    if (y - 36 < low) {
      c.save();
      c.translate(0, low * 2 + 36);
      c.scale(1, -1);
      pointer(x, low + 36 - lift);
      c.restore();
    } else pointer(x, Math.min(high, y) - lift);
  }
  function pointer(x, y) {
    const top = y - 26;
    for (const [color, grow] of [[WOOD.dark, 2], ['#e2aa43', 0]]) {
      c.fillStyle = color;
      c.fillRect(x - 4 - grow, top - grow, 8 + grow * 2, 10 + grow * 2);
      for (let i = 0; i < 5; i++) c.fillRect(x - 10 + i * 2 - grow, top + 10 + i * 2 - grow, 20 - i * 4 + grow * 2, 2 + grow * 2);
    }
  }
  const shadow = (x, y, w) => {
    c.fillStyle = 'rgb(50 26 12 / .2)';
    c.beginPath();
    c.ellipse(x, y, w / 2, Math.min(7, w / 7), 0, 0, 7);
    c.fill();
  };

  // Light behind a guest whose order is on Pip's tray.
  function glow(state, g) {
    const box = personBox(state, g);
    const [x, y] = [box.x + box.w / 2, box.y + box.h / 2];
    const r = box.h * 0.85;
    const light = c.createRadialGradient(x, y, r * 0.3, x, y, r);
    light.addColorStop(0, 'rgb(255 226 120 / .95)');
    light.addColorStop(1, 'rgb(255 214 90 / 0)');
    c.fillStyle = light;
    c.fillRect(x - r, y - r, r * 2, r * 2);
  }

  function drawPerson(state, g, time) {
    const box = personBox(state, g);
    const moving = g.who ? g.path.length > 0 : g.moving;
    if (box.frames > 1 || box.roll !== undefined) shadow(box.x + box.w / 2, box.y + box.h - 2, box.w * 0.8);
    // Seen from behind, the tray is on the far side of Pip.
    if (g.tray && g.dir === 2) drawTray(g, box);
    const hat = box.h * (box.image.headroom ?? 0);
    let step = box.frames > 1 ? 1 : 0;
    if (box.frames > 1 && moving) step = Math.floor(time * 8 + (Number(g.id) || 0)) % 4;
    if (g.job && working(g)) step = Math.floor(time * 5) % 4;
    if (box.roll === undefined) put(box.image, box.x, box.y - hat, box.w, box.h + hat, box.flip, step, box.frames);
    else {
      c.save();
      c.translate(box.x + box.w / 2, box.y + box.h / 2);
      c.rotate(box.roll);
      put(box.image, -box.w / 2, -box.h / 2, box.w, box.h);
      c.restore();
    }
    if (g.who && g.state !== 'arriving' && g.state !== 'leaving') drawArm(state, g);
    if (g.tray && g.dir !== 2) drawTray(g, box);
    if (g.job && working(g)) sweat(box, time);
    if (g.crates && g.dir !== 2) drawCrates(g, box);
    return box;
  }

  // Whoever sits sideways in a deep chair is behind the arm that is nearer to us.
  function drawArm(state, g) {
    const seat = state.placed.find((p) => p.id === seatPiece(g.seat));
    const { deep } = sprites.pieces[seat.item];
    if (!deep || g.face % 2 === 0) return;
    const { image, flip } = picture(seat);
    const box = pieceBox(state, seat);
    // On a bench the second seat is in front of the first.
    const far = (catalog.item(seat.item).places ?? 1) > 1 ? 48 : 0;
    const top = box.y + (g.seat % 1 ? far : 0);
    c.save();
    c.beginPath();
    for (const [x, y] of deep.arm) c.lineTo(box.x + box.w * (flip ? 1 - x : x), top + (box.h - far) * y);
    c.clip();
    put(image, box.x, box.y, box.w, box.h, flip);
    c.restore();
  }

  // What the delivery hedgehog carries, stacked in front.
  function drawCrates({ crates, dir }, box) {
    const x = box.x + box.w / 2 + { 0: 0, 1: -1, 3: 1 }[dir] * box.w * 0.42;
    Object.keys(crates).slice(0, 3).forEach((id, i) => {
      const image = art[`crate_${id}`] ?? art[id];
      const h = 22;
      const w = (image.width / image.height) * h;
      c.drawImage(image, x - w / 2, box.y + box.h * 0.86 - h - i * 17, w, h);
    });
  }

  // Held like a waiter: in front of the tummy, or out to the side Pip is facing.
  function drawTray({ tray, dir }, box) {
    if (!tray.length) return;
    // More than four stand on two floors, held out to the side so that the face stays free.
    const floors = tray.length > 4 ? [tray.slice(0, Math.ceil(tray.length / 2)), tray.slice(Math.ceil(tray.length / 2))] : [tray];
    const step = tray.length === 4 ? 12 : 16;
    const wide = floors[0].length * step + 8;
    const x = Math.round(box.x + box.w / 2 + { 0: floors.length - 1, 1: -1, 2: 1, 3: 1 }[dir] * (box.w * 0.3 + wide / 2 - 6));
    const low = Math.round(box.y + box.h * 0.72);
    if (floors.length > 1) {
      c.fillStyle = WOOD.dark;
      c.fillRect(x - 2, low - 46, 4, 46);
    }
    floors.forEach((list, floor) => {
      const y = low - floor * 23;
      const w = list.length * step + 8;
      c.fillStyle = WOOD.dark;
      c.fillRect(x - w / 2, y - 2, w, 6);
      c.fillStyle = WOOD.light;
      c.fillRect(x - w / 2 + 2, y, w - 4, 2);
      list.forEach((d, i) => dish(d.recipe, 16)(x + (i - (list.length - 1) / 2) * step, y - 9));
    });
  }

  // Hard at work: drops that fly off to both sides.
  function sweat(box, time) {
    for (const [side, start] of [[-1, 0], [1, 0.5]]) {
      const t = (time * 0.9 + start) % 1;
      if (t > 0.7) continue;
      const x = Math.round(box.x + box.w * (side < 0 ? 0.12 : 0.88) + side * t * 14);
      const y = Math.round(box.y + box.h * 0.2 - Math.sin(t * 4.4) * 10);
      c.fillStyle = '#2f6f9f';
      c.fillRect(x - 3, y - 4, 6, 9);
      c.fillRect(x - 4, y - 1, 8, 5);
      c.fillStyle = '#a8def7';
      c.fillRect(x - 2, y - 2, 4, 6);
    }
  }

  // Little squares that rise and fade: steam, smoke, crumbs.
  function puffs(x, y, time, { n = 5, rise = 30, size = 9, color = '255 250 240', sway = 4 } = {}) {
    for (let i = 0; i < n; i++) {
      const t = (time * 0.7 + i / n) % 1;
      const s = Math.round(size * (0.5 + t * 0.7));
      c.fillStyle = `rgb(${color} / ${0.95 * (1 - t)})`;
      c.fillRect(Math.round(x + Math.sin((t + i) * 6) * sway - s / 2), Math.round(y - t * rise - s / 2), s, s);
    }
  }

  // What changes on a station while somebody works there. Places are parts of the picture.
  function busyStation(item, box, time) {
    const at = (px, py) => [box.x + box.w * px, box.y + box.h * py];
    if (item === 'coffee_machine') {
      const [x, y] = at(0.41, 0.4);
      c.fillStyle = '#5b2c14';
      c.fillRect(x - 3, y, 2, box.h * 0.07);
      c.fillRect(x + 2, y, 2, box.h * 0.07);
      const [lx, ly] = at(0.7, 0.26);
      c.fillStyle = Math.floor(time * 4) % 2 ? '#ff6a3c' : '#ffd36b';
      c.fillRect(lx - 3, ly - 3, 6, 6);
      puffs(...at(0.42, 0.44), time);
      puffs(...at(0.72, 0.4), time + 0.4, { rise: 34 });
      puffs(...at(0.5, 0.1), time + 0.2, { rise: 34, size: 11 });
    }
    if (item === 'tea_station') {
      puffs(...at(0.05, 0.36), time, { n: 6, rise: 44, size: 11, sway: 6 });
      puffs(...at(0.33, 0.28), time + 0.3, { rise: 24 });
      puffs(...at(0.56, 0.5), time + 0.5, { n: 3, rise: 18, size: 6 });
      puffs(...at(0.8, 0.5), time + 0.1, { n: 3, rise: 18, size: 6 });
    }
    if (item === 'bread_counter') {
      // The knife goes back and forth over the loaf, and crumbs fly.
      const [x, y] = at(0.3, 0.4);
      const move = Math.sin(time * 9) * 6;
      c.save();
      c.translate(x + move, y - Math.abs(Math.cos(time * 9)) * 3);
      c.rotate(-0.5);
      const h = 40;
      const w = (art.bread_knife.width / art.bread_knife.height) * h;
      c.drawImage(art.bread_knife, -w / 2, -h / 2, w, h);
      c.restore();
      puffs(...at(0.4, 0.5), time * 1.6, { n: 6, rise: 20, size: 4, color: '236 190 110', sway: 14 });
    }
    if (item === 'oven') {
      const [x, y] = at(0.5, 0.5);
      const r = 34 + Math.sin(time * 11) * 3 + Math.sin(time * 17) * 3;
      const light = c.createRadialGradient(x, y, 0, x, y, r);
      light.addColorStop(0, 'rgb(255 190 80 / .75)');
      light.addColorStop(1, 'rgb(255 120 40 / 0)');
      c.fillStyle = light;
      c.fillRect(x - r, y - r, r * 2, r * 2);
      puffs(x, y, time * 1.4, { n: 5, rise: 20, size: 4, color: '255 214 110', sway: 12 });
      puffs(...at(0.5, 0.02), time * 0.8, { n: 6, rise: 44, size: 12, color: '236 226 214', sway: 7 });
    }
  }

  // The part of a big station that one of the two works at. The first place is on the right.
  function half({ dir }, box, nth) {
    if (dir % 2) return { ...box, y: box.y + (nth ? 0 : 60), h: box.h - 60 };
    return { ...box, x: box.x + (nth ? 0 : box.w / 2), w: box.w / 2 };
  }

  // Above the station: what is being made, and how far it is.
  function progress(cooks, box) {
    cooks.forEach((h, i) => {
      const x = Math.round(box.x + box.w / 2 + (i - (cooks.length - 1) / 2) * 38);
      const y = Math.round(box.y - 10);
      const done = Math.max(0, Math.min(1, 1 - h.left / h.task.time));
      c.fillStyle = WOOD.dark;
      c.fillRect(x - 17, y - 30, 34, 36);
      c.fillStyle = '#faf3e3';
      c.fillRect(x - 15, y - 28, 30, 24);
      dish(h.task.orders[0].recipe, 20)(x, y - 16);
      c.fillStyle = '#7a5138';
      c.fillRect(x - 14, y - 2, 28, 5);
      c.fillStyle = '#9ccb57';
      c.fillRect(x - 14, y - 2, Math.round(28 * done), 5);
    });
  }

  // What a helper who walks about does, on a small sign. The others stand at their station.
  function sign(h, box) {
    const [x, y] = [Math.round(box.x + box.w / 2), Math.round(box.y - 13)];
    const image = { serve: art.dish_acorn_coffee, manage: art.standing_order }[h.job];
    if (!image) return;
    c.fillStyle = WOOD.dark;
    c.fillRect(x - 10, y - 10, 20, 20);
    c.fillStyle = '#faf3e3';
    c.fillRect(x - 8, y - 8, 16, 16);
    const k = 14 / Math.max(image.width, image.height);
    c.drawImage(image, x - (image.width * k) / 2, y - (image.height * k) / 2, image.width * k, image.height * k);
  }

  function drawPiece(state, piece, alpha = 1, shift = 0) {
    const box = pieceBox(state, piece);
    box.x += shift;
    const { image, flip } = picture(piece);
    c.globalAlpha = alpha;
    const { layer } = catalog.item(piece.item);
    if (layer === 'furniture') shadow(box.x + box.w / 2, box.y + box.h - 1, box.w * 0.94);
    put(image, box.x, box.y, box.w, box.h, flip);
    c.globalAlpha = 1;
    return box;
  }

  // Where a server waits: a cushion in the colour of their scarf.
  function cushion(h, mine) {
    const [x, y] = [(h.rest.x + 0.5) * CELL, (h.rest.y + 0.6) * CELL];
    c.globalAlpha = mine ? 1 : 0.6;
    for (const [color, w, d, up] of [[WOOD.dark, 21, 13, 0], [catalog.helper(h.id).scarf, 18, 10, 0], ['rgb(255 246 228 / .35)', 12, 5, 3]]) {
      c.fillStyle = color;
      c.beginPath();
      c.ellipse(x, y - up, w, d, 0, 0, 7);
      c.fill();
    }
    if (mine) {
      c.strokeStyle = '#fff6e4';
      c.lineWidth = 3;
      c.beginPath();
      c.ellipse(x, y, 25, 16, 0, 0, 7);
      c.stroke();
    }
    c.globalAlpha = 1;
  }

  function drawAreas(state, { id, team, mode, posts, own }) {
    if (posts) {
      for (const p of posts) {
        const piece = state.placed.find((x) => x.id === p);
        cells(piece, own.includes(p) ? 'rgb(255 214 92 / .85)' : own.length ? 'rgb(253 246 230 / .3)' : 'rgb(255 226 130 / .5)');
      }
      return;
    }
    if (mode === 'rest') {
      for (const h of team.toSorted((a, b) => Number(a.id === id) - Number(b.id === id))) if (h.rest) cushion(h, h.id === id);
      return;
    }
    for (const h of team.toSorted((a, b) => Number(a.id === id) - Number(b.id === id))) {
      const { scarf } = catalog.helper(h.id);
      const mine = h.id === id;
      for (const table of tablesOf(catalog, state, h)) {
        const box = area(catalog, table);
        const edge = mine ? 0.5 : 0.8;
        c.beginPath();
        c.roundRect((box.x - edge) * CELL, (box.y - edge) * CELL, (box.w + edge * 2) * CELL, (box.d + edge * 2) * CELL, 14);
        c.globalAlpha = mine ? 0.75 : 0.5;
        c.fillStyle = scarf;
        c.fill();
        c.globalAlpha = 1;
        c.strokeStyle = mine ? '#fff6e4' : scarf;
        c.lineWidth = mine ? 4 : 3;
        c.setLineDash(mine ? [] : [8, 6]);
        c.stroke();
      }
    }
    c.setLineDash([]);
  }

  function cells(piece, color) {
    const { layer } = catalog.item(piece.item);
    const box = area(catalog, piece);
    c.fillStyle = color;
    if (layer === 'wall') c.fillRect(box.x * CELL, box.y * CELL - 128, box.w * CELL, 74);
    else c.fillRect(box.x * CELL, box.y * CELL, box.w * CELL, box.d * CELL);
  }

  // How nice a seat is. With a piece in the hand the edge says whether it gets better or worse.
  function seatSign(state, { seat, step, change, picture: wish }, ghost) {
    const chair = seatPiece(seat) === ghost?.id ? ghost : state.placed.find((p) => p.id === seatPiece(seat));
    const box = seatArea(catalog, chair, seat);
    // Never too small to read, and never wider than the seat.
    const r = Math.min(CELL - 3, 10 * Math.max(1, 0.95 / cam.scale));
    const [x, y] = [(box.x + box.w / 2) * CELL, (box.y + box.d) * CELL - 5];
    for (const [colour, wide] of [[change > 0 ? '#3f7a2a' : change < 0 ? '#c0392b' : WOOD.dark, r + (change ? 4 : 2)], [SIGNS[step], r]]) {
      c.fillStyle = colour;
      c.beginPath();
      c.arc(x, y, wide, 0, 7);
      c.fill();
    }
    c.fillStyle = WOOD.dark;
    c.font = `800 ${r * 1.3}px Sora, sans-serif`;
    c.textAlign = 'center';
    c.fillText(step + 1, x, y + r * 0.47);
    const g = wish && state.guests.find((o) => o.seat === seat && !['arriving', 'leaving'].includes(o.state));
    if (wish) bubble(x, g ? topOf(state, { guest: g.id })[1] - 2 : box.y * CELL - 14, thing(wish), 28, 0, HONEY);
    boxes.push({ kind: 'seat', ref: { seat }, box: { x: x - r, y: y - r, w: r * 2, h: r * 2 } });
  }

  // A seat somebody unusual could have.
  function freeSign(state, seat, aimed) {
    const box = seatArea(catalog, state.placed.find((p) => p.id === seatPiece(seat)), seat);
    const k = Math.max(1, 0.95 / cam.scale);
    const [x, y, r] = [(box.x + box.w / 2) * CELL, (box.y + box.d / 2) * CELL - 8, 13 * k];
    for (const [colour, wide] of [[WOOD.dark, r + 3], [aimed ? '#fff6e4' : HONEY, r]]) {
      c.fillStyle = colour;
      c.beginPath();
      c.arc(x, y, wide, 0, 7);
      c.fill();
    }
    c.fillStyle = WOOD.dark;
    c.fillRect(x - 6 * k, y - 1.5 * k, 12 * k, 3 * k);
    c.fillRect(x - 1.5 * k, y - 6 * k, 3 * k, 12 * k);
    boxes.push({ kind: 'seat', ref: { seat }, box: { x: x - r - 6, y: y - r - 6, w: r * 2 + 12, h: r * 2 + 12 } });
  }

  function drawLight(state) {
    const t = state.clock;
    const noon = Math.max(0, Math.min(1, (t - 140) / 60));
    const dusk = Math.max(0, Math.min(1, (t - 300) / 50));
    c.setTransform(1, 0, 0, 1, 0, 0);
    if (noon) {
      c.fillStyle = `rgb(255 160 60 / ${0.07 * noon * (1 - dusk)})`;
      c.fillRect(0, 0, canvas.width, canvas.height);
    }
    if (!dusk) return;
    c.globalCompositeOperation = 'multiply';
    c.fillStyle = `rgb(${255 - 95 * dusk} ${255 - 110 * dusk} ${255 - 75 * dusk})`;
    c.fillRect(0, 0, canvas.width, canvas.height);
    c.globalCompositeOperation = 'lighter';
    place();
    const glow = (x, y, r, power) => {
      const light = c.createRadialGradient(x, y, 0, x, y, r);
      light.addColorStop(0, `rgb(255 176 84 / ${power * dusk})`);
      light.addColorStop(1, 'rgb(255 150 60 / 0)');
      c.fillStyle = light;
      c.fillRect(x - r, y - r, r * 2, r * 2);
    };
    glow(indoors(room) * CELL * 0.5, 40, 330, 0.2);
    for (const p of state.placed) {
      const height = sprites.pieces[p.item].glow;
      if (!height || p.id === borrowed(state)) continue;
      const box = pieceBox(state, p);
      glow(box.x + box.w / 2, box.y + box.h - height, 110, 0.42);
    }
    c.globalCompositeOperation = 'source-over';
  }

  // What is in the air at a festival, in front of everything.
  const AIR = {
    lanterns: { n: 16, size: 10, speed: -16, colors: ['255 190 92', '255 140 82', '255 226 150'], glow: true },
    leaves: { n: 34, size: 8, speed: 26, colors: ['214 120 44', '196 74 40', '226 171 63'] },
    snow: { n: 70, size: 5, speed: 30, colors: ['255 255 255'] },
    spores: { n: 40, size: 5, speed: -12, colors: ['120 236 210', '190 160 250', '250 214 140'], glow: true },
  };
  function drawAir(name, time) {
    const { n, size: big, speed, colors, glow } = AIR[name];
    c.setTransform(size.dpr, 0, 0, size.dpr, 0, 0);
    for (let i = 0; i < n; i++) {
      const own = (i * 0.618) % 1;
      const s = Math.round(big * (0.7 + own * 0.6));
      const tall = size.h + 40;
      const y = ((((i * 97.3 + time * speed * (0.7 + own * 0.6)) % tall) + tall) % tall) - 20;
      const x = (i * 0.754877 % 1) * size.w + Math.sin(time * 0.8 + i) * 16;
      const color = colors[i % colors.length];
      if (glow) {
        c.fillStyle = `rgb(${color} / .22)`;
        c.fillRect(Math.round(x - s), Math.round(y - s), s * 2, s * 2);
      }
      c.fillStyle = `rgb(${color} / .85)`;
      c.fillRect(Math.round(x - s / 2), Math.round(y - s / 2), s, s);
    }
  }

  // The pictures of an unusual visitor come a moment later than all others.
  const drawn = (g) => !isVisitor(catalog, g) || Boolean(art[`${g.who}_walk`]);

  function place() {
    const k = cam.scale * size.dpr;
    c.setTransform(k, 0, 0, k, Math.round(-cam.x * k), Math.round(-cam.y * k));
  }

  // Where an arrow or an effect for a guest or a piece belongs: the middle of its top edge.
  function topOf(state, { guest, piece }) {
    const g = state.guests.find((x) => x.id === guest);
    const p = state.placed.find((x) => x.id === piece);
    if ((!g && !p) || (g && !drawn(g))) return null;
    const box = g ? personBox(state, g) : pieceBox(state, p);
    return [box.x + box.w / 2, box.y];
  }

  return {
    cam,
    // show: { decorating, signs, ghost, bad, selected, target, point, near, low, dt, time, still }
    draw(state, show) {
      resize();
      if (!size.w || !size.h) return;
      if (room !== catalog.room) {
        room = catalog.room;
        WORLD = world();
      }
      rescale(show.dt, show.still);
      limits();
      if (!cam.free) follow(show.target ?? [state.pip.x + 0.5, state.pip.y + 0.5], show.dt);
      limits();
      // From far away half the detail is enough.
      const k = cam.scale * size.dpr > 1 ? 2 : 1;
      const look = `${state.floor} ${state.wallpaper} ${JSON.stringify(state.covers)} ${k}`;
      if (backdrop?.look !== look || backdrop.room !== room) backdrop = { look, room, pages: new Map() };
      c.imageSmoothingEnabled = false;
      place();
      const grass = c.createPattern(art[room.look.ground], 'repeat');
      grass.setTransform(new DOMMatrix([2, 0, 0, 2, 0, 0]));
      c.fillStyle = grass;
      c.fillRect(cam.x, cam.y, size.w / cam.scale + 1, size.h / cam.scale + 1);
      const { pages } = backdrop;
      const corner = [Math.floor(WORLD.left), Math.floor(WORLD.top)];
      const first = [cam.x, cam.y].map((at, i) => Math.max(0, Math.floor((at - corner[i]) / PART[i])));
      const last = [Math.min(WORLD.right, cam.x + size.w / cam.scale), Math.min(WORLD.bottom, cam.y + size.h / cam.scale)].map((at, i) => Math.floor((at - corner[i]) / PART[i]));
      const seen = Math.max(0, last[0] - first[0] + 1) * Math.max(0, last[1] - first[1] + 1);
      for (let i = first[1]; i <= last[1]; i++) for (let n = first[0]; n <= last[0]; n++) {
        const at = [corner[0] + n * PART[0], corner[1] + i * PART[1]];
        const id = `${n},${i}`;
        const page = pages.get(id) ?? paintBackdrop(state, at, k);
        // The one that was not needed for the longest time goes first.
        pages.delete(id);
        pages.set(id, page);
        if (pages.size > Math.max(PARTS, seen + 2)) pages.delete(pages.keys().next().value);
        c.drawImage(page, ...at, ...PART);
      }

      if (show.decorating) {
        c.fillStyle = 'rgb(255 246 220 / .3)';
        const lines = (x0, y0, x1, y1) => {
          for (let x = x0; x <= x1; x++) c.fillRect(x * CELL - 0.5, y0 * CELL, 1, (y1 - y0) * CELL);
          for (let y = y0; y <= y1; y++) c.fillRect(x0 * CELL, y * CELL - 0.5, (x1 - x0) * CELL, 1);
        };
        for (const z of floors(room)) lines(z.x, z.y, z.x + z.w, z.y + z.d);
        c.fillStyle = 'rgb(200 80 60 / .28)';
        c.fillRect(room.door.x * CELL, room.door.y * CELL, room.door.w * CELL, room.door.d * CELL);
      }

      if (show.areas) drawAreas(state, show.areas);

      boxes = [];
      const heads = [];
      const served = show.decorating || show.areas ? new Set() : carriedFor(state);
      const signs = [];
      const jobs = [];
      const ghostId = show.ghost?.id;
      const riding = (p) => ghostId && (p.id === ghostId || p.on === ghostId);
      const gone = borrowed(state);
      const order = drawOrder(catalog, state).filter(({ kind, ref }) => (kind === 'guest' ? drawn(ref) : kind !== 'piece' || ref.id !== gone || show.decorating));
      laid = Map.groupBy(order.filter((o) => o.kind === 'setting').map((o) => o.ref), (s) => s.table);
      for (const { kind, ref } of order) {
        if (kind === 'doorway') {
          const wide = ref.w * CELL + 44;
          const high = (wide * art.doorway.height) / art.doorway.width;
          c.drawImage(art.doorway, ref.x * CELL - 22, 2 - high, wide, high);
        } else if (kind === 'pass') {
          if (show.selected === ref.id && !show.ghost) cells(ref, 'rgb(255 226 130 / .55)');
          const box = drawPiece(state, ref, riding(ref) ? 0.35 : 1);
          // Only there to be moved.
          if (show.decorating) boxes.push({ kind: 'piece', ref, box });
        }
        else if (kind === 'piece') {
          if (show.selected === ref.id && !show.ghost) cells(ref, 'rgb(255 226 130 / .55)');
          const cooks = state.staff.filter((h) => working(h) && h.task.at === ref.id);
          boxes.push({ kind, ref, box: drawPiece(state, ref, riding(ref) || ref.id === gone ? 0.35 : 1, cooks.length && !show.still ? (Math.floor(show.time * 14) % 2) * SHAKE[catalog.station(ref.item)] : 0) });
          if (cooks.length) {
            const { box } = boxes.at(-1);
            for (const part of workers(catalog, ref) > 1 ? cooks.map((h) => half(ref, box, h.task.place)) : [box]) busyStation(catalog.station(ref.item), part, show.still ? 0.4 : show.time);
            jobs.push([cooks, box]);
          }
        } else if (kind === 'setting') {
          const { x, y, side, eating } = settingSpot(state, ref);
          if (ref.coins) {
            c.drawImage(art.coin, x - 9, y - 17, 18, (18 * art.coin.height) / art.coin.width);
            c.drawImage(art.coin, x - 1, y - 13, 16, (16 * art.coin.height) / art.coin.width);
          } else {
            const all = ref.dishes ?? [ref.dish];
            const size = eating > 2 ? 15 : eating > 1 || all.length > 1 ? 18 : 22;
            all.forEach((id, i) => {
              const off = i - (all.length - 1) / 2;
              dish(id, size)(x + off * (side ? 6 : size), y - size / 2 + (side ? off * 11 : 0));
            });
          }
        } else if (kind === 'laid') drawLaid(state, ref);
        else if (kind === 'ready') {
          const out = isHatch(ref.at);
          const box = pieceBox(state, out ? hatches(room).find((o) => o.id === ref.at) : state.placed.find((p) => p.id === ref.at));
          const row = out ? 4 : 3;
          const [x, y] = [box.x + box.w / 2 + ((ref.nth % row) - (row - 1) / 2) * 26, box.y + box.h * (out ? 0.68 : 0.6) - Math.floor(ref.nth / row) * 20];
          // On a light saucer, so that it stands out from everything else on the station.
          for (const [color, grow] of [[WOOD.dark, 2], ['#fff6e4', 0]]) {
            c.fillStyle = color;
            c.beginPath();
            c.ellipse(x, y + 10, 12 + grow, 4 + grow, 0, 0, 7);
            c.fill();
          }
          dish(ref.recipe, 24)(x, y);
          // Easy to hit with a finger too.
          if (!show.decorating) boxes.push({ kind: 'dish', ref, box: { x: x - 11, y: y - 16, w: 22, h: 32 } });
        } else {
          if (kind === 'guest' && served.has(ref.id)) glow(state, ref);
          const box = drawPerson(state, ref, show.time);
          if (kind === 'helper') signs.push([ref, box]);
          if (kind === 'helper' && hasPlace(ref)) boxes.push({ kind, ref, box });
          if (kind === 'guest') {
            boxes.push({ kind, ref, box });
            heads.push([ref, box]);
          }
        }
      }
      drawLight(state);
      const feast = feastOf(catalog, state);
      if (feast && !show.decorating) drawAir(feast.air, show.still ? 1 : show.time);
      place();
      for (const seat of show.free?.seats ?? []) freeSign(state, seat, seat === show.free.aim);
      for (const s of show.signs ?? []) seatSign(state, s, show.ghost);
      // In the hand: over everything else and out of the evening light, so it can't get lost in a full room.
      if (show.ghost) {
        cells(show.ghost, show.bad ? 'rgb(232 70 50 / .75)' : 'rgb(132 214 84 / .75)');
        drawPiece(state, show.ghost);
        const box = pieceBox(state, show.ghost);
        c.strokeStyle = show.bad ? '#e84632' : '#fff6e4';
        c.lineWidth = 4;
        c.beginPath();
        c.roundRect(box.x - 7, box.y - 7, box.w + 14, box.h + 14, 10);
        c.stroke();
      }
      if (show.picked) {
        for (const p of show.picked) bubble(...topOf(state, { piece: p }), tick, 26);
        const aim = show.aim && topOf(state, { piece: show.aim });
        if (aim) arrow(aim[0], aim[1] - (show.picked.includes(show.aim) ? 34 : 0), show.time, true);
      } else if (show.areas) {
        for (const table of show.areas.alone) bubble(...topOf(state, { piece: table }), mark('#c64632'), 22);
        const me = signs.find(([h]) => h.id === show.areas.id);
        for (const p of show.areas.own) bubble(...topOf(state, { piece: p }), tick, 26);
        const { own } = show.areas;
        const aim = show.areas.aim && topOf(state, { piece: show.areas.aim });
        // Above the tick, when there is one.
        if (aim) arrow(aim[0], aim[1] - (own.includes(show.areas.aim) ? 34 : 0), show.time, true);
        else if (me) arrow(me[1].x + me[1].w / 2, me[1].y - 2, show.time, true);
      } else if (!show.decorating) {
        for (const o of state.quests.open) if (o.spot) glint(o, show.still ? 0.6 : show.time);
        for (const [h, box] of signs) sign(h, box);
        for (const [cooks, box] of jobs) progress(cooks, box);
        for (const [g, box] of heads) {
          // Hats stay in sight.
          const [x, y] = [box.x + box.w / 2, box.y - 2 - (box.image.headroom ? box.h * 0.1 : 0)];
          // Above the bubble, unless Moss points at them already.
          if (served.has(g.id) && show.point?.guest !== g.id) arrow(x, y - 32, show.time, show.still);
          if (isVisitor(catalog, g)) {
            unusualSign(g, x, y);
            continue;
          }
          if (g.state === 'seated') bubble(x, y, mark('#c64632'), 22, late(g));
          if (isAsking(g)) seatWish(seekOf(catalog, g), x, y);
          if (g.state === 'waiting') bubble(x, y, dishes(g.wants), 8 + 26 * g.wants.length, late(g), served.has(g.id) ? HONEY : undefined);
          if (hasStar(catalog, state, g)) bubble(x, y, star, 28, 0, HONEY);
          else {
            const wish = requestBy(state, g);
            const chat = g.state === 'enjoying' && !g.chatted;
            if (wish) bubble(x, y, (bx, by) => { thing(pictureOf(catalog, wish))(bx - (chat ? 13 : 0), by); if (chat) dots(bx + 13, by); }, chat ? 56 : 30);
            else if (chat) bubble(x, y, dots, 26);
          }
        }
        // Where to put down what is on Pip's tray.
        const mine = state.pip.tray.length ? fairOf(state)?.plates.filter((p) => served.has(p.id)).map((p) => p.table) ?? [] : [];
        for (const id of new Set(mine)) {
          const over = topOf(state, { piece: id });
          if (over) arrow(...over, show.time, show.still);
        }
        const pantry = show.low && state.placed.find((p) => p.item === 'pantry');
        const at = show.point && topOf(state, show.point);
        if (pantry && show.point?.piece !== pantry.id) bubble(...topOf(state, { piece: pantry.id }), mark('#d8862a'), 22);
        if (at) arrow(at[0], at[1] - (show.point.guest ? 34 : 0), show.time, show.still);
        else if (show.near) {
          c.strokeStyle = '#ffe9a8';
          c.lineWidth = 2;
          const [x, y] = show.near;
          c.strokeRect((x + 0.5) * CELL - 11, (y + 0.5) * CELL - 7, 22, 16);
        }
      }
      for (const pop of [...pops]) {
        if ((pop.life -= show.dt) <= 0) pops.splice(pops.indexOf(pop), 1);
        c.globalAlpha = Math.max(0, Math.min(1, pop.life * 2));
        if (pop.text) {
          c.font = '700 18px Sora, sans-serif';
          c.textAlign = 'center';
          c.lineWidth = 5;
          c.lineJoin = 'round';
          c.strokeStyle = WOOD.dark;
          c.fillStyle = pop.text === '-' ? '#ff9d83' : '#ffdf86';
          const y = pop.y - (1.5 - pop.life) * 22;
          c.strokeText(pop.text, pop.x, y);
          c.fillText(pop.text, pop.x, y);
          if (pop.icon) c.drawImage(art[pop.icon], pop.x + 8, y - 17, 22, 21);
        } else {
          c.strokeStyle = '#fdf6e6';
          c.lineWidth = 2;
          c.beginPath();
          c.ellipse(pop.x, pop.y, 18 - pop.life * 20, 9 - pop.life * 10, 0, 0, 7);
          c.stroke();
        }
      }
      c.globalAlpha = 1;
    },
    toWorld,
    face: (g) => wardrobe.picture(g, 0),
    toCell(clientX, clientY) {
      const [x, y] = toWorld(clientX, clientY);
      return [Math.max(room.left, Math.min(room.w - 1, Math.floor(x / CELL))), Math.max(room.top, Math.min(room.d - 1, Math.floor(y / CELL)))];
    },
    // The topmost guest or piece under the pointer. Helpers only when asked for.
    thingAt(clientX, clientY, kinds = ['piece', 'guest', 'dish', 'find'], fits = () => true) {
      const [x, y] = toWorld(clientX, clientY);
      const over = boxes.filter(({ kind, ref, box }) => kinds.includes(kind) && fits(ref) && x >= box.x - 2 && x <= box.x + box.w + 2 && y >= box.y - (kind === 'guest' ? 34 : 2) && y <= box.y + box.h + 2);
      // A server often stands right by a guest. The guest matters more.
      const guest = over.findLast((o) => o.kind === 'guest');
      // Whoever works at a station stands in front of it, so a tap there means the station.
      const maker = over.at(-1)?.kind === 'helper' && MAKERS.includes(over.at(-1).ref.job);
      const station = maker && over.findLast((o) => o.kind === 'dish' || (o.kind === 'piece' && catalog.item(o.ref.item).station));
      return guest || station || over.at(-1) || null;
    },
    pop(state, target, text, icon = null) {
      const at = topOf(state, target);
      if (at) pops.push({ x: at[0], y: at[1] - 4, text, icon, life: icon ? 2 : 1.5 });
    },
    ring([x, y]) {
      pops.push({ x: (x + 0.5) * CELL, y: (y + 0.5) * CELL + 4, life: 0.5 });
    },
    pan(dx, dy) {
      cam.free = true;
      cam.x -= dx / cam.scale;
      cam.y -= dy / cam.scale;
    },
    // One step closer (1) or further away (-1), towards a point on the screen or its middle.
    zoom(step, at) {
      cam[cam.fit ? 'fitLevel' : 'level'] = zoomNow().level + step;
      // While the view follows Pip, Pip stays in the middle.
      gliding = at && cam.free ? at : [size.w / 2, size.h / 2];
    },
    canZoom(step) {
      const { level, low, high } = zoomNow();
      return step > 0 ? level < high : level > low;
    },
    // Where on the screen something in the room is, from the left.
    toScreen: (x) => (x - cam.x) * cam.scale,
    middle: () => [(cam.x + size.w / cam.scale / 2) / CELL, (cam.y + (size.h - cam.inset) / cam.scale / 2) / CELL],
  };
}
