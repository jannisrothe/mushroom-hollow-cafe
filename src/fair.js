// The Harvest Fair: a buffet that is made before the guests come. Rules only.
// state.fair: { tables: [ids], menu: { recipe: plates }, invites, run }. run is the fair of today, or null.
import { area, hatches, seats } from './grid.js';
import { available } from './menu.js';

const FIRST = 20;
const MORE = 10;
// Plates on one cell of a table: 6 on a small one, 12 on a long one. The rest of the plan follows as places get free.
const PER_CELL = 1.5;
export const KINDS = 6;
// Plates for every guest: two for everybody, and a third for some who find something new.
const HELPINGS = 2.5;
// With only two dishes nobody comes back a third time.
const PLAIN = 2.2;
const THIRD = 0.35;
// Seconds to prepare, with somebody in the kitchen and without.
const PREPARE = [180, 300];
const GROUPS = 4;
const PAUSE = 50;
const NEXT = 1.5;
// So long they wait at an empty buffet, and for somebody to bring a drink.
const HOPE = 20;
const THIRST = [60, 120];
const EAT = [13, 8];
// What the day brings, measured by the last normal one: for no star, one, two and three.
const WORTH = [0.6, 1, 1.25, 1.5];
const LEAST = 15;
const WASTE = 1 / 6;

export const newFair = () => ({ tables: [], menu: {}, invites: FIRST, run: null });
const total = (menu) => Object.values(menu).reduce((sum, n) => sum + n, 0);
const isTable = (catalog, p) => Boolean(catalog.item(p.item).table);
export const roomOn = (catalog, tables) => tables.reduce((sum, p) => sum + catalog.item(p.item).size[0] * catalog.item(p.item).size[1] * PER_CELL, 0);

// The fair that goes on in this café, or null.
export const fairOf = (state) => (state.place === 'hollow' && state.fair.run) || null;
export const buffet = (catalog, state) => state.placed.filter((p) => isTable(catalog, p) && state.fair.tables.includes(p.id));
export const isBuffet = (state, id) => Boolean(fairOf(state)) && state.fair.tables.includes(id);
// What there is, dish by dish: { recipe: plates }.
export function plates(run, table = null) {
  const list = {};
  for (const p of run.plates) if (p.state === 'there' && (table === null || p.table === table)) list[p.recipe] = (list[p.recipe] ?? 0) + 1;
  return list;
}

// ---------- the plan ----------
// Everything to eat that can be made here.
export const dishes = (catalog, state) => available(catalog, state, true).filter((r) => r.food);
const others = (catalog, state) => seats(catalog, state.placed).filter((s) => !state.fair.tables.includes(s.table)).length;
export const invited = (catalog, state) => Math.max(FIRST, Math.min(state.fair.invites, Math.floor(others(catalog, state) / 2)));
export const planned = (state) => total(state.fair.menu);
export function enough(catalog, state) {
  const kinds = Object.keys(state.fair.menu).length || dishes(catalog, state).length;
  return Math.ceil(invited(catalog, state) * (kinds > 2 ? HELPINGS : PLAIN));
}
export function setPlates(state, recipe, n) {
  const { [recipe]: _, ...menu } = state.fair.menu;
  state.fair.menu = n > 0 ? { ...menu, [recipe]: n } : menu;
}
export function toggleTable(state, id) {
  const { tables } = state.fair;
  state.fair.tables = tables.includes(id) ? tables.filter((t) => t !== id) : [...tables, id];
}
// What the pantry still lacks for the plan.
export function lacking(catalog, state, menu = state.fair.menu) {
  const needs = {};
  for (const [id, n] of Object.entries(menu)) for (const s of catalog.recipe(id).uses) needs[s] = (needs[s] ?? 0) + n;
  return Object.entries(needs).filter(([s, n]) => n > state.stock[s]).map(([stock, n]) => ({ stock, n: n - state.stock[stock] }));
}
// Tables close to the hatch, the big ones first, and only as many as leave a seat for everybody.
function suggestTables(catalog, state) {
  const [hatch] = hatches(catalog.room);
  const [x, y] = hatch ? [hatch.x, hatch.y] : [0, 0];
  const used = new Map();
  const all = seats(catalog, state.placed);
  for (const s of all) used.set(s.table, (used.get(s.table) ?? 0) + 1);
  const far = (p) => Math.hypot(p.x - x, p.y - y) - roomOn(catalog, [p]) / 2 + (used.get(p.id) ?? 0) * 2;
  let left = all.length - FIRST;
  const chosen = [];
  for (const p of state.placed.filter((t) => isTable(catalog, t)).sort((a, b) => far(a) - far(b))) {
    const lost = used.get(p.id) ?? 0;
    if (chosen.length && (roomOn(catalog, chosen) >= FIRST * HELPINGS || lost > left)) continue;
    chosen.push(p);
    left -= lost;
  }
  return chosen.map((p) => p.id);
}
// Four dishes, not all from one station, and those first that the pantry has something for.
function suggestDishes(catalog, state) {
  const short = (r) => r.uses.filter((s) => state.stock[s] < 10).length;
  const left = dishes(catalog, state).sort((a, b) => short(a) - short(b) || b.price - a.price);
  const chosen = [];
  while (chosen.length < 4 && left.length) {
    const last = chosen.at(-1)?.station;
    const i = Math.max(0, left.findIndex((r) => r.station !== last && short(r) <= short(left[0])));
    chosen.push(...left.splice(i, 1));
  }
  state.fair.menu = Object.fromEntries(chosen.map((r) => [r.id, 1]));
  const all = enough(catalog, state);
  return Object.fromEntries(chosen.map((r, i) => [r.id, Math.floor(all / chosen.length) + Number(i < all % chosen.length)]));
}
export function suggest(catalog, state) {
  if (!buffet(catalog, state).length) state.fair.tables = suggestTables(catalog, state);
  state.fair.menu = suggestDishes(catalog, state);
}

// ---------- the day ----------
export function starsOf({ guests, come, empty, fed, kinds, made, plates: left }) {
  const all = come === guests && fed > 0;
  return { enough: all && !empty, variety: all && kinds / fed >= 2, waste: all && left.filter((p) => p.state === 'there').length <= made * WASTE };
}

// game: { say, feel(g, points), free(), admit(seat), walk(g, cell), settle(g), goHome(g), unmade(), beside(table, n), makers() }
export function createFair(catalog, state, game, random) {
  const run = () => fairOf(state);
  const there = () => run().plates.filter((p) => p.state === 'there');
  const at = (id) => state.placed.find((p) => p.id === id);
  const drinks = () => available(catalog, state).some((r) => !r.food);

  function begin() {
    const { fair } = state;
    const known = dishes(catalog, state).map((r) => r.id);
    fair.menu = Object.fromEntries(Object.entries(fair.menu).filter(([id]) => known.includes(id)));
    fair.tables = buffet(catalog, state).map((p) => p.id);
    if (!planned(state)) suggest(catalog, state);
    else if (!fair.tables.length) fair.tables = suggestTables(catalog, state);
    const guests = invited(catalog, state);
    const usual = Math.max(state.last?.earned ?? 0, guests * LEAST);
    fair.run = {
      phase: 'prepare', left: PREPARE[Number(!game.makers())], guests, come: 0, next: 0, todo: { ...fair.menu }, plates: [], id: 1,
      made: 0, empty: 0, fed: 0, kinds: 0, usual, ticket: Math.round((usual * WORTH[0]) / guests),
    };
    game.say('fair_begin', { n: planned(state) });
  }

  // Every empty place on the buffet is an order like any other, and the table is the one that waits for it.
  function order() {
    const mine = run();
    let tables = buffet(catalog, state);
    if (!tables.length) {
      // The last one was put away.
      state.fair.tables = suggestTables(catalog, state);
      tables = buffet(catalog, state);
    }
    if (!tables.length) return;
    // A table that was put away or sold: its plates move over.
    for (const p of mine.plates) if (!tables.some((t) => t.id === p.table)) stand(p, tables[0]);
    const offered = new Set(dishes(catalog, state).map((r) => r.id));
    for (const id of Object.keys(mine.todo)) if (!offered.has(id) || !mine.todo[id]) delete mine.todo[id];
    // A dish that can't be made any more. What was begun is still brought.
    for (const o of game.unmade()) {
      const p = !offered.has(o.recipe) && mine.plates.find((x) => x.id === o.guest);
      if (!p) continue;
      mine.plates = mine.plates.filter((x) => x !== p);
      for (const s of catalog.recipe(p.recipe).uses) state.stock[s]++;
    }
    const on = (t) => mine.plates.filter((p) => p.table === t.id);
    let left = roomOn(catalog, tables) - mine.plates.length;
    for (let round = true; round && left > 0;) {
      round = false;
      for (const id of Object.keys(mine.todo)) {
        const { uses } = catalog.recipe(id);
        if (left <= 0 || !mine.todo[id] || uses.some((s) => state.stock[s] < 1)) continue;
        for (const s of uses) {
          state.stock[s]--;
          state.used[s] = (state.used[s] ?? 0) + 1;
        }
        const space = tables.filter((t) => on(t).length < roomOn(catalog, [t]));
        const table = space.find((t) => on(t).some((p) => p.recipe === id)) ?? space.sort((a, b) => on(a).length / roomOn(catalog, [a]) - on(b).length / roomOn(catalog, [b]))[0];
        mine.plates.push(stand({ id: `plate_${mine.id++}`, plate: true, recipe: id, wants: [id], quality: null, state: 'waiting', waited: 0 }, table));
        mine.todo[id]--;
        left--;
        round = true;
      }
    }
  }
  const stand = (p, table) => Object.assign(p, { table: table.id, x: table.x, y: table.y });

  // ---------- the guests ----------
  const fresh = (g) => there().filter((p) => !g.ate.includes(p.recipe));
  // The table with something new, and of those the one with most on it.
  function aim(g) {
    const list = fresh(g).length ? fresh(g) : there();
    const count = (id) => list.filter((p) => p.table === id).length;
    const [table] = [...new Set(list.map((p) => p.table))].sort((a, b) => count(b) - count(a));
    return table === undefined ? null : at(table) ?? null;
  }
  function toBuffet(g) {
    const table = aim(g) ?? buffet(catalog, state)[0];
    Object.assign(g, { state: 'arriving', to: table?.id ?? null, waited: 0, cleared: g.had.length });
    if (table) game.walk(g, game.beside(table, g.id));
  }
  // Whether there was something, here or further on.
  function take(g) {
    const here = there().filter((p) => p.table === g.to);
    const some = here.filter((p) => !g.ate.includes(p.recipe));
    // Something new on another table is worth a few more steps.
    if (!some.length && there().length && (fresh(g).length || !here.length) && (g.steps = (g.steps ?? 0) + 1) < 4) {
      toBuffet(g);
      return true;
    }
    const list = some.length ? some : here;
    if (!list.length) return false;
    const count = (r) => list.filter((p) => p.recipe === r).length;
    const p = list.toSorted((a, b) => count(b.recipe) - count(a.recipe))[0];
    run().plates = run().plates.filter((x) => x !== p);
    Object.assign(g, { tray: [{ recipe: p.recipe, quality: p.quality }], to: undefined, steps: 0, hopes: 0 });
    game.feel(g, p.quality === 'good' ? 0.8 : 0.2);
    game.walk(g, g.spot);
    return true;
  }
  function eat(g) {
    if (!g.wasServed && g.ate.length === 1 && !g.had.some((r) => !catalog.recipe(r).food)) state.today.served++;
    g.wasServed = true;
    Object.assign(g, { state: 'enjoying', waited: 0, left: EAT[0] + random() * EAT[1] });
  }
  function done(g) {
    const mine = run();
    if (g.ate.length) {
      mine.fed++;
      mine.kinds += new Set(g.ate).size;
      g.pay += mine.ticket;
      game.settle(g);
    }
    game.goHome(g);
  }
  // One guest of the fair, who does not walk just now.
  function step(g, dt) {
    if (g.state === 'arriving' && g.to !== undefined) {
      if (there().length && take(g)) return;
      if ((g.hopes = (g.hopes ?? 0) + dt) < HOPE) return;
      run().empty++;
      game.say('fair_empty', { name: g.name });
      done(g);
    } else if (g.state === 'arriving') {
      const [{ recipe }] = g.tray;
      delete g.tray;
      g.had.push(recipe);
      g.ate.push(recipe);
      // Something to drink with the first plate.
      if (g.ate.length === 1 && drinks()) Object.assign(g, { state: 'seated', waited: 0 });
      else eat(g);
    } else if (g.state === 'seated' && (g.waited > THIRST[0] || !drinks())) eat(g);
    else if (g.state === 'waiting' && g.waited > THIRST[1]) {
      for (const r of g.wants) for (const s of catalog.recipe(r).uses) state.stock[s]++;
      g.wants = [];
      eat(g);
    } else if (g.state === 'enjoying' && (g.left = Math.min(g.left, EAT[0] + EAT[1]) - dt) <= 0) {
      if (g.ate.length < 2 || (g.ate.length < g.helpings && fresh(g).length)) toBuffet(g);
      else done(g);
    }
  }

  function come(dt) {
    const mine = run();
    if (state.closing || (mine.next -= dt) > 0) return;
    const spots = game.free();
    // Every seat is taken: another look in a moment.
    const g = spots.length ? game.admit(spots[Math.floor(random() * spots.length)]) : null;
    mine.next = 1;
    if (!g) return;
    Object.assign(g, { fair: true, ate: [], helpings: random() < THIRD ? 3 : 2 });
    toBuffet(g);
    mine.come++;
    mine.next = mine.come % Math.ceil(mine.guests / GROUPS) ? NEXT : PAUSE;
    // Nobody else is invited, so the day is over when the last one goes.
    if (mine.come === mine.guests) state.closing = true;
  }

  return {
    begin,
    step,
    eat,
    toBuffet,
    open() {
      if (run()?.phase !== 'prepare') return;
      Object.assign(run(), { phase: 'open', left: 0, next: 0 });
      game.say('fair_open', { n: run().guests });
    },
    more(recipe, n) {
      const { todo } = run();
      todo[recipe] = (todo[recipe] ?? 0) + n;
    },
    // Places on the buffet that wait for something.
    waiting: () => run()?.plates.filter((p) => p.state === 'waiting') ?? [],
    find: (id) => run()?.plates.find((p) => p.id === id),
    put(p, { quality }) {
      Object.assign(p, { state: 'there', quality });
      run().made++;
    },
    tick(dt) {
      const mine = run();
      if (!mine || state.closed) return;
      order();
      if (mine.phase === 'open') come(dt);
      else if (!state.closing && (mine.left -= dt) <= 0) this.open();
    },
    // How it went, and what it brings beside the tickets.
    end() {
      const mine = run();
      if (!mine) return null;
      const stars = starsOf(mine);
      const n = Object.values(stars).filter(Boolean).length;
      // What nobody made goes back into the pantry.
      for (const p of mine.plates) if (p.state === 'waiting') for (const s of catalog.recipe(p.recipe).uses) state.stock[s]++;
      if (n > 1) state.fair.invites = mine.guests + MORE;
      state.fair.run = null;
      return { stars, n, reward: n ? Math.max(0, Math.round(mine.usual * WORTH[n]) - mine.fed * mine.ticket) : 0 };
    },
  };
}

// ---------- saving ----------
// Guests go home when the page closes and come again later, so what they ate is back on the buffet, and nothing is half made.
export function packFair(catalog, fair, guests, stock) {
  const { run } = fair;
  if (!run) return;
  for (const p of run.plates) if (p.state === 'waiting') {
    for (const s of catalog.recipe(p.recipe).uses) stock[s]++;
    run.todo[p.recipe] = (run.todo[p.recipe] ?? 0) + 1;
  }
  run.plates = run.plates.filter((p) => p.state === 'there').map(({ recipe, quality, table }) => ({ recipe, quality, table }));
  for (const g of guests) if (g.fair && g.state !== 'leaving') {
    run.come--;
    for (const recipe of [...g.ate, ...(g.tray ?? []).map((d) => d.recipe)]) run.plates.push({ recipe, quality: 'fine', table: fair.tables[0] ?? 0 });
  }
}
export function unpackFair(catalog, raw, today) {
  const isObject = (v) => v !== null && typeof v === 'object';
  const whole = (v) => (Number.isInteger(v) && v >= 0 && v < 1e7 ? v : 0);
  const food = (id) => catalog.recipes.some((r) => r.id === id && r.food);
  const menu = (v) => Object.fromEntries(Object.entries(isObject(v) ? v : {}).filter(([id, n]) => food(id) && whole(n) > 0 && n <= 999));
  const { tables, menu: wanted, invites, run } = isObject(raw.fair) ? raw.fair : {};
  const fair = { tables: Array.isArray(tables) ? tables.filter(Number.isInteger) : [], menu: menu(wanted), invites: Math.max(FIRST, Math.min(2000, whole(invites))), run: null };
  if (!isObject(run) || !today || whole(run.guests) < FIRST) return fair;
  const n = (key) => whole(run[key]);
  const guests = Math.min(2000, n('guests'));
  const list = (Array.isArray(run.plates) ? run.plates : []).filter((p) => food(p?.recipe) && Number.isInteger(p.table)).slice(0, 5000);
  fair.run = {
    phase: run.phase === 'open' ? 'open' : 'prepare', left: Number.isFinite(run.left) ? Math.max(0, Math.min(PREPARE[1], run.left)) : 0, guests, come: Math.min(guests, n('come')), next: 0, todo: menu(run.todo),
    plates: list.map(({ recipe, quality, table }, i) => ({ id: `plate_${i + 1}`, plate: true, recipe, wants: [recipe], quality: quality === 'good' ? 'good' : 'fine', state: 'there', waited: 0, table, x: 0, y: 0 })), id: list.length + 1,
    made: n('made'), empty: n('empty'), fed: n('fed'), kinds: n('kinds'), usual: n('usual'), ticket: n('ticket'),
  };
  return fair;
}
export const beside = (catalog, piece, n) => {
  const box = area(catalog, piece);
  const ring = [];
  for (let i = 0; i < box.w; i++) ring.push([box.x + i, box.y + box.d], [box.x + i, box.y - 1]);
  for (let i = 0; i < box.d; i++) ring.push([box.x - 1, box.y + i], [box.x + box.w, box.y + i]);
  return ring[n % ring.length];
};
