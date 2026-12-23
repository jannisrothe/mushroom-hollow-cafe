// The plan of the café on a sheet: pick the spot for something new, or move rooms and kitchens about.
import { el } from './dom.js';
import { costOf } from './layout.js';
import { pictureUrl } from './pictures.js';
import { free, loose } from './plan.js';

// game: as in panels.js, with open(), close(), button() and built(item) of the panels.
export function createPlan({ catalog, state, layout, audio, changed, open, close, button, built, back }) {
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
  const house = () => [
    { spot: [0, 0], label: text('plan_main'), picture: `floor_${state.floor}` },
    { spot: [1, 0], label: text('plan_terrace'), picture: 'paving' },
    ...(catalog.room.kitchen ? [{ spot: [0, -1], label: text('plan_back'), picture: 'floor_clay_tiles' }] : []),
  ];
  // What can be moved: the rooms count on from the main one, and so do the kitchens.
  const tiles = (plan) => ['rooms', 'kitchens'].flatMap((kind) => plan[kind].map((spot, i) => ({
    kind, i, spot, label: text(kind === 'rooms' ? 'plan_room' : 'plan_kitchen', { n: i + 2 }),
    picture: kind === 'rooms' ? `floor_${catalog.room.lowers[i].floor}` : 'floor_clay_tiles',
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
  return { build, arrange };
}
