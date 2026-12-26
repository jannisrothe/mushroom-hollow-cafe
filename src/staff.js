// The helpers: what they do next, and hiring, training and paying them. Rules only.
import { keyAt } from './covers.js';
import { STEPS, area, floorOf, hatches, indoors, inside, isHatch, key, kitchenAt, seats, solid, way, zoneOf } from './grid.js';
import { nearestFree } from './path.js';
import { late } from './reputation.js';
import { chosenFor } from './supply.js';

// A day off costs this part of the wage. After it they come in one after the other, all within so many seconds.
const HALF = 0.5;
const [APART, WITHIN] = [0.6, 6];
// Calm steps. Good rounds make up for it, see serve().
const SPEED = 106 / 24;
const MAKE = 11;
const TALK = 1.3;
const THINK = 0.5;
const CARRY = 2;
const TRAYS = ['long_tray', 'big_trays', 'tiered_tray'];
const PACE = [1, 1.3, 1.6];
// Every training makes the steps so much quicker. Whoever had one makes nearly everything especially good.
const STRIDE = 0.1;
const GOOD = 0.95;
const FAVOURITE = 1.25;
const RAISE = 6;
const MANAGES = 12;
// Every further order made at the same time takes a little longer.
const MORE = 0.3;
// Seconds that one day's wage covers. The light turns to evening at 320.
const SHIFT = 480;
export const TRAINING = [60, 140];
const yes = () => ({ ok: true });
const no = (why) => ({ ok: false, why });

// The manager keeps this much aside before paying for training, and leaves everybody a while in a new job.
const ASIDE = 250;
const SETTLE = 40;
const PILE = 3;
// Training only takes a small part of the coins, so there is something left to save for.
const PLENTY = 5;
// So many orders waiting, and nobody free to help: time for somebody new. All wages together stay
// under this part of what a day brings in.
const CROWD = 5;
const PAYROLL = 0.4;
// How servers plan their way, in cells. Something small on the way may cost so much of a detour,
// and another dish for the tray a bit more. Tidying can wait a little, dishes can't.
const DETOUR = 6;
const FILL = 24;
const LATER = { fetch: 0, order: 4, tidy: 12 };
// Every second somebody has waited counts as much as so many cells.
const AGE = 1;
// So many seconds an order is left to whoever is closest but busy. And what a hand-over takes.
const PATIENT = 20;
// After so many seconds a server takes nothing else along on the way.
const STRAIGHT = 40;
// At the hatch a server stays for more dishes that are nearly done, longer when they belong to an order on the tray.
const WAIT = 5;
const WHOLE = 9;
// Whoever is so many cells closer takes over from somebody on the way.
const CLOSER = 4;
const SOON = 2;
// One server for so many seats.
const SEATS = 8;

const stationsOf = (catalog, state, job) => state.placed.filter((p) => catalog.item(p.item).team === job);
// The stations somebody was given, as far as they still stand. Nobody's list is empty by accident: then they work everywhere.
export const postsOf = (catalog, state, h) => (h.posts.length ? stationsOf(catalog, state, h.job).map((p) => p.id).filter((id) => h.posts.includes(id)) : []);
export function mayWork(catalog, state, h, piece) {
  const own = postsOf(catalog, state, h);
  return h.job === catalog.item(piece.item).team && (!own.length || own.includes(piece.id));
}
// Whether a helper makes this kind of dish.
export const madeBy = (catalog, state, station) => state.staff.some((h) => stationsOf(catalog, state, h.job).some((p) => catalog.station(p.item) === station && mayWork(catalog, state, h, p)));
// Stations for something on the menu where nobody of their team may work.
export function unstaffed(catalog, state) {
  const wanted = new Set(state.recipes.filter((id) => !state.off.includes(id)).map((id) => catalog.recipe(id).station));
  return [...wanted].filter((id) => state.placed.some((p) => catalog.station(p.item) === id) && state.staff.some((h) => h.job === catalog.item(id).team) && !madeBy(catalog, state, id));
}
export const workers = (catalog, piece) => catalog.item(piece.item).workers ?? 1;
// One team for coffee and tea, one for bread and bakes. Each needs a station, a manager needs the bigger building.
export const MAKERS = ['drinks', 'kitchen'];
export const jobs = (catalog, state) => {
  const has = (team) => stationsOf(catalog, state, team).length || Object.keys(state.storeroom).some((id) => catalog.item(id).team === team);
  return ['serve', ...MAKERS.filter(has), ...(state.size > 1 ? ['manage'] : [])];
};
// Everybody used to have one station, and tidying was a job of its own.
export const toTeam = (catalog, job) => (job === 'tidy' ? 'serve' : ['serve', ...MAKERS, 'manage'].includes(job) ? job : catalog.items.find((i) => i.id === job)?.team ?? null);
// As many helpers as the team has places with something to do. waiting: every order still to be made.
export function full(catalog, state, station, waiting) {
  const { team } = catalog.item(station);
  const busy = new Set([station, ...waiting.map((o) => catalog.recipe(o.recipe).station), ...state.staff.map((h) => h.task?.kind === 'make' && catalog.station(state.placed.find((p) => p.id === h.task.at)?.item))]);
  const places = stationsOf(catalog, state, team).filter((p) => busy.has(catalog.station(p.item))).reduce((sum, p) => sum + workers(catalog, p), 0);
  return places > 0 && state.staff.filter((h) => h.job === team).length >= places;
}
// Every better tray holds one more.
export const trays = (state) => TRAYS.filter((id) => state.upgrades.includes(id)).length;
export const wageOf = (catalog, h) => catalog.wage + RAISE * (h.skill - 1) + (h.job === 'manage' ? MANAGES : 0);
export const managed = (state) => state.staff.some((h) => h.job === 'manage');
// Everybody who belongs to the café. state.staff are those on shift, state.resting those with a day off.
export const crew = (state) => [...state.staff, ...state.resting];
const hasManager = (state) => crew(state).some((h) => h.job === 'manage');
// On the way in or out, or at home. Only the last can't be seen.
export const absent = (h) => h.away === 'home' || (h.away === 'coming' && h.wait > 0);
// Good worktops and pans make everybody in the kitchen quicker.
const heat = (catalog, state) => state.upgrades.reduce((sum, id) => sum + (catalog.item(id).quick ?? 0), 1);

const atWork = (id, job, best, skill, [x, y], worked = false, tables = [], rest = null, posts = []) => ({ id, job, best, skill, worked, tables, rest, posts, off: false, away: null, wait: 0, since: 0, x, y, dir: 0, path: [], tray: [], task: null, left: 0, think: 0, idle: 0, moving: false });

// Where somebody with nothing to do waits.
function home(catalog, state, h) {
  const { room } = catalog;
  const filled = solid(catalog, state.placed);
  const nth = state.staff.findIndex((s) => s.id === h.id);
  if (hasArea(h) && h.rest) return nearestFree(room, filled, [h.rest.x, h.rest.y]);
  const own = middle(tablesOf(catalog, state, h));
  if (own) return nearestFree(room, filled, [own.x, own.y]);
  const { kitchen } = room;
  if (kitchen && MAKERS.includes(h.job)) return beside(catalog, state, h) ?? nearestFree(room, filled, [2 + (nth * 3) % (kitchen.w - 4), kitchen.wall - 3]);
  const there = beside(catalog, state, h);
  if (there) return there;
  const spot = h.job === 'serve' && spread(catalog, state).get(h.id);
  if (spot) return nearestFree(room, filled, spot);
  // Spread out over all rooms, one after the other.
  const free = state.staff.filter((s) => s.job === h.job && !(hasArea(s) && (s.tables.length || s.rest))).findIndex((s) => s.id === h.id);
  const [floors, each] = [room.lowers.length + 1, Math.floor(free / (room.lowers.length + 1))];
  const { x, y } = room.lowers[(free % floors) - 1] ?? { x: 0, y: 0 };
  return nearestFree(room, filled, [x + indoors(room) - 2 - Math.floor(each / 5) * 2, y + 4 + (each % 5) * 2]);
}

// The room somebody waits in with nothing to do, by its key in covers.js. On a day off: where they will wait again.
export function roomOf(catalog, state, h) {
  const there = state.staff.includes(h) ? state : { ...state, staff: [...state.staff, h] };
  const [x, y] = home(catalog, there, h) ?? [h.x, h.y];
  const { kind, floor } = zoneOf(catalog.room, { x, y });
  // On the stairs or in a doorway counts as the room it leads to.
  return kind !== 'gap' ? keyAt(catalog, { x, y }) : floor ? `room_${floor - 1}` : 'main';
}

// Servers without a place of their own: the first by the hatch or a station, each of the others where the tables are
// furthest from everybody who waits already. Looked at again only when something changes.
const TABLES = 40;
const spreads = new WeakMap();
function spread(catalog, state) {
  const servers = state.staff.filter((s) => s.job === 'serve');
  const used = new Set(seats(catalog, state.placed).map((s) => s.table));
  const all = state.placed.filter((p) => used.has(p.id));
  const sign = JSON.stringify([servers.map((s) => [s.id, s.tables, s.rest]), all.map((p) => [p.id, p.x, p.y]), state.placed.length]);
  const known = spreads.get(state);
  if (known?.sign === sign && known.room === catalog.room) return known.spots;
  const spots = new Map();
  spreads.set(state, { sign, room: catalog.room, spots });
  // Some of them will do in a very big café.
  const every = Math.ceil(all.length / TABLES);
  const tables = all.filter((_, i) => i % every === 0);
  const taken = servers.map((s) => s.rest ?? middle(tablesOf(catalog, state, s))).filter(Boolean);
  const out = hatches(catalog.room)[0] ?? state.placed.find((p) => catalog.item(p.item).team);
  const far = tables.map((t) => Math.min(...taken.map((o) => way(catalog.room, o, t)), Infinity));
  const stand = (id, at) => {
    spots.set(id, [at.x, at.y]);
    tables.forEach((t, i) => { far[i] = Math.min(far[i], way(catalog.room, at, t)); });
  };
  for (const { id } of servers.filter((s) => !tablesOf(catalog, state, s).length && !s.rest)) {
    if (!spots.size && out) stand(id, { x: out.x + catalog.item(out.item).size[0], y: out.y + 3 });
    else if (tables.length) {
      const saved = (t) => tables.reduce((sum, o, i) => sum + Math.max(0, far[i] - way(catalog.room, t, o)), 0);
      const best = tables.map((t) => [saved(t), t]).reduce((a, b) => (b[0] > a[0] ? b : a));
      // With somebody at every table already they stand as before.
      if (best[0] > 0) stand(id, best[1]);
    }
  }
  return spots;
}

// A place in front of a station. along: cells from the middle, back: rows away from it.
function before(catalog, state, piece, along, back) {
  const { x, y, w, d } = area(catalog, piece);
  const [dx, dy] = STEPS[piece.dir];
  const [mx, my] = [x + w / 2 - 0.5, y + d / 2 - 0.5];
  const spot = dx ? [mx + dx * (w / 2 - 0.5 + back), my + along] : [mx + along, my + dy * (d / 2 - 0.5 + back)];
  const filled = solid(catalog, state.placed);
  const free = [Math.floor, Math.ceil].every((round) => inside(catalog.room, round(spot[0]), round(spot[1])) && !filled.has(key(round(spot[0]), round(spot[1]))));
  return free ? spot : null;
}
const edge = (catalog, piece) => catalog.item(piece.item).size[0] / 2 - 0.5;

// Every place to work in a team, one for each station before the second ones, and one on every floor before the next.
function places(catalog, state, job) {
  const all = stationsOf(catalog, state, job).flatMap((piece) => Array.from({ length: workers(catalog, piece) }, (_, i) => ({ piece, i })));
  const floor = ({ piece }) => floorOf(catalog.room, piece);
  const nth = new Map(all.map((p, n) => [p, all.slice(0, n).filter((q) => q.i === p.i && floor(q) === floor(p)).length]));
  return all.sort((a, b) => a.i - b.i || nth.get(a) - nth.get(b));
}
// With nothing to do: at the right edge of a station, a second one at the left edge. Whoever is too many waits behind.
function beside(catalog, state, h) {
  if (h.job === 'manage') {
    const pantry = state.placed.find((p) => catalog.item(p.item).store);
    return pantry ? before(catalog, state, pantry, edge(catalog, pantry), 1) : null;
  }
  const all = places(catalog, state, h.job);
  if (!all.length) return null;
  const team = state.staff.filter((s) => s.job === h.job);
  let nth = team.findIndex((s) => s.id === h.id);
  // Whoever has stations of their own waits there, the others where there is room.
  if (team.some((s) => postsOf(catalog, state, s).length)) {
    const used = all.map(() => 0);
    for (const s of team.toSorted((a, b) => Number(!a.posts.length) - Number(!b.posts.length))) {
      const mine = all.map((_, n) => n).filter((n) => mayWork(catalog, state, s, all[n].piece));
      const n = mine.reduce((a, b) => (used[b] < used[a] ? b : a));
      if (s === h) nth = n + used[n] * all.length;
      used[n]++;
    }
  }
  const { piece, i } = all[nth % all.length];
  return before(catalog, state, piece, i ? -edge(catalog, piece) : edge(catalog, piece), 1 + Math.floor(nth / all.length) * 2);
}
// At work: in the middle, or each in the middle of their own half.
const atMiddle = (catalog, state, piece, i) => before(catalog, state, piece, workers(catalog, piece) > 1 ? (i ? -1.5 : 1.5) : 0, 1);
// Where dishes are taken off a station that somebody works at: beside them, not inside them.
export function pickUp(catalog, state, piece) {
  if (catalog.item(piece.item).hatch || !state.staff.some((h) => h.job === catalog.item(piece.item).team)) return null;
  return workers(catalog, piece) > 1 ? before(catalog, state, piece, 0, 3) : before(catalog, state, piece, -edge(catalog, piece), 1);
}

// ---------- places ----------
// The tables a server was given, as far as they still stand. Without any they look after all of them.
export const tablesOf = (catalog, state, h) => (hasArea(h) && h.tables.length ? state.placed.filter((p) => h.tables.includes(p.id)) : []);
const serves = (state, h, id) => !h.tables.length || h.tables.includes(id) || !state.placed.some((p) => h.tables.includes(p.id));
// The one of some tables that is closest to the middle of them.
function middle(tables) {
  const [x, y] = ['x', 'y'].map((k) => tables.reduce((sum, t) => sum + t[k], 0) / tables.length);
  const far = (t) => Math.hypot(t.x - x, t.y - y);
  return tables.reduce((a, b) => (a && far(a) <= far(b) ? a : b), null);
}
export const hasArea = (h) => h.job === 'serve';
// Servers have tables and a resting spot, makers have stations.
export const hasPlace = (h) => hasArea(h) || MAKERS.includes(h.job);
// So many seats one server keeps happy, measured with everybody else at hand.
export const comfort = (h) => 10 + h.skill;
// What a helper is like after so many trainings, for the team page.
export const perks = (catalog, state, h, skill = h.skill) => ({
  quick: Math.round((PACE[skill - 1] - 1) * 100), walk: Math.round((skill - 1) * STRIDE * 100), good: skill > 1 ? GOOD * 100 : 0, tip: skill - 1,
  carries: CARRY + trays(state) + skill - 1, seats: comfort({ skill }), wage: wageOf(catalog, { ...h, skill }),
});
// Servers used to have a square on the floor. Now it means the tables that stood in it.
function toTables(catalog, state, tables, square) {
  const all = state.placed.filter((p) => catalog.item(p.item).table);
  if (Array.isArray(tables)) return all.filter((p) => tables.includes(p.id)).map((p) => p.id);
  return !square ? [] : all.filter((p) => {
    const box = area(catalog, p);
    return Math.max(Math.abs(box.x + box.w / 2 - square.x), Math.abs(box.y + box.d / 2 - square.y)) <= square.r;
  }).map((p) => p.id);
}
export function toRest({ room }, at) {
  if (!at || ![at.x, at.y].every(Number.isFinite)) return null;
  return { x: Math.max(room.left, Math.min(room.w - 1, Math.round(at.x))), y: Math.max(room.top, Math.min(room.d - 1, Math.round(at.y))) };
}
// Whoever has a place of their own, set by hand.
export const placedBy = (h) => Boolean((hasArea(h) && (h.rest || h.tables.length)) || h.posts.length);
// Tables with seats that no server looks after. With nobody serving, that is Pip's job anyway.
export function uncovered(catalog, state) {
  const servers = state.staff.filter((h) => h.job === 'serve');
  if (!servers.length || servers.some((h) => !tablesOf(catalog, state, h).length)) return [];
  const used = new Set(seats(catalog, state.placed).map((s) => s.table));
  return state.placed.filter((p) => used.has(p.id) && !servers.some((h) => serves(state, h, p.id))).map((p) => p.id);
}

// Whether some server will bring this dish. Not when nobody looks after the table.
export function brought(catalog, state, { guest }) {
  const at = state.placed.find((p) => p.id === state.guests.find((g) => g.id === guest)?.table);
  return state.staff.some((h) => h.job === 'serve' && (!at || state.closing || serves(state, h, at.id)));
}

export function restaff(catalog, state, list) {
  Object.assign(state, { staff: [], resting: [] });
  for (const { id, job, best, skill, worked, tables, area: square, rest, posts, off, resting } of list) {
    const own = Array.isArray(posts) ? stationsOf(catalog, state, job).map((p) => p.id).filter((p) => posts.includes(p)) : [];
    state.staff.push(atWork(id, job, best, skill, [0, 0], worked, toTables(catalog, state, tables, square), toRest(catalog, rest), own));
    const h = state.staff.at(-1);
    [h.x, h.y] = home(catalog, state, h);
    h.off = off === true;
    // Everybody stays for the night, apart from those on a day off.
    if (!h.off && !resting) continue;
    h.away = 'home';
    if (h.off || (resting && !state.closed)) state.resting.push(state.staff.pop());
  }
}

// does: what the café lets a helper do (see cafe.js).
export function createStaff(catalog, state, { random, does }) {
  const find = (id) => crew(state).find((h) => h.id === id);
  const taken = (kind, what) => state.staff.some((h) => h.task?.kind === kind && Object.entries(what).every(([k, v]) => h.task[k] === v));
  const pace = (h) => PACE[h.skill - 1] * (h.best === h.job ? FAVOURITE : 1);
  // Also a place on the buffet that waits for its plate, see fair.js.
  const guest = (id) => does.guest(id);
  // Two on a plain tray, one more for every better tray and every training.
  const table = (id) => state.placed.find((p) => p.id === id);
  // Once the door is shut they all help out at every table, so nobody waits for the last dishes.
  const covers = (h, id) => Boolean(table(id)) && (state.closing || does.buffet(id) || serves(state, h, id));
  // Dishes on the stations for this server's tables.
  // What another server is on the way to fetch is theirs.
  const claimed = (h, r) => state.staff.some((o) => o !== h && o.task?.dishes?.includes(r));
  const mine = (h) => state.ready.filter((r) => (!guest(r.guest) || covers(h, guest(r.guest).table)) && !claimed(h, r));
  const carries = (h) => perks(catalog, state, h).carries;
  const ahead = (h) => h.path.reduce(([sum, x, y], [px, py]) => [sum + Math.hypot(px - x, py - y), px, py], [0, h.x, h.y])[0];

  // One hedgehog for every job, each somebody else. Whoever is made for a job applies for it,
  // and when all of those work here already, somebody from the longest queue does.
  function applicants() {
    const open = jobs(catalog, state).filter((j) => !(j === 'manage' && hasManager(state)));
    // Nobody works in two cafés.
    const names = new Set((state.cafes ?? [state]).flatMap((c) => crew(c).map((h) => h.id)));
    const hired = (id) => names.has(id);
    const free = catalog.helpers.filter((h) => !hired(h.id));
    for (let n = 0; free.length < open.length; n++) if (!hired(`more_${n}`)) free.push(catalog.helper(`more_${n}`));
    const queue = (job) => free.filter((h) => h.best === job);
    const picked = new Map(open.filter((j) => queue(j).length).map((j) => [j, queue(j)[0]]));
    for (const job of open.filter((j) => !picked.has(j))) {
      const left = free.filter((h) => ![...picked.values()].includes(h));
      picked.set(job, left.sort((a, b) => queue(b.best).length - queue(a.best).length)[0]);
    }
    return open.map((job) => ({ job, id: picked.get(job).id }));
  }

  const room = (h) => carries(h) - h.tray.length;
  // What goes on the tray: whole orders, first for guests who get something from it already, then for whoever
  // has waited longest and those who sit close to them.
  function load(h, at) {
    const all = mine(h).filter((r) => r.at === at);
    if (all.length <= room(h)) return all;
    const has = (g) => h.tray.some((d) => d.guest === g.id);
    const sits = [...new Set(all.map((r) => guest(r.guest)))].filter(Boolean).sort((a, b) => has(b) - has(a) || b.waited - a.waited);
    const [first] = sits;
    const order = first ? sits.sort((a, b) => has(b) - has(a) || Number(b === first) - Number(a === first) || way(catalog.room, first, a) - way(catalog.room, first, b)).map((g) => g.id) : [];
    return all.sort((a, b) => order.indexOf(a.guest) - order.indexOf(b.guest)).slice(0, room(h));
  }
  // Dishes on their way to a place: for whom, and in how many seconds.
  function coming(at) {
    const list = [];
    for (const m of state.staff) {
      const dishes = m.task?.kind === 'make' ? m.task.orders.filter(wanted) : MAKERS.includes(m.job) ? m.tray : [];
      if (!dishes.length) continue;
      const kitchen = kitchenAt(catalog.room, m.task?.kind === 'make' ? table(m.task.at) ?? m : m);
      const work = ahead(m) / SPEED + (m.task?.kind === 'make' ? m.left / pace(m) + (kitchen ? way(catalog.room, m, { x: kitchen.pass.x + 2, y: kitchen.pass.y + 1 }) / SPEED + THINK : 0) : 0);
      for (const d of dishes) if (guest(d.guest) && (kitchen ? does.hatchFor(guest(d.guest).table) : m.task?.at) === at) list.push({ guest: d.guest, time: work });
    }
    return list;
  }
  // Whether it is worth standing there a little longer.
  function stays(h, { at, dishes, stood = 0 }) {
    if (h.off) return false;
    const whose = new Set([...h.tray, ...dishes].map((d) => d.guest));
    if (dishes.length >= room(h) || [...whose].some((id) => guest(id) && late(guest(id)))) return false;
    // Not while somebody would like to order and nobody else has time for them.
    const idle = state.staff.some((s) => s !== h && s.job === 'serve' && !s.task);
    if (!idle && does.canOrder() && state.guests.some((g) => g.state === 'seated' && covers(h, g.table) && !taken('order', { guest: g.id }))) return false;
    // One of them is enough: whoever has stood there longest.
    const others = state.staff.filter((s) => s !== h && s.task?.kind === 'fetch' && s.task.at === at && (s.task.stood ?? 0) > stood && s.task.dishes.length < room(s));
    return coming(at).some((c) => !others.some((s) => covers(s, guest(c.guest).table)) && covers(h, guest(c.guest).table) && stood + c.time <= (whose.has(c.guest) ? WHOLE : WAIT));
  }
  // At the hatch several of them stand next to each other.
  function fetch(h, at) {
    const spot = isHatch(at) ? hatchSpot(h, { pass: does.find(at), row: does.find(at).y + 1 }) : does.frontOf(at);
    return { kind: 'fetch', at, to: spot, face: at, time: 0.4, dishes: load(h, at) };
  }
  function hatchSpot(h, { pass: { x, item }, row }) {
    return nearestFree(catalog.room, solid(catalog, state.placed), [x + (state.staff.indexOf(h) % catalog.item(item).size[0]), row]);
  }
  // Where a maker hands in what is on the tray: at the hatch of the kitchen they stand in.
  const handIn = (h) => kitchenAt(catalog.room, h) ?? (catalog.room.kitchen ? kitchenAt(catalog.room, { x: 0, y: catalog.room.kitchen.top }) : null);

  // Everything a server could do now, with the place and how long somebody has waited for it.
  function errands(h) {
    const list = [];
    // Somebody is on the way there already, but not a good deal closer than h.
    const theirs = (kind, what, to) => {
      const o = state.staff.find((s) => s !== h && s.task?.kind === kind && Object.entries(what).every(([k, v]) => s.task[k] === v));
      return o && !(o.path.length && way(catalog.room, o, to) > way(catalog.room, h, to) + CLOSER);
    };
    const waiting = h.tray.map((d) => guest(d.guest)).filter((g, i, all) => g?.state === 'waiting' && all.indexOf(g) === i);
    for (const g of waiting) list.push({ kind: 'bring', x: g.x, y: g.y, late: late(g), waited: g.waited, go: () => ({ kind: 'bring', guest: g.id, to: does.standAt({ id: g.table, seat: g.seat }), face: g.table, time: 0.4 }) });
    if (room(h) > 0) {
      // Whoever is on the way there already takes along what has come out since.
      for (const s of state.staff) if (s !== h && s.task?.kind === 'fetch') s.task.dishes = load(s, s.task.at);
      for (const at of new Set(mine(h).map((r) => r.at))) {
        const { x, y } = does.find(at);
        const longest = mine(h).filter((r) => r.at === at).map((r) => guest(r.guest)).filter(Boolean).sort((a, b) => b.waited - a.waited)[0];
        // The hatch is in the wall, people stand in front of it.
        list.push({ kind: 'fetch', at, x: x + 2, y: isHatch(at) ? y + 1 : y, late: longest ? late(longest) : 0, waited: longest?.waited ?? 0, go: () => fetch(h, at) });
      }
    }
    if (does.canOrder()) {
      for (const g of state.guests) if (g.state === 'seated' && covers(h, g.table) && !theirs('order', { guest: g.id }, g)) list.push({ kind: 'order', table: g.table, x: g.x, y: g.y, late: late(g), waited: g.waited, go: () => ({ kind: 'order', guest: g.id, to: does.standAt({ id: g.table, seat: g.seat }), face: g.table, time: TALK }) });
    }
    for (const id of Object.keys(state.tables).map(Number)) {
      if (!covers(h, id) || theirs('tidy', { table: id }, table(id))) continue;
      const { x, y } = table(id);
      list.push({ kind: 'tidy', table: id, x, y, late: 0, go: () => ({ kind: 'tidy', table: id, to: does.standAt({ id }), face: id, time: TALK }) });
    }
    return list;
  }

  // First what matters most, and then whatever lies on the way there: a second order, coins on the next table,
  // or a dish for somebody else. So a server walks a round instead of coming back for every single thing.
  function serve(h) {
    // What somebody else with nothing to do is closer to is theirs.
    const free = state.staff.filter((s) => s !== h && s.job === 'serve' && !s.task && !s.tray.length && !s.away && !s.off);
    // Only if they would do it: the table is one of theirs, or a dish there is for one.
    const would = (s, v) => (v.kind === 'fetch' ? mine(s).some((r) => r.at === v.at) : covers(s, v.table));
    const closer = (v, far) => v.kind !== 'bring' && free.some((s) => would(s, v) && way(catalog.room, s, v) < far - 0.5);
    const list = errands(h).map((v) => ({ ...v, far: way(catalog.room, h, v) })).filter((v) => !closer(v, v.far));
    const best = (some, cost) => some.toSorted((a, b) => cost(a) - cost(b))[0];
    // Of those who have waited too long, not always the closest one, or somebody far away would wait for ever.
    const overdue = (v) => v.far - v.waited * AGE;
    const detour = (v, to) => v.far + way(catalog.room, v, to) - to.far;
    const carried = list.filter((v) => v.kind === 'bring');
    const hurry = carried.filter((v) => v.late);
    let main;
    if (carried.length) {
      main = hurry.length ? best(hurry, overdue) : best(carried, (v) => v.far);
      const more = hurry.length ? null : best(list.filter((v) => v.kind === 'fetch' && detour(v, main) <= FILL), (v) => v.far);
      main = more ?? main;
    } else {
      h.tray = [];
      const slow = list.filter((v) => v.late);
      main = slow.length ? best(slow, overdue) : best(list, (v) => v.far + LATER[v.kind]);
    }
    if (!main) return null;
    // Straight there when somebody has waited very long.
    const near = hurry.length || (main.late && main.waited > STRAIGHT) ? [] : list.filter((v) => v !== main && v.far <= main.far && detour(v, main) <= DETOUR);
    const task = (best(near, (v) => v.far) ?? main).go();
    // Taken over from somebody further away.
    for (const s of state.staff) if (s !== h && s.task && ((task.kind === 'order' && s.task.kind === 'order' && s.task.guest === task.guest) || (task.kind === 'tidy' && s.task.kind === 'tidy' && s.task.table === task.table))) Object.assign(s, { task: null, path: [], think: 0 });
    return task;
  }

  function next(h) {
    // Before a day off only what is in their hands already.
    if (h.job === 'serve' && !h.off) return serve(h);
    // What is made in a kitchen goes out through its hatch.
    const out = MAKERS.includes(h.job) && h.tray.length ? handIn(h) : null;
    if (out) return { kind: 'pass', at: out.pass.id, to: hatchSpot(h, out), dir: out.dir, face: out.pass.id, time: 0.4 };
    // Whoever has only just got another job still carries something.
    const carried = h.tray.map((d) => guest(d.guest)).find((g) => g?.state === 'waiting');
    if (carried) return { kind: 'bring', guest: carried.id, to: does.standAt({ id: carried.table, seat: carried.seat }), face: carried.table, time: 0.4 };
    h.tray = [];
    if (h.off) return null;
    return h.job === 'manage' ? manage(h) : make(h);
  }

  // How far a finished dish has to be carried. From a kitchen it only counts to the hatch on that floor.
  function fromStation(piece, g) {
    const kitchen = kitchenAt(catalog.room, piece);
    return way(catalog.room, kitchen ? { x: hatches(catalog.room)[kitchen.floor].x + 2, y: hatches(catalog.room)[kitchen.floor].y + 1 } : piece, g);
  }

  // An order belongs to the station closest to its guest. When everybody there is busy, a maker
  // somewhere else helps out, without running over. Which order first: the longer the wait and the shorter the way, the sooner.
  function make(h) {
    const open = places(catalog, state, h.job).filter(({ piece, i }) => !state.staff.some((s) => s.task?.kind === 'make' && s.task.at === piece.id && s.task.place === i) && mayWork(catalog, state, h, piece));
    const others = state.staff.filter((s) => s !== h && s.job === h.job);
    const free = others.some((s) => !s.task && !s.tray.length);
    // Seconds until somebody could start at a station: what they are doing now, and the way there.
    const until = (s, piece) => (!mayWork(catalog, state, s, piece) ? Infinity : s.task?.kind === 'make' ? s.left / pace(s) + SOON : s.task || s.tray.length ? SOON : 0) + way(catalog.room, s, piece) / SPEED;
    const choices = [];
    for (const order of does.unmade()) {
      const { station } = catalog.recipe(order.recipe);
      const g = guest(order.guest);
      const staffed = stationsOf(catalog, state, h.job).filter((p) => catalog.station(p.item) === station && state.staff.some((s) => mayWork(catalog, state, s, p)));
      const all = chosenFor(catalog, state, g, staffed).map((piece) => ({ piece, away: fromStation(piece, g), walk: way(catalog.room, h, piece) }));
      const [place] = open.filter((p) => all.some((a) => a.piece === p.piece)).map((p) => ({ ...p, ...all.find((a) => a.piece === p.piece) })).sort((a, b) => a.away + a.walk - b.away - b.walk || a.i - b.i);
      if (!place) continue;
      const mine = until(h, place.piece);
      // Whoever could start sooner at this station does it.
      if (others.some((s) => until(s, place.piece) < mine - 0.2 && (!s.task || g.waited < PATIENT))) continue;
      const [close] = all.sort((a, b) => a.away - b.away);
      if (place.away > close.away + 1 && g.waited < PATIENT) {
        // Full, and until when.
        const at = state.staff.filter((s) => s.task?.kind === 'make' && s.task.at === close.piece.id).map((s) => s.left / pace(s));
        const busy = at.length < workers(catalog, close.piece) ? 0 : Math.min(...at);
        // Not worth it when the closest station is free again before that, or somebody starts there any moment.
        if (Math.max(busy, until(h, close.piece)) < mine || (busy < SOON && others.some((s) => until(s, close.piece) < SOON * 2))) continue;
      }
      choices.push({ order, ...place, may: all.map((a) => a.piece), cost: place.away + place.walk - g.waited * AGE });
    }
    const [first] = choices.sort((a, b) => a.cost - b.cost);
    if (!first) return null;
    const { piece, i } = first;
    const station = catalog.station(piece.item);
    // Others of its kind come along, those that belong to another station only when nobody is free to make them there.
    const same = choices.filter((c) => c !== first && catalog.station(c.piece.item) === station && (c.piece === piece || (!free && c.may.includes(piece)))).sort((a, b) => Number(b.piece === piece) - Number(a.piece === piece));
    const orders = [first, ...same].map((c) => c.order).slice(0, does.batch(station));
    return { kind: 'make', orders, at: piece.id, place: i, to: atMiddle(catalog, state, piece, i) ?? does.frontOf(piece.id), dir: (piece.dir + 2) % 4, face: piece.id, time: MAKE * (1 + MORE * (orders.length - 1)) };
  }

  // ---------- the manager ----------
  // How much is waiting for each team.
  function piles() {
    const waiting = does.unmade();
    const forTeam = (job) => waiting.filter((o) => catalog.item(catalog.recipe(o.recipe).station).team === job && !full(catalog, state, catalog.recipe(o.recipe).station, waiting)).length;
    return { ...Object.fromEntries(MAKERS.map((job) => [job, forTeam(job)])), serve: state.ready.filter((r) => !claimed(null, r)).length + (does.canOrder() ? state.guests.filter((g) => g.state === 'seated' && !taken('order', { guest: g.id })).length : 0) };
  }
  // Somebody with nothing to do, from a team that keeps at least one, and where they are needed.
  // Whoever was given a place stays there, and no table may end up without a server.
  function transfer() {
    const [job, n] = Object.entries(piles()).sort((a, b) => b[1] - a[1])[0];
    const size = (team) => state.staff.filter((h) => h.job === team && !h.off).length;
    const free = state.staff.filter((h) => !['manage', job].includes(h.job) && !h.off && !h.away && !h.task && h.idle > 4 && h.since > SETTLE && size(h.job) > 1 && !placedBy(h)
      && (h.job !== 'serve' || !uncovered(catalog, { ...state, staff: state.staff.filter((s) => s !== h) }).length));
    return n >= PILE && free.length ? { who: (free.find((h) => h.best === job) ?? free[0]).id, job } : null;
  }
  // Somebody new, when a pile stays although nobody is free, and the café can pay for it.
  function recruit() {
    const [job, n] = Object.entries(piles()).sort((a, b) => b[1] - a[1])[0];
    const wages = state.staff.reduce((sum, h) => sum + wageOf(catalog, h), catalog.wage + state.resting.reduce((sum, h) => sum + wageOf(catalog, h) * HALF, 0));
    const team = state.staff.filter((h) => h.job === job);
    // Everybody has something to do, nobody has only just come, and there are seats enough for one more server.
    const settled = team.every((h) => h.task && h.since >= SETTLE) && (job !== 'serve' || team.length < seats(catalog, state.placed).length / SEATS);
    return n >= CROWD && settled && fee() + ASIDE <= state.coins && wages <= Math.max(state.last?.earned ?? 0, state.today.earned) * PAYROLL ? job : null;
  }
  const trainee = () => state.staff.filter((h) => TRAINING[h.skill - 1] * PLENTY + ASIDE <= state.coins).sort((a, b) => a.skill - b.skill)[0];
  const near = (h, who, task) => ({ ...task, who, to: nearestFree(catalog.room, solid(catalog, state.placed), [Math.round(find(who).x) + (h.id === who ? 0 : 2), Math.round(find(who).y)]), time: 2 });

  function manage(h) {
    const { managing } = state;
    if (managing.stock && does.running().length) {
      const pantry = state.placed.find((p) => catalog.item(p.item).store);
      if (pantry) return { kind: 'stock', at: pantry.id, face: pantry.id, to: does.frontOf(pantry.id), time: 3 };
    }
    if (managing.guests && !state.closed) {
      const seek = state.guests.find((g) => g.state === 'asking');
      if (seek) return { kind: 'seat', guest: seek.id, to: does.standAt({ id: seek.table, seat: seek.seat }), face: seek.table, time: TALK };
      const sad = state.guests.filter((g) => g.state === 'waiting' && !g.soothed && does.late(g)).sort((a, b) => b.waited - a.waited)[0];
      if (sad) return { kind: 'soothe', guest: sad.id, to: does.standAt({ id: sad.table, seat: sad.seat }), face: sad.table, time: TALK };
    }
    const move = managing.move && !state.closed && transfer();
    if (move) return near(h, move.who, { kind: 'move', job: move.job });
    const job = managing.hire && !state.closed && !state.closing && recruit();
    const { door } = catalog.room;
    if (job) return { kind: 'hire', job, to: nearestFree(catalog.room, solid(catalog, state.placed), [door.x + 2, door.y + 1]), dir: 1, time: 3 };
    const next = managing.train && trainee();
    return next ? near(h, next.id, { kind: 'train' }) : null;
  }

  const wanted = (o) => guest(o.guest)?.state === 'waiting' && guest(o.guest).wants.includes(o.recipe);

  function stillThere(h, { kind, guest: id, table, at, orders, who }) {
    if (kind === 'stock') return state.placed.some((p) => p.id === at);
    if (kind === 'hire') return true;
    if (kind === 'pass') return Boolean(handIn(h));
    if (kind === 'seat') return guest(id)?.state === 'asking';
    if (kind === 'soothe') return guest(id)?.state === 'waiting' && !guest(id).soothed;
    if (kind === 'move' || kind === 'train') return Boolean(find(who));
    if (kind === 'make') return orders.some(wanted) && state.placed.some((p) => p.id === at);
    if (kind === 'fetch') return mine(h).some((r) => r.at === at);
    if (kind === 'order') return guest(id)?.state === 'seated' && does.canOrder();
    if (kind === 'bring') return guest(id)?.state === 'waiting';
    return Boolean(state.tables[table]);
  }

  function finish(h, { kind, guest: id, table, at, orders, who, job }) {
    const did = (what) => { state.deeds[what] = (state.deeds[what] ?? 0) + 1; };
    if (kind === 'stock') for (const stock of does.running()) if (does.order(stock).ok) did('crates');
    if (kind === 'seat' && does.reseat(guest(id), h)) did('seated');
    if (kind === 'soothe') {
      does.soothe(guest(id));
      did('soothed');
    }
    if (kind === 'move') {
      // Busy again by now? Then whoever else is free.
      const go = find(who).task ? transfer() : { who, job };
      if (go) {
        setJob(go.who, go.job);
        did('moved');
      }
    }
    if (kind === 'train' && train(who).ok) did('trained');
    if (kind === 'hire') {
      const { ok, id: fresh } = hire(job);
      if (ok) {
        did('hired');
        does.say('boss_hired', { name: catalog.helper(fresh).name, job: catalog.text(`job_${job}`).toLowerCase() });
      }
    }
    if (kind === 'pass') {
      // Each dish goes to the room its guest sits in.
      state.ready.push(...h.tray.filter((d) => guest(d.guest)?.state === 'waiting').map((d) => ({ ...d, at: does.hatchFor(guest(d.guest).table) })));
      h.tray = [];
    }
    if (kind === 'make') for (const order of orders.filter(wanted)) {
      const good = h.skill > 1 && random() < GOOD;
      const dish = { ...order, quality: good ? 'good' : 'fine', tip: h.skill - 1 };
      // Outside a kitchen it stays on the station, and a server takes it from there.
      if (kitchenAt(catalog.room, state.placed.find((p) => p.id === at))) h.tray.push(dish);
      else state.ready.push({ ...dish, at });
    }
    if (kind === 'fetch') {
      const dishes = load(h, at);
      state.ready = state.ready.filter((r) => !dishes.includes(r));
      h.tray.push(...dishes.map(({ at: _, ...dish }) => dish));
    }
    if (kind === 'order') does.takeOrder(guest(id), h);
    if (kind === 'bring') {
      // Everything for the buffet is put down at once.
      const here = h.tray.filter((d) => d.guest === id || (guest(id).plate && guest(d.guest)?.plate && guest(d.guest).table === guest(id).table));
      for (const dish of here) does.serve(guest(dish.guest), dish, h);
      h.tray = h.tray.filter((d) => !here.includes(d));
    }
    if (kind === 'tidy') does.collect(table, h);
    // Coins on the table come along with whatever else is done there.
    const here = guest(id)?.table;
    if (['order', 'bring'].includes(kind) && state.tables[here]) does.collect(here, h);
  }

  // Out through the door, for a day off.
  function goHome(h) {
    const { door } = catalog.room;
    does.route(h, [door.x, door.y + 1]);
    h.path.push(does.outside);
    h.away = 'going';
  }
  function gone(h) {
    Object.assign(h, { away: 'home', path: [], tray: [], moving: false });
    if (!h.off) return;
    state.staff = state.staff.filter((s) => s !== h);
    state.resting.push(h);
  }
  // On the way in or out. Nobody has time for anything else then.
  function pass(h, dt) {
    if (h.away === 'home' || (h.wait -= dt) > 0) return;
    h.moving = true;
    does.walk(h, SPEED * (1 + (h.skill - 1) * STRIDE) * dt);
    if (h.path.length) return;
    if (h.away === 'going') return gone(h);
    Object.assign(h, { away: null, moving: false, think: 0 });
  }

  function step(h, dt) {
    // Whoever was here at any time today is paid for the day.
    if (h.away) return pass(h, dt);
    if (!state.closed) h.worked = true;
    h.since += dt;
    h.moving = h.path.length > 0;
    // On the way to something. Whoever only goes back to their place looks round as they walk.
    const on = () => does.walk(h, SPEED * (1 + (h.skill - 1) * STRIDE) * dt);
    if (h.moving && (h.task || h.think > dt)) {
      h.think -= dt;
      return on();
    }
    if (h.task) {
      if (!stillThere(h, h.task)) h.task = null;
      else {
        does.lookAt(h, h.task.face);
        if (h.task.kind === 'fetch') {
          h.task.dishes = load(h, h.task.at);
          if (stays(h, h.task)) {
            h.task.stood = (h.task.stood ?? 0) + dt;
            return undefined;
          }
        }
        // At a station always with the back to the room.
        h.dir = h.task.dir ?? h.dir;
        if ((h.left -= dt * pace(h) * (h.task.kind === 'make' ? heat(catalog, state) : 1)) > 0) return undefined;
        const { task } = h;
        h.task = null;
        finish(h, task);
      }
      h.think = 0;
      return undefined;
    }
    if ((h.think -= dt) > 0) return undefined;
    h.think = THINK;
    h.task = next(h);
    if (h.task && !h.task.to) h.task = null;
    if (h.task) {
      h.idle = 0;
      h.left = h.task.time;
      return does.route(h, h.task.to);
    }
    if (h.off) return goHome(h);
    h.idle += THINK;
    if (h.moving) return on();
    const to = home(catalog, state, h);
    if (h.idle > 1.5 && to && Math.hypot(h.x - to[0], h.y - to[1]) > 0.5) return does.route(h, to);
    if (h.idle > 1.5) h.dir = 0;
    return undefined;
  }

  function train(id) {
    const h = find(id);
    const cost = TRAINING[h.skill - 1];
    if (!cost) return no('trained');
    if (state.coins < cost) return no('coins_short');
    state.coins -= cost;
    state.today.spent += cost;
    h.skill++;
    return yes();
  }

  function setJob(id, job) {
    const h = find(id);
    if (h.job === job || (job === 'manage' && hasManager(state))) return;
    Object.assign(h, { job, posts: [], since: 0 });
    if (h.away) return;
    Object.assign(h, { task: null, path: [], think: 0, idle: 0 });
    // Between two cells nobody can find the way.
    [h.x, h.y] = nearestFree(catalog.room, solid(catalog, state.placed), [h.x, h.y]);
  }

  // On a cell again, to go on from there.
  function settle(h) {
    if (h.away) return;
    [h.x, h.y] = nearestFree(catalog.room, solid(catalog, state.placed), [h.x, h.y]);
    h.path = [];
    if (h.task) does.route(h, h.task.to);
  }

  // on: whether somebody works. Off, they finish what they hold and leave. On again, they come the next morning.
  function setShift(id, on) {
    const h = find(id);
    h.off = !on;
    if (state.resting.includes(h)) {
      if (!on || !state.closed) return;
      state.resting = state.resting.filter((s) => s !== h);
      state.staff.push(h);
    } else if (on) {
      if (h.away !== 'going') return;
      // Nearly out already, so back in through the door.
      const { door } = catalog.room;
      if (h.path.length < 2) return Object.assign(h, { away: 'coming', path: [[door.x, door.y + 1]] });
      h.away = null;
      settle(h);
    } else if (absent(h)) gone(h);
    // What they had not begun is for the others.
    else if (h.task && h.path.length && !['bring', 'pass'].includes(h.task.kind)) Object.assign(h, { task: null, path: [], think: 0 });
  }
  // A new day: whoever had a day off comes in through the door, the others are here already.
  function arrive() {
    for (const h of state.staff.filter((s) => s.off)) gone(h);
    const back = state.resting.filter((h) => !h.off);
    state.resting = state.resting.filter((h) => h.off);
    state.staff.push(...back);
    const { door } = catalog.room;
    const [x, y] = does.outside;
    const coming = state.staff.filter((s) => s.away);
    for (const [i, h] of coming.entries()) Object.assign(h, { away: 'coming', wait: (i + 1) * Math.min(APART, WITHIN / coming.length), x, y, dir: 3, path: [[door.x, door.y + 1]], task: null, tray: [], idle: 0 });
  }

  // The first ones cost more and more, after that the price stays.
  const fee = () => catalog.fees[Math.min(crew(state).length, catalog.fees.length - 1)];
  // Somebody new for a job, which they will always like best.
  function hire(job) {
    if (!state.size) return no('needs_building');
    const price = fee();
    const id = applicants().find((a) => a.job === job)?.id;
    if (!id) return no('one_manager');
    if (state.coins < price) return no('coins_short');
    state.coins -= price;
    state.today.spent += price;
    const { door } = catalog.room;
    state.staff.push(atWork(id, job, job, 1, nearestFree(catalog.room, solid(catalog, state.placed), [door.x, door.y + 1])));
    state.did.hire = true;
    return { ok: true, id };
  }

  return {
    jobs: () => jobs(catalog, state),
    wage: (id) => wageOf(catalog, find(id)),
    // Half of it for a day off, however long the day is.
    wages: () => Math.round(crew(state).reduce((sum, h) => sum + (h.worked ? wageOf(catalog, h) : 0), 0) * Math.max(1, state.clock / SHIFT)
      + state.resting.reduce((sum, h) => sum + (h.worked || state.closed ? 0 : wageOf(catalog, h) * HALF), 0)),
    step(dt) {
      for (const h of [...state.staff]) step(h, dt);
    },
    // Everybody puts down what they are doing.
    stop() {
      for (const h of state.staff) Object.assign(h, { path: [], task: null, tray: [], idle: 0, away: h.away === 'home' ? 'home' : null });
    },
    newDay() {
      for (const h of crew(state)) Object.assign(h, { worked: false, idle: 0 });
    },
    carries: (id) => carries(find(id)),
    // Which tables a server looks after, none for all of them.
    setTables(id, tables) {
      const h = find(id);
      h.tables = tables;
      if (['order', 'tidy'].includes(h.task?.kind)) Object.assign(h, { task: null, path: [] });
      settle(h);
    },
    // Where a server waits, null for wherever it is good.
    setRest(id, at) {
      const h = find(id);
      const spot = toRest(catalog, at);
      h.rest = spot && toRest(catalog, Object.fromEntries(nearestFree(catalog.room, solid(catalog, state.placed), [spot.x, spot.y]).map((v, i) => ['xy'[i], v])));
      settle(h);
    },
    // At which stations somebody works, none for all of them.
    setPosts(id, posts) {
      const h = find(id);
      h.posts = posts;
      const piece = h.task?.kind === 'make' && state.placed.find((p) => p.id === h.task.at);
      if (piece && !mayWork(catalog, state, h, piece)) h.task = null;
      settle(h);
    },
    covers(id) {
      const here = seats(catalog, state.placed).filter((s) => serves(state, find(id), s.table));
      return { tables: new Set(here.map((s) => s.table)).size, seats: here.length };
    },
    applicants,
    fee,
    hire,
    train,
    setJob,
    setShift,
    arrive,
  };
}
