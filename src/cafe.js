// The running café: guests, orders, coins, stock, renown and days.
// It never touches the screen. What happened is reported through events().
import { comfort, visitWorth } from './comfort.js';
import { beside, createFair, fairOf, isBuffet } from './fair.js';
import { createFeasts } from './feasts.js';
import { area, front, hatches, inside, isHatch, key, passes, seatPiece, seats, solid } from './grid.js';
import { level, owning } from './layout.js';
import { available, bustle, choose, createMenu, newsOf, priceLevel, priceOf, share } from './menu.js';
import { findPath, nearestFree } from './path.js';
import { CHAT, SOOTHED, goodbye, late, rate, tasted, waitOver } from './reputation.js';
import { LINGER, createQuests, hasStar, isAway, starOf, wishOf } from './quests.js';
import { createMoves, isAsking } from './moves.js';
import { createRequests } from './requests.js';
import { brought, createStaff, managed, pickUp, trays } from './staff.js';
import { enter } from './state.js';
import { createVisitors, isVisitor } from './visitors.js';
import { hatchFor } from './supply.js';

const PIP_SPEED = 150 / 24;
const GUEST_SPEED = 74 / 24;
const TRAY = 3;
// After closing, whoever has nothing ordered by then goes home. Seconds.
const GOODNIGHT = 45;
const DELIVERY = [150, 90];
// Crates ordered within so many seconds come in the same trip.
const TOGETHER = 20;
const COURIER_SPEED = 110 / 24;
const ROUNDS = 2;
const PRESENT = 5;
// Coins for a small favour, and a little more with every level.
const THANKS = 12;
// Guests in a second: a few find the way by themselves, and every seat brings the same again.
const PASSING = 0.031;
const PER_SEAT = 0.0044;
// How the manager plans the pantry. What went out is remembered for about so many seconds, and with little to
// remember the seats and the menu tell how much it will be: so many dishes for every guest. New crates are
// due when what is left only just lasts until they are here, and then enough for a good while longer.
const MEMORY = 300;
const DISHES = 1.5;
const SAFE = [8, 20];
const AHEAD = [90, 240];
// When a manager shuts the door, and how long it stays shut.
const LATE = 400;
const NIGHT = 20;
// So long the last guests may stay. Somebody whose order nobody can make goes home then.
const PATIENCE = 150;
// From this step on a seat is worth talking about, see COMFORT.
const NICE = 2;
const OUTSIDE = [-3, 9];
const yes = () => ({ ok: true });
const no = (why) => ({ ok: false, why });

export function createCafe(catalog, state, { random = Math.random } = {}) {
  enter(catalog, state);
  let happened = [];
  let wait = 2;
  let making = null;
  // The chat that is going on: { guest, id }.
  let about = null;
  let goal = null;
  let push = null;
  let night = 0;
  let lastCall = 0;
  let nextGuest = Math.max(0, ...state.guests.map((g) => g.id)) + 1;

  const fair = createFair(catalog, state, {
    say: (...a) => say(...a), feel: (...a) => feel(...a), free: () => free(), settle: (g) => settle(g), goHome: (g) => goHome(g), unmade: () => unmade(),
    walk: (g, to) => route(g, to), beside: (table, n) => beside(catalog, table, n), makers: () => state.staff.some((h) => h.job === 'kitchen'),
    admit(seat) {
      const { who, name } = somebody() ?? {};
      return who ? Object.assign(comeIn(who, name, seat), { spot: seat.cell }) : null;
    },
  }, random);
  const feasts = createFeasts(catalog, state, random, fair);
  const quests = createQuests(catalog, state, { say: (...a) => say(...a), arrive: (...a) => arrive(...a), offers: (id) => available(catalog, state).some((r) => r.id === id), cells: () => reach(), isFree: (x, y) => inside(catalog.room, x, y) && !filled().has(key(x, y)), random });
  const requests = createRequests(catalog, state, { say: (...a) => say(...a), heart: (g) => tell('heart', { guest: g.id }), joy: (g, points) => (g ? feel(g, points) : tell('rate', { points, change: rate(state, points) })) });
  const moves = createMoves(catalog, state, { say: (...a) => say(...a), feel: (...a) => feel(...a), pairs: () => pairs(), free: () => free(), walk: (g, to) => route(g, to) });
  const visitors = createVisitors(catalog, state, {
    say: (...a) => say(...a), tell: (...a) => tell(...a), feel: (...a) => feel(...a), settle: (g) => settle(g), goHome: (g) => goHome(g), free: () => free(), doorway: () => doorway(),
    walk: (g, to) => route(g, to),
    // door: whether they wait there for a seat.
    admit: (who, door) => (door ? comeIn(catalog.guest(who)) : arrive(who) && state.guests.at(-1)),
    order: (g, recipe) => bring(g, recipe),
  });
  const tell = (type, extra) => happened.push({ type, ...extra });
  const say = (which, values, name) => tell('say', { key: which, values, name });
  const pick = (list) => list[Math.floor(random() * list.length)];
  const filled = () => solid(catalog, state.placed);
  const find = (id) => (isHatch(id) ? hatches(catalog.room).find((o) => o.id === id) : String(id).startsWith('pass') ? passes(catalog.room).find((o) => o.id === id) : state.placed.find((p) => p.id === id));
  const guest = (id) => state.guests.find((g) => g.id === id);
  // Nobody sits at the buffet.
  const pairs = () => seats(catalog, state.placed, Object.fromEntries(state.guests.filter((g) => g.state !== 'leaving').map((g) => [g.seat, g.table]))).filter((s) => !isBuffet(state, s.table));
  const tray = () => TRAY + trays(state);
  const batch = (station) => Math.max(1, ...catalog.items.filter((i) => i.for === station && state.upgrades.includes(i.id)).map((i) => i.batch));
  // Names nobody in the café has right now. Regulars have only one.
  const names = ({ name, others = [] }) => [name, ...others];
  const freeNames = (g) => names(g).filter((n) => !isAway(catalog, state, n) && !state.guests.some((x) => x.who === g.id && x.name === n));

  function route(person, to) {
    const cells = filled();
    const from = nearestFree(catalog.room, cells, [person.x, person.y]);
    person.path = findPath(catalog.room, cells, from, nearestFree(catalog.room, cells, to));
    if (!person.path.length && Math.hypot(person.x - to[0], person.y - to[1]) > 0.1) person.path = [nearestFree(catalog.room, cells, to)];
    // Between two cells, such as the middle of a station.
    if (to.some((v) => v % 1) && [Math.floor, Math.ceil].every((round) => inside(catalog.room, ...to.map(round)) && !cells.has(key(...to.map(round))))) person.path.push(to);
  }

  // Free floor with a way to it from the door.
  function reach() {
    const cells = filled();
    const { door } = catalog.room;
    const seen = new Map([[key(door.x, door.y), [door.x, door.y]]]);
    for (const [x, y] of seen.values()) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const to = [x + dx, y + dy];
      if (!seen.has(key(...to)) && inside(catalog.room, ...to) && !cells.has(key(...to))) seen.set(key(...to), to);
    }
    return [...seen.values()].slice(1);
  }

  function face(person, dx, dy) {
    person.dir = Math.abs(dx) > Math.abs(dy) * 0.8 ? (dx < 0 ? 1 : 3) : dy < 0 ? 2 : 0;
  }

  function walk(person, distance) {
    let left = distance;
    while (left > 0 && person.path.length) {
      const [tx, ty] = person.path[0];
      const [dx, dy] = [tx - person.x, ty - person.y];
      const d = Math.hypot(dx, dy);
      if (d > 0.01) face(person, dx, dy);
      if (d <= left) {
        [person.x, person.y] = person.path.shift();
        left -= d;
      } else {
        person.x += (dx / d) * left;
        person.y += (dy / d) * left;
        left = 0;
      }
    }
  }

  // ---------- guests ----------
  const gap = () => 1 / ((PASSING + PER_SEAT * pairs().length) * bustle(catalog, state));
  // So many guests at once, and nobody else comes in.
  const full = () => Math.ceil(pairs().length * share(catalog, state));
  // Soft seats keep guests longer, stools do not.
  const stay = (g) => {
    const seat = find(seatPiece(g.seat));
    return (seat && catalog.item(seat.item).stay) ?? 1;
  };

  // Whatever happens with a guest moves the stars there and then.
  function feel(g, points) {
    if (!points) return;
    points *= catalog.guest(g.who).special?.times ?? 1;
    // Nothing is lost by an unusual visitor.
    if (points < 0 && isVisitor(catalog, g)) return;
    g.joy += points;
    tell('rate', { guest: g.id, seat: g.seat, points, change: rate(state, points) });
  }

  const taken = (s) => state.guests.some((g) => g.state !== 'leaving' && g.seat === s.seat) || state.tables[s.table]?.some((t) => t.seat === s.seat);
  const free = () => pairs().filter((s) => !taken(s));
  // Just inside, out of everybody's way.
  const doorway = () => [catalog.room.door.x + 1, catalog.room.door.y + 2];
  // seat: where they go, or nobody knows yet.
  function comeIn(who, name = who.name, seat = null) {
    const door = [catalog.room.door.x, catalog.room.door.y + 1];
    const path = [door, ...(seat ? findPath(catalog.room, filled(), door, seat.cell) : [doorway()])];
    const g = { id: nextGuest++, who: who.id, name, seat: seat?.seat ?? null, table: seat?.table ?? null, face: seat?.dir ?? 0, state: 'arriving', x: OUTSIDE[0], y: OUTSIDE[1], dir: 3, path, chatted: false, soothed: false, wants: [], had: [], pay: 0, joy: 0, waited: 0, round: 1 };
    state.guests.push(g);
    tell('arrive', { who: who.id });
    return g;
  }

  // special: somebody who comes even when the café is as full as it usually gets.
  // name and table: for somebody in particular, who would like to sit there.
  function arrive(special = null, name = null, table = null) {
    if (!special && state.guests.filter((g) => g.state !== 'leaving').length >= full()) return false;
    const spots = free();
    const seat = spots.find((s) => s.table === table) ?? pick(spots);
    const { who, name: called } = somebody(special) ?? {};
    if (!seat || !who) return false;
    const g = comeIn(who, name ?? called, seat);
    quests.came(g.name, seat.table);
    return true;
  }
  // Who comes next: a kind of guest and a name nobody here has.
  function somebody(special = null) {
    const now = level(catalog, state.renown);
    const all = special ? [catalog.guest(special)] : catalog.guests.filter((g) => !g.special && g.level <= now);
    // In a very big café every name is taken at some point. Then a cousin of Pim comes.
    const some = all.filter((g) => freeNames(g).length);
    const known = some.length || special ? some : all.filter((g) => names(g).length > 1);
    const here = (g) => state.guests.filter((x) => x.who === g.id).length;
    const who = pick(known.filter((g) => here(g) === Math.min(...known.map(here))));
    return who ? { who, name: freeNames(who).length ? pick(freeNames(who)) : catalog.text('cousin', { name: pick(names(who)) }) } : null;
  }

  const stepOf = (g) => comfort(catalog, state, g).step;
  function leave(g) {
    const before = level(catalog, state.renown);
    const step = stepOf(g);
    feel(g, goodbye(catalog, g, visitWorth(state, step)));
    const gift = feasts.thanks(g);
    if (gift) say('special_gift', { gift: catalog.item(gift).name.toLowerCase() }, g.name);
    // Everything they had counts.
    state.renown += Math.max(1, g.had.length) + (g.chatted ? 1 : 0) + (step >= NICE ? 1 : 0);
    const now = level(catalog, state.renown);
    if (now > before) {
      const isNew = (x) => x.level > before && x.level <= now;
      tell('level', { level: now, opens: catalog.items.filter((i) => i.price && isNew(i)).map((i) => i.id), guests: catalog.guests.filter(isNew).map((x) => x.id) });
    }
  }

  // Whoever is content may stay for something else.
  // Or for what a quest wants them to have.
  const missing = (g) => {
    const dish = wishOf(catalog, state, g.name);
    return dish && !g.had.includes(dish) && available(catalog, state).some((r) => r.id === dish) ? dish : null;
  };
  const again = (g) => !state.closed && !state.closing && g.round < ROUNDS && (missing(g) || g.joy >= 1) && available(catalog, state).length && (missing(g) || random() < (g.chatted ? 0.5 : 0.25) * stay(g));

  function settle(g) {
    (state.tables[g.table] ??= []).push({ seat: g.seat, coins: g.pay, dish: g.had.at(-1) });
    g.pay = 0;
    leave(g);
  }

  function goHome(g) {
    // Whoever never sat down goes from where they are.
    const spot = g.state === 'arriving' ? nearestFree(catalog.room, filled(), [g.x, g.y]) : pairs().find((s) => s.seat === g.seat)?.cell ?? [1, 9];
    if (g.state !== 'arriving') [g.x, g.y] = spot;
    g.state = 'leaving';
    const door = [catalog.room.door.x, catalog.room.door.y + 1];
    g.path = [...findPath(catalog.room, filled(), spot, door), OUTSIDE];
    tell('leave', { who: g.who });
  }

  function guestStep(g, dt) {
    if (g.path.length) walk(g, GUEST_SPEED * dt);
    if (g.path.length) return;
    if (g.state === 'seated' || g.state === 'waiting') g.waited += dt;
    // At the door until somebody shows them a seat.
    if (g.door !== undefined) return;
    if (g.fair && g.state !== 'leaving') {
      fair.step(g, dt);
      return;
    }
    if (g.state === 'arriving') {
      g.state = 'seated';
      moves.arrived(g);
    }
    // Whoever has something to say stays a little for it.
    else if (g.left <= dt && hasStar(catalog, state, g) && (g.lingers = (g.lingers ?? 0) + dt) < LINGER) return;
    else if (g.state === 'enjoying' && (g.left -= dt) <= 0) {
      if (isVisitor(catalog, g)) {
        visitors.eaten(g);
        return;
      }
      if (again(g)) {
        Object.assign(g, { state: 'seated', waited: 0, round: g.round + 1, cleared: g.had.length });
        return;
      }
      settle(g);
      goHome(g);
    } else if (g.state === 'seated' && state.closing && ((g.closing = (g.closing ?? 0) + dt) > GOODNIGHT || !available(catalog, state).length)) {
      // The wait is not held against anybody, it is closing time.
      g.waited = 0;
      if (g.had.length) settle(g);
      goHome(g);
    } else if (g.state === 'leaving') state.guests = state.guests.filter((x) => x !== g);
  }

  // ---------- what Pip does ----------
  // by: the helper who does it, or nobody when it is Pip.
  function takeOrder(g, by) {
    const wish = missing(g);
    // At the fair there is a buffet, so only something to drink.
    const sips = g.fair && available(catalog, state).filter((r) => !r.food);
    if (g.fair && !sips.length) return fair.eat(g);
    const { recipes, missed } = g.fair ? { recipes: [pick(sips)], missed: null } : wish ? { recipes: [catalog.recipe(wish)], missed: null } : choose(catalog, state, random, g.round, g.who);
    const [recipe, second] = recipes;
    if (!recipe) return by ? undefined : say('no_recipe', {}, g.name);
    for (const r of recipes) for (const s of r.uses) {
      state.stock[s]--;
      state.used[s] = (state.used[s] ?? 0) + 1;
    }
    if (missed) state.asked[missed] = (state.asked[missed] ?? 0) + 1;
    feel(g, waitOver(g));
    // In the small café a wish is only a wish. Later on it counts when they leave.
    Object.assign(g, { state: 'waiting', waited: 0, wants: recipes.map((r) => r.id), missed: g.missed ?? (state.size ? missed : null) });
    state.did.order = true;
    tell('order', { who: g.who, by: by?.id });
    if (by) return undefined;
    const note = catalog.guest(g.who).order;
    if (note) return say('visitor_note', { note: note.replace('{recipe}', recipes.map((r) => r.name).join(' & ')) });
    if (missed) return say('order_missed', { missed: catalog.recipe(missed).name.toLowerCase(), recipe: recipe.name }, g.name);
    if (second) return say('order_two', { recipe: recipe.name, second: second.name.toLowerCase() }, g.name);
    if (g.round > 1) return say('order_again', { recipe: recipe.name }, g.name);
    return say(priceLevel(state, recipe.id) === 'high' ? 'order_dear' : 'order', { recipe: recipe.name }, g.name);
  }

  // What an unusual visitor was promised. There is always just enough left for it.
  function bring(g, recipe) {
    for (const s of catalog.recipe(recipe).uses) {
      state.stock[s] = Math.max(0, state.stock[s] - 1);
      state.used[s] = (state.used[s] ?? 0) + 1;
    }
    Object.assign(g, { wants: [recipe], cleared: g.had.length, round: g.had.length ? g.round + 1 : g.round });
  }

  // Chats and favourite orders bring regulars closer, see evenings.js.
  function heart(g) {
    state.hearts[g.who] = (state.hearts[g.who] ?? 0) + 1;
    tell('heart', { guest: g.id });
  }

  function serve(g, drink, by) {
    if (g.plate) {
      fair.put(g, drink);
      state.pip.tray = state.pip.tray.filter((d) => d !== drink);
      return;
    }
    const good = drink.quality === 'good';
    const { recipe } = drink;
    g.wants = g.wants.filter((r) => r !== recipe);
    g.had.push(recipe);
    g.pay += priceOf(catalog, state, recipe) + (drink.tip ?? (good ? 3 : 0));
    feel(g, tasted(state, recipe, good) + (g.wants.length ? 0 : waitOver(g)));
    if (good) g.pay += catalog.guest(g.who).special?.tip ?? 0;
    if (recipe === catalog.guest(g.who).favourite) heart(g);
    if (!g.wants.length) {
      Object.assign(g, { state: 'enjoying', waited: 0, left: (22 + random() * 10) * stay(g) });
      if (g.round === 1) state.today.served++;
    }
    for (const sold of [state.sold, state.today.sold]) sold[recipe] = (sold[recipe] ?? 0) + 1;
    state.did.serve = true;
    tell('serve', { who: g.who, by: by?.id });
    if (by) return;
    state.pip.tray = state.pip.tray.filter((d) => d !== drink);
    if (catalog.guest(g.who).quiet) {
      say('visitor_nod');
      return;
    }
    say(!good ? 'thanks' : catalog.recipe(recipe).food ? 'thanks_good_food' : 'thanks_good', {}, g.name);
  }

  function collect(table, by) {
    const coins = state.tables[table].reduce((sum, t) => sum + t.coins, 0);
    delete state.tables[table];
    state.coins += coins;
    state.today.earned += coins;
    state.did.collect = true;
    tell('coins', { table, coins, by: by?.id });
  }

  // Pip puts down whatever belongs there. With nothing in hand there is a look at what is left.
  function atBuffet() {
    const mine = state.pip.tray.filter((d) => fair.find(d.guest));
    for (const d of mine) serve(fair.find(d.guest), d);
    return mine.length ? say('fair_put', { n: mine.length }) : tell('open', { panel: 'fair' });
  }

  function atTable(id, seat) {
    if (isBuffet(state, id)) return atBuffet();
    let here = state.guests.filter((g) => g.table === id && !['arriving', 'leaving'].includes(g.state));
    if (seat && here.some((g) => g.seat === seat)) here = here.filter((g) => g.seat === seat);
    const served = here.filter((g) => state.pip.tray.some((d) => d.guest === g.id));
    if (served.length) return served.forEach((g) => state.pip.tray.filter((d) => d.guest === g.id).forEach((d) => serve(g, d)));
    const unusual = here.find((g) => isVisitor(catalog, g));
    if (unusual?.state === 'talking') return visitors.greet(unusual);
    const elsewhere = here.find(isAsking);
    if (elsewhere) return moves.grant(elsewhere);
    const asking = here.find((g) => g.state === 'seated');
    if (asking) return takeOrder(asking);
    if (state.tables[id]) return collect(id);
    // Only when nobody else at the table could be meant.
    if (unusual && here.length === 1) return visitors.greet(unusual);
    if (unusual) here = here.filter((g) => g !== unusual);
    const star = here.find((g) => hasStar(catalog, state, g));
    if (star) return tell('quest', { quest: starOf(catalog, state, star.name), guest: star.id, who: star.who, name: star.name });
    const chatty = here.find((g) => g.state === 'enjoying' && !g.chatted);
    if (chatty) return chatWith(chatty);
    const waiting = here.find((g) => g.state === 'waiting');
    if (waiting && !waiting.soothed && state.steps > 2) return chatWith(waiting);
    if (waiting) return say('waiting', { name: waiting.name, recipe: catalog.recipe(waiting.wants[0]).name.toLowerCase() });
    return here.length ? say('settling', { name: here[0].name }) : say(state.closed ? 'closed_table' : 'free_table');
  }

  function chatWith(g) {
    const { id, steps } = quests.chat(g);
    about = { guest: g.id, id };
    tell('chat', { guest: g.id, who: g.who, name: g.name, steps });
  }

  // Orders nobody has made or is making: { guest, recipe }.
  function unmade(station) {
    const begun = [...state.pip.tray, ...state.ready, ...(making?.orders ?? []), ...state.staff.flatMap((h) => [...h.tray, ...(h.task?.orders ?? [])])];
    return [...state.guests.filter((g) => g.state === 'waiting'), ...fair.waiting()].flatMap((g) => g.wants.map((recipe) => ({ guest: g.id, recipe })))
      .filter((o) => (!station || catalog.recipe(o.recipe).station === station) && !begun.some((d) => d.guest === o.guest && d.recipe === o.recipe));
  }

  // What is finished stays on the station until somebody takes it. of: only what this guest ordered.
  // With a server to bring it, a tap on the station itself means more to make, otherwise Pip clears it first.
  function atStation(piece, of) {
    const room = tray() - state.pip.tray.length;
    const finished = state.ready.filter((r) => r.at === piece.id && (!of || r.guest === of));
    if (of && !finished.length) return say('dish_gone');
    const station = catalog.station(piece.item);
    if (!station && !finished.length) return say('hatch_empty');
    const orders = !station || of ? [] : unmade(station).slice(0, batch(station));
    if (!finished.length && !orders.length) return say(state.staff.some((h) => h.task?.at === piece.id) ? 'helper_on_it' : 'nothing_to_make');
    if (finished.length && !(orders.length && finished.every((r) => brought(catalog, state, r)))) {
      if (room <= 0) return say('tray_full');
      const taken = finished.slice(0, room);
      state.ready = state.ready.filter((r) => !taken.includes(r));
      state.pip.tray.push(...taken.map(({ at: _, ...dish }) => dish));
      return say('picked_up');
    }
    making = { at: piece.id, orders };
    return tell('make', { station, orders });
  }

  const found = (id) => state.quests.open.find((o) => o.spot && `find_${o.id}` === id);
  function act({ id, seat, of }) {
    if (id === 'visitor') {
      const g = visitors.atDoor();
      if (g) tell('visitor_door', { guest: g.id, name: g.name, hint: visitors.hint() });
      return;
    }
    if (found(id)) {
      tell('quest', { quest: found(id).id });
      return;
    }
    const piece = find(id);
    if (!piece) return;
    const item = catalog.item(piece.item);
    if (item.store) tell('open', { panel: 'pantry' });
    else if (item.station || item.hatch) atStation(piece, of);
    else atTable(id, seat);
  }

  const stationSpot = (piece) => pickUp(catalog, state, piece) ?? front(catalog, state.placed, piece);
  const standAt = ({ id, seat }) => {
    const piece = find(id);
    const item = catalog.item(piece.item);
    if (item.store || item.station || item.hatch) return stationSpot(piece);
    if (isBuffet(state, id)) return nearestFree(catalog.room, filled(), beside(catalog, piece, 0));
    const all = pairs().filter((s) => s.table === id);
    const { stand } = all.find((s) => s.seat === seat) ?? all[0] ?? {};
    // Coins may be left on a table that has lost its seats.
    return stand ?? (state.tables[id] ? nearestFree(catalog.room, filled(), [piece.x, piece.y - 1]) : null);
  };

  function lookAt(person, id) {
    const piece = find(id);
    if (!piece) return;
    const box = area(catalog, piece);
    face(person, box.x + box.w / 2 - 0.5 - person.x, box.y + box.d / 2 - 0.5 - person.y);
  }

  const staff = createStaff(catalog, state, {
    random,
    does: {
      guest: (id) => guest(id) ?? fair.find(id), buffet: (id) => isBuffet(state, id),
      find, say, walk, outside: OUTSIDE, route, lookAt, standAt, unmade, batch, takeOrder, serve, collect,
      hatchFor: (table) => hatchFor(catalog, state, find(table) ?? { x: 0, y: 0 }).id,
      frontOf: (id) => find(id) && stationSpot(find(id)),
      running, order, soothe, late, reseat: moves.grant,
      canOrder: () => available(catalog, state).length > 0,
    },
  });

  // of: the guest whose dish Pip should take, when a dish was tapped.
  function use(id, seat, of) {
    const thing = found(id);
    const unusual = id === 'visitor' && visitors.atDoor();
    if (id === 'visitor' && !unusual) return undefined;
    const to = unusual ? [unusual.x + 2, unusual.y] : thing ? [thing.spot.x, thing.spot.y] : standAt({ id, seat });
    if (!to) return say(catalog.item(find(id).item).table ? 'free_table' : 'unreachable');
    route(state.pip, to);
    goal = { id, seat, of };
    return undefined;
  }

  function pipStep(dt) {
    const { pip } = state;
    if (push) {
      goal = null;
      pip.path = [];
      const [dx, dy] = push;
      push = null;
      const length = (PIP_SPEED * dt) / Math.hypot(dx, dy);
      const cells = filled();
      const free = (x, y) => inside(catalog.room, Math.round(x), Math.round(y)) && x >= catalog.room.left && y >= catalog.room.top && !cells.has(key(Math.round(x), Math.round(y)));
      if (free(pip.x + dx * length, pip.y)) pip.x += dx * length;
      if (free(pip.x, pip.y + dy * length)) pip.y += dy * length;
      face(pip, dx, dy);
      pip.moving = true;
      return;
    }
    pip.moving = pip.path.length > 0;
    walk(pip, PIP_SPEED * dt);
    if (goal && !pip.path.length) {
      const now = goal;
      goal = null;
      lookAt(pip, now.id);
      act(now);
    }
  }

  // ---------- stock and days ----------
  const capacity = () => (state.upgrades.includes('cold_cellar') ? 120 : state.upgrades.includes('larger_pantry') ? 60 : 30);
  const coming = (stock) => [...state.deliveries, ...(state.courier ? [state.courier] : [])].reduce((sum, d) => sum + (d.crates[stock] ?? 0), 0) * catalog.stock[stock].size;

  // The delivery hedgehog: in at the door, crates down at the pantry, and off again.
  function courierStep(dt) {
    const { courier } = state;
    const door = [catalog.room.door.x, catalog.room.door.y + 1];
    if (!courier) {
      if (!(state.deliveries[0]?.left <= 0)) return;
      const { crates } = state.deliveries.shift();
      const pantry = state.placed.find((p) => p.item === 'pantry');
      const to = (pantry && front(catalog, state.placed, pantry)) ?? door;
      state.courier = { x: OUTSIDE[0], y: OUTSIDE[1], dir: 3, crates, path: [door, ...findPath(catalog.room, filled(), door, to)], moving: true };
      tell('courier');
      return;
    }
    walk(courier, COURIER_SPEED * dt);
    courier.moving = courier.path.length > 0;
    if (courier.moving) return;
    const list = Object.entries(courier.crates);
    if (!list.length) {
      state.courier = null;
      return;
    }
    for (const [stock, n] of list) state.stock[stock] += n * catalog.stock[stock].size;
    courier.crates = {};
    tell('delivered');
    say('delivered', { list: new Intl.ListFormat('en-GB').format(list.map(([stock]) => catalog.stock[stock].name.toLowerCase())) });
    const from = nearestFree(catalog.room, filled(), [courier.x, courier.y]);
    courier.path = [...findPath(catalog.room, filled(), from, door), OUTSIDE];
  }

  const tripTime = () => DELIVERY[Number(state.upgrades.includes('handcart'))];
  function order(stock) {
    const { crate, size } = catalog.stock[stock];
    if (!state.recipes.some((r) => catalog.recipe(r).uses.includes(stock))) return no('needs_station');
    if (state.stock[stock] + coming(stock) + size > capacity()) return no('pantry_full');
    if (state.coins < crate) return no('coins_short');
    state.coins -= crate;
    state.today.spent += crate;
    const time = tripTime();
    let trip = state.deliveries.at(-1);
    if (!(trip?.left > time - TOGETHER)) state.deliveries.push(trip = { left: time, crates: {} });
    trip.crates[stock] = (trip.crates[stock] ?? 0) + 1;
    state.did.crate = true;
    return yes();
  }

  // What the manager would order now, one entry for every crate and the most urgent first.
  // Nothing until something would run out before new crates could be here, and then everything that is due soon.
  function running() {
    const offered = available(catalog, state, true);
    const guess = DISHES / gap() / offered.length;
    const rate = (id) => Math.max((state.used[id] ?? 0) / MEMORY, guess * offered.filter((r) => r.uses.includes(id)).length);
    const plan = [...new Set(offered.flatMap((r) => r.uses))].map((id) => {
      const { size, crate } = catalog.stock[id];
      const have = state.stock[id] + coming(id);
      const last = (i) => SAFE[i] + rate(id) * (tripTime() + AHEAD[i]);
      const fits = Math.floor((capacity() - have) / size);
      return { id, crate, urgent: have / last(0), crates: Math.min(fits, Math.ceil((last(1) - have) / size)) };
    }).filter((p) => p.crates > 0).sort((a, b) => a.urgent - b.urgent);
    if (!plan.some((p) => p.urgent <= 1 && p.crate <= state.coins)) return [];
    // One of each first, in case the coins don't last for all of it.
    return Array.from({ length: Math.max(...plan.map((p) => p.crates)) }, (_, i) => plan.filter((p) => p.crates > i).map((p) => p.id)).flat();
  }

  // The door is the manager's business where Pip is not, and here too if Pip says so.
  function doorStep(dt) {
    if (!managed(state) || !(state.elsewhere || state.managing.door)) return;
    // The fair is over when its last guest goes.
    if (fairOf(state) && !state.closed) return;
    if (!state.closed) {
      night = 0;
      if (state.closing) lastCall += dt;
      else {
        lastCall = 0;
        state.closing = state.clock > LATE;
      }
      if (lastCall > PATIENCE) {
        lastCall = 0;
        tell('closed', { summary: close() });
      }
    } else if ((night += dt) > NIGHT) morning();
  }

  function stockStep(dt) {
    if (!state.closed) for (const s of Object.keys(state.used)) state.used[s] *= Math.exp(-dt / MEMORY);
    for (const d of state.deliveries) d.left = Math.max(0, d.left - dt);
    courierStep(dt);
    // Stock without its station is no use.
    const usable = state.recipes.map(catalog.recipe).filter((r) => owning(catalog, state, r.station));
    const missing = (r) => r.uses.filter((s) => !state.stock[s]).reduce((sum, s) => sum + catalog.stock[s].crate, 0);
    const stuck = usable.length && usable.every((r) => missing(r) > state.coins)
      && !state.deliveries.length && !state.courier && !Object.keys(state.tables).length && !state.guests.some((g) => ['waiting', 'enjoying'].includes(g.state));
    if (stuck) {
      state.stock.acorns += PRESENT;
      say('neighbour');
    }
  }

  const lowest = () => [...new Set(state.recipes.flatMap((r) => catalog.recipe(r).uses))].sort((a, b) => state.stock[a] - state.stock[b])[0];

  // Regulars remember. Every third chat they bring something for the pantry.
  function befriend(g) {
    if (catalog.guest(g.who).chats && !catalog.guest(g.who).special) {
      heart(g);
      state.friends[g.who] = (state.friends[g.who] ?? 0) + 1;
      if (state.friends[g.who] % 3 === 0) {
        const least = lowest();
        state.stock[least] += PRESENT;
        return say('present', { name: g.name, n: PRESENT, what: catalog.stock[least].name.toLowerCase() });
      }
    }
    return say('talked', { name: g.name });
  }

  // For a small favour: a heart from a regular, otherwise something for the pantry or a few coins. More for an errand.
  function reward(favour, g) {
    const { chats, special } = catalog.guest(g.who);
    if (chats && !special) {
      heart(g);
      return say('favour_heart', { name: g.name });
    }
    if (favour === 'note') {
      const what = lowest();
      state.stock[what] += PRESENT;
      return say('present', { name: g.name, n: PRESENT, what: catalog.stock[what].name.toLowerCase() });
    }
    const coins = (THANKS + 4 * level(catalog, state.renown)) * (favour === 'errand' ? 3 : 1);
    state.coins += coins;
    state.today.earned += coins;
    return say('favour_coins', { name: g.name, n: coins });
  }

  function soothe(g) {
    Object.assign(g, { soothed: true, waited: 0 });
    feel(g, SOOTHED);
  }

  // Everybody goes home. The café stays closed until open(), so there is time to shop and rearrange.
  function close() {
    for (const g of state.guests) {
      for (const r of g.wants) for (const s of catalog.recipe(r).uses) state.stock[s]++;
      // Whoever is on the way out has paid and said goodbye.
      if (g.state === 'leaving') continue;
      if (g.pay) (state.tables[g.table] ??= []).push({ seat: g.seat, coins: g.pay, dish: g.had.at(-1) });
      if (g.had.length) leave(g);
      else if (late(g) > 1) feel(g, goodbye(catalog, g, visitWorth(state, stepOf(g))));
    }
    for (const table of Object.keys(state.tables)) collect(table);
    const feast = feasts.evening();
    const wages = Math.min(state.coins, staff.wages());
    state.coins -= wages;
    staff.stop();
    staff.newDay();
    const summary = { day: state.day, ...state.today, wages, feast };
    Object.assign(state, { last: summary, ready: [], guests: [], tables: {}, closed: true, closing: false, today: { served: 0, earned: 0, spent: 0, sold: {} } });
    state.pip.tray = [];
    making = null;
    goal = null;
    return summary;
  }

  function morning() {
    Object.assign(state, { closed: false, closing: false, day: state.day + 1, clock: 0, deeds: {} });
    wait = 3;
    // The first round of the morning.
    for (const d of state.deliveries) d.left = Math.min(d.left, 8);
    staff.newDay();
    staff.arrive();
    quests.morning();
    requests.morning();
    state.asked = Object.fromEntries(Object.entries(state.asked).map(([id, n]) => [id, Math.floor(n / 2)]).filter(([, n]) => n));
    if (state.size) {
      state.news = pick(catalog.news.filter((n) => n.id !== state.news)).id;
      feasts.morning();
      tell('news', { text: newsOf(catalog, state).text });
    }
    visitors.morning();
  }

  return {
    gap,
    full,
    seats: () => pairs().length,
    use,
    capacity,
    coming,
    unmade,
    batch,
    late,
    team: staff,
    menu: createMenu(state),
    feasts,
    visitors,
    fair,
    get tray() {
      return tray();
    },
    get making() {
      return making;
    },
    tick(seconds) {
      const dt = Math.min(seconds, 0.25);
      state.clock += dt;
      pipStep(dt);
      for (const g of [...state.guests]) guestStep(g, dt);
      visitors.tick(dt);
      moves.tick(dt);
      staff.step(dt);
      stockStep(dt);
      doorStep(dt);
      fair.tick(dt);
      // Stories and wishes wait until the day after.
      if (!fairOf(state)) {
        quests.tick(dt);
        requests.tick(dt);
      }
      if (state.closing && !state.guests.length) tell('closed', { summary: close() });
      const { visit } = state;
      if (visit.who && !fairOf(state) && state.place === 'hollow' && !state.closed && !state.closing && state.clock > visit.at) {
        if (arrive(visit.who)) {
          say('special_here', { name: catalog.guest(visit.who).name });
          Object.assign(visit, { who: null, last: state.day });
        // Every seat is taken: another look in a moment.
        } else visit.at = state.clock + 1;
      }
      if (!state.closed && !state.closing && !fairOf(state) && (wait -= dt) <= 0) {
        wait = gap();
        arrive();
      }
    },
    walkTo(cell) {
      goal = null;
      route(state.pip, cell);
    },
    steer(dx, dy) {
      push = [dx, dy];
    },
    // The closest thing Pip can use from here, for the keyboard.
    nearest() {
      const { x, y } = state.pip;
      // Whom to turn to first at a table: a dish on the tray, an order, coins, then a chat.
      const need = (s) => {
        const g = state.guests.find((v) => v.seat === s.seat && !['arriving', 'leaving'].includes(v.state));
        if (g && state.pip.tray.some((d) => d.guest === g.id)) return 0;
        if (['seated', 'talking', 'asking'].includes(g?.state)) return 1;
        if (state.tables[s.id]) return 2;
        return (g?.state === 'enjoying' && (!g.chatted || hasStar(catalog, state, g))) || (g?.state === 'waiting' && !g.soothed) ? 3 : 4;
      };
      const options = [];
      for (const s of pairs()) options.push({ id: s.table, seat: s.seat, at: s.stand, busy: state.guests.some((g) => g.seat === s.seat) || state.tables[s.table] });
      for (const p of state.placed) {
        // Too far to be the closest, so no need to look for a way.
        if (Math.hypot(p.x - x, p.y - y) > 9) continue;
        const item = catalog.item(p.item);
        if (state.tables[p.id] && !options.some((o) => o.id === p.id)) options.push({ id: p.id, at: standAt(p), busy: true });
        if (item.station || item.store || item.wardrobe) options.push({ id: p.id, at: front(catalog, state.placed, p), busy: true });
      }
      for (const { id } of hatches(catalog.room)) options.push({ id, at: standAt({ id }), busy: true });
      if (fairOf(state)) for (const id of state.fair.tables) if (find(id)) options.push({ id, at: standAt({ id }), busy: true });
      const unusual = visitors.atDoor();
      if (unusual) options.push({ id: 'visitor', at: [unusual.x + 2, unusual.y], busy: true });
      for (const { id, spot } of state.quests.open) if (spot) options.push({ id: `find_${id}`, at: [spot.x, spot.y], busy: true });
      const near = options.filter((o) => o.at && Math.hypot(o.at[0] - x, o.at[1] - y) < 3.2);
      const far = (o) => Math.hypot(o.at[0] - x, o.at[1] - y) + (o.busy ? 0 : 2);
      const [first] = near.sort((a, b) => far(a) - far(b));
      if (!first?.seat) return first ?? null;
      return near.filter((o) => o.id === first.id).sort((a, b) => need(a) - need(b))[0];
    },
    // It stands on the station until Pip or a server takes it.
    finishMaking(qualities) {
      // The day may have ended in the meantime.
      if (!making) return;
      state.ready.push(...making.orders.map((o, i) => ({ ...o, quality: qualities[i], at: making.at })));
      state.did.make = true;
      if (making.orders.every((o) => brought(catalog, state, o))) say('made_waits');
      making = null;
    },
    cancelMaking() {
      making = null;
    },
    // The step of a quest, see quests.js. guest: who is spoken to, nobody when something was found.
    quests: {
      chat: quests.chat,
      talk(id, by) {
        const talk = quests.talk(id, by);
        const { finish } = talk;
        return Object.assign(talk, { finish() {
          const { gift, favour } = finish() ?? {};
          const g = guest(by);
          if (g && !g.chatted) {
            g.chatted = true;
            feel(g, CHAT);
          }
          if (gift) say('quest_gift', { gift: catalog.item(gift).name.toLowerCase() });
          else if (favour) reward(favour, g);
          else say('quest_noted');
          return gift ?? favour;
        } });
      },
    },
    chat(id) {
      const g = guest(id);
      if (g && about?.guest === id) quests.chatted(g.name, about.id);
      about = null;
      if (g?.state === 'waiting' && !g.soothed) {
        soothe(g);
        return say('soothed', { name: g.name });
      }
      if (g?.state !== 'enjoying' || g.chatted) return undefined;
      Object.assign(g, { chatted: true, pay: g.pay + 2, left: Math.max(g.left, 5) });
      feel(g, CHAT);
      return befriend(g);
    },
    order,
    light() {
      return state.closed ? 'evening' : state.clock < 160 ? 'morning' : state.clock < 320 ? 'afternoon' : 'evening';
    },
    // The door shuts for new guests. The day ends when the last one has gone.
    lastOrders() {
      state.closing = true;
    },
    close,
    open: morning,
    // The state now holds the other café.
    moved() {
      enter(catalog, state);
      making = goal = push = about = null;
      quests.moved();
      [wait, night, lastCall] = [2, 0, 0];
      nextGuest = Math.max(0, ...state.guests.map((g) => g.id)) + 1;
    },
    events() {
      const list = happened;
      happened = [];
      return list;
    },
  };
}
