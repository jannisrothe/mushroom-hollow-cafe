// Keeps the café in the browser. A save that can't be read is put aside, never thrown away.
import { packFair, unpackFair } from './fair.js';
import { unpackFeasts } from './feasts.js';
import { unpackQuests } from './quests.js';
import { unpackRequests } from './requests.js';
import { cutOff, inside, problem, solid } from './grid.js';
import { nearestFree } from './path.js';
import { local } from './places.js';
import { MAKERS, crew, jobs, restaff, toTeam } from './staff.js';
import { owning } from './layout.js';
import { GREEN } from './pictures.js';
import { newState } from './state.js';
import { unpackCovers } from './covers.js';
import { unpackVisitors } from './visitors.js';
import { unpackSupply } from './supply.js';

const KEY = 'mushroom-hollow';
const ASIDE = 'mushroom-hollow-aside';
// More than anybody can pay for. It only keeps a damaged save from building for ever.
const MOST = { rooms: 200, sites: 1000 };
const PLACE = /^(hollow|lake|site_[1-9]\d*)$/;
export const DEEDS = ['crates', 'soothed', 'seated', 'moved', 'hired', 'trained'];

// Guests go home when the page closes, so give back what they had ordered and take what they owed.
function pack(catalog, state) {
  const all = structuredClone(state);
  for (const saved of [all, ...all.others]) tidy(catalog, all, saved);
  return all;
}

// all: with the coins. saved: one of the cafés, the one Pip is in or another.
function tidy(catalog, all, saved) {
  const pay = (coins) => {
    all.coins += coins;
    saved.today.earned += coins;
  };
  if (saved.place === 'hollow') {
    packFair(catalog, all.fair, saved.guests, saved.stock);
    // Whoever has to come once more needs an open door.
    if (all.fair.run) saved.closing = all.fair.run.come >= all.fair.run.guests;
  }
  for (const g of saved.guests) {
    for (const r of g.wants) for (const s of catalog.recipe(r).uses) saved.stock[s]++;
    pay(g.pay);
  }
  for (const list of Object.values(saved.tables)) for (const t of list) pay(t.coins);
  // A special guest comes again.
  const special = saved.guests.find((g) => catalog.guest(g.who).special?.gift && g.state !== 'leaving');
  if (special) all.visit.who = special.who;
  // What is being carried in comes again after the reload.
  if (Object.keys(saved.courier?.crates ?? {}).length) saved.deliveries.unshift({ left: 0, crates: saved.courier.crates });
  const plain = ({ id, job, best, skill, worked, tables, rest, posts, off }) => ({ id, job, best, skill, worked, tables, rest, posts, off });
  Object.assign(saved, { courier: null, guests: [], tables: {}, ready: [], staff: saved.staff.map(plain), resting: saved.resting.map(plain) });
  saved.pip = { x: Math.round(saved.pip.x), y: Math.round(saved.pip.y), dir: saved.pip.dir, path: [], tray: [] };
}

function readable(raw) {
  const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
  return isObject(raw) && Number.isFinite(raw.coins) && Number.isFinite(raw.renown) && isObject(raw.stock) && isObject(raw.storeroom)
    && ['placed', 'recipes', 'upgrades', 'owned', 'deliveries', 'fresh'].every((k) => Array.isArray(raw[k]));
}

// The other cafés in a save that make sense: each in a place of its own, and one of all of them in the hollow.
function othersOf(raw) {
  if (!raw.upgrades.includes('lake_cafe') || raw.size !== 3) return [];
  // There used to be only one, without a list.
  const list = (Array.isArray(raw.others) ? raw.others : [raw.away]).filter((c) => c !== null && typeof c === 'object' && readable({ ...raw, ...c }))
    .map((c) => ({ ...c, place: c.place ?? (raw.place === 'lake' ? 'hollow' : 'lake') }));
  const here = PLACE.test(raw.place) ? raw.place : 'hollow';
  const others = list.filter((c, i) => PLACE.test(c.place) && c.place !== here && list.findIndex((x) => x.place === c.place) === i);
  return here === 'hollow' || others.some((c) => c.place === 'hollow') ? others : [];
}

// Where the rooms and kitchens are. Whether that can be is looked at in plan.js.
function spotsOf(raw) {
  const list = (v) => Array.isArray(v) && v.length <= MOST.rooms && v.every((s) => Array.isArray(s) && s.length === 2 && s.every((n) => Number.isInteger(n) && Math.abs(n) <= MOST.rooms));
  return list(raw?.rooms) && list(raw?.kitchens) ? { rooms: raw.rooms, kitchens: raw.kitchens } : null;
}

// Checks every field, because a pasted code can hold anything.
// before: the cafés read so far, when this is another one. They all have one storeroom.
function unpack(all, raw, before = []) {
  const [main] = before;
  const size = all.rooms[raw.size] ? raw.size : 0;
  const others = main ? [] : othersOf(raw);
  const place = main || others.length ? (PLACE.test(raw.place) ? raw.place : 'hollow') : 'hollow';
  const rooms = size === 3 && Number.isInteger(raw.rooms) && raw.rooms > 0 ? Math.min(MOST.rooms, raw.rooms) : 0;
  const kitchens = Math.min(rooms + Number(place === 'hollow' && size === 3), Number.isInteger(raw.kitchens) && raw.kitchens > 0 ? raw.kitchens : 0);
  const spots = spotsOf(raw.spots);
  const hatches = Object.fromEntries(Object.entries(raw.hatches ?? {}).filter(([id, x]) => /^(hatch|(hatch|pass)_\d{1,3})$/.test(id) && Number.isInteger(x)));
  const catalog = { ...all, room: all.roomFor({ place, size, upgrades: raw.upgrades, rooms, kitchens, spots, hatches }) };
  const fresh = newState(catalog);
  const isObject = (v) => v !== null && typeof v === 'object';
  const count = (v, fallback = 0) => (Number.isInteger(v) && v >= 0 ? v : fallback);
  const known = (id) => catalog.items.find((i) => i.id === id);
  // The shelf that ordered by itself is no more: here are the coins for it.
  const back = raw.upgrades.includes('standing_order') ? 260 : 0;
  const cooked = (id) => catalog.recipes.some((r) => r.id === id);
  const counts = (v) => Object.fromEntries(Object.entries(isObject(v) ? v : {}).filter(([id, n]) => cooked(id) && count(n)));
  const liked = (v) => Object.fromEntries(Object.entries(isObject(v) ? v : {}).filter(([id, n]) => catalog.guests.some((g) => g.id === id) && count(n)));
  const look = (kind) => (catalog.items.some((i) => i[kind] && i[kind] === raw[kind]) ? raw[kind] : fresh[kind]);
  const state = {
    ...fresh,
    place,
    rooms,
    kitchens,
    spots,
    hatches,
    supply: unpackSupply(catalog, raw),
    sites: raw.upgrades.includes('lake_cafe') ? Math.min(MOST.sites, count(raw.sites)) : 0,
    coins: Math.max(0, raw.coins) + back,
    // Level 7 used to start at 118. Nobody loses it.
    renown: !raw.feast && raw.renown >= 118 ? Math.max(128, raw.renown) : Math.max(0, raw.renown),
    day: count(raw.day) || 1,
    // Older cafés get three days to make their seats nicer.
    spared: Number.isInteger(raw.spared) ? raw.spared : Math.max(fresh.spared, count(raw.day) + 2),
    clock: Number.isFinite(raw.clock) ? Math.max(0, raw.clock) : 0,
    closed: raw.closed === true,
    closing: raw.closing === true,
    size,
    off: raw.off?.filter?.((id) => cooked(id) && raw.recipes.includes(id)) ?? [],
    prices: Object.fromEntries(Object.entries(isObject(raw.prices) ? raw.prices : {}).filter(([id, p]) => cooked(id) && ['low', 'high'].includes(p))),
    mood: Number.isFinite(raw.mood) ? Math.max(0, Math.min(100, raw.mood)) : fresh.mood,
    news: catalog.news.some((n) => n.id === raw.news) ? raw.news : null,
    asked: counts(raw.asked),
    sold: counts(raw.sold),
    last: isObject(raw.last) ? { ...Object.fromEntries(['day', 'served', 'earned', 'spent', 'wages'].map((k) => [k, count(raw.last[k])])), sold: counts(raw.last.sold), seen: raw.last.seen === true } : null,
    steps: count(raw.steps),
    did: isObject(raw.did) ? raw.did : {},
    notesOff: raw.notesOff === true,
    hushed: raw.hushed?.filter?.((key) => typeof key === 'string') ?? [],
    copied: count(raw.copied),
    today: Object.fromEntries(Object.keys(fresh.today).map((k) => [k, k === 'sold' ? counts(raw.today?.sold) : count(raw.today?.[k])])),
    // Older saves know fewer ingredients.
    stock: Object.fromEntries(Object.keys(catalog.stock).map((k) => [k, k in raw.stock ? count(raw.stock[k]) : 10])),
    used: Object.fromEntries(Object.entries(isObject(raw.used) ? raw.used : {}).filter(([k, n]) => Object.hasOwn(catalog.stock, k) && Number.isFinite(n) && n > 0)),
    deeds: Object.fromEntries(Object.entries(isObject(raw.deeds) ? raw.deeds : {}).filter(([k, n]) => DEEDS.includes(k) && count(n))),
    deliveries: raw.deliveries.filter((d) => Number.isFinite(d?.left)).map(({ left, stock, crates }) => ({ left: Math.max(0, left), crates: Object.fromEntries(Object.entries(isObject(crates) ? crates : { [stock]: 1 }).filter(([k, n]) => Object.hasOwn(catalog.stock, k) && count(n))) })).filter((d) => Object.keys(d.crates).length),
    friends: liked(raw.friends),
    // Older saves only know the chats.
    hearts: liked(raw.hearts ?? raw.friends),
    evenings: Object.fromEntries(catalog.evenings.stories.filter(({ who }) => count(raw.evenings?.[who]?.done)).map(({ who, evenings }) => {
      const { done, leans } = raw.evenings[who];
      const ends = Object.keys(evenings.at(-1).endings);
      return [who, { done, leans: Array.isArray(leans) ? leans.filter((l) => ends.includes(l)) : [] }];
    })),
    stayed: count(raw.stayed),
    ...unpackFeasts(catalog, raw, fresh),
    fair: unpackFair(catalog, raw, catalog.festivals.some((f) => f.buffet && f.id === raw.feast?.today)),
    ...unpackQuests(catalog, raw),
    requests: unpackRequests(catalog, raw),
    visitors: unpackVisitors(catalog, raw),
    // Big trays used to come first, so whoever has them has the tray before them too.
    upgrades: [...new Set([...raw.upgrades.filter(known), ...(raw.upgrades.includes('big_trays') ? ['long_tray'] : [])])],
    owned: raw.owned.filter(known),
    recipes: [...new Set([...fresh.recipes, ...raw.recipes.filter((id) => catalog.recipes.some((r) => r.id === id))])],
    fresh: raw.fresh.filter((g) => ['team', 'menu', 'books', 'feasts'].includes(g) || catalog.items.some((i) => i.group === g)),
    outfit: raw.owned.includes(raw.outfit) && known(raw.outfit)?.outfit ? raw.outfit : null,
    uniform: raw.uniform === GREEN || (raw.owned.includes(raw.uniform) && known(raw.uniform)?.outfit) ? raw.uniform : null,
    managing: Object.fromEntries(Object.entries(fresh.managing).map(([k, on]) => [k, // Training used to be off until somebody asked for it.
      typeof raw.managing?.[k] === 'boolean' && (k !== 'train' || 'hire' in raw.managing) ? raw.managing[k] : on])),
    floor: look('floor'),
    wallpaper: look('wallpaper'),
    covers: unpackCovers(catalog, raw),
    storeroom: main?.storeroom ?? Object.fromEntries(Object.entries(raw.storeroom).filter(([id, n]) => known(id)?.layer && !known(id).hatch && count(n))),
    placed: [],
  };
  const store = (id) => { state.storeroom[id] = (state.storeroom[id] ?? 0) + 1; };
  const ids = new Set(before.flatMap((c) => c.placed.map((p) => p.id)));
  const sound = (p, seen) => count(p.id) && [p.x, p.y].every(Number.isInteger) && [0, 1, 2, 3].includes(p.dir) && !seen.has(p.id);
  const pieces = raw.placed.filter((p) => known(p?.item)?.layer && !known(p.item).hatch).map(({ id, item, x, y, dir, on }) => ({ id, item, x, y, dir, on: on ?? null }));
  // Table-top things last, once their tables stand.
  const inOrder = pieces.toSorted((a, b) => Number(a.on !== null) - Number(b.on !== null));
  // Whether everybody gets everywhere is looked at once, for all of it. Only if not, piece by piece.
  function furnish(ways) {
    const [seen, left] = [new Set(ids), []];
    state.placed = [];
    for (const piece of inOrder) {
      if (!sound(piece, seen) || problem(catalog, state.placed, piece, ways)) left.push(piece.item);
      else {
        state.placed.push(piece);
        seen.add(piece.id);
      }
    }
    return left;
  }
  const quick = furnish(false);
  (cutOff(catalog, state.placed).length ? furnish(true) : quick).forEach(store);
  state.nextId = Math.max(count(raw.nextId), before.at(-1)?.nextId ?? 1, ...state.placed.map((p) => p.id + 1));
  const { x, y, dir } = raw.pip ?? {};
  const at = Number.isInteger(x) && Number.isInteger(y) && inside(catalog.room, x, y) ? [x, y] : [fresh.pip.x, fresh.pip.y];
  [state.pip.x, state.pip.y] = nearestFree(catalog.room, solid(catalog, state.placed), at);
  if (state.recipes.every((id) => state.off.includes(id))) state.off = [];
  // For a while one team made everything. Now every second one of them makes drinks.
  const together = isObject(raw.managing) && 'hire' in raw.managing && !Number.isInteger(raw.rooms);
  let cooks = 0;
  // Only teams with a station here, and first the one with more of them.
  const many = (job) => state.placed.filter((p) => catalog.item(p.item).team === job).length;
  const teams = MAKERS.filter((job) => jobs(catalog, state).includes(job)).sort((a, b) => many(b) - many(a));
  const team = (job) => (together && job === 'kitchen' && teams.length ? teams[cooks++ % teams.length] : toTeam(catalog, job));
  // Whoever comes back tomorrow is not here yet. A day off used to be a job.
  const everybody = [...(Array.isArray(raw.staff) ? raw.staff.map((h) => ({ ...h, off: h?.off === true || h?.job === 'off' })) : []), ...(Array.isArray(raw.resting) ? raw.resting.map((h) => ({ ...h, resting: true })) : [])];
  const helpers = size ? everybody.filter((h) => (catalog.helpers.some((x) => x.id === h?.id) || /^more_\d{1,6}$/.test(h?.id)) && !before.some((c) => crew(c).some((x) => x.id === h.id))) : [];
  restaff(catalog, state, helpers.filter((h, i) => helpers.findIndex((x) => x.id === h.id) === i)
    .map(({ id, job, best, skill, worked, tables, area, rest, posts, off, resting }) => {
      const does = team(job === 'off' ? best : job);
      // Whoever liked the shared kitchen likes what they do now.
      const likes = together && best === 'kitchen' ? (['drinks', 'kitchen'].includes(does) ? does : catalog.helper(id).best) : toTeam(catalog, best) ?? catalog.helper(id).best;
      return { id, tables, area, rest, posts, off, resting, best: likes, worked: worked === true, job: jobs(catalog, state).includes(does) ? does : 'serve', skill: [1, 2, 3].includes(skill) ? skill : 1 };
    }));
  state.pip.dir = [0, 1, 2, 3].includes(dir) ? dir : 0;
  const cafes = [state];
  // What the shared team of a café looked like is up to that café's own entry.
  for (const c of others) cafes.push(unpack(all, { ...raw, rooms: undefined, kitchens: undefined, spots: undefined, hatches: undefined, supply: undefined, managing: undefined, ...c }, cafes));
  state.nextId = cafes.at(-1).nextId;
  // What can't be bought can't be missing either, in all cafés together.
  if (!main) for (const item of ['coffee_machine', 'pantry']) if (!cafes.some((c) => owning(catalog, { ...c, storeroom: state.storeroom }, item))) store(item);
  state.others = cafes.slice(1).map(local);
  return state;
}

function read(catalog, text) {
  try {
    const raw = JSON.parse(text);
    if (raw?.version > newState(catalog).version) return { why: 'newer' };
    return readable(raw) ? { state: unpack(catalog, raw) } : { why: 'damaged' };
  } catch {
    return { why: 'damaged' };
  }
}

// tab: holds the café over a reload when the browser lets nothing be stored. It is gone when the tab closes.
export function createSave(storage, catalog, tab = null) {
  const attempt = (action, fallback) => {
    try {
      return action();
    } catch {
      return fallback;
    }
  };
  return {
    load() {
      const text = attempt(() => tab.getItem(KEY), null) ?? attempt(() => storage.getItem(KEY), null);
      if (!text) return { state: newState(catalog), note: null };
      const { state, why } = read(catalog, text);
      if (state) return { state, note: null };
      attempt(() => storage.setItem(ASIDE, text));
      return { state: newState(catalog), note: why };
    },
    // true, or 'tab' when only the tab could keep it, or false.
    store(state) {
      const text = JSON.stringify(pack(catalog, state));
      const put = (where, done) => attempt(() => {
        where.setItem(KEY, text);
        // Some browsers take it without a word and keep nothing.
        return where.getItem(KEY) === text && done;
      }, false);
      if (!put(storage, true)) return put(tab, 'tab');
      attempt(() => tab.removeItem(KEY));
      return true;
    },
    file: (state) => JSON.stringify(pack(catalog, state)),
    code: (state) => btoa(Array.from(new TextEncoder().encode(JSON.stringify(pack(catalog, state))), (n) => String.fromCharCode(n)).join('')),
    // Takes what is in a game file as well.
    fromCode(text) {
      const json = text.trim().startsWith('{') ? text.trim() : attempt(() => new TextDecoder().decode(Uint8Array.from(atob(text.replace(/\s/g, '')), (c) => c.charCodeAt(0))), '');
      const { state } = read(catalog, json);
      return state ? { ok: true, state } : { ok: false, why: 'bad_code' };
    },
    // Whether a change made in another tab was to the café (key null: everything was cleared).
    isOurs: ({ key }) => key === KEY || key === null,
    clear() {
      for (const where of [storage, tab]) attempt(() => where.removeItem(KEY));
    },
  };
}
