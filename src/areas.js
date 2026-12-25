// Places for the team: which tables a server looks after, where they wait, and at which stations a maker works.
import { CELL, seats, zoneOf } from './grid.js';
import { comfort, hasArea, hasPlace, postsOf, tablesOf, uncovered, unstaffed } from './staff.js';

const $ = (s) => document.querySelector(s);
// So many cells around the cushion still take hold of it.
const GRIP = 1.5;
// And whoever sits on it.
const TALL = 3;
// Which buttons belong to what is being set.
const TOOLS = { tables: ['all'], rest: ['norest'], posts: ['everywhere'] };

// game: { catalog, state, cafe, view, audio, changed(), closed() }
export function createAreas({ catalog, state, cafe, view, audio, changed, closed }) {
  const { text } = catalog;
  let id = null;
  let held = false;
  let mode = 'tables';
  // The table or station the arrow keys are at.
  let aim = null;
  const team = () => state.staff.filter(hasPlace);
  const chosen = () => state.staff.find((h) => h.id === id);
  const cell = (x, y) => view.toWorld(x, y).map((v) => v / CELL);
  const button = (name) => $(`#area [data-area=${name}]`);
  const stations = () => state.placed.filter((p) => catalog.item(p.item).team === chosen().job);
  // What there is to choose from, and what is chosen already.
  function choices() {
    if (mode === 'posts') return stations();
    const used = new Set(seats(catalog, state.placed).map((s) => s.table));
    return state.placed.filter((p) => used.has(p.id));
  }
  const own = () => (mode === 'posts' ? postsOf(catalog, state, chosen()) : tablesOf(catalog, state, chosen()).map((p) => p.id));

  // Whatever stands in front of it, for somebody making drinks only stations for drinks count.
  const station = (x, y) => view.thingAt(x, y, ['piece'], (p) => stations().includes(p))?.ref.id;
  const solid = (r) => !r.item || catalog.item(r.item).layer !== 'floor';
  // A table, by what stands on it, its chairs and its guests too.
  function table(x, y) {
    const { kind, ref } = view.thingAt(x, y, ['piece', 'guest'], solid) ?? {};
    if (kind === 'guest') return ref.table;
    if (!ref) return undefined;
    const piece = ref.on ?? ref.id;
    return choices().find((p) => p.id === piece)?.id ?? seats(catalog, state.placed).find((s) => Math.floor(s.seat) === piece)?.table;
  }
  const pick = (x, y) => (mode === 'posts' ? station(x, y) : mode === 'tables' ? table(x, y) : undefined);

  function describe() {
    const h = chosen();
    const { name } = catalog.helper(h.id);
    const parts = [];
    let bad = false;
    if (mode === 'tables') {
      const { tables, seats: n } = cafe.team.covers(h.id);
      const some = own().length;
      const best = comfort(h);
      const alone = uncovered(catalog, state).length;
      parts.push(text(some ? 'area_has' : 'area_all', { name, tables, seats: n }), text(!some ? 'area_can' : n > best ? 'area_much' : 'area_good', { name, n: best }));
      if (alone) parts.push(text('area_alone', { n: alone }));
      bad = alone || (some && n > best);
    } else if (mode === 'rest') parts.push(text(h.rest ? 'rest_has' : 'rest_none', { name }));
    else {
      const n = postsOf(catalog, state, h).length;
      const empty = unstaffed(catalog, state);
      parts.push(text(n ? 'posts_has' : 'posts_all', { name, n, of: stations().length }));
      if (empty.length) parts.push(text('posts_empty', { list: new Intl.ListFormat('en-GB').format(empty.map((s) => catalog.item(s).name.toLowerCase())) }));
      bad = empty.length;
    }
    $('#area h2').textContent = text({ tables: 'area_of', rest: 'rest_of', posts: 'posts_of' }[mode], { name });
    $('#area p').textContent = parts.join(' ');
    $('#area p').classList.toggle('bad', Boolean(bad));
    $('#area .tabs').hidden = !hasArea(h);
    for (const tab of ['tables', 'rest']) button(tab).ariaSelected = String(mode === tab);
    for (const [which, names] of Object.entries(TOOLS)) for (const tool of names) button(tool).hidden = which !== mode;
    button('all').disabled = !h.tables.length;
    button('norest').disabled = !h.rest;
    button('everywhere').disabled = !h.posts.length;
    button('next').hidden = team().length < 2;
  }
  function rest(at) {
    cafe.team.setRest(id, at);
    describe();
  }
  function give(pieces) {
    cafe.team[mode === 'posts' ? 'setPosts' : 'setTables'](id, pieces);
    describe();
  }
  // One table or station more or less. The first one chosen is the only one.
  function toggle(piece) {
    const now = own();
    give(now.includes(piece) ? now.filter((p) => p !== piece) : [...now, piece]);
  }
  // All of them in one kitchen or room, or none of them when they were chosen already.
  function toggleRoom(at) {
    const zone = zoneOf(catalog.room, at);
    const here = choices().filter((p) => zoneOf(catalog.room, p) === zone).map((p) => p.id);
    if (!here.length) return;
    const now = own();
    give(here.every((p) => now.includes(p)) ? now.filter((p) => !here.includes(p)) : [...new Set([...now, ...here])]);
  }
  function within([x, y]) {
    const { rest: spot } = chosen();
    return mode === 'rest' && spot && Math.abs(x - spot.x - 0.5) <= GRIP && y >= spot.y - TALL && y <= spot.y + 0.5 + GRIP;
  }
  // To where the pointer is.
  const put = ([x, y]) => rest({ x: x - 0.5, y: y - 0.5 });
  function choose(next) {
    id = next;
    aim = null;
    mode = !hasArea(chosen()) ? 'posts' : mode === 'posts' ? 'tables' : mode;
    Object.assign(view.cam, { free: false });
    describe();
  }
  function done() {
    id = null;
    $('#area').hidden = true;
    view.cam.free = false;
    changed();
    closed();
  }
  const press = (name, act) => {
    button(name).onclick = () => {
      audio.play('tap');
      act();
    };
  };
  press('all', () => give([]));
  press('norest', () => rest(null));
  press('everywhere', () => give([]));
  for (const tab of ['tables', 'rest']) {
    press(tab, () => {
      mode = tab;
      aim = null;
      describe();
    });
  }
  press('next', () => {
    const list = team();
    choose(list[(list.findIndex((h) => h.id === id) + 1) % list.length].id);
  });
  press('done', done);

  // Where to look: the cushion, the tables or the stations.
  function target() {
    const h = chosen();
    if (mode === 'rest') return h.rest ? [h.rest.x, h.rest.y] : [h.x, h.y];
    const all = choices();
    const mine = own();
    const at = all.find((p) => p.id === aim) ?? all.find((p) => mine.includes(p.id)) ?? (mode === 'posts' && all[0]);
    return at ? [at.x, at.y] : [h.x, h.y];
  }

  return {
    get open() {
      return id !== null;
    },
    get show() {
      const posts = mode === 'posts' ? stations().map((p) => p.id) : null;
      return { areas: { id, mode, posts, own: mode === 'rest' ? [] : own(), aim, team: team(), alone: mode === 'tables' ? uncovered(catalog, state) : [] }, target: target() };
    },
    // Whether the mouse is over something to move.
    over: (x, y) => within(cell(x, y)),
    onPiece: (x, y) => Boolean(pick(x, y)),
    get held() {
      return held;
    },
    // who: a helper. Without one, whoever the notice board is about.
    start(who = null) {
      const [empty] = unstaffed(catalog, state);
      const lost = state.staff.find((h) => (h.posts.length && !postsOf(catalog, state, h).length) || (hasArea(h) && h.tables.length && !tablesOf(catalog, state, h).length));
      const alone = uncovered(catalog, state).length;
      const first = who ?? (alone ? null : lost?.id ?? (empty && state.staff.find((h) => h.job === catalog.item(empty).team)?.id)) ?? team()[0]?.id;
      if (!first) return;
      if (id === null) mode = 'tables';
      $('#area').hidden = false;
      choose(first);
      if (mode !== 'rest') $('#room').focus({ preventScroll: true });
      else button('done').focus({ preventScroll: true });
    },
    tap(x, y) {
      // Behind a helper stands a station, in front of a table a helper.
      const top = view.thingAt(x, y, mode === 'tables' ? ['piece', 'guest', 'helper'] : ['helper'], solid);
      const other = top?.kind === 'helper' && top.ref;
      const piece = pick(x, y);
      audio.play('tap');
      view.cam.free = true;
      if (piece && !(mode === 'tables' && other && other.id !== id)) return toggle(piece);
      // A station of the other team is not the floor, and neither is a plant.
      if (mode === 'tables' && top && !other) return undefined;
      if (mode === 'posts' && view.thingAt(x, y, ['piece'], (p) => catalog.item(p.item).team)) return undefined;
      if (other && other.id !== id) return choose(other.id);
      const at = cell(x, y);
      return mode === 'rest' ? put(at) : toggleRoom({ x: Math.floor(at[0]), y: Math.floor(at[1]) });
    },
    dragStart(x, y) {
      view.cam.free = true;
      held = Boolean(within(cell(x, y)));
    },
    drag(x, y, dx, dy) {
      if (!held) return view.pan(dx, dy);
      return put(cell(x, y));
    },
    drop() {
      held = false;
    },
    key(name, direction) {
      if (name === 'Escape') return done();
      if (mode !== 'rest') {
        const all = choices().map((p) => p.id);
        if (name === 'move' && all.length) {
          aim = all[(all.indexOf(aim) + (direction[0] + direction[1] < 0 ? -1 : 1) + all.length) % all.length] ?? all[0];
          view.cam.free = false;
        }
        if ((name === 'use' || name === 'KeyE') && aim) toggle(aim);
        return undefined;
      }
      if (name === 'move') {
        const { x, y } = chosen().rest ?? chosen();
        rest({ x: x + direction[0], y: y + direction[1] });
      }
      return undefined;
    },
  };
}
