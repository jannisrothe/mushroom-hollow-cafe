// Stories over several days: who is needed next, what lies around and how each one ends. The words are in data/quests.json.
import { learn, level } from './layout.js';
import { createBeats } from './talk.js';

const MOST = 2;
// Days between the start of one and the next.
const EVERY = 2;
// Small favours: the café day has to be this far, in seconds.
const FAVOUR = 60;
// First steps that come before any story, see notes.js.
const STEPS = 5;
// Seconds until whoever is needed comes in, and until they try again.
const SOON = 40;
const AGAIN = 100;
// So long they wait for Pip after their cup is empty.
export const LINGER = 60;
// A friend comes in right behind.
const BEHIND = 1.5;

export const noQuests = () => ({ days: 0, last: null, favoured: null, open: [], done: [] });

// Everybody with a name of their own who comes at this level.
const crowd = (catalog, level) => catalog.guests.filter((g) => !g.special && g.level <= level).flatMap((g) => [g.name, ...(g.others ?? [])]);
const KINDS = ['lost', 'note', 'ill'];
// A small favour is put together from its number: who, what and which words. The same number is always the same favour.
function favour(catalog, { n, level: at, dish }) {
  const kind = KINDS[n % 3 === 2 && !dish ? 0 : n % 3];
  const words = catalog.favours[kind];
  const names = crowd(catalog, at);
  const a = names[(n * 37 + 5) % names.length];
  const b = names.filter((x) => x !== a)[(n * 53 + 11) % (names.length - 1)];
  const thing = words.things?.[n % words.things.length];
  const of = (list) => list[Math.floor(n / 3) % list.length];
  const values = { a, b, thing: thing?.name, thing_a: thing?.one, dish: dish && catalog.recipe(dish).name.toLowerCase() };
  const fill = (x) => (typeof x === 'string' ? x.replace(/\{(\w+)\}/g, (_, k) => values[k]) : Array.isArray(x) ? x.map(fill) : x.ask ? { ask: fill(x.ask) } : x);
  const first = kind === 'lost' ? { kind: 'find', thing: thing.id, note: fill(words.find), talk: fill(words.found), knew: fill(words.knew) }
    : { kind: 'talk', note: fill(words.ask), people: { [a]: fill(of(words.asks)) }, knew: fill(words.knew) };
  const last = { kind: 'carry', note: fill(words.give), people: { [kind === 'note' ? b : a]: fill(of(words.talks)) }, ...(kind === 'ill' ? { dish } : {}) };
  return { id: 'favour', kind, title: fill(words.title), steps: [first, last] };
}
export const questOf = (catalog, o) => (o.id === 'favour' ? favour(catalog, o) : catalog.quest(o.id));
const stepOf = (catalog, o) => questOf(catalog, o).steps[o.step];
export const endOf = (quest, leans) => Object.keys(quest.endings).find((id) => quest.endings[id].when.includes(leans.join(' ')));
// Whom a quest needs now, with what they have to say.
function peopleOf(catalog, o) {
  const step = stepOf(catalog, o);
  if (step.kind !== 'end') return step.people ?? {};
  const { who, talk } = catalog.quest(o.id).endings[endOf(catalog.quest(o.id), o.leans)];
  return { [who]: talk };
}
// The quest somebody has something to say about, or null.
export const starOf = (catalog, state, name) => (state.elsewhere ? null : state.quests.open.find((o) => Object.hasOwn(peopleOf(catalog, o), name))?.id ?? null);
// What somebody should be brought for a quest, or null.
export function wishOf(catalog, state, name) {
  const id = starOf(catalog, state, name);
  return id && (stepOf(catalog, state.quests.open.find((o) => o.id === id)).dish ?? null);
}
export function hasStar(catalog, state, g) {
  if (g.state !== 'enjoying' || starOf(catalog, state, g.name) === null) return false;
  const dish = wishOf(catalog, state, g.name);
  return !dish || g.had.includes(dish);
}
// Somebody went away at the end of a quest, for some days.
export const isAway = (catalog, state, name) => state.quests.done.some(({ id, end, day }) => state.quests.days < day + (catalog.quest(id).endings[end].away?.[name] ?? 0));

// What the notebook shows. goal: what cafe.use() needs to go there, when it is in the café.
export function notebook(catalog, state) {
  const there = (o) => {
    if (o.spot) return { id: `find_${o.id}` };
    const g = state.guests.find((x) => Object.hasOwn(peopleOf(catalog, o), x.name) && !['arriving', 'leaving'].includes(x.state));
    return g ? { id: g.table, seat: g.seat } : null;
  };
  return {
    open: state.quests.open.map((o) => {
      const { title, steps } = questOf(catalog, o);
      return { id: o.id, small: o.id === 'favour', title, knew: steps.slice(0, o.step).flatMap((s) => s.knew ?? []), note: steps[o.step].note, goal: there(o) };
    }),
    done: state.quests.done.map(({ id, end }) => {
      const { title, endings } = catalog.quest(id);
      return { id, title, end: endings[end].title, note: endings[end].note, gift: endings[end].gift };
    }).reverse(),
  };
}

// game: { say, arrive(who, name, table), offers(recipe): whether it can be made, cells(): free cells Pip can get to, isFree(x, y) }
export function createQuests(catalog, state, { say, arrive, offers, cells, isFree, random }) {
  // Seconds until somebody comes, by name.
  let due = {};
  let behind = [];
  const here = (name) => state.guests.some((g) => g.name === name);
  const { quests } = catalog;

  function proceed(o) {
    o.step++;
    due = {};
    delete o.spot;
    delete o.called;
    const step = stepOf(catalog, o);
    if (step.kind === 'wait') o.until = state.quests.days + step.days;
  }

  function begin() {
    const mine = state.quests;
    const early = state.day < 2 && !state.size && !mine.days;
    if (early || mine.open.filter((o) => o.id !== 'favour').length >= MOST || (state.steps < STEPS && !state.notesOff) || (mine.last !== null && mine.days - mine.last < EVERY)) return;
    const now = level(catalog, state.renown);
    const next = quests.find((q) => q.level <= now && ![...mine.open, ...mine.done].some((o) => o.id === q.id) && q.steps.every((s) => !s.dish || offers(s.dish)));
    if (!next) return;
    mine.last = mine.days;
    mine.open.push({ id: next.id, step: 0, leans: [], until: 0 });
    say(next.steps[0].kind === 'find' ? 'quest_find' : 'quest_new');
  }

  // One a day at most, and not before the first story is over.
  function ask() {
    const mine = state.quests;
    if (!mine.done.length || mine.favoured === mine.days || mine.open.some((o) => o.id === 'favour')) return;
    const now = level(catalog, state.renown);
    const dishes = state.recipes.filter(offers);
    const taken = mine.open.flatMap((o) => questOf(catalog, o).steps.flatMap((s) => Object.keys(s.people ?? {})));
    for (let n = mine.days * 7; n < mine.days * 7 + 40; n++) {
      const o = { id: 'favour', step: 0, leans: [], until: 0, n, level: now, dish: n % 3 === 2 && dishes.length ? dishes[n % dishes.length] : null };
      const { steps } = favour(catalog, o);
      const names = [...steps.flatMap((s) => Object.keys(s.people ?? {}))];
      if (names.some((name) => taken.includes(name) || isAway(catalog, state, name))) continue;
      mine.favoured = mine.days;
      mine.open.push(o);
      if (steps[0].kind === 'find') say('quest_find');
      return;
    }
  }

  function lay(o) {
    if (o.spot && isFree(o.spot.x, o.spot.y)) return;
    const free = cells().filter(([x, y]) => !state.quests.open.some((other) => other !== o && other.spot?.x === x && other.spot?.y === y));
    // Not with the dice of the café, so that everything else stays as it was.
    // Near a table, where Pip often is.
    const tables = state.placed.filter((p) => catalog.item(p.item).table);
    const near = free.filter(([x, y]) => tables.some((t) => Math.hypot(t.x + 0.5 - x, t.y - y) < 3.5));
    const spots = near.length ? near : free;
    const [x, y] = spots[Math.floor(((state.day * 0.618 + state.clock * 0.01) % 1) * spots.length)] ?? [];
    if (x === undefined) delete o.spot;
    else o.spot = { x, y };
  }

  let look = 0;
  return {
    tick(dt) {
      if (state.elsewhere || state.closed || state.closing) return;
      for (const b of [...behind]) {
        if ((b.left -= dt) > 0) continue;
        behind = behind.filter((x) => x !== b);
        if (!here(b.name)) arrive(catalog.named(b.name), b.name, b.table);
      }
      if ((look -= dt) > 0) return;
      const passed = 0.5;
      look = passed;
      if (state.clock > 15) begin();
      if (state.clock > FAVOUR) ask();
      for (const o of state.quests.open) {
        if (stepOf(catalog, o).kind === 'find') lay(o);
        for (const name of Object.keys(peopleOf(catalog, o))) {
          if (here(name)) {
            due[name] = AGAIN;
            continue;
          }
          due[name] = (due[name] ?? SOON) - passed;
          if (due[name] > 0 || !arrive(catalog.named(name), name)) continue;
          const { dish } = stepOf(catalog, o);
          if (!o.called) say(dish ? 'star_dish' : 'star_here', { name, dish: dish && catalog.recipe(dish).name.toLowerCase() });
          o.called = true;
        }
      }
    },
    morning() {
      if (state.elsewhere) return;
      state.quests.days++;
      for (const o of state.quests.open) if (stepOf(catalog, o).kind === 'wait' && state.quests.days >= o.until) proceed(o);
    },
    moved() {
      due = {};
      behind = [];
      for (const o of state.quests.open) delete o.spot;
    },
    // Somebody came in, and a friend may follow.
    came(name, table) {
      if (state.elsewhere) return;
      for (const { id, end } of state.quests.done) {
        const pair = catalog.quest(id).endings[end].together;
        if (pair?.includes(name)) behind.push({ name: pair.find((n) => n !== name), table, left: BEHIND });
      }
    },
    // What a guest wants to chat about: { id, steps }. Everybody remembers the last time.
    chat(g) {
      const past = !state.elsewhere && state.quests.done.find(({ id, end, day, told }) => {
        const { later } = catalog.quest(id).endings[end];
        return !told && later.who === g.name && state.quests.days >= day + later.days;
      });
      if (past) return { id: `later_${past.id}`, steps: catalog.quest(past.id).endings[past.end].later.talk };
      const all = catalog.chats(g);
      const last = all.find((c) => c.id === state.told[g.name]);
      const fresh = all.filter((c) => c !== last);
      const { id, steps } = fresh[Math.floor(random() * fresh.length)];
      return { id, steps: last?.back ? [last.back, ...steps] : steps };
    },
    chatted(name, id) {
      const past = state.quests.done.find((d) => id === `later_${d.id}`);
      if (past) past.told = true;
      // Cousins only come once.
      else if (catalog.named(name)) state.told[name] = id;
    },
    // The talk of the step a quest is at. guest: who is spoken to. Nothing is kept until finish().
    talk(id, guest) {
      const o = state.quests.open.find((x) => x.id === id);
      const step = stepOf(catalog, o);
      const g = state.guests.find((x) => x.id === guest);
      const leans = [...o.leans];
      const talk = createBeats(step.talk ?? peopleOf(catalog, o)[g.name], leans);
      return Object.assign(talk, {
        thing: step.thing ?? null,
        // Returns what came of it: { gift } at an end, { favour, name } for a small favour, null when it goes on.
        finish() {
          if (o.id === 'favour' && o.step === 1) {
            state.quests.open = state.quests.open.filter((x) => x !== o);
            return { favour: questOf(catalog, o).kind, guest: g };
          }
          if (step.kind !== 'end') {
            o.leans = leans;
            proceed(o);
            return null;
          }
          const end = endOf(catalog.quest(id), o.leans);
          const { gift } = catalog.quest(id).endings[end];
          state.quests.open = state.quests.open.filter((x) => x !== o);
          state.quests.done.push({ id, end, day: state.quests.days });
          if (!catalog.item(gift).recipe) state.storeroom[gift] = (state.storeroom[gift] ?? 0) + 1;
          else if (!state.recipes.includes(gift)) learn(catalog, state, gift);
          return { gift };
        },
      });
    },
  };
}

// Checks what a save says about quests, because it can hold anything.
export function unpackQuests(catalog, raw) {
  const count = (v) => (Number.isInteger(v) && v >= 0 ? v : 0);
  const list = (v) => (Array.isArray(v) ? v : []);
  const known = (o) => catalog.quests.find((q) => q.id === o?.id);
  const once = (o, i, all) => all.findIndex((x) => x?.id === o.id) === i;
  const { days, last, favoured, open, done } = raw.quests ?? {};
  const small = (o) => o?.id === 'favour' && [o.n, o.level].every((v) => Number.isInteger(v) && v >= 0) && o.level > 0 && [0, 1].includes(o.step) && (o.dish === null || catalog.recipes.some((r) => r.id === o.dish));
  const ended = list(done).filter((d) => known(d) && Object.hasOwn(known(d).endings, d.end)).filter(once)
    .map((d) => ({ id: d.id, end: d.end, day: count(d.day), ...(d.told === true ? { told: true } : {}) }));
  // The answers so far have to be the ones that were asked for. If not, the story starts again.
  const answers = (o) => known(o).steps.slice(0, o.step).flatMap((s) => Object.values(s.people ?? {})[0] ?? []).filter((b) => b.ask?.some((r) => r[2]));
  const fits = (o) => Array.isArray(o.leans) && answers(o).length === o.leans.length && answers(o).every((b, i) => b.ask.some((r) => r[2] === o.leans[i]));
  return {
    quests: {
      days: count(days),
      last: Number.isInteger(last) && last >= 0 ? last : null,
      favoured: Number.isInteger(favoured) && favoured >= 0 ? favoured : null,
      open: [...list(open).filter((o) => known(o) && known(o).steps[o.step] && !ended.some((d) => d.id === o.id)).filter(once).slice(0, MOST)
        .map((o) => (fits(o) ? { id: o.id, step: o.step, leans: [...o.leans], until: count(o.until) } : { id: o.id, step: 0, leans: [], until: 0 })),
      ...list(open).filter(small).slice(0, 1).map(({ step, n, level: at, dish }) => ({ id: 'favour', step, leans: [], until: 0, n, level: at, dish }))],
      done: ended,
    },
    told: Object.fromEntries(Object.entries(raw.told ?? {}).filter(([name, id]) => catalog.named(name) && catalog.chats({ who: catalog.named(name), name, id: 0 }).some((c) => c.id === id))),
  };
}
