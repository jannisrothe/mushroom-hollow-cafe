// Festivals the café hosts, and special guests who drop by. Rules only.
// Both belong to the forest favourite, the last growth stage.
const SIZE = 3;
// Days between two festivals, and between two visits.
const REST = 3;
const VISITS = [2, 4];
const no = (why) => ({ ok: false, why });

export const feastOf = (catalog, state) => (state.place === 'hollow' && catalog.festivals.find((f) => f.id === state.feast.today)) || null;
// Festivals and special guests belong to the hollow.
export const feastsOpen = (state) => state.size >= SIZE && state.place === 'hollow';
// Days until the next festival can be planned.
export const resting = (state) => (state.feast.last ? Math.max(0, state.feast.last + REST - state.day) : 0);

// fair: the buffet, see fair.js.
export function createFeasts(catalog, state, random, fair) {
  const find = (id) => catalog.festivals.find((f) => f.id === id);
  return {
    // It takes place the next time the door opens in the morning.
    plan(id) {
      const { cost } = find(id);
      if (!feastsOpen(state)) return no('needs_building');
      if (state.feast.next) return no('feast_planned');
      if (resting(state) || state.feast.today) return no('feast_rest');
      if (state.coins < cost) return no('coins_short');
      state.coins -= cost;
      state.today.spent += cost;
      state.feast.next = id;
      return { ok: true };
    },
    cancel() {
      const { cost } = find(state.feast.next);
      state.coins += cost;
      state.today.spent = Math.max(0, state.today.spent - cost);
      state.feast.next = null;
      return { ok: true };
    },
    morning() {
      if (state.place !== 'hollow') return;
      Object.assign(state.feast, { today: state.feast.next, next: null });
      if (state.feast.today) state.feast.last = state.day;
      // Only invited guests on that day.
      if (feastOf(catalog, state)?.buffet) {
        fair.begin();
        return;
      }
      const { visit } = state;
      const due = visit.last + VISITS[0] + Math.floor(random() * (VISITS[1] - VISITS[0] + 1));
      if (!feastsOpen(state) || visit.who || (!state.feast.today && state.day < due)) return;
      // Whoever has been here least often.
      const times = (g) => visit.met[g.id] ?? 0;
      const all = catalog.guests.filter((g) => g.special);
      const next = all.filter((g) => times(g) === Math.min(...all.map(times)));
      Object.assign(visit, { who: next[Math.floor(random() * next.length)].id, at: 40 + random() * 80 });
    },
    // How the festival went, with what it brings. Nothing is lost on a quiet one.
    evening() {
      if (state.place !== 'hollow') return null;
      const feast = feastOf(catalog, state);
      state.feast.today = null;
      if (!feast) return null;
      const { id, goal, prize } = feast;
      const buffet = fair.end();
      const done = buffet ? buffet.n > 0 : state.today.served >= goal;
      const reward = buffet ? buffet.reward : feast.reward;
      const first = done && !state.feast.held[id];
      if (done) {
        state.coins += reward;
        state.today.earned += reward;
        state.feast.held[id] = (state.feast.held[id] ?? 0) + 1;
        state.mood = Math.min(100, state.mood + 4);
      }
      if (first) state.storeroom[prize] = (state.storeroom[prize] ?? 0) + 1;
      return { id, done, reward: done ? reward : 0, prize: first ? prize : null, ...(buffet ? { stars: buffet.stars } : {}) };
    },
    // A special guest has gone home. Returns what they leave behind the first time they liked it.
    thanks({ who, joy }) {
      const { special } = catalog.guest(who);
      if (!special?.gift) return null;
      const { met } = state.visit;
      const first = joy > 0 && !met[who];
      if (joy > 0) met[who] = (met[who] ?? 0) + 1;
      if (first) state.storeroom[special.gift] = (state.storeroom[special.gift] ?? 0) + 1;
      return first ? special.gift : null;
    },
  };
}

// For saves: only what makes sense.
export function unpackFeasts(catalog, raw, fresh) {
  const isObject = (v) => v !== null && typeof v === 'object';
  const count = (v) => (Number.isInteger(v) && v >= 0 ? v : 0);
  const counts = (v, list) => Object.fromEntries(Object.entries(isObject(v) ? v : {}).filter(([id, n]) => list.some((x) => x.id === id) && count(n)));
  const known = (id) => (catalog.festivals.some((f) => f.id === id) ? id : null);
  const special = catalog.guests.filter((g) => g.special);
  const { feast, visit } = raw;
  return {
    feast: isObject(feast) ? { next: known(feast.next), today: known(feast.today), last: count(feast.last), held: counts(feast.held, catalog.festivals) } : fresh.feast,
    visit: isObject(visit) ? { who: special.some((g) => g.id === visit.who) ? visit.who : null, at: count(Math.round(visit.at)), last: count(visit.last), met: counts(visit.met, special) } : fresh.visit,
  };
}
