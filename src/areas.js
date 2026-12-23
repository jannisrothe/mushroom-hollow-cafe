// Setting which tables a server looks after: a square on the floor to move and to size.
import { CELL } from './grid.js';
import { RADIUS, comfort, hasArea, uncovered } from './staff.js';

const $ = (s) => document.querySelector(s);
const FIRST = 7;

// game: { catalog, state, cafe, view, audio, changed(), closed() }
export function createAreas({ catalog, state, cafe, view, audio, changed, closed }) {
  const { text } = catalog;
  let id = null;
  let held = false;
  const team = () => state.staff.filter(hasArea);
  const chosen = () => state.staff.find((h) => h.id === id);
  const cell = (x, y) => view.toWorld(x, y).map((v) => v / CELL);
  const button = (name) => $(`#area [data-area=${name}]`);

  function describe() {
    const h = chosen();
    const { tables, seats } = cafe.team.covers(h.id);
    const { name } = catalog.helper(h.id);
    const best = comfort(h);
    $('#area h2').textContent = text('area_of', { name });
    const parts = [text(h.area ? 'area_has' : 'area_all', { tables, seats })];
    parts.push(text(!h.area ? 'area_can' : seats > best ? 'area_much' : 'area_good', { name, n: best }));
    const alone = uncovered(catalog, state).length;
    if (alone) parts.push(text('area_alone', { n: alone }));
    $('#area p').textContent = parts.join(' ');
    $('#area p').classList.toggle('bad', Boolean(alone) || (h.area && seats > best));
    button('smaller').disabled = h.area?.r <= RADIUS[0];
    button('bigger').disabled = h.area?.r >= RADIUS[1];
    button('all').disabled = !h.area;
    button('next').hidden = team().length < 2;
  }
  function set(square) {
    cafe.team.setArea(id, square);
    describe();
  }
  const now = () => chosen().area ?? { x: chosen().x + 0.5, y: chosen().y + 0.5, r: FIRST };
  const within = ([x, y]) => chosen().area && Math.max(Math.abs(x - chosen().area.x), Math.abs(y - chosen().area.y)) <= chosen().area.r;
  function choose(next) {
    id = next;
    const { area } = chosen();
    if (area) Object.assign(view.cam, { free: false });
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
  button('smaller').onclick = () => grow(-1);
  button('bigger').onclick = () => grow(1);
  button('all').onclick = () => {
    audio.play('tap');
    set(null);
  };
  button('next').onclick = () => {
    audio.play('tap');
    const list = team();
    choose(list[(list.findIndex((h) => h.id === id) + 1) % list.length].id);
  };
  button('done').onclick = () => {
    audio.play('tap');
    done();
  };

  return {
    get open() {
      return id !== null;
    },
    get show() {
      const h = chosen();
      return { areas: { id, team: team(), alone: uncovered(catalog, state) }, target: h.area ? [h.area.x, h.area.y] : [h.x, h.y] };
    },
    // Whether the mouse is over something to move.
    over: (x, y) => within(cell(x, y)),
    get held() {
      return held;
    },
    start(who = null) {
      const first = who ?? team()[0]?.id;
      if (!first) return;
      $('#area').hidden = false;
      choose(first);
      button('done').focus({ preventScroll: true });
    },
    tap(x, y) {
      const other = view.thingAt(x, y, ['helper'])?.ref;
      audio.play('tap');
      view.cam.free = true;
      if (other && other.id !== id) return choose(other.id);
      const [cx, cy] = cell(x, y);
      return set({ ...now(), x: cx, y: cy });
    },
    dragStart(x, y) {
      view.cam.free = true;
      held = Boolean(within(cell(x, y)));
    },
    drag(x, y, dx, dy) {
      if (!held) return view.pan(dx, dy);
      const [cx, cy] = cell(x, y);
      return set({ ...now(), x: cx, y: cy });
    },
    drop() {
      held = false;
    },
    key(name, direction) {
      const a = now();
      if (name === 'move') set({ ...a, x: a.x + direction[0], y: a.y + direction[1] });
      if (name === 'Minus' || name === 'NumpadSubtract') grow(-1);
      if (name === 'Equal' || name === 'NumpadAdd') grow(1);
      if (name === 'Escape') done();
    },
  };
}
