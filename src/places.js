// All the cafés. Pip is in one of them, and the others run with their managers.
// What they share (coins, level, recipes, storeroom) stays in the state. What belongs to one café
// alone is swapped when Pip travels, so everything else only ever sees the café Pip is in.
import { createCafe } from './cafe.js';
import { nearestFree } from './path.js';
import { solid } from './grid.js';
import { managed } from './staff.js';
import { newState } from './state.js';

export const LOCAL = ['place', 'rooms', 'kitchens', 'spots', 'hatches', 'supply', 'day', 'spared', 'requests', 'clock', 'closed', 'closing', 'staff', 'resting', 'ready', 'mood', 'news', 'asked', 'last', 'stock', 'used', 'deeds', 'deliveries', 'courier', 'managing', 'placed', 'floor', 'wallpaper', 'covers', 'pip', 'guests', 'tables', 'today'];
export const local = (from) => Object.fromEntries(LOCAL.map((k) => [k, from[k]]));
// Stars two cafés need for the last card of the story.
const BEST = 85;
// Where Pip is not, five steps a second are enough. That keeps many cafés light.
const BEAT = 0.2;

// How many cafés there should be, besides the first.
const wanted = (state) => Number(state.upgrades.includes('lake_cafe')) + state.sites;
const placeOf = (n) => (n ? `site_${n}` : 'lake');

const hide = (on, key, value) => Object.defineProperty(on, key, { configurable: true, enumerable: false, ...value });
// Another café reads and writes whatever is shared straight from the state.
function link(state, away) {
  for (const key of Object.keys(state).filter((k) => k !== 'others' && !LOCAL.includes(k))) hide(away, key, { get: () => state[key], set: (v) => { state[key] = v; } });
  hide(away, 'elsewhere', { value: true });
  hide(away, 'cafes', { get: () => [state, ...state.others] });
}

// What the builders leave behind: enough to open the door.
function fresh(catalog, state, place) {
  const empty = newState(catalog);
  const { floor, wallpaper } = catalog.place(place);
  return {
    ...local(empty), place, closed: true, mood: 50, floor, wallpaper,
    stock: Object.fromEntries(Object.keys(empty.stock).map((s) => [s, 20])),
    placed: catalog.lake.placed.map(([item, x, y, dir]) => ({ id: state.nextId++, item, x, y, dir, on: null })),
  };
}

export function createPlaces(catalog, state, cafe, { random = Math.random } = {}) {
  // In the same order as state.others. owed: seconds that have not been played yet.
  const running = [];
  hide(state, 'cafes', { get: () => [state, ...state.others] });
  function begin(away) {
    link(state, away);
    // Its own catalog, because the room hangs on it. Not all of them take their step at the same moment.
    running.push({ cafe: createCafe({ ...catalog }, away, { random }), owed: (running.length * 0.07) % BEAT });
  }
  state.others.forEach(begin);

  return {
    get open() {
      return state.others.length > 0;
    },
    tick(dt) {
      while (state.others.length < wanted(state)) {
        const taken = [state, ...state.others].map((c) => c.place);
        let n = 0;
        while (taken.includes(placeOf(n))) n++;
        state.others.push(fresh(catalog, state, placeOf(n)));
        begin(state.others.at(-1));
      }
      for (const r of running) {
        r.owed += dt;
        while (r.owed >= BEAT) {
          r.owed -= BEAT;
          r.cafe.tick(BEAT);
        }
      }
    },
    // What the other cafés have to say: a day is over, or all together reached a level.
    events: () => running.flatMap((r, i) => r.cafe.events().filter((e) => ['closed', 'level'].includes(e.type)).map((e) => ({ ...e, from: state.others[i] }))),
    // to: which of the others. Without a manager the door is locked behind Pip.
    travel(to = 0) {
      const { pip } = state;
      for (const dish of pip.tray) {
        const at = state.placed.find((p) => catalog.station(p.item) === catalog.recipe(dish.recipe).station)?.id;
        if (at) state.ready.push({ ...dish, at });
      }
      pip.tray = [];
      if (!state.closed && !managed(state)) cafe.close();
      const away = state.others[to];
      for (const k of LOCAL) [state[k], away[k]] = [away[k], state[k]];
      cafe.moved();
      running[to].cafe.moved();
      const { door } = catalog.room;
      const [x, y] = nearestFree(catalog.room, solid(catalog, state.placed), [door.x + 3, door.y + 1]);
      Object.assign(state.pip, { x, y, dir: 0, path: [], tray: [] });
    },
    // Two cafés loved: the last card of the story, once.
    finale() {
      if (state.did.finale || state.mood < BEST || !state.others.some((c) => c.mood >= BEST)) return false;
      state.did.finale = true;
      state.storeroom.golden_mushroom = (state.storeroom.golden_mushroom ?? 0) + 1;
      return true;
    },
  };
}
