// Arranging the café: pick things up, turn, store and sell them.
import { COMFORT, comfort, seatSigns } from './comfort.js';
import { helps, requestsOf } from './requests.js';
import { roomName } from './covers.js';
import { CELL, area, hatches, passes, seatPiece, seats, wallAt } from './grid.js';
import { roomOfHatch } from './supply.js';
import { el } from './dom.js';
import { iconOf } from './panels.js';

const $ = (s) => document.querySelector(s);
// So many cells higher than its place on the floor.
const TOP = 1;

export function createDecorate({ catalog, state, layout, view, audio, changed, closed }) {
  const text = catalog.text;
  let open = false;
  let selected = null;
  // The seat that was tapped. A bench has two.
  let spot = null;
  // What is on its way to a new place. fresh: straight from the storeroom, it stays at the pointer until it is put down.
  let held = null;

  // Where the mouse is in the room. A finger is nowhere until it touches.
  let at = null;

  // Hatches belong to the house: they only move along their wall.
  const holes = () => [...hatches(catalog.room), ...passes(catalog.room)];
  const isHole = (piece) => Boolean(piece && catalog.item(piece.item).hatch);
  const find = (id) => state.placed.find((p) => p.id === id) ?? holes().find((p) => p.id === id);
  function say(message, bad = false) {
    $('#reason').textContent = message;
    $('#reason').classList.toggle('bad', bad);
  }

  const names = (list) => new Intl.ListFormat('en-GB', { type: 'disjunction' }).format(list);
  // How nice a seat is, why, and what would make it nicer.
  // On a card of its own, so that nothing below it changes its size.
  function card(pair) {
    const { step, groups } = comfort(catalog, state, pair);
    const missing = step < COMFORT.length - 1 ? helps(catalog, state, pair).slice(0, 2).map((k) => k.thing) : [];
    const wish = requestsOf(catalog, state).find((o) => o.seat === pair.seat);
    const piece = find(seatPiece(pair.seat));
    $('#about').replaceChildren(
      el('h3', { textContent: catalog.item(piece.item).name }),
      el('p', { className: 'rating', ariaLabel: text('comfort_stars', { n: step + 1, step: text(`comfort_${COMFORT[step]}`) }) }, el('span', { className: 'full', textContent: '★'.repeat(step + 1) }), el('span', { textContent: '★'.repeat(COMFORT.length - 1 - step) }), ` ${text(`comfort_${COMFORT[step]}`)}`),
      el('ul', {}, ...groups.map(({ id, points, most }) => {
        const bar = el('i');
        bar.style.setProperty('--full', points / most);
        return el('li', { title: text('comfort_points', { name: text(`comfort_group_${id}`), n: points, most }) }, text(`comfort_group_${id}`), bar);
      })),
      ...(missing.length ? [el('p', { textContent: text('comfort_helps', { list: names(missing) }) })] : []),
      ...(wish ? [el('p', { textContent: `${wish.name}: ${wish.line}` })] : []),
    );
    // On the side where the seat is not.
    $('#about').classList.toggle('right', view.toScreen((piece.x + 1) * CELL) < innerWidth / 2);
  }

  // The signs on the seats. Worked out again only when something is different.
  let signs = [];
  let seen = null;
  function seatsNow() {
    const now = held && [held.piece.x, held.piece.y, held.piece.dir, held.piece.on, held.piece.id, held.piece.item, Boolean(held.why)].join();
    const n = state.placed.length;
    if (seen?.placed === state.placed && seen.n === n && seen.now === now && seen.floor === state.floor && seen.wallpaper === state.wallpaper) return signs;
    seen = { placed: state.placed, n, now, floor: state.floor, wallpaper: state.wallpaper };
    const wishes = requestsOf(catalog, state);
    signs = seatSigns(catalog, state, isHole(held?.piece) ? null : held?.piece, Boolean(held?.why)).map((s) => ({ ...s, picture: wishes.find((o) => o.seat === s.seat)?.picture }));
    return signs;
  }

  // What is worth knowing about the selected thing.
  function describe() {
    $('#about').hidden = true;
    if (held?.fresh) return held.why ? say(text(held.why), true) : say(text('put_down', { name: catalog.item(held.piece.item).name }));
    const piece = find(selected);
    if (!piece) return say(text('decorate_help'));
    const item = catalog.item(piece.item);
    if (item.hatch) return say(text('hatch_move', { room: roomName(catalog, roomOfHatch(piece.id)) }));
    if (!item.seat) return say(item.name);
    const here = seats(catalog, state.placed).filter((s) => seatPiece(s.seat) === piece.id);
    if (here.length) {
      card(here.find((s) => s.seat === spot) ?? here[0]);
      // Not while something is on its way.
      $('#about').hidden = Boolean(held);
      return say(item.name);
    }
    const turned = item.turns && [0, 1, 2, 3].some((dir) => seats(catalog, state.placed.map((p) => (p === piece ? { ...p, dir } : p))).some((s) => seatPiece(s.seat) === piece.id));
    return say(text(turned ? 'faces_away' : 'not_seat'));
  }

  function refresh() {
    const fresh = held?.fresh;
    const item = fresh ? catalog.item(held.piece.item) : selected && find(selected) ? catalog.item(find(selected).item) : null;
    const tool = (name) => $(`[data-tool=${name}]`);
    tool('turn').disabled = !item?.turns;
    tool('putAway').disabled = !item || Boolean(item.hatch);
    tool('sell').disabled = !item?.price || Boolean(fresh);
    tool('sell').textContent = text('sell', { n: item?.price ? Math.floor(item.price / 2) : 0 });
    const things = Object.entries(state.storeroom).map(([id, n]) => el('button', { title: catalog.item(id).name, ariaLabel: `${catalog.item(id).name}, ${n}`, ariaPressed: String(Boolean(fresh) && held.piece.item === id), onclick: () => take(id) },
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

  // Out of the storeroom and to the pointer. Nothing is placed yet. dir: how the last one of its kind stood.
  function take(id, dir = 0, turned = false) {
    selected = null;
    held = { fresh: true, turned, piece: { id: 0, item: id, x: 0, y: 0, dir, on: null }, why: null };
    view.cam.free = true;
    carry(at ?? view.middle().map((v) => v * CELL));
    refresh();
  }
  // Its middle goes to where the pointer is, in the room.
  function carry([wx, wy]) {
    const { piece } = held;
    const { w, d } = area(catalog, piece);
    const { layer } = catalog.item(piece.item);
    const [x, y] = [wx / CELL, wy / CELL];
    if (layer === 'wall') return hold(Math.round(x - w / 2), wallAt(catalog.room, x, y));
    // The top of a table is drawn above the cells it stands on.
    const table = layer === 'top' && state.placed.filter((p) => catalog.item(p.item).table).map((p) => area(catalog, p)).find((t) => x >= t.x && x <= t.x + t.w && y >= t.y - TOP && y <= t.y + t.d);
    if (!table) return hold(Math.round(x - w / 2), Math.round(y - d / 2));
    const on = (v, from, room) => Math.max(from, Math.min(from + room, Math.round(v)));
    return hold(on(x - w / 2, table.x, table.w - w), on(y + TOP / 2 - d / 2, table.y, table.d - d));
  }
  function hold(x, y) {
    const { piece } = held;
    Object.assign(piece, { x, y });
    piece.on = onTable(piece);
    if (!held.turned) piece.dir = layout.facing(piece);
    held.why = layout.check(piece);
    describe();
  }
  // Down where it is, when it fits there. With more of its kind the next one follows.
  function putDown() {
    const { piece, turned, why } = held;
    if (why) return after({ ok: false, why });
    held = null;
    const result = after(layout.place(piece.item, piece.x, piece.y, piece.dir, piece.on));
    if (result.ok && state.storeroom[piece.item]) take(piece.item, piece.dir, turned);
    return result;
  }
  function letGo() {
    held = null;
    audio.play('clear');
    describe();
    refresh();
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
    turn: () => {
      if (!held?.fresh) return after(layout.turn(selected));
      const { piece } = held;
      if (!catalog.item(piece.item).turns) return undefined;
      piece.dir = (piece.dir + 1) % 4;
      held.turned = true;
      audio.play('ingredient');
      return hold(piece.x, piece.y);
    },
    putAway: () => (held?.fresh ? letGo() : after(layout.putAway(selected), 'clear')),
    sell: () => after(layout.sell(selected), 'end'),
    undo: () => {
      const { ok } = layout.undo();
      if (ok) after({ ok }, 'clear');
    },
    done: () => {
      open = false;
      selected = held = null;
      layout.finish();
      $('#decor').hidden = $('#about').hidden = true;
      view.cam.free = false;
      changed();
      closed();
    },
  };
  for (const [name, act] of Object.entries(tools)) $(`[data-tool=${name}]`).onclick = act;

  function nudge([dx, dy]) {
    if (held?.fresh) {
      view.cam.free = false;
      return hold(held.piece.x + dx, held.piece.y + dy);
    }
    const piece = find(selected);
    if (!piece || (dy && isHole(piece))) return undefined;
    view.cam.free = false;
    // Hop over whatever is in the way.
    for (let n = 1; n < Math.max(catalog.room.w - catalog.room.left, catalog.room.d - catalog.room.top); n++) {
      const next = { ...piece, x: piece.x + dx * n, y: piece.y + dy * n };
      next.on = onTable(next);
      if (!layout.check(next)) {
        after(layout.move(piece.id, next.x, next.y, next.dir, next.on), 'tap');
        return undefined;
      }
    }
    return after({ ok: false, why: layout.check({ ...piece, x: piece.x + dx, y: piece.y + dy }) ?? 'outside' });
  }

  return {
    get open() {
      return open;
    },
    get show() {
      const piece = held?.fresh ? held.piece : find(selected);
      const box = piece && area(catalog, piece);
      return { selected, target: box ? [box.x + box.w / 2, box.y + box.d / 2] : null, ghost: held?.piece ?? null, bad: Boolean(held?.why), signs: open ? seatsNow() : [] };
    },
    // id: something from the storeroom to put down. seat: one to look at.
    start(id = null, seat = null) {
      open = true;
      seen = held = at = null;
      spot = seat;
      selected = seat && seatPiece(seat);
      view.cam.free = false;
      layout.begin();
      $('#decor').hidden = false;
      describe();
      refresh();
      if (id) take(id);
    },
    hover(mouse) {
      if (!mouse) return;
      at = view.toWorld(...mouse);
      if (held?.fresh) carry(at);
    },
    tap(x, y) {
      view.cam.free = true;
      if (held?.fresh) {
        carry(view.toWorld(x, y));
        putDown();
        return;
      }
      spot = view.thingAt(x, y, ['seat'])?.ref.seat ?? null;
      selected = spot === null ? view.thingAt(x, y, ['piece'])?.ref.id ?? null : seatPiece(spot);
      describe();
      refresh();
    },
    dragStart(x, y) {
      view.cam.free = true;
      if (held?.fresh) {
        // A finger takes hold of it. The mouse has it already, so that moves the room.
        const { x: px, y: py, w, d } = area(catalog, held.piece);
        const [cx, cy] = view.toWorld(x, y).map((v) => v / CELL);
        held.dragged = !at && cx > px - 2 && cx < px + w + 2 && cy > py - 3 && cy < py + d + 2;
        return undefined;
      }
      const piece = view.thingAt(x, y, ['piece'])?.ref;
      if (!piece) return undefined;
      selected = piece.id;
      refresh();
      const why = layout.check(piece);
      if (why === 'in_use') return say(text(why), true);
      const [wx, wy] = view.toWorld(x, y);
      held = { piece: { ...piece }, dx: wx - piece.x * CELL, dy: wy - piece.y * CELL, why: null };
      return undefined;
    },
    drag(x, y, dx, dy) {
      if (!held || (held.fresh && !held.dragged)) return view.pan(dx, dy);
      if (held.fresh) return carry(view.toWorld(x, y));
      const [wx, wy] = view.toWorld(x, y);
      const { piece } = held;
      const [cx, cy] = [Math.round((wx - held.dx) / CELL), isHole(piece) ? piece.y : catalog.item(piece.item).layer === 'wall' ? wallAt(catalog.room, wx / CELL, wy / CELL) : Math.round((wy - held.dy) / CELL)];
      if (cx === piece.x && cy === piece.y) return undefined;
      Object.assign(piece, { x: cx, y: cy });
      piece.on = onTable(piece);
      held.why = layout.check(piece);
      return held.why ? say(text(held.why), true) : describe();
    },
    drop(cancelled) {
      if (held?.fresh) {
        if (held.dragged && !cancelled && !held.why) putDown();
        else held.dragged = false;
        return;
      }
      if (!held) return;
      const { piece, why } = held;
      const old = find(piece.id);
      held = null;
      if (cancelled || (old.x === piece.x && old.y === piece.y)) return describe();
      after(why ? { ok: false, why } : layout.move(piece.id, piece.x, piece.y, piece.dir, piece.on));
    },
    key(name, direction) {
      if (name === 'move') nudge(direction);
      if (name === 'use' && held?.fresh) putDown();
      else if (name === 'use') {
        const all = [...state.placed, ...holes()];
        selected = all[(all.findIndex((p) => p.id === selected) + 1) % all.length]?.id ?? null;
        describe();
        refresh();
      }
      const loose = held?.fresh || (selected && !isHole(find(selected)));
      if (name === 'KeyR' && loose) tools.turn();
      if ((name === 'Delete' || name === 'Backspace') && loose) tools.putAway();
      if (name === 'KeyZ') tools.undo();
      if (name === 'Escape') (held?.fresh ? letGo : tools.done)();
    },
  };
}
