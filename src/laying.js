// Choosing the tables of the buffet on the map. The café stands still meanwhile.
import { buffet, invited, roomOn, toggleTable } from './fair.js';
import { seats } from './grid.js';

const $ = (s) => document.querySelector(s);

export function createLaying({ catalog, state, view, audio, changed, closed }) {
  const { text } = catalog;
  let open = false;
  // The table the arrow keys are at.
  let aim = null;
  const tables = () => state.placed.filter((p) => catalog.item(p.item).table);

  function describe() {
    const mine = buffet(catalog, state);
    const left = seats(catalog, state.placed).filter((s) => !state.fair.tables.includes(s.table)).length;
    const few = left < invited(catalog, state);
    $('#laying p').textContent = `${text('fair_lay')} ${text('fair_laid', { n: mine.length, room: roomOn(catalog, mine), seats: left })}${few ? ` ${text('fair_seats_few')}` : ''}`;
    $('#laying p').classList.toggle('bad', few);
  }
  function toggle(id) {
    audio.play('tap');
    toggleTable(state, id);
    describe();
  }
  function done() {
    open = false;
    $('#laying').hidden = true;
    view.cam.free = false;
    changed();
    closed();
  }
  $('#laying button').onclick = () => { audio.play('tap'); done(); };
  // A table, by what stands on it and its chairs too.
  function pick(x, y) {
    const ref = view.thingAt(x, y, ['piece'], (p) => catalog.item(p.item)?.layer !== 'floor')?.ref;
    const piece = ref && (ref.on ?? ref.id);
    return tables().find((p) => p.id === piece)?.id ?? seats(catalog, state.placed).find((s) => Math.floor(s.seat) === piece)?.table;
  }

  return {
    get open() {
      return open;
    },
    get show() {
      const at = tables().find((p) => p.id === aim);
      return { picked: buffet(catalog, state).map((p) => p.id), aim, ...(at ? { target: [at.x, at.y] } : {}) };
    },
    onPiece: (x, y) => Boolean(pick(x, y)),
    start() {
      open = true;
      aim = null;
      $('#laying').hidden = false;
      describe();
      $('#room').focus({ preventScroll: true });
    },
    tap(x, y) {
      view.cam.free = true;
      const id = pick(x, y);
      if (id) toggle(id);
    },
    dragStart() {
      view.cam.free = true;
    },
    drag: (x, y, dx, dy) => view.pan(dx, dy),
    drop() {},
    key(name, direction) {
      const all = tables().map((p) => p.id);
      if (name === 'Escape') done();
      if (name === 'move' && all.length) {
        aim = all[(all.indexOf(aim) + (direction[0] + direction[1] < 0 ? -1 : 1) + all.length) % all.length] ?? all[0];
        view.cam.free = false;
      }
      if ((name === 'use' || name === 'KeyE') && aim) toggle(aim);
    },
  };
}
