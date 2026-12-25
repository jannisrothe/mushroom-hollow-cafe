// Guests who would rather sit somewhere else. They say so before they order, and only Pip or the manager can move them.
import { comfort, has } from './comfort.js';
import { way } from './grid.js';
import { level } from './layout.js';
import { managed } from './staff.js';
import { isVisitor } from './visitors.js';

const FROM = 3;
// So many ask at the same time, and one in so many thinks about it at all.
const MOST = 2;
const ONE_IN = 3;
// From this step on everybody stays where they are, see COMFORT.
const CONTENT = 3;
// Seconds until they make do with the seat they have.
const PATIENCE = 45;
const MOVED = 1;

export const isAsking = (g) => g.state === 'asking';
export const seekOf = (catalog, g) => catalog.wishes.find((k) => k.id === g.seek.kind);

// game: { say(text, values, name), feel(g, points), pairs(), free(): seats nobody has, walk(g, cell) }
export function createMoves(catalog, state, { say, feel, pairs, free, walk }) {
  let look = 0;
  const stepOf = (pair) => comfort(catalog, state, pair).step;
  const pairOf = (g) => pairs().find((p) => p.seat === g.seat);
  // Free seats with what they are after that are nicer than their own. The nicest first, and of those the closest.
  function better(g, here, kinds) {
    const now = stepOf(here);
    return free().filter((s) => kinds.some((k) => has(catalog, state, k, s))).map((s) => ({ ...s, step: stepOf(s) })).filter((s) => s.step > now)
      .sort((a, b) => b.step - a.step || way(catalog.room, g, { x: a.cell[0], y: a.cell[1] }) - way(catalog.room, g, { x: b.cell[0], y: b.cell[1] }));
  }
  const manager = () => managed(state) && state.managing.guests;
  function stay(g) {
    delete g.seek;
    Object.assign(g, { state: 'seated', waited: 0 });
  }

  return {
    // They have just sat down.
    arrived(g) {
      if (g.settled) return;
      g.settled = true;
      if ((g.id + state.day) % ONE_IN || state.closing || level(catalog, state.renown) < FROM || isVisitor(catalog, g) || catalog.guest(g.who).special) return;
      if (!manager() && state.elsewhere) return;
      const here = pairOf(g);
      if (state.guests.filter(isAsking).length >= MOST || !here || stepOf(here) >= CONTENT) return;
      const lacking = catalog.wishes.filter((k) => k.seats && !has(catalog, state, k, here));
      const [best] = better(g, here, lacking);
      if (!best) return;
      const kinds = lacking.filter((k) => has(catalog, state, k, best));
      const kind = kinds[g.id % kinds.length];
      Object.assign(g, { state: 'asking', seek: { kind: kind.id, left: PATIENCE } });
      // The manager sees to it without a word.
      if (!manager()) say('request', { line: kind.seats[g.id % kind.seats.length] }, g.name);
    },
    // Up and over to the seat they asked for. by: the manager, or nobody when it is Pip.
    grant(g, by) {
      const kind = seekOf(catalog, g);
      const here = pairOf(g);
      const [spot] = here ? better(g, here, [kind]) : [];
      if (!spot) {
        stay(g);
        if (!by) say('move_taken', {}, g.name);
        return false;
      }
      delete g.seek;
      Object.assign(g, { state: 'arriving', seat: spot.seat, table: spot.table, face: spot.dir, waited: 0 });
      walk(g, spot.cell);
      feel(g, MOVED);
      if (!by) say('move_thanks', {}, g.name);
      return true;
    },
    tick(dt) {
      const all = state.guests.filter(isAsking);
      for (const g of all) if ((g.seek.left -= dt) <= 0 || state.closing) stay(g);
      if ((look -= dt) > 0) return;
      look = 1;
      // The seat is gone, or theirs has become just as good.
      for (const g of all.filter(isAsking)) {
        const here = pairOf(g);
        if (!here || !better(g, here, [seekOf(catalog, g)]).length) stay(g);
      }
    },
  };
}
