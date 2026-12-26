import { newFair } from './fair.js';
import { noQuests } from './quests.js';
import { noRequests } from './requests.js';
import { noVisitors } from './visitors.js';

// The room grows with the café.
export function enter(catalog, state) {
  catalog.room = catalog.roomFor(state);
}

// A brand new café.
export function newState(catalog) {
  const { start } = catalog;
  const [x, y] = start.pip;
  return {
    version: 1,
    // Where Pip is: the hollow, the lake or site_1, site_2 and so on. others: all the other cafés, see places.js.
    place: 'hollow',
    others: [],
    // How many more cafés there are after the lake, and rooms added to this one.
    sites: 0,
    rooms: 0,
    kitchens: 0,
    // Where they are on the plan (see plan.js): { rooms, kitchens }, the root room first. null: where they always were.
    spots: null,
    // How far along its wall each hatch was moved, by its id in grid.js. Whatever is not in it is where it was built.
    hatches: {},
    // Which kitchens cook for which room, and where its dishes come out, see supply.js.
    supply: {},
    coins: start.coins,
    renown: 0,
    day: 1,
    clock: 0,
    closed: false,
    // Up to this day a bare seat costs nothing, see comfort.js.
    spared: 3,
    // The door is shut, and the last guests are still here.
    closing: false,
    size: 0,
    staff: [],
    // Helpers who have a day off, or come back from one tomorrow.
    resting: [],
    ready: [],
    off: [],
    prices: {},
    mood: 50,
    news: null,
    asked: {},
    sold: {},
    last: null,
    stock: { ...start.stock },
    // How much of everything went out lately, so the manager knows what is needed.
    used: {},
    // What the manager has done today.
    deeds: {},
    deliveries: [],
    courier: null,
    friends: {},
    // How fond the regulars are of the café, their evenings so far, and the day somebody last stayed.
    hearts: {},
    evenings: {},
    stayed: 0,
    // Stories that are open and done, see quests.js, and what everybody last chatted about.
    quests: noQuests(),
    told: {},
    // What guests would like to have in this café, see requests.js.
    requests: noRequests(),
    // The festival that comes next, the one today, the day of the last one, and how often each went well.
    feast: { next: null, today: null, last: 0, held: {} },
    // The buffet of the Harvest Fair, see fair.js.
    fair: newFair(),
    // The special guest who comes today and when, the day of the last visit, and how often each liked it.
    visit: { who: null, at: 0, last: 0, met: {} },
    // Whoever unusual comes next, and how it went with the others, see visitors.js.
    visitors: noVisitors(),
    outfit: null,
    // What the whole team wears. null: their own cream apron and cap.
    uniform: null,
    // What the manager looks after, when there is one.
    managing: { stock: true, move: true, guests: true, hire: true, train: true, door: false },
    placed: start.placed.map(([item, px, py, dir], i) => ({ id: i + 1, item, x: px, y: py, dir, on: null })),
    storeroom: {},
    upgrades: [],
    recipes: [...start.recipes],
    owned: [],
    floor: start.floor,
    wallpaper: start.wallpaper,
    // Floors and walls of all the other rooms, where somebody has chosen them. See covers.js.
    covers: {},
    nextId: start.placed.length + 1,
    pip: { x, y, dir: 0, path: [], tray: [] },
    guests: [],
    tables: {},
    steps: 0,
    did: {},
    fresh: [],
    notesOff: false,
    // Notes from Old Moss that were closed.
    hushed: [],
    // When the last game file was made, in milliseconds. 0: never.
    copied: 0,
    today: { served: 0, earned: 0, spent: 0, sold: {} },
  };
}
