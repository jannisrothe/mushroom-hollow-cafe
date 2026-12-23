// Arranging the café: pick things up, turn, store and sell them.
import { CELL, area, seatPiece, seats, wallAt } from './grid.js';
import { el } from './dom.js';
import { iconOf } from './panels.js';

const $ = (s) => document.querySelector(s);

export function createDecorate({ catalog, state, layout, view, audio, changed, closed }) {
  const text = catalog.text;
  let open = false;
  let selected = null;
  let held = null;

  const find = (id) => state.placed.find((p) => p.id === id);
  function say(message, bad = false) {
    $('#reason').textContent = message;
    $('#reason').classList.toggle('bad', bad);
  }

  // What is worth knowing about the selected thing.
  function describe() {
    const piece = find(selected);
    if (!piece) return say(text('decorate_help'));
    const item = catalog.item(piece.item);
    if (!item.seat || seats(catalog, state.placed).some((s) => seatPiece(s.seat) === piece.id)) return say(item.name);
    const turned = item.turns && [0, 1, 2, 3].some((dir) => seats(catalog, state.placed.map((p) => (p === piece ? { ...p, dir } : p))).some((s) => seatPiece(s.seat) === piece.id));
    return say(text(turned ? 'faces_away' : 'not_seat'));
  }

  function refresh() {
    const item = selected && find(selected) ? catalog.item(find(selected).item) : null;
    const tool = (name) => $(`[data-tool=${name}]`);
    tool('turn').disabled = !item?.turns;
    tool('putAway').disabled = !item;
    tool('sell').disabled = !item?.price;
    tool('sell').textContent = text('sell', { n: item?.price ? Math.floor(item.price / 2) : 0 });
    const things = Object.entries(state.storeroom).map(([id, n]) => el('button', { title: catalog.item(id).name, ariaLabel: `${catalog.item(id).name}, ${n}`, onclick: () => take(id) },
      el('img', { src: iconOf(catalog.item(id)), alt: '' }), ...(n > 1 ? [el('span', { textContent: n })] : [])));
    $('#store').replaceChildren(...(things.length ? things : [el('p', { textContent: text('storeroom_empty') })]));
  }

  function after(result, cue = 'ingredient') {
    if (!result.ok) {
      say(text(result.why), true);
      audio.play('tap', 0.7);
      return result;
    }
    if (result.piece) selected = result.piece.id;
    if (!find(selected)) selected = null;
    audio.play(cue);
    describe();
    refresh();
    changed();
    return result;
  }

  // Out of the storeroom and straight into a free spot, ready to be moved.
  function take(id) {
    const spot = layout.spot(id, view.middle());
    if (!spot) return say(text(catalog.item(id).layer === 'top' ? 'no_table_free' : 'no_spot'), true);
    view.cam.free = false;
    return after(layout.place(id, spot.x, spot.y, spot.dir, spot.on));
  }

  const onTable = (piece) => {
    if (catalog.item(piece.item).layer !== 'top') return null;
    const box = area(catalog, piece);
    return state.placed.find((p) => {
      const t = area(catalog, p);
      return catalog.item(p.item).table && box.x >= t.x && box.y >= t.y && box.x + box.w <= t.x + t.w && box.y + box.d <= t.y + t.d;
    })?.id ?? null;
  };

  const tools = {
    turn: () => after(layout.turn(selected)),
    putAway: () => after(layout.putAway(selected), 'clear'),
    sell: () => after(layout.sell(selected), 'end'),
    undo: () => {
      const { ok } = layout.undo();
      if (ok) after({ ok }, 'clear');
    },
    done: () => {
      open = false;
      selected = held = null;
      layout.finish();
      $('#decor').hidden = true;
      view.cam.free = false;
      changed();
      closed();
    },
  };
  for (const [name, act] of Object.entries(tools)) $(`[data-tool=${name}]`).onclick = act;

  function nudge([dx, dy]) {
    const piece = find(selected);
    if (!piece) return;
    view.cam.free = false;
    // Hop over whatever is in the way.
    for (let n = 1; n < Math.max(catalog.room.w - catalog.room.left, catalog.room.d - catalog.room.top); n++) {
      const next = { ...piece, x: piece.x + dx * n, y: piece.y + dy * n };
      next.on = onTable(next);
      if (!layout.check(next)) {
        after(layout.move(piece.id, next.x, next.y, next.dir, next.on), 'tap');
        return;
      }
    }
    after({ ok: false, why: layout.check({ ...piece, x: piece.x + dx, y: piece.y + dy }) ?? 'outside' });
  }

  return {
    get open() {
      return open;
    },
    get show() {
      const piece = find(selected);
      const box = piece && area(catalog, piece);
      return { selected, target: box ? [box.x + box.w / 2, box.y + box.d / 2] : null, ghost: held?.piece ?? null, bad: Boolean(held?.why) };
    },
    start(id = null) {
      open = true;
      selected = null;
      view.cam.free = false;
      layout.begin();
      $('#decor').hidden = false;
      describe();
      refresh();
      if (id) take(id);
    },
    tap(x, y) {
      view.cam.free = true;
      selected = view.thingAt(x, y, ['piece'])?.ref.id ?? null;
      describe();
      refresh();
    },
    dragStart(x, y) {
      view.cam.free = true;
      const piece = view.thingAt(x, y, ['piece'])?.ref;
      if (!piece) return;
      selected = piece.id;
      refresh();
      const why = layout.check(piece);
      if (why === 'in_use') return say(text(why), true);
      const [wx, wy] = view.toWorld(x, y);
      held = { piece: { ...piece }, dx: wx - piece.x * CELL, dy: wy - piece.y * CELL, why: null };
      return undefined;
    },
    drag(x, y, dx, dy) {
      if (!held) return view.pan(dx, dy);
      const [wx, wy] = view.toWorld(x, y);
      const { piece } = held;
      const [cx, cy] = [Math.round((wx - held.dx) / CELL), catalog.item(piece.item).layer === 'wall' ? wallAt(catalog.room, wx / CELL, wy / CELL) : Math.round((wy - held.dy) / CELL)];
      if (cx === piece.x && cy === piece.y) return undefined;
      Object.assign(piece, { x: cx, y: cy });
      piece.on = onTable(piece);
      held.why = layout.check(piece);
      return held.why ? say(text(held.why), true) : describe();
    },
    drop(cancelled) {
      if (!held) return;
      const { piece, why } = held;
      const old = find(piece.id);
      held = null;
      if (cancelled || (old.x === piece.x && old.y === piece.y)) return describe();
      after(why ? { ok: false, why } : layout.move(piece.id, piece.x, piece.y, piece.dir, piece.on));
    },
    key(name, direction) {
      if (name === 'move') nudge(direction);
      if (name === 'use') {
        const i = state.placed.findIndex((p) => p.id === selected);
        selected = state.placed[(i + 1) % state.placed.length]?.id ?? null;
        describe();
        refresh();
      }
      if (name === 'KeyR' && selected) tools.turn();
      if ((name === 'Delete' || name === 'Backspace') && selected) tools.putAway();
      if (name === 'KeyZ') tools.undo();
      if (name === 'Escape') tools.done();
    },
  };
}
