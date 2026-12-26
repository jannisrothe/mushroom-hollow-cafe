// The hand that shows what a click would do: a pointing hand, one ready to grab, and one that holds.
import { isBuffet } from './fair.js';
import { seatPiece } from './grid.js';

// d outline, w paw, s shade
const HANDS = {
  point: [[6, 1], [
    '.....dd.........', '....dwwd........', '....dwwd........', '....dwwd........', '....dwwd........', '....dwwddd......', '....dwwdwwddd...', '....dwwdwwdwwdd.',
    '.dd.dwwdwwdwwdwd', 'dwwddwwwwwwwwdwd', 'dwwwdwwwwwwwwwwd', '.dwwwwwwwwwwwwwd', '..dwwwwwwwwwwwsd', '...dwwwwwwwwwsd.', '....dwwwwwwwssd.', '....dddddddddd..']],
  grab: [[8, 7], [
    '......dd.dd.....', '...dddwwdwwdd...', '..dwwdwwdwwdwd..', '..dwwdwwdwwdwd..', '..dwwdwwdwwdwddd', '...dwwwwdwwdwdwd', '...dwwwwwwwwwwwd', '.dddwwwwwwwwwwwd',
    'dwwdwwwwwwwwwwwd', 'dwwwwwwwwwwwwwwd', '.dwwwwwwwwwwwwsd', '..dwwwwwwwwwwwsd', '...dwwwwwwwwwsd.', '....dwwwwwwwssd.', '.....dwwwwwssd..', '.....ddddddddd..']],
  hold: [[8, 8], [
    '................', '................', '................', '................', '....dd.dd.dd....', '...dwwdwwdwwddd.', '...dwwwwwwwwwdwd', '....dwwwwwwwwwwd',
    '...ddwwwwwwwwwwd', '..dwwwwwwwwwwwwd', '..dwwwwwwwwwwwsd', '..dwwwwwwwwwwwsd', '...dwwwwwwwwwsd.', '....dwwwwwwwssd.', '.....dwwwwwssd..', '.....ddddddddd..']],
};
const PLAIN = { point: 'pointer', grab: 'grab', hold: 'grabbing' };
const COLOR = { d: '#4a2916', w: '#fff6e4', s: '#e6c79c' };

// CSS cursors, with the browser's own hands when the pictures don't work.
export function drawHands() {
  return Object.fromEntries(Object.entries(HANDS).map(([name, [[x, y], rows]]) => {
    const canvas = Object.assign(document.createElement('canvas'), { width: 32, height: 32 });
    const c = canvas.getContext('2d');
    rows.forEach((row, j) => [...row].forEach((v, i) => {
      if (!COLOR[v]) return;
      c.fillStyle = COLOR[v];
      c.fillRect(i * 2, j * 2, 2, 2);
    }));
    return [name, `url(${canvas.toDataURL()}) ${x * 2} ${y * 2}, ${PLAIN[name]}`];
  }));
}

// Which hand belongs over a guest or a piece, null where a click only walks.
export function handFor(catalog, state, found) {
  if (!found) return null;
  const { kind, ref } = found;
  if (kind === 'dish' || kind === 'find') return 'grab';
  if (kind === 'guest') return ref.state === 'leaving' ? null : 'point';
  const item = catalog.item(ref.item);
  const here = (seat) => seatPiece(seat) === ref.id;
  const guests = state.guests.filter((g) => g.state !== 'leaving');
  if (item.hatch) return state.ready.some((r) => r.at === ref.id) ? 'grab' : null;
  if (item.station || item.store || item.wardrobe) return 'point';
  if (item.layer === 'top') return handFor(catalog, state, { kind, ref: state.placed.find((p) => p.id === ref.on) });
  if (item.table) {
    if (isBuffet(state, ref.id)) return 'point';
    if (state.tables[ref.id]) return 'grab';
    return guests.some((g) => g.table === ref.id) ? 'point' : null;
  }
  if (guests.some((g) => here(g.seat))) return 'point';
  return Object.values(state.tables).some((list) => list.some((t) => here(t.seat))) ? 'grab' : null;
}
