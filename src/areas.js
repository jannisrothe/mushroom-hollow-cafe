// Places for the team: which tables a server looks after (a square on the floor to move and to size), where they
// wait, and at which stations a maker works.
import { CELL, zoneOf } from './grid.js';
import { RADIUS, comfort, hasArea, hasPlace, postsOf, uncovered, unstaffed } from './staff.js';

const $ = (s) => document.querySelector(s);
const FIRST = 7;
// So many cells around the cushion still take hold of it.
const GRIP = 1.5;
// And whoever sits on it.
const TALL = 3;
// Which buttons belong to what is being set.
const TOOLS = { tables: ['smaller', 'bigger', 'all'], rest: ['norest'], posts: ['everywhere'] };

// game: { catalog, state, cafe, view, audio, changed(), closed() }
export function createAreas({ catalog, state, cafe, view, audio, changed, closed }) {
  const { text } = catalog;
  let id = null;
  let held = false;
  let mode = 'tables';
  // The station the arrow keys are at.
  let aim = null;
  const team = () => state.staff.filter(hasPlace);
  const chosen = () => state.staff.find((h) => h.id === id);
  const cell = (x, y) => view.toWorld(x, y).map((v) => v / CELL);
  const button = (name) => $(`#area [data-area=${name}]`);
  const stations = () => state.placed.filter((p) => catalog.item(p.item).team === chosen().job);

  // Whatever stands in front of it, for somebody making drinks only stations for drinks count.
  const station = (x, y) => mode === 'posts' && view.thingAt(x, y, ['piece'], (p) => stations().includes(p))?.ref;

  function describe() {
    const h = chosen();
    const { name } = catalog.helper(h.id);
    const parts = [];
    let bad = false;
    if (mode === 'tables') {
      const { tables, seats } = cafe.team.covers(h.id);
      const best = comfort(h);
      const alone = uncovered(catalog, state).length;
      parts.push(text(h.area ? 'area_has' : 'area_all', { tables, seats }), text(!h.area ? 'area_can' : seats > best ? 'area_much' : 'area_good', { name, n: best }));
      if (alone) parts.push(text('area_alone', { n: alone }));
      bad = alone || (h.area && seats > best);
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
    button('smaller').disabled = h.area?.r <= RADIUS[0];
    button('bigger').disabled = h.area?.r >= RADIUS[1];
    button('all').disabled = !h.area;
    button('norest').disabled = !h.rest;
    button('everywhere').disabled = !h.posts.length;
    button('next').hidden = team().length < 2;
  }
  function set(square) {
    cafe.team.setArea(id, square);
    describe();
  }
  function rest(at) {
    cafe.team.setRest(id, at);
    describe();
  }
  function work(posts) {
    cafe.team.setPosts(id, posts);
    describe();
  }
  // One station more or less. The first one chosen is the only one.
  function toggle(piece) {
    const now = postsOf(catalog, state, chosen());
    work(now.includes(piece) ? now.filter((p) => p !== piece) : [...now, piece]);
  }
  // All stations in one kitchen or room, or none of them when they were chosen already.
  function toggleRoom(at) {
    const zone = zoneOf(catalog.room, at);
    const here = stations().filter((p) => zoneOf(catalog.room, p) === zone).map((p) => p.id);
    if (!here.length) return;
    const now = postsOf(catalog, state, chosen());
    work(here.every((p) => now.includes(p)) ? now.filter((p) => !here.includes(p)) : [...new Set([...now, ...here])]);
  }
  const now = () => chosen().area ?? { x: chosen().x + 0.5, y: chosen().y + 0.5, r: FIRST };
  function within([x, y]) {
    const { area, rest: spot } = chosen();
    if (mode === 'rest') return spot && Math.abs(x - spot.x - 0.5) <= GRIP && y >= spot.y - TALL && y <= spot.y + 0.5 + GRIP;
    return mode === 'tables' && area && Math.max(Math.abs(x - area.x), Math.abs(y - area.y)) <= area.r;
  }
  // To where the pointer is.
  function put([x, y]) {
    if (mode === 'rest') rest({ x: x - 0.5, y: y - 0.5 });
    if (mode === 'tables') set({ ...now(), x, y });
  }
  function choose(next) {
    id = next;
    aim = null;
    mode = !hasArea(chosen()) ? 'posts' : mode === 'posts' ? 'tables' : mode;
    Object.assign(view.cam, { free: false });
    describe();
  }
  function grow(step) {
    audio.play('tap');
    const from = now();
    set({ ...from, r: chosen().area ? from.r + step : from.r });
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
  button('smaller').onclick = () => grow(-1);
  button('bigger').onclick = () => grow(1);
  press('all', () => set(null));
  press('norest', () => rest(null));
  press('everywhere', () => work([]));
  for (const tab of ['tables', 'rest']) {
    press(tab, () => {
      mode = tab;
      describe();
    });
  }
  press('next', () => {
    const list = team();
    choose(list[(list.findIndex((h) => h.id === id) + 1) % list.length].id);
  });
  press('done', done);

  // Where to look: the area, the cushion, or the stations.
  function target() {
    const h = chosen();
    if (mode === 'tables' && h.area) return [h.area.x, h.area.y];
    if (mode === 'rest' && h.rest) return [h.rest.x, h.rest.y];
    const all = mode === 'posts' ? stations() : [];
    const own = postsOf(catalog, state, h);
    const at = all.find((p) => p.id === aim) ?? all.find((p) => own.includes(p.id)) ?? all[0];
    return at ? [at.x, at.y] : [h.x, h.y];
  }

  return {
    get open() {
      return id !== null;
    },
    get show() {
      const h = chosen();
      const posts = mode === 'posts' ? { all: stations().map((p) => p.id), own: postsOf(catalog, state, h), aim } : null;
      return { areas: { id, mode, posts, team: team(), alone: mode === 'tables' ? uncovered(catalog, state) : [] }, target: target() };
    },
    // Whether the mouse is over something to move.
    over: (x, y) => within(cell(x, y)),
    onStation: (x, y) => Boolean(station(x, y)),
    get held() {
      return held;
    },
    // who: a helper. Without one, whoever the notice board is about.
    start(who = null) {
      const [empty] = unstaffed(catalog, state);
      const lost = state.staff.find((h) => h.posts.length && !postsOf(catalog, state, h).length);
      const alone = uncovered(catalog, state).length;
      const first = who ?? (alone ? null : lost?.id ?? (empty && state.staff.find((h) => h.job === catalog.item(empty).team)?.id)) ?? team()[0]?.id;
      if (!first) return;
      mode = 'tables';
      $('#area').hidden = false;
      choose(first);
      if (mode === 'posts') $('#room').focus({ preventScroll: true });
      else button('done').focus({ preventScroll: true });
    },
    tap(x, y) {
      const other = view.thingAt(x, y, ['helper'])?.ref;
      const piece = station(x, y);
      audio.play('tap');
      view.cam.free = true;
      if (piece) return toggle(piece.id);
      // A station of the other team is not the floor.
      if (mode === 'posts' && view.thingAt(x, y, ['piece'], (p) => catalog.item(p.item).team)) return undefined;
      if (other && other.id !== id) return choose(other.id);
      const at = cell(x, y);
      return mode === 'posts' ? toggleRoom({ x: Math.floor(at[0]), y: Math.floor(at[1]) }) : put(at);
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
      if (mode === 'posts') {
        const all = stations().map((p) => p.id);
        if (name === 'move' && all.length) {
          aim = all[(all.indexOf(aim) + (direction[0] + direction[1] < 0 ? -1 : 1) + all.length) % all.length] ?? all[0];
          view.cam.free = false;
        }
        if ((name === 'use' || name === 'KeyE') && aim) toggle(aim);
        return undefined;
      }
      const a = now();
      if (name === 'move' && mode === 'tables') set({ ...a, x: a.x + direction[0], y: a.y + direction[1] });
      if (name === 'move' && mode === 'rest') {
        const { x, y } = chosen().rest ?? chosen();
        rest({ x: x + direction[0], y: y + direction[1] });
      }
      if (mode === 'tables' && (name === 'Minus' || name === 'NumpadSubtract')) grow(-1);
      if (mode === 'tables' && (name === 'Equal' || name === 'NumpadAdd')) grow(1);
      return undefined;
    },
  };
}
