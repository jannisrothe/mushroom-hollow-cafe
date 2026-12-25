// What guests would like to have in the café. The words and the kinds are in data/wishes.json.
import { NEAR, comfort, groupOf, has } from './comfort.js';
import { keyAt, lookOf } from './covers.js';
import { area, seatPiece, seats, zoneOf } from './grid.js';
import { lacks, level } from './layout.js';
import { hasStar } from './quests.js';

const MOST = 2;
const DAYS = 4;
const FROM = 3;
// Not in the first seconds of a day, so that the news can be read.
const EARLY = 45;
const LATE = 12;
const DONE = 3;
// Only somebody on a seat up to this step has something to wish for, see COMFORT.
const POOR = 1;
const MISSED = -1.5;
// One in so many would like new boards or new walls.
const RARE = 4;

// asked: the day somebody last asked. last: the kind that was asked for last. thanks: who still has to say thank you.
export const noRequests = () => ({ open: [], thanks: [], asked: null, last: null });

const kindOf = (catalog, o) => catalog.wishes.find((k) => k.id === o.kind);
const isCover = (kind) => ['floor', 'wallpaper'].includes(kind.where);
const pairs = (catalog, state) => seats(catalog, state.placed);
const pairOf = (catalog, state, seat) => pairs(catalog, state).find((p) => p.seat === seat);
// room: whose floor or wall it is about.
const count = (catalog, state, kind, room = 'main') => (isCover(kind) ? lookOf(catalog, state, room)[kind.where] : state.placed.filter((p) => kind.items.includes(catalog.item(p.item))).length);

const purseOf = (state) => state.coins + (state.last?.earned ?? 0);
// What there is of a kind for this seat: in the storeroom, or in the shop and not too dear.
function options(catalog, state, kind, pair, purse = purseOf(state)) {
  const now = level(catalog, state.renown);
  const chair = pair && state.placed.find((p) => p.id === seatPiece(pair.seat));
  const zone = chair && zoneOf(catalog.room, chair);
  const room = chair ? keyAt(catalog, chair) : 'main';
  if (kind.where === 'wallpaper' && room === 'terrace') return [];
  const stands = ({ layer, outdoor }) => {
    if (!chair || kind.where === 'cafe') return !outdoor || Boolean(catalog.room.wall);
    if (outdoor) return zone.kind === 'terrace';
    // Things hang on the back wall of a room, and a terrace has none.
    return layer !== 'wall' || (zone.kind !== 'terrace' && area(catalog, chair).y - zone.y < NEAR);
  };
  return kind.items.filter((i) => stands(i) && (isCover(kind) ? (i.floor ?? i.wallpaper) !== count(catalog, state, kind, room) : true)
    && (state.storeroom[i.id] || state.owned.includes(i.id) || (i.price && i.level <= now && i.price <= purse && !lacks(catalog, state, i))));
}

// The kinds a guest could ask for where they sit.
export function answers(catalog, state, g) {
  const pair = pairOf(catalog, state, g.seat);
  if (!pair) return [];
  if (comfort(catalog, state, pair).step > POOR) return [];
  const { open, last } = state.requests;
  // Whoever wants a softer seat asks to move instead, see moves.js.
  return catalog.wishes.filter((kind) => kind.where !== 'seat' && kind.id !== last && !open.some((o) => o.kind === kind.id)
    && (isCover(kind) ? (state.day + g.id) % RARE === 0 : !has(catalog, state, kind, pair)) && options(catalog, state, kind, pair).length);
}

// The kinds that would make a seat nicer and are not there yet. What there is least of comes first.
export function helps(catalog, state, pair) {
  const { groups } = comfort(catalog, state, pair);
  const full = (kind) => groups.map((g) => (g.id === groupOf(kind.items[0]) ? g.points / g.most : 0)).reduce((a, b) => a + b);
  return catalog.wishes.filter((kind) => kind.where !== 'cafe' && !has(catalog, state, kind, pair) && options(catalog, state, kind, pair, Infinity).length).sort((a, b) => full(a) - full(b));
}

function fulfilled(catalog, state, o) {
  const kind = kindOf(catalog, o);
  const now = count(catalog, state, kind, o.room);
  if (isCover(kind)) return now !== o.was;
  const pair = pairOf(catalog, state, o.seat);
  if (pair || kind.where === 'cafe') return has(catalog, state, kind, pair);
  // Their seat is gone. Any other will do, with something new.
  return now > o.was && pairs(catalog, state).some((p) => has(catalog, state, kind, p));
}

// Somebody who sits here with a request, or null.
export const requestBy = (state, g) => (g.state === 'enjoying' && state.requests.open.find((o) => o.name === g.name)) || null;
export const pictureOf = (catalog, o) => kindOf(catalog, o).picture;

// For the notebook. seat: null when it is gone, or when the whole café is meant. ideas: what would do, the cheapest first.
export const requestsOf = (catalog, state) => state.requests.open.map((o) => {
  const kind = kindOf(catalog, o);
  const pair = pairOf(catalog, state, o.seat);
  const local = !isCover(kind) && kind.where !== 'cafe';
  return { ...o, line: kind.lines[o.line], thing: kind.thing, picture: kind.picture, local, seat: local && pair ? o.seat : null, ideas: options(catalog, state, kind, pair).sort((a, b) => (a.price ?? 0) - (b.price ?? 0)) };
});

// game: { say(text, values, name), heart(g), joy(g, points): g is nobody when the guest is not here }
export function createRequests(catalog, state, { say, heart, joy }) {
  let look = 0;
  const here = (name) => state.guests.find((g) => g.name === name && !['arriving', 'leaving'].includes(g.state));
  const drop = (o) => { state.requests.open = state.requests.open.filter((x) => x !== o); };

  function ask(g) {
    const mine = state.requests;
    // Everybody thinks about it once. Not with the dice of the café, so that everything else stays as it was.
    g.thought = true;
    const kinds = !g.thanked && catalog.named(g.name) && !catalog.guest(g.who).special && !hasStar(catalog, state, g) && !mine.open.some((o) => o.name === g.name) ? answers(catalog, state, g) : [];
    if (!kinds.length) return;
    const n = state.day * 7 + g.id * 3;
    const kind = kinds[n % kinds.length];
    const line = n % kind.lines.length;
    Object.assign(mine, { asked: state.day, last: kind.id });
    const room = isCover(kind) ? { room: keyAt(catalog, state.placed.find((p) => p.id === seatPiece(g.seat))) } : {};
    mine.open.push({ kind: kind.id, name: g.name, seat: g.seat, left: DAYS, line, was: count(catalog, state, kind, room.room), ...room });
    say('request', { line: kind.lines[line] }, g.name);
  }

  return {
    tick(dt) {
      if (state.elsewhere || (look -= dt) > 0) return;
      look = 0.5;
      const mine = state.requests;
      for (const o of mine.open) {
        if (!fulfilled(catalog, state, o)) continue;
        drop(o);
        const g = here(o.name);
        joy(g, DONE);
        if (g) {
          g.thanked = true;
          heart(g);
        }
        mine.thanks = [...new Set([...mine.thanks, o.name])];
        say('request_done', { name: o.name, thing: kindOf(catalog, o).thing });
      }
      // The seat has become nice in some other way, so nobody is waiting for it any more.
      for (const o of [...mine.open]) {
        const pair = pairOf(catalog, state, o.seat);
        if (!pair || comfort(catalog, state, pair).step <= POOR) continue;
        drop(o);
        say('request_fine', { name: o.name, thing: kindOf(catalog, o).thing });
      }
      if (state.closed) return;
      const grateful = mine.thanks.map(here).find((g) => g && !g.thanked);
      if (grateful) {
        mine.thanks = mine.thanks.filter((name) => name !== grateful.name);
        say('request_thanks', {}, grateful.name);
      }
      const late = state.clock > LATE && mine.open.find((o) => o.left < 1);
      if (late) {
        drop(late);
        joy(here(late.name), MISSED);
        say('request_late', { name: late.name, thing: kindOf(catalog, late).thing });
      }
      if (state.closing || mine.open.length >= MOST || mine.asked === state.day || state.clock < EARLY || level(catalog, state.renown) < FROM) return;
      const next = state.guests.find((g) => g.state === 'enjoying' && !g.thought);
      if (next) ask(next);
    },
    morning() {
      if (!state.elsewhere) for (const o of state.requests.open) o.left--;
    },
  };
}

// Checks what a save says about requests, because it can hold anything.
export function unpackRequests(catalog, raw) {
  const { open, thanks, asked, last } = raw.requests ?? {};
  const list = (v) => (Array.isArray(v) ? v : []);
  const known = (o) => catalog.wishes.find((k) => k.id === o?.kind);
  const sound = (o) => known(o) && catalog.named(o.name) && Number.isFinite(o.seat) && Number.isInteger(o.left) && o.left <= DAYS && known(o).lines[o.line]
    && (isCover(known(o)) ? typeof o.was === 'string' : Number.isInteger(o.was));
  return {
    open: list(open).filter(sound).filter((o, i, all) => all.findIndex((x) => x.kind === o.kind || x.name === o.name) === i).slice(0, MOST)
      .map(({ kind, name, seat, left, line, was, room }) => ({ kind, name, seat, left, line, was, ...(typeof room === 'string' && isCover(known({ kind })) ? { room } : {}) })),
    thanks: [...new Set(list(thanks).filter((name) => typeof name === 'string' && catalog.named(name)))],
    asked: Number.isInteger(asked) ? asked : null,
    last: catalog.wishes.some((k) => k.id === last) ? last : null,
  };
}
