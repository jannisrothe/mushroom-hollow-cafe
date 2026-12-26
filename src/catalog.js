import { TILE, fill, links } from './plan.js';

// Looks things up in the data files. Unknown ids fail loudly, so a typo shows up at once.
function index(kind, list) {
  const byId = new Map(list.map((entry) => [entry.id, entry]));
  return (id) => {
    if (!byId.has(id)) throw new Error(`Unknown ${kind}: ${id}`);
    return byId.get(id);
  };
}

export function createCatalog({ items, recipes, guests, text, levels, managing, evenings, festivals, looks, quests, favours, wishes, visitors }) {
  // Visitors come once and have a story of their own. What they think counts double.
  const unusual = visitors.map((v) => ({ ...v, kind: v.id, visitor: true, special: { times: 2 } }));
  const guest = index('guest', [...guests.guests, ...unusual]);
  const item = index('item', items);
  // Chats have a name to be remembered by. Short ones are a line with two answers.
  const whole = (list, name) => list?.map(({ line, replies, answers, steps, back = null }, i) => ({ id: `${name}_${i}`, back, steps: steps ?? [line, { ask: replies.map((r, k) => [r, answers[k]]) }] }));
  const manners = Object.fromEntries(Object.entries(guests.manners).map(([m, list]) => [m, whole(list, m)]));
  const own = Object.fromEntries(guests.guests.map((g) => [g.id, whole(g.chats, g.id)]));
  const shared = whole(guests.shared, 'shared');
  const kinds = new Map(guests.guests.flatMap((g) => [g.name, ...(g.others ?? [])].map((name) => [name, g.id])));
  const known = index('helper', managing.helpers);
  const { more } = managing;
  // After the first ones there is always somebody else who would like to work here: more_0, more_1 and so on.
  function helper(id) {
    const n = Number(/^more_(\d+)$/.exec(id)?.[1] ?? NaN);
    if (Number.isNaN(n)) return known(id);
    const round = Math.floor(n / more.names.length);
    const [a, b, c] = [0.6, 0.55, 0.5].map((low, i) => low + ((n * 0.618 + i * 0.09) % 1) * 0.8);
    return { id, name: more.names[n % more.names.length] + (round ? ` ${round + 1}` : ''), best: 'serve', text: more.texts[n % more.texts.length], scarf: more.scarves[n % more.scarves.length], spines: [a, b, c] };
  }
  // The hollow, the lake, and after them as many sites as anybody likes: site_1, site_2 and so on.
  // They take turns with their looks, and from the second round on they have a number.
  function place(id) {
    if (levels.places[id]) return levels.places[id];
    const n = Number(/^site_(\d+)$/.exec(id)[1]) - 1;
    const round = Math.floor(n / levels.sites.length);
    const site = levels.sites[n % levels.sites.length];
    return round ? { ...site, name: `${site.name} ${round + 1}` } : site;
  }
  // The room of a café: the building, a kitchen behind the back wall, and any number of tiles beside and below it.
  // One and the same object for the same room, because its walls are remembered.
  const built = new Map();
  function roomFor({ place: at, size, upgrades, rooms = 0, kitchens = 0, spots = null, hatches = {} }) {
    const home = at === 'hollow';
    const kitchen = !home || upgrades.includes('back_kitchen');
    const deep = (home ? Number(size === 3) : 0) + rooms;
    const id = JSON.stringify([at, size, kitchen, deep, kitchens, deep ? spots : null, hatches]);
    if (!built.has(id)) {
      const room = levels.rooms[home ? Math.min(size, 2) : 2];
      const plan = fill(deep, deep ? kitchens : 0, spots);
      const ways = links(plan);
      // The frames of the kitchen doors are a little wider than the doors.
      // hatches: how far along its wall each hatch was moved. Where a door or stairs are now it is back in its old place.
      const hatchAt = (name, { x, w }, doors) => {
        const own = hatches[name];
        return { x: Number.isInteger(own) && own >= 0 && own + w <= TILE.room && !doors.some((o) => own < o.x + o.w && o.x < own + w) ? own : x, w };
      };
      const tile = ([c, r], name, usual) => {
        const x = c * TILE.w;
        const hatch = hatchAt(name, usual, ways.filter((l) => l.dir === 'down' && l.to.join() === `${c},${r}`).map((l) => ({ x: l.x - x, w: l.w })));
        return { c, r, x, top: r * TILE.d, y: r * TILE.d + TILE.wall, end: (r + 1) * TILE.d, w: TILE.room, hatch: { ...hatch, x: x + hatch.x } };
      };
      const lowers = plan.rooms.map((s, i) => ({ ...tile(s, `hatch_${i + 1}`, levels.deep.hatch), floor: levels.deep.floors[i % levels.deep.floors.length] }));
      const sides = plan.kitchens.map((s, i) => tile(s, `pass_${i + 1}`, levels.deep.kitchen.hatch));
      const all = [...lowers, ...sides];
      built.set(id, {
        ...room, plan, lowers, sides, links: ways, depth: room.d,
        left: Math.min(0, ...all.map((t) => t.x)), w: Math.max(room.w, ...all.map((t) => t.x + t.w)),
        top: Math.min(kitchen ? levels.kitchen.top : 0, ...all.map((t) => t.y)), d: Math.max(room.d, ...all.map((t) => t.end)),
        // With a kitchen behind the wall there is nothing to look out at.
        ...(kitchen ? { windows: [], kitchen: { ...levels.kitchen, hatch: hatchAt('hatch', levels.kitchen.hatch, levels.kitchen.doors.map((o) => ({ x: o.x - 1, w: o.w + 2 }))) } } : {}), look: place(at),
      });
    }
    return built.get(id);
  }
  // The look and the manner of a guest, null for those with pictures of their own. Cousins get a mix by their number.
  const seen = new Map();
  function look({ who, name, id }) {
    const known = looks.people[who];
    if (!known) return null;
    const key = known[name] ? `${who} ${name}` : `${who} ${id % 997}`;
    if (!seen.has(key)) {
      const of = (list, n) => list[n % list.length];
      const furs = Object.keys(looks.fur[who]);
      const one = known[name] ?? { cousin: true, second: id % 2 === 1, cloth: of(Object.keys(looks.cloth), id * 5 + 3), fur: of([undefined, ...furs], id), manner: of(Object.keys(guests.manners), id * 3) };
      seen.set(key, { ...one, cloth: looks.cloth[one.cloth], fur: looks.fur[who][one.fur] ?? null, drawing: one.second ? `${who}_b` : who, trim: looks.cloth[one.trim] ?? null });
    }
    return seen.get(key);
  }
  // What guests may wish for, each with the things that will do. Seats and tables have to be nicer than the plain ones.
  const wanted = wishes.map((kind) => ({ ...kind, items: items.filter((i) => (kind.ids ? kind.ids.includes(i.id) : kind.like ? i.pleasant >= (kind.least ?? 0) && Object.entries(kind.like).every(([k, v]) => i[k] === v) : i[kind.where])) }));
  return {
    items,
    wishes: wanted,
    // Floors and wallpapers.
    covers: items.filter((i) => i.floor || i.wallpaper),
    recipes,
    guests: guests.guests,
    item,
    // The station a piece is, whatever its size: 'oven' for the double oven too.
    station: (id) => item(id).station ?? null,
    recipe: index('recipe', recipes),
    guest,
    look,
    // Where the eyes, the head and the neck of a kind are.
    fit: (who) => looks.fit[who],
    manners,
    chats: (g) => own[guest(g.who).id] ?? manners[look(g)?.manner] ?? shared,
    // The kind of guest with this name, or null.
    named: (name) => kinds.get(name) ?? null,
    visitors: unusual,
    visitor: index('visitor', unusual),
    quests,
    favours,
    quest: index('quest', quests),
    levels: levels.levels,
    stock: levels.stock,
    rooms: levels.rooms,
    lake: levels.lake,
    place,
    roomFor,
    // The room as it is now, see enter() in state.js.
    room: roomFor({ place: 'hollow', size: 0, upgrades: [] }),
    helpers: managing.helpers,
    fees: managing.fees,
    wage: managing.wage,
    helper,
    news: managing.news,
    evenings,
    festivals,
    start: levels.start,
    text(key, values = {}) {
      if (!(key in text)) throw new Error(`Unknown text: ${key}`);
      return text[key].replace(/\{(\w+)\}/g, (_, name) => values[name]);
    },
  };
}
