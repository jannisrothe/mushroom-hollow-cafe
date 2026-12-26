// Buying things and arranging them. Every action answers { ok } and, if not, why.
import { paint } from './covers.js';
import { STEPS, area, cutOff, floors, front, hatches, inside, key, passes, problem, seatPiece, seats, solid, wallRows, within, zoneOf } from './grid.js';
import { findPath, nearestFree } from './path.js';
import { TILE, free, sound, usual } from './plan.js';
import { GREEN } from './pictures.js';
import { crew, jobs } from './staff.js';
import { enter } from './state.js';

const KEPT = ['coins', 'placed', 'storeroom', 'upgrades', 'recipes', 'stock', 'owned', 'outfit', 'uniform', 'floor', 'wallpaper', 'covers', 'hatches', 'tables', 'today', 'did', 'deliveries'];
// How much of a new ingredient comes with the recipe that needs it.
const SUPPLY = 8;
const yes = (extra) => ({ ok: true, ...extra });
const no = (why) => ({ ok: false, why });

// What has to be bought before this: a building, or the smaller upgrade.
export function lacks(catalog, state, item) {
  if (item.needs && catalog.item(item.needs).building > state.size) return item.needs;
  return item.after && !state.upgrades.includes(item.after) ? item.after : null;
}
// Some things can be built again and again, and cost a little more each time.
export const costOf = (state, item) => item.price + (item.again ? item.more * state[item.again] : 0);
// How often it can be built. Only the hollow has the root room, and so one more place for a kitchen.
export const mostOf = (state, item) => item.max - Number(item.again === 'kitchens' && state.place !== 'hollow');
// Things there is only one of, and those that can't be built any more often.
export const owned = (state, item) => [state.upgrades, state.recipes, state.owned].some((l) => l.includes(item.id)) || (item.building ?? Infinity) <= state.size
  || Boolean(item.again && state[item.again] >= mostOf(state, item))
  || Boolean(item.wardrobe && (state.storeroom[item.id] || state.placed.some((p) => p.item === item.id)));
// How many of a thing there are, on the floor or in the storeroom. A big oven is an oven too.
export function owning(catalog, state, id) {
  const is = (item) => item === id || catalog.station(item) === id;
  return state.placed.filter((p) => is(p.item)).length + Object.entries(state.storeroom).reduce((sum, [item, n]) => sum + (is(item) ? n : 0), 0);
}
export const level = (catalog, renown) => catalog.levels.filter((needed) => renown >= needed).length;

// A new recipe comes with the first of what it needs.
export function learn(catalog, state, id) {
  const known = state.recipes.flatMap((r) => catalog.recipe(r).uses);
  for (const s of catalog.recipe(id).uses) if (!known.includes(s)) state.stock[s] += SUPPLY;
  state.recipes.push(id);
}

export function createLayout(catalog, state) {
  enter(catalog, state);
  let past = [];
  const find = (id) => state.placed.find((p) => p.id === id);
  const remember = () => past.push(structuredClone(Object.fromEntries(KEPT.map((k) => [k, state[k]]))));
  const inUse = (id) => state.ready.some((r) => r.at === id) || state.guests.some((g) => g.state !== 'leaving' && (seatPiece(g.seat) === id || g.table === id || g.took === id));
  // The only one of its kind, and somebody still waits for something from it.
  const needed = (id) => {
    const item = catalog.station(find(id).item);
    const made = [...state.pip.tray, ...state.ready, ...state.staff.flatMap((h) => h.tray)];
    return item && state.placed.filter((p) => catalog.station(p.item) === item).length === 1
      && state.guests.some((g) => g.wants.some((r) => catalog.recipe(r).station === item && !made.some((d) => d.guest === g.id && d.recipe === r)));
  };
  const store = (item, n = 1) => {
    state.storeroom[item] = (state.storeroom[item] ?? 0) + n;
    if (!state.storeroom[item]) delete state.storeroom[item];
  };
  const owns = (id) => owning(catalog, state, id) > 0;
  // Without a coffee machine there is no café.
  const kept = (item) => !item.price || (item.station === 'coffee_machine' && owning(catalog, state, item.station) === 1);
  const refund = (item) => {
    state.coins += Math.floor(item.price / 2);
  };


  // where: a room, see covers.js.
  const wear = (id, where = 'main') => paint(catalog, state, catalog.item(id), where);

  // Takes a piece off the floor, with whatever stands on it.
  function lift(id) {
    const gone = state.placed.filter((p) => p.id === id || p.on === id);
    state.placed = state.placed.filter((p) => !gone.includes(p));
    for (const { coins } of state.tables[id] ?? []) {
      state.coins += coins;
      state.today.earned += coins;
    }
    delete state.tables[id];
    return gone;
  }

  // The builders carry every station into the new kitchen, in rows along its back wall, one of each kind first,
  // and put whatever stood in the way of the hatch or the doors into the storeroom.
  function moveIn(was) {
    const { kitchen } = catalog.room;
    const moving = state.placed.filter((p) => catalog.item(p.item).station || catalog.item(p.item).store);
    const again = (p) => moving.slice(0, moving.indexOf(p)).some((q) => catalog.station(q.item) === catalog.station(p.item));
    const inOrder = moving.map((p) => [Number(again(p)), p]).sort((a, b) => a[0] - b[0] || a[1].x - b[1].x).map(([, p]) => p);
    state.placed = state.placed.filter((p) => !moving.includes(p));
    // The doors and the hatch first, further into the room as long as there is no way through.
    const { door } = catalog.room;
    const way = (o) => findPath(catalog.room, solid(catalog, state.placed), [door.x, door.y + 1], [o.x + 1, kitchen.wall - 1]).length;
    const blocks = (p, rows) => p.y >= 0 && p.y < rows && catalog.item(p.item).layer === 'furniture' && kitchen.doors.some((o) => p.x < o.x + o.w && o.x < p.x + area(catalog, p).w);
    for (const rows of [2, 4, 7, 12, catalog.room.d]) {
      if (rows > 2 && kitchen.doors.some(way) && front(catalog, state.placed, hatches(catalog.room)[0])) break;
      for (const p of state.placed.filter((q) => blocks(q, rows) || ['hatch', 'doorway'].includes(problem(catalog, state.placed, q)))) for (const gone of lift(p.id)) store(gone.item);
    }
    clearWays(was);
    let [x, y] = [2, kitchen.top];
    for (const piece of inOrder) {
      const [w] = catalog.item(piece.item).size;
      if (x + w > kitchen.w - 1) [x, y] = [2, y + 5];
      const there = { ...piece, x, y, dir: 0 };
      if (problem(catalog, state.placed, there)) store(piece.item);
      else state.placed.push(there);
      x += w + 2;
    }
  }

  // After building: what hangs or stands where a door, stairs or a hatch is now goes into the storeroom. So does
  // whatever closes the way to a room, a hatch, a station or a seat, as little of it as possible.
  // was: what nobody could get to before. That stays as it is.
  function clearWays(was) {
    const away = (p) => {
      for (const gone of lift(p.id)) store(gone.item);
    };
    for (const p of [...state.placed]) if (state.placed.includes(p) && problem(catalog, state.placed, p, false)) away(p);
    const { room } = catalog;
    const { door } = room;
    const furniture = () => state.placed.filter((p) => catalog.item(p.item).layer === 'furniture');
    const holds = (p, x, y) => {
      const o = area(catalog, p);
      return x >= o.x && y >= o.y && x < o.x + o.w && y < o.y + o.d;
    };
    function reach(to) {
      let [px, py] = [door.x, door.y + 1];
      const inWay = new Set();
      for (const [x, y] of findPath(room, new Set(), [px, py], to, solid(catalog, state.placed))) {
        for (const p of furniture()) if (holds(p, x, y) || holds(p, px, y) || holds(p, x, py)) inWay.add(p);
        [px, py] = [x, y];
      }
      inWay.forEach(away);
    }
    const ends = room.links.flatMap(({ dir, x, y, d }) => (dir === 'down' ? [[x + 2, y - 1], [x + 2, y + d]] : [[x - 1, y + 2], [x + 1, y + 2]]));
    for (const to of ends) if (!within(catalog, state.placed).has(key(...to))) reach(to);
    for (const o of [...hatches(room), ...passes(room)]) if (!front(catalog, state.placed, o)) reach([o.x + 2, o.y + 1]);
    // Stations and seats: to the free cell beside them that is easiest to get to.
    for (const id of cutOff(catalog, state.placed)) {
      const piece = find(seatPiece(id));
      if (!piece || was.has(id) || !cutOff(catalog, state.placed).includes(id)) continue;
      const { x, y, w, d } = area(catalog, piece);
      const beside = [];
      for (let i = 0; i < w; i++) beside.push([x + i, y + d], [x + i, y - 1]);
      for (let i = 0; i < d; i++) beside.push([x - 1, y + i], [x + w, y + i]);
      const station = catalog.item(piece.item).station || catalog.item(piece.item).store;
      const [fx, fy] = STEPS[piece.dir];
      const good = beside.filter(([cx, cy]) => inside(room, cx, cy) && (!station || (fx ? cx === (fx > 0 ? x + w : x - 1) : cy === (fy > 0 ? y + d : y - 1))));
      const [to] = good.filter(([cx, cy]) => !solid(catalog, state.placed).has(key(cx, cy)));
      if (to ?? good[0]) reach(to ?? good[0]);
      // No use to anybody where it is.
      if (cutOff(catalog, state.placed).includes(id)) away(piece);
    }
  }

  // The new plan, and everything and everybody in a room moves along with it.
  function follow(plan) {
    const before = catalog.room;
    state.spots = plan;
    const by = (at) => {
      const { kind, nth } = zoneOf(before, at);
      const list = { room: 'rooms', side: 'kitchens' }[kind];
      if (!list) return at;
      const [from, to] = [before.plan[list][nth], plan[list][nth]];
      return { ...at, x: at.x + (to[0] - from[0]) * TILE.w, y: at.y + (to[1] - from[1]) * TILE.d };
    };
    state.placed = state.placed.map(by);
    for (const person of [state.pip, ...state.staff, ...(state.courier ? [state.courier] : [])]) {
      const { x, y } = by(person);
      // Where they were going moves too. finish() finds the new way there.
      Object.assign(person, { x, y, path: person.path.map(([px, py]) => by({ x: px, y: py })).map((c) => [c.x, c.y]) });
      if (person.rest) person.rest = by(person.rest);
    }
    enter(catalog, state);
  }

  // Why something can't be bought, or null when it can.
  function refused(id) {
    const item = catalog.item(id);
    if (owned(state, item)) return 'owned';
    if (item.level > level(catalog, state.renown)) return 'locked';
    const need = lacks(catalog, state, item);
    if (need) return need === item.after ? 'needs_before' : 'needs_building';
    if (item.recipe && !owns(catalog.recipe(id).station)) return 'needs_station';
    if (item.for && !owns(item.for)) return item.outfit ? 'needs_wardrobe' : 'needs_station';
    const price = costOf(state, item);
    if (state.coins < price) return 'coins_short';
    if (item.kitchen && state.place !== 'hollow') return 'at_hollow';
    if (item.again === 'kitchens' && !catalog.room.kitchen) return 'needs_kitchen';
    if (item.again === 'kitchens' && state.kitchens >= catalog.room.lowers.length) return 'needs_lower';
    if ((item.kitchen || ['rooms', 'kitchens'].includes(item.again)) && !state.closed) return 'close_first';
    return null;
  }

  // A hatch only moves along its own wall, off doors, stairs and whatever stands or hangs there.
  const holes = () => [...hatches(catalog.room), ...passes(catalog.room)];
  const along = ({ id, x }) => {
    const [kind, n] = id.split('_');
    return { ...state.hatches, [id]: x - (n ? catalog.room[kind === 'pass' ? 'sides' : 'lowers'][n - 1].x : 0) };
  };
  function checkHatch({ id, item, x, y }) {
    const now = holes().find((o) => o.id === id);
    const [w] = catalog.item(item).size;
    const off = along({ id, x })[id];
    if (y !== now.y || off < 0 || off + w > TILE.room) return 'wall';
    const then = { ...catalog, room: catalog.roomFor({ ...state, hatches: along({ id, x }) }) };
    const there = [...hatches(then.room), ...passes(then.room)].find((o) => o.id === id);
    if (there.x !== x) return 'doorway';
    // A list of its own, so that what is known about the café as it is stays known.
    const placed = [...state.placed];
    if (placed.some((p) => problem(then, placed, p, false) && !problem(catalog, state.placed, p, false))) return 'overlap';
    return front(then, placed, there) ? null : 'unreachable';
  }

  function check(piece) {
    if (catalog.item(piece.item).hatch) return checkHatch(piece);
    return (piece.id && inUse(piece.id) ? 'in_use' : null) ?? problem(catalog, state.placed, piece);
  }

  function move(id, x, y, dir, on = null) {
    const hole = holes().find((o) => o.id === id);
    if (hole) {
      const why = checkHatch({ ...hole, x, y });
      if (why) return no(why);
      remember();
      state.hatches = along({ id, x });
      enter(catalog, state);
      return yes({ piece: { ...hole, x } });
    }
    const piece = find(id);
    const moved = { ...piece, x, y, dir, on };
    const why = check(moved);
    if (why) return no(why);
    remember();
    const [dx, dy] = [x - piece.x, y - piece.y];
    state.placed = state.placed.map((p) => (p.id === id ? moved : p.on === id ? { ...p, x: p.x + dx, y: p.y + dy } : p));
    const box = area(catalog, moved);
    for (const p of state.placed.filter((q) => q.on === id)) {
      if (p.x + 2 <= box.x + box.w && p.y + 2 <= box.y + box.d) continue;
      lift(p.id);
      store(p.item);
    }
    return yes({ piece: moved });
  }

  // Free places for a new thing, closest to `near` first.
  function* spots(id, near) {
    const item = catalog.item(id);
    const [w, d] = item.size;
    const { room } = catalog;
    // With a kitchen, that is where a station goes first. With several, the one that has the fewest of them.
    const rooms = room.kitchen && (item.station || item.store) ? floors(room).filter((z) => ['back', 'side'].includes(z.kind)) : [];
    const own = (z) => state.placed.filter((p) => catalog.station(p.item) === catalog.station(id) && catalog.item(p.item).store === item.store && zoneOf(room, p) === z).length;
    rooms.sort((a, b) => own(a) - own(b));
    // Around the hatch of the kitchen, where dishes have the shortest way.
    const middle = (z) => (z.kind === 'back' ? [z.x + z.w / 2, z.y + 1] : [room.sides[z.nth].hatch.x + 3, z.y + 3]);
    if (rooms.length) near = middle(rooms[0]);
    const tables = state.placed.filter((p) => catalog.item(p.item).table).map((p) => ({ id: p.id, ...area(catalog, p) }));
    const cells = [];
    const rows = item.layer === 'wall' ? wallRows(room) : Array.from({ length: room.d - room.top - d + 1 }, (_, i) => i + room.top);
    for (const y of rows) for (let x = room.left; x <= room.w - w; x++) if (inside(room, x, y)) cells.push([x, y]);
    cells.sort((a, b) => Math.hypot(a[0] + w / 2 - near[0], a[1] + d / 2 - near[1]) - Math.hypot(b[0] + w / 2 - near[0], b[1] + d / 2 - near[1]));
    const table = ([x, y]) => tables.find((t) => x >= t.x && y >= t.y && x + w <= t.x + t.w && y + d <= t.y + t.d)?.id ?? null;
    const beside = ([x, y]) => tables.some((t) => x + w >= t.x && x <= t.x + t.w && y + d >= t.y && y <= t.y + t.d);
    const fits = (piece) => !problem(catalog, state.placed, piece);
    if (item.seat) {
      const now = seats(catalog, state.placed).length;
      for (const cell of cells.filter(beside)) for (const dir of item.turns ? [3, 1, 0, 2] : [0]) {
        const piece = { id: 0, item: id, x: cell[0], y: cell[1], dir, on: null };
        if (fits(piece) && seats(catalog, [...state.placed, piece]).length > now) yield piece;
      }
    }
    // With some air around it, and nothing on the wall behind a tall station. If that fails, anywhere.
    const standing = state.placed.filter((p) => catalog.item(p.item).layer === 'furniture').map((p) => area(catalog, p));
    const air = item.layer === 'wall' ? 0 : 2;
    const roomy = ([x, y]) => !standing.some((o) => x - air < o.x + o.w && o.x < x + w + air && y - air < o.y + o.d && o.y < y + d + air);
    const spread = ['furniture', 'wall'].includes(item.layer) ? [cells.filter(roomy), cells] : [cells];
    const kitchens = rooms.map((z) => cells.filter(([x, y]) => zoneOf(room, { x, y }) === z && roomy([x, y])));
    for (const cell of [...kitchens, ...spread].flat()) {
      const piece = { id: 0, item: id, x: cell[0], y: cell[1], dir: 0, on: item.layer === 'top' ? table(cell) : null };
      if (fits(piece)) yield piece;
    }
  }

  return {
    check,
    wear,
    // What Pip has on. Nothing means the green apron.
    dress(id) {
      if (id === null || (state.owned.includes(id) && catalog.item(id).outfit)) state.outfit = id;
    },
    // What the whole team has on. Nothing means their own cream apron.
    dressTeam(id) {
      if ([null, GREEN].includes(id) || (state.owned.includes(id) && catalog.item(id).outfit)) state.uniform = id;
    },
    move,
    spot: (id, near) => spots(id, near).next().value ?? null,
    // How a new chair has to stand so that somebody can sit on it at a table. Everything else stays as it is.
    facing(piece) {
      const { seat, turns } = catalog.item(piece.item);
      if (!seat || !turns || check(piece)) return piece.dir;
      const now = seats(catalog, state.placed).length;
      return [piece.dir, 3, 1, 0, 2].find((dir) => !check({ ...piece, dir }) && seats(catalog, [...state.placed, { ...piece, dir }]).length > now) ?? piece.dir;
    },
    // Turns a piece a quarter, nudging it a little when it needs the room.
    turn(id) {
      const piece = find(id);
      if (!catalog.item(piece.item).turns) return no('no_turn');
      const dir = (piece.dir + 1) % 4;
      const nudges = [0, 1, -1, 2, -2].flatMap((dy) => [0, 1, -1, 2, -2].map((dx) => [dx, dy])).sort((a, b) => Math.hypot(...a) - Math.hypot(...b));
      const free = nudges.find(([dx, dy]) => !check({ ...piece, x: piece.x + dx, y: piece.y + dy, dir }));
      return move(id, piece.x + (free?.[0] ?? 0), piece.y + (free?.[1] ?? 0), dir);
    },
    begin() {
      past = [];
    },
    // at: where on the plan, for a room or a kitchen. For a floor or wallpaper, the room it goes to first.
    buy(id, at = null) {
      const why = refused(id);
      if (why) return no(why);
      const item = catalog.item(id);
      const price = costOf(state, item);
      const { plan } = catalog.room;
      const spot = at ?? (['rooms', 'kitchens'].includes(item.again) ? usual(item.again, plan) : null);
      if (at && item.again && !free(plan).some((s) => s.join() === at.join())) return no('no_way_there');
      const was = new Set(cutOff(catalog, state.placed));
      remember();
      state.coins -= price;
      state.today.spent += price;
      state.did.buy = true;
      if (item.layer) store(id);
      else if (item.recipe) {
        learn(catalog, state, id);
        delete state.asked[id];
      } else if (item.building) {
        state.size = item.building;
        enter(catalog, state);
      } else if (item.outfit) {
        state.owned.push(id);
        state.outfit = id;
      } else if (item.floor || item.wallpaper) {
        state.owned.push(id);
        wear(id, at ?? 'main');
      } else if (item.again) {
        state[item.again]++;
        if (spot) {
          state.spots = { ...plan, [item.again]: [...plan[item.again], spot] };
          enter(catalog, state);
          clearWays(was);
          this.finish();
        }
      } else state.upgrades.push(id);
      if (item.kitchen) {
        enter(catalog, state);
        moveIn(was);
        this.finish();
      }
      return yes();
    },
    refused,
    // Rooms and kitchens change places. plan: { rooms, kitchens }, as many as there are.
    arrange(plan) {
      const now = catalog.room.plan;
      if (!state.closed) return no('close_first');
      if (plan.rooms.length !== now.rooms.length || plan.kitchens.length !== now.kitchens.length || !sound(plan)) return no('no_way_there');
      const was = new Set(cutOff(catalog, state.placed));
      const before = state.placed.length;
      follow(structuredClone(plan));
      clearWays(was);
      this.finish();
      return yes({ stored: before - state.placed.length });
    },
    place(id, x, y, dir = 0, on = null) {
      if (!state.storeroom[id]) return no('none_left');
      const item = catalog.item(id);
      const piece = { id: state.nextId, item: id, x, y, dir, on };
      const why = check(piece);
      if (why) return no(why);
      remember();
      state.nextId++;
      store(id, -1);
      state.placed.push(piece);
      state.did.place = true;
      if (item.gives && !state.recipes.includes(item.gives.recipe)) {
        learn(catalog, state, item.gives.recipe);
      }
      return yes({ piece });
    },
    putAway(id) {
      if (inUse(id)) return no('in_use');
      if (needed(id)) return no('station_needed');
      remember();
      for (const p of lift(id)) store(p.item);
      return yes();
    },
    sell(id) {
      const item = catalog.item(find(id).item);
      if (kept(item)) return no('keep');
      if (inUse(id)) return no('in_use');
      if (needed(id)) return no('station_needed');
      remember();
      for (const p of lift(id)) if (p.id !== id) store(p.item);
      refund(item);
      return yes();
    },
    sellStored(id) {
      const item = catalog.item(id);
      if (!state.storeroom[id]) return no('none_left');
      if (kept(item)) return no('keep');
      remember();
      store(id, -1);
      refund(item);
      return yes();
    },
    undo() {
      if (!past.length) return no('nothing_to_undo');
      Object.assign(state, past.pop());
      enter(catalog, state);
      return yes();
    },
    // Back to work: nobody may be left standing inside the furniture.
    finish() {
      past = [];
      const offered = jobs(catalog, state);
      for (const h of crew(state)) if (!offered.includes(h.job)) h.job = 'serve';
      const filled = solid(catalog, state.placed);
      for (const person of [state.pip, ...state.guests.filter((g) => g.path.length), ...state.staff, ...(state.courier ? [state.courier] : [])]) {
        // Helpers look round and start again.
        if (person.away === 'going') person.away = null;
        else if (person.away) continue;
        if (person.job) Object.assign(person, { path: [], task: null });
        const goal = person.path.at(-1);
        [person.x, person.y] = nearestFree(catalog.room, filled, [person.x, person.y]);
        person.path = goal ? findPath(catalog.room, filled, [person.x, person.y], nearestFree(catalog.room, filled, goal)) : [];
      }
      return yes();
    },
  };
}
