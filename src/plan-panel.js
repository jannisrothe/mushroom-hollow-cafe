// The plan of the café on a sheet: pick the spot for something new, or move rooms and kitchens about.
import { el } from './dom.js';
import { costOf } from './layout.js';
import { pictureUrl } from './pictures.js';
import { lookOf, roomName, surfaces } from './covers.js';
import { hatches } from './grid.js';
import { free, loose } from './plan.js';
import { closest, kitchensOf, missing, roomOfHatch, setOut, supplyOf, toggleKitchen, usualOut } from './supply.js';

// game: as in panels.js, with open(), close(), button() and built(item) of the panels.
export function createPlan({ catalog, state, layout, audio, changed, decorate, open, close, button, built, back }) {
  const { text } = catalog;
  const same = (a, b) => a.rooms.join() === b.rooms.join() && a.kitchens.join() === b.kitchens.join();

  // cells: { spot, label, picture, act, className }. Every one is a tile, in its place.
  function map(cells) {
    const [left, top] = [0, 1].map((i) => Math.min(...cells.map(({ spot }) => spot[i])));
    const wide = Math.max(...cells.map(({ spot }) => spot[0])) - left + 1;
    const grid = el('div', { className: 'plan' });
    grid.style.gridTemplateColumns = `repeat(${wide}, minmax(0, 1fr))`;
    // From top to bottom, so that the keyboard goes the same way as the eye.
    for (const { spot: [c, r], label, name = label, picture, act, className = '', pressed = null } of cells.toSorted((a, b) => a.spot[1] - b.spot[1] || a.spot[0] - b.spot[0])) {
      const cell = el(act ? 'button' : 'div', { className: `tile ${className}`, textContent: label });
      if (act) cell.onclick = act;
      if (act) cell.setAttribute('aria-label', name);
      if (pressed !== null) cell.ariaPressed = String(pressed);
      if (picture) cell.style.backgroundImage = `url("${pictureUrl(picture)}")`;
      cell.style.gridArea = `${r - top + 1} / ${c - left + 1}`;
      cell.dataset.spot = `${c},${r}`;
      grid.append(cell);
    }
    return grid;
  }
  // What the floor or the wall of a room looks like.
  const pictureOf = (key, kind = 'floor') => {
    const name = lookOf(catalog, state, key)[kind];
    return name === 'roots' ? catalog.room.look.earth : ['paving', 'kitchen_wall'].includes(name) ? name : `${kind === 'floor' ? 'floor' : 'wall'}_${name}`;
  };
  const house = () => [
    { key: 'main', spot: [0, 0], label: text('plan_main'), picture: pictureOf('main') },
    ...(catalog.room.wall ? [{ key: 'terrace', spot: [1, 0], label: text('plan_terrace'), picture: pictureOf('terrace') }] : []),
    ...(catalog.room.kitchen ? [{ key: 'back', spot: [0, -1], label: text('plan_back'), picture: pictureOf('back') }] : []),
  ];
  // What can be moved: the rooms count on from the main one, and so do the kitchens.
  const tiles = (plan) => ['rooms', 'kitchens'].flatMap((kind) => plan[kind].map((spot, i) => ({
    kind, i, spot, key: `${kind === 'rooms' ? 'room' : 'side'}_${i}`, label: text(kind === 'rooms' ? 'plan_room' : 'plan_kitchen', { n: i + 2 }),
    picture: pictureOf(`${kind === 'rooms' ? 'room' : 'side'}_${i}`),
  })));
  const plus = (spot, n, act) => ({ spot, label: '+', name: text('plan_spot', { n }), className: 'spot', act });

  // Coming from far down in the shop: back to the top, and to the first thing to tap.
  function show(title, nodes) {
    open(title, nodes);
    document.querySelector('#sheet-body').scrollTop = 0;
    document.querySelector('.plan .spot, .plan button')?.focus({ preventScroll: true });
  }

  // Where should the new one go? A tap builds it.
  function build(item, error = null) {
    const { plan } = catalog.room;
    const spots = free(plan);
    const price = costOf(state, item);
    show(item.name, [
      el('p', { textContent: text('plan_pick', { price }) }),
      map([...house(), ...tiles(plan), ...spots.map((spot, i) => plus(spot, i + 1, () => {
        const { ok, why } = layout.buy(item.id, spot);
        if (!ok) return build(item, text(why, { n: price - state.coins }));
        audio.play('end');
        changed();
        return built(item);
      }))]),
      ...(error ? [el('p', { className: 'error', role: 'alert', textContent: error })] : []),
      button(text('cancel'), back),
    ]);
  }

  // Tap a room, then a free spot. Only when everything can be reached the builders start.
  function arrange({ plan = catalog.room.plan, picked = null, error = null } = {}) {
    const lost = loose(plan).map((l) => l.join());
    const is = (t) => picked?.kind === t.kind && picked.i === t.i;
    const pick = (t) => {
      audio.play('tap');
      arrange({ plan, picked: is(t) ? null : { kind: t.kind, i: t.i } });
      document.querySelector(`.plan [data-spot="${t.spot}"]`)?.focus({ preventScroll: true });
    };
    const put = (spot) => {
      audio.play('tap');
      const moved = { ...plan, [picked.kind]: plan[picked.kind].map((s, i) => (i === picked.i ? spot : s)) };
      arrange({ plan: moved });
      document.querySelector(`.plan [data-spot="${spot}"]`)?.focus({ preventScroll: true });
    };
    const spots = picked ? free({ ...plan, [picked.kind]: plan[picked.kind].filter((_, i) => i !== picked.i) }, true).filter((s) => s.join() !== plan[picked.kind][picked.i].join()) : [];
    const keep = button(text('plan_keep'), () => {
      const { ok, why, stored } = layout.arrange(plan);
      if (!ok) return arrange({ plan, error: text(why) });
      audio.play('end');
      changed();
      if (!stored) return close();
      return open(text('plan_title'), [el('p', { textContent: text(stored > 1 ? 'plan_stored' : 'plan_stored_one', { n: stored }) }), el('div', { className: 'stack' }, button(text('back'), close, 'green'))], { card: true });
    }, 'green');
    keep.disabled = lost.length > 0 || same(plan, catalog.room.plan);
    const say = error ?? (lost.length ? text('plan_loose') : null);
    show(text('plan_title'), [
      el('p', { textContent: text(!state.closed ? 'plan_closed' : picked ? 'plan_where' : 'plan_help') }),
      map([...house(), ...tiles(plan).map((t) => ({
        ...t, className: `${lost.includes(`${t.kind},${t.i}`) ? 'lost' : ''}`,
        ...(state.closed ? { act: () => pick(t), pressed: is(t) } : {}),
      })), ...spots.map((s, i) => plus(s, i + 1, () => put(s)))]),
      el('p', { className: 'error', role: 'status', textContent: say ?? '' }),
      el('div', { className: 'row' }, ...(state.closed ? [keep] : []), button(text('cancel'), back)),
    ]);
  }

  // Which rooms should have this floor or wallpaper? The first tap buys it, every other one is free.
  function cover(item, error = null) {
    const kind = item.floor ? 'floor' : 'wallpaper';
    const mine = state.owned.includes(item.id);
    const all = surfaces(catalog).filter((s) => item.floor || s.wall).map((s) => s.key);
    const on = (key) => lookOf(catalog, state, key)[kind] === item[kind];
    const tap = (key, act) => {
      const { ok = true, why } = act() ?? {};
      if (!ok) return cover(item, text(why, { n: item.price - state.coins }));
      audio.play(mine ? 'tap' : 'end');
      changed();
      cover(item);
      document.querySelector(`.plan [data-spot="${key}"]`)?.focus({ preventScroll: true });
      return undefined;
    };
    const everywhere = button(text('cover_all'), () => tap(null, () => { for (const key of all) if (!on(key)) layout.wear(item.id, key); }), 'green');
    everywhere.disabled = all.every(on);
    show(item.name, [
      el('p', { textContent: text(mine ? 'cover_help' : 'cover_buy', { price: item.price }) }),
      map([...house(), ...tiles(catalog.room.plan)].map(({ key, spot, label }) => ({
        spot, label, picture: key === 'terrace' && kind === 'wallpaper' ? pictureOf(key) : pictureOf(key, kind),
        ...(all.includes(key) ? { pressed: on(key), act: () => tap(spot, () => (mine ? layout.wear(item.id, key) : layout.buy(item.id, key))) } : {}),
      }))),
      ...(error ? [el('p', { className: 'error', role: 'alert', textContent: error })] : []),
      el('div', { className: 'row' }, ...(mine ? [everywhere] : []), button(text('done'), back)),
    ]);
    return undefined;
  }

  // Which kitchens cook for a room, and at which hatch its dishes come out. leave: where to go afterwards.
  function supply(leave = back, room = 'main', first = true) {
    const names = (keys) => new Intl.ListFormat('en-GB').format(keys.map((key) => roomName(catalog, key)));
    const { from, out } = supplyOf(state, room);
    const kitchens = kitchensOf(catalog);
    const again = (to, focus) => {
      audio.play('tap');
      changed();
      supply(leave, to, false);
      document.querySelector(focus)?.focus({ preventScroll: true });
    };
    const auto = button(text('supply_closest'), () => { closest(state, room); again(room, '.plan [aria-pressed=true]'); });
    auto.disabled = !from.length;
    const lacking = missing(catalog, state, room).map((s) => catalog.item(s).name.toLowerCase());
    const outs = hatches(catalog.room).map(({ id }) => {
      const b = button(roomName(catalog, roomOfHatch(id)), () => { setOut(state, room, id === usualOut(room) ? null : id); again(room, `[data-id=out-${id}]`); });
      b.dataset.id = `out-${id}`;
      b.ariaPressed = String(id === (out ?? usualOut(room)));
      return b;
    });
    const body = document.querySelector('#sheet-body');
    const at = first ? 0 : body.scrollTop;
    open(text('supply_title'), [
      el('p', { textContent: text('supply_help') }),
      map([...house(), ...tiles(catalog.room.plan)].map(({ key, spot, label, picture }) => {
        const cooks = kitchens.includes(key);
        const on = cooks ? from.includes(key) : key === room;
        return { spot, picture, label: cooks && on ? `✓ ${label}` : label, name: label, pressed: on, className: cooks ? 'cooks' : '', act: () => {
          if (cooks) toggleKitchen(state, room, key);
          again(cooks ? room : key, `.plan [data-spot="${spot}"]`);
        } };
      })),
      el('h3', { textContent: roomName(catalog, room) }),
      el('p', { role: 'status', textContent: [from.length ? text('supply_from', { list: names(kitchens.filter((k) => from.includes(k))) }) : text('supply_auto'),
        ...(lacking.length ? [text('supply_missing', { list: new Intl.ListFormat('en-GB').format(lacking) })] : [])].join(' ') }),
      el('div', { className: 'row' }, auto),
      ...(outs.length > 1 ? [el('p', { textContent: text('supply_out') }), el('div', { className: 'tabs', role: 'group', ariaLabel: text('supply_out') }, ...outs)] : []),
      el('div', { className: 'row' }, button(text('supply_move'), () => { close(); decorate(); }, 'honey'), button(text('done'), leave, 'green')),
    ]);
    body.scrollTop = at;
  }
  return { build, arrange, cover, supply };
}
