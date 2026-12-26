// Eight unusual visitors who each come once, and what each of them needs. The words are in data/visitors.json.
import { NEAR } from './comfort.js';
import { fairOf } from './fair.js';
import { area, seatArea, seatPiece, zoneOf } from './grid.js';
import { level } from './layout.js';
import { available } from './menu.js';
import { createBeats } from './talk.js';

// Days between two visits.
const REST = 3;
// Seconds into the day, and how much that differs from day to day.
const FROM = [45, 60];
// So long they wait for Pip, at a table or at the door.
const WAIT = 90;
// So many wrong seats are too many.
const SEATS = 2;
const DONE = 3;

// who: comes next, or is here. on: the day they are expected. tries: visits that did not go well.
// heard: how many of their hints. done: the day it went well.
export const noVisitors = () => ({ who: null, at: 0, on: null, last: null, tries: {}, heard: {}, done: {} });

export const isVisitor = (catalog, g) => Boolean(catalog.guest(g.who).visitor);
// Whoever is here, and not on the way out.
export const visitorHere = (catalog, state) => state.guests.find((g) => g.state !== 'leaving' && isVisitor(catalog, g)) ?? null;
// Waits for Pip: with something to say, or for a seat.
export const calling = (g) => (g.state === 'talking' && !(g.rest > 0)) || (g.door !== undefined && !g.path.length);
// What the magpie has under a wing just now.
export const borrowed = (state) => state.guests.find((g) => g.took !== undefined && g.state !== 'leaving')?.took ?? null;

const kindOf = (v, g) => v.steps[g.step]?.split(':') ?? [];
const drinks = (catalog, state) => available(catalog, state).filter((r) => !r.food);
const teasOf = (catalog, state, v) => drinks(catalog, state).filter((r) => v.says[r.id]).map((r) => r.id);
// Decor from the shop that would not be missed for long: the smallest first.
function spare(catalog, state) {
  const size = (p) => catalog.item(p.item).size.reduce((a, b) => a * b);
  return state.placed.filter((p) => {
    const item = catalog.item(p.item);
    return item.pleasant && item.price && !item.seat && !item.table && item.layer !== 'floor' && size(p) <= 4;
  }).sort((a, b) => size(a) - size(b));
}
const possible = (catalog, state, v) => (!v.teas || teasOf(catalog, state, v).length >= v.teas) && (!v.cold || drinks(catalog, state).some((r) => r.cold)) && (!v.borrows || spare(catalog, state).length > 0);

// For the notebook: whoever comes again, with what they have said so far, and whoever was content.
export function visitorsOf(catalog, state) {
  const { heard, done } = state.visitors;
  const here = visitorHere(catalog, state);
  return {
    open: catalog.visitors.filter((v) => heard[v.id] && !Object.hasOwn(done, v.id)).map((v) => ({
      id: v.id, name: v.name, hints: [...v.hints.slice(0, heard[v.id]), ...(here?.who === v.id && here.told ? here.teas.map((t) => v.says[t]) : [])], here: here?.who === v.id,
    })),
    done: catalog.visitors.filter((v) => Object.hasOwn(done, v.id)).map(({ id, name, note, gift }) => ({ id, name, note, gift })),
  };
}

// game: { admit(who), free(): seats nobody has, walk(g, cell), order(g, recipe), feel(g, points), settle(g), goHome(g), say, tell }
export function createVisitors(catalog, state, game) {
  const { say } = game;
  const wordsOf = (g) => catalog.visitor(g.who);
  const here = () => state.guests.find((g) => isVisitor(catalog, g));

  // What they said when they came in.
  const hint = () => catalog.visitor(state.visitors.who).hints[state.visitors.heard[state.visitors.who] - 1];

  // ---------- coming and going ----------
  function comeIn() {
    const mine = state.visitors;
    const v = catalog.visitor(mine.who);
    const door = v.steps[0] === 'door';
    const g = game.admit(v.id, door);
    // Every seat is taken: another look in a moment.
    if (!g) {
      mine.at = state.clock + 1;
      return;
    }
    Object.assign(g, { faults: 0, wrong: 0, nth: 0, ...(v.ball ? { ball: 0 } : {}), ...(door ? { step: 0, door: WAIT } : {}) });
    if (v.teas) {
      const all = teasOf(catalog, state, v);
      g.teas = Array.from({ length: v.teas }, (_, i) => all[(state.day + i) % all.length]);
    }
    mine.heard[v.id] = Math.min((mine.tries[v.id] ?? 0) + 1, v.hints.length);
    say('visitor_here', { hint: hint() });
  }

  // Up and out. What was ordered and never made goes back into the pantry.
  function part(g) {
    for (const r of g.wants) for (const s of catalog.recipe(r).uses) state.stock[s]++;
    g.wants = [];
    delete g.took;
    delete g.door;
    if (g.pay) (state.tables[g.table] ??= []).push({ seat: g.seat, coins: g.pay, dish: g.had.at(-1) });
    g.pay = 0;
    game.goHome(g);
  }
  const finished = () => Object.assign(state.visitors, { who: null, on: null, last: state.day });

  function fail(g) {
    const { tries } = state.visitors;
    const { sorry, name } = wordsOf(g);
    tries[g.who] = (tries[g.who] ?? 0) + 1;
    finished();
    say('visitor_says', { line: sorry }, sorry.startsWith('(') ? undefined : name);
    part(g);
  }

  function succeed(g) {
    const { gift, name } = wordsOf(g);
    state.visitors.done[g.who] = state.day;
    finished();
    state.storeroom[gift] = (state.storeroom[gift] ?? 0) + 1;
    game.feel(g, DONE);
    game.settle(g);
    say('visitor_gift', { name, gift: catalog.item(gift).name });
    game.goHome(g);
  }

  // The door closes, or Pip has gone to another café. Neither good nor bad.
  function another(g) {
    state.visitors.on = null;
    say('visitor_another', { name: g.name });
    part(g);
  }

  // ---------- one step after the other ----------
  function enter(g) {
    const v = wordsOf(g);
    const [kind] = kindOf(v, g);
    if (kind === 'take') {
      const piece = spare(catalog, state)[0];
      if (piece) {
        g.took = piece.id;
        g.thing = catalog.item(piece.item).name.toLowerCase();
        say('visitor_gone', { thing: g.thing });
        return next(g);
      }
      // Sold in the meantime. They have a look round and go.
      return another(g);
    }
    if (kind === 'talk') return Object.assign(g, { state: 'talking', left: v.patience ?? WAIT, rest: v.steps[g.step - 1]?.startsWith('talk') ? v.pause ?? 0 : 0 });
    return Object.assign(g, { state: kind === 'seated' ? 'seated' : 'waiting', waited: 0 });
  }
  function next(g) {
    g.step = (g.step ?? -1) + 1;
    return enter(g);
  }

  const mate = (g) => state.guests.find((o) => o !== g && g.table && o.table === g.table && !['arriving', 'leaving'].includes(o.state));
  // The closest thing they can't be near to, in the same room.
  function tooClose(v, g) {
    const chair = state.placed.find((p) => p.id === seatPiece(g.seat));
    const own = seatArea(catalog, chair, g.seat);
    const [x, y] = [own.x + own.w / 2, own.y + own.d / 2];
    const far = (p) => {
      const o = area(catalog, p);
      return Math.hypot(Math.max(o.x - x, x - o.x - o.w, 0), Math.max(o.y - y, y - o.y - o.d, 0));
    };
    return state.placed.filter((p) => v.avoid.includes(p.item) && zoneOf(catalog.room, p) === zoneOf(catalog.room, chair) && far(p) <= NEAR).sort((a, b) => far(a) - far(b))[0];
  }
  // Is this a seat for them?
  function judge(v, g) {
    const near = v.avoid && tooClose(v, g);
    const friend = v.beside && mate(g);
    if (!near && (!v.beside || friend)) {
      if (friend) g.with = friend.name;
      next(g);
      return;
    }
    if (++g.wrong >= SEATS) {
      fail(g);
      return;
    }
    say('visitor_says', { line: v.wrong.replace('{thing}', near ? catalog.item(near.item).name.toLowerCase() : '') }, g.name);
    Object.assign(g, { state: 'arriving', seat: null, table: null, door: WAIT });
    game.walk(g, game.doorway());
  }

  // ---------- talking ----------
  const last = (v, g) => g.step === v.steps.length - 1;
  // Something from the menu to choose from: [name, answer, recipe].
  function choices(v, g) {
    const all = drinks(catalog, state);
    const turn = (list) => list.map((_, i) => list[(state.day + i) % list.length]);
    const right = (r) => (v.teas ? r.id === g.teas[g.nth] : r.cold);
    const some = v.teas ? [...g.teas.map(catalog.recipe), ...turn(all.filter((r) => !g.teas.includes(r.id))).slice(0, 1)]
      : [...turn(all.filter((r) => r.cold)).slice(0, 2), ...turn(all.filter((r) => !r.cold)).slice(0, 2)];
    const answer = (r) => (v.teas ? (right(r) ? v.right[g.nth] : v.wrong[Math.min(g.faults, v.wrong.length - 1)]) : right(r) ? v.right : v.hot);
    return { ask: some.sort((a, b) => a.name.localeCompare(b.name)).map((r) => [r.name, answer(r), r.id]) };
  }
  function script(v, g, id) {
    const fill = (x) => (typeof x === 'string' ? x.replace(/\{(with|thing)\}/g, (_, k) => g[k]) : Array.isArray(x) ? x.map(fill) : x && { ask: fill(x.ask) });
    return v.talks[id].flatMap((s) => (s.teas === 'says' ? g.teas.map((t) => v.says[t]) : s.teas || s.cold ? [choices(v, g)] : [fill(s)]));
  }

  return {
    hint,
    // For the screen: who waits at the door for a seat.
    atDoor: () => state.guests.find((g) => g.door !== undefined && !g.path.length) ?? null,
    free: () => game.free().map((s) => s.seat),
    // The seat the player has chosen for whoever waits at the door.
    seat(id, seat) {
      const g = state.guests.find((x) => x.id === id);
      const spot = game.free().find((s) => s.seat === seat);
      if (!spot || g?.door === undefined) return { ok: false, why: 'visitor_seat_taken' };
      Object.assign(g, { seat, table: spot.table, face: spot.dir });
      delete g.door;
      game.walk(g, spot.cell);
      return { ok: true };
    },
    // Pip is at their table with nothing to bring or take. Returns whether that was about them.
    greet(g) {
      const v = wordsOf(g);
      if (g.state === 'talking' && g.rest > 0) say('visitor_rest', { name: g.name });
      else if (g.state === 'talking' || (v.quiet && !g.spoiled)) game.tell('visitor', { guest: g.id, who: g.who, name: g.name, ...(g.ball === undefined ? {} : { ball: g.ball }) });
      else say('visitor_eats', { name: g.name });
    },
    // What they say now. Nothing is kept until finish().
    talk(id) {
      const g = state.guests.find((x) => x.id === id);
      const v = wordsOf(g);
      const quiet = g.state !== 'talking';
      const leans = [];
      const talk = createBeats([...(g.asleep ? v.wake : []), ...script(v, g, quiet ? 'quiet' : kindOf(v, g)[1])], leans);
      return Object.assign(talk, {
        // Returns whether that was the end of their story, and a good one.
        finish() {
          const bad = leans.filter((l) => l === 'bad').length;
          if (quiet) {
            // They finish their meal, and that is all.
            if (bad) g.spoiled = true;
            return false;
          }
          g.told = Boolean(g.teas);
          if (g.asleep) g.asleep = false;
          delete g.took;
          const dish = (v.teas || v.cold) && leans[0];
          if (dish) {
            if (v.teas ? dish !== g.teas[g.nth] : !catalog.recipe(dish).cold) g.faults++;
            g.nth++;
          } else g.faults += bad;
          if (g.faults >= v.faults) {
            fail(g);
            return false;
          }
          if (last(v, g)) {
            succeed(g);
            return true;
          }
          if (dish) game.order(g, dish);
          if (g.ball !== undefined && leans.includes('good')) g.ball++;
          next(g);
          if (g.state !== 'talking') delete g.ball;
          return false;
        },
      });
    },
    // The cup is empty.
    eaten(g) {
      if (g.spoiled) fail(g);
      else next(g);
    },
    tick(dt) {
      const mine = state.visitors;
      if (state.place !== 'hollow') return;
      const g = here();
      if (!g) {
        if (mine.who && mine.on === state.day && !state.elsewhere && !state.closed && !state.closing && state.clock > mine.at) comeIn();
        return;
      }
      if (g.state === 'leaving') return;
      const v = wordsOf(g);
      const [kind] = kindOf(v, g);
      if ((state.closing || state.elsewhere) && !['waiting', 'enjoying'].includes(g.state) && (state.elsewhere || !(g.state === 'talking' && last(v, g)))) {
        another(g);
        return;
      }
      // Whoever is about to be introduced stays for it.
      const friend = v.beside && kind !== 'served' && mate(g);
      if (friend?.state === 'enjoying') friend.left = Math.max(friend.left, 3);
      if (g.state === 'seated' && g.step === undefined) next(g);
      else if (g.state === 'seated' && kind === 'door') judge(v, g);
      else if (g.state === 'waiting' && kind === 'seated') next(g);
      else if (g.door !== undefined && !g.path.length) {
        if ((g.door -= dt) <= 0) fail(g);
      } else if (g.state === 'talking') {
        if (g.rest > 0) g.rest -= dt;
        else if ((g.left -= dt) <= 0) {
          // Asleep, and once they can be woken.
          if (v.sleepy && ++g.faults < v.faults) {
            Object.assign(g, { asleep: true, left: WAIT });
            say('visitor_asleep', { name: g.name });
          } else if (last(v, g) && !v.sleepy) succeed(g);
          else fail(g);
        }
      }
    },
    morning() {
      const mine = state.visitors;
      if (state.elsewhere || state.place !== 'hollow') return;
      const comes = (v) => !Object.hasOwn(mine.done, v.id) && possible(catalog, state, v);
      const due = mine.last === null || state.day - mine.last >= REST;
      const now = level(catalog, state.renown);
      const tries = (v) => mine.tries[v.id] ?? 0;
      // Whoever had to go early is still expected. Otherwise somebody new comes before somebody who was here.
      const again = mine.who && comes(catalog.visitor(mine.who)) ? catalog.visitor(mine.who) : null;
      // Nobody else who has come a long way on the same day.
      const [first] = state.visit.who || fairOf(state) ? [] : again ? [again] : due ? catalog.visitors.filter((v) => v.level <= now && comes(v)).sort((a, b) => tries(a) - tries(b)) : [];
      if (!again || first) mine.who = first?.id ?? null;
      Object.assign(mine, { on: first ? state.day : null, at: FROM[0] + ((state.day * 37) % FROM[1]) });
    },
  };
}

// Checks what a save says about visitors, because it can hold anything.
export function unpackVisitors(catalog, raw) {
  const { who, at, on, last, tries, heard, done } = raw.visitors ?? {};
  const whole = (n) => Number.isInteger(n) && n >= 0;
  const counts = (v) => Object.fromEntries(Object.entries(v !== null && typeof v === 'object' ? v : {}).filter(([id, n]) => catalog.visitors.some((x) => x.id === id) && whole(n)));
  const over = counts(done);
  const next = catalog.visitors.some((v) => v.id === who) && !Object.hasOwn(over, who) ? who : null;
  return {
    who: next,
    at: Number.isFinite(at) ? Math.max(0, at) : 0,
    on: next && whole(on) ? on : null,
    last: whole(last) ? last : null,
    tries: counts(tries),
    heard: counts(heard),
    done: over,
  };
}
