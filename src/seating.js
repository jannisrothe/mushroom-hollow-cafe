// Choosing a seat for an unusual visitor. The café stands still meanwhile.
import { seatPiece } from './grid.js';

const $ = (s) => document.querySelector(s);

export function createSeating({ catalog, cafe, view, audio, changed, closed, decorate }) {
  const { text } = catalog;
  // Who is waiting: { guest, name }.
  let who = null;
  // The seat the arrow keys are at.
  let aim = null;

  function say(message, bad = false) {
    $('#seat [role=status]').textContent = message;
    $('#seat [role=status]').classList.toggle('bad', bad);
  }
  function done() {
    who = null;
    $('#seat').hidden = true;
    view.cam.free = false;
    changed();
    closed();
  }
  function choose(seat) {
    const result = cafe.visitors.seat(who.guest, seat);
    if (!result.ok) {
      audio.play('tap', 0.7);
      say(text(result.why), true);
      return;
    }
    audio.play('end');
    done();
  }
  $('#seat [data-seat=move]').onclick = () => { done(); decorate(); };
  $('#seat [data-seat=later]').onclick = () => { audio.play('tap'); done(); };

  return {
    get open() {
      return who !== null;
    },
    get show() {
      return { free: { seats: cafe.visitors.free(), aim } };
    },
    start({ guest, name, hint }) {
      who = { guest, name };
      aim = null;
      $('#seat').hidden = false;
      $('#seat .scene').textContent = hint;
      say(text(cafe.visitors.free().length ? 'visitor_seat' : 'visitor_seat_none', { name }));
      $('#room').focus({ preventScroll: true });
    },
    tap(x, y) {
      view.cam.free = true;
      const found = view.thingAt(x, y, ['seat']) ?? view.thingAt(x, y, ['piece', 'guest']);
      if (!found) return;
      const { kind, ref } = found;
      const seat = kind === 'piece' ? cafe.visitors.free().find((s) => seatPiece(s) === ref.id) : ref.seat;
      if (seat) choose(seat);
    },
    dragStart() {
      view.cam.free = true;
    },
    drag: (x, y, dx, dy) => view.pan(dx, dy),
    drop() {},
    key(name, direction) {
      const all = cafe.visitors.free();
      if (name === 'Escape') done();
      if (name === 'move' && all.length) aim = all[(all.indexOf(aim) + (direction[0] + direction[1] < 0 ? -1 : 1) + all.length) % all.length] ?? all[0];
      if ((name === 'use' || name === 'KeyE') && aim) choose(aim);
    },
  };
}
