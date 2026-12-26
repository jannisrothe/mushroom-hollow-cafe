// The pop-ups: shop, pantry, settings, and the cards for levels and closing time.
import { surfaces } from './covers.js';
import { el } from './dom.js';
import { costOf, lacks, level, mostOf, owned } from './layout.js';
import { askedFor, createManage, nameOf } from './manage.js';
import { createFairPanel } from './fair-panel.js';
import { createPlan } from './plan-panel.js';
import { GREEN, helperFace, pictureUrl, stockUrl } from './pictures.js';
import { nextEvening } from './evenings.js';
import { notebook } from './quests.js';
import { stars } from './reputation.js';
import { requestsOf } from './requests.js';
import { crew, managed } from './staff.js';
import { visitorsOf } from './visitors.js';

const $ = (s) => document.querySelector(s);
const GROUPS = ['tables', 'seats', 'equipment', 'recipes', 'plants', 'rooms', 'decor', 'outfits', 'buildings'];

export function iconOf(item) {
  if (item.recipe) return pictureUrl(`dish_${item.id}`);
  if (item.floor) return pictureUrl(`floor_${item.floor}`);
  if (item.wallpaper) return pictureUrl(`wall_${item.wallpaper}`);
  if (item.for) return pictureUrl(`${item.for}_0`);
  return pictureUrl({ better_grinder: 'grinder', bigger_kettle: 'kettle', larger_pantry: 'pantry_0', self_grinder: 'grinder', long_tray: 'long_tray', big_trays: 'big_trays', tiered_tray: 'tiered_tray', handcart: 'handcart', busy_cafe: 'roof', big_building: 'roof', root_room: 'root_table_0', back_kitchen: 'kitchen_wall', long_worktops: 'bread_counter_0', cold_cellar: 'pantry_0', copper_pans: 'kitchen_wall', lake_cafe: 'roof_lake', more_rooms: 'root_shelf_0', more_kitchens: 'kitchen_wall', more_cafes: 'roof_birch' }[item.id] ?? `${item.id}_0`);
}

// game: { catalog, state, cafe, layout, audio, save, changed(), decorate(id, seat), restart(state), openUp() }
export function createPanels(game) {
  const { catalog, state, cafe, layout, audio, save } = game;
  const text = catalog.text;
  const dialog = $('#sheet');
  const body = $('#sheet-body');
  let tab = 'seats';
  let queue = [];

  const button = (label, act, className = '') => el('button', { textContent: label, className, onclick: act });
  const picture = (src) => el('img', { src, alt: '' });

  function open(title, nodes, { card = false } = {}) {
    dialog.classList.toggle('card', card);
    $('#sheet-title').textContent = title;
    body.replaceChildren(...nodes);
    if (!dialog.open) {
      dialog.showModal();
      body.scrollTop = 0;
    }
  }
  const close = () => dialog.close();
  // Redrawing replaces the button that was pressed, so give the focus back.
  function redraw(show, focus, up = false) {
    const top = body.scrollTop;
    show();
    body.scrollTop = up ? 0 : top;
    (focus && body.querySelector(focus))?.focus({ preventScroll: true });
  }

  // Pip from the front, dressed, or somebody else.
  function inOutfit(id, image = game.pipIn(id)) {
    const canvas = el('canvas', { width: 128, height: 128 });
    const c = canvas.getContext('2d');
    c.imageSmoothingEnabled = false;
    const w = image.width / 4;
    const h = Math.min(128, (128 * image.height) / w);
    c.drawImage(image, w, 0, w, image.height, 64 - (h * w) / image.height / 2, 0, (h * w) / image.height, h);
    return canvas;
  }

  // ---------- shop ----------
  function row(item, news) {
    const now = level(catalog, state.renown);
    const locked = item.level > now;
    const mine = owned(state, item);
    // With more than one room, somebody has to say where.
    const rooms = (item.floor || item.wallpaper) && surfaces(catalog).length > 1;
    const need = lacks(catalog, state, item);
    let side;
    if (!locked && need) side = el('strong', { className: 'needs', textContent: text('needs', { name: catalog.item(need).name.toLowerCase() }) });
    else if (locked) side = el('strong', { textContent: text('level', { n: item.level }) });
    else if (mine && rooms) side = button(text('cover_choose'), () => { audio.play('tap'); plan.cover(item); });
    else if (mine && (item.floor || item.wallpaper)) {
      const on = (item.floor && state.floor === item.floor) || (item.wallpaper && state.wallpaper === item.wallpaper);
      side = button(text(on ? 'change_back' : 'use_it'), () => {
        layout.wear(item.id);
        audio.play('tap');
        game.changed();
        redraw(shop, `[data-id=${item.id}]`);
      });
    } else if (mine) side = el('strong', { textContent: item.again ? text('built_all', { max: mostOf(state, item) }) : text('owned') });
    else {
      const price = costOf(state, item);
      side = button(`${price}`, () => {
        // Rooms and kitchens go where Pip wants them.
        const choose = ['rooms', 'kitchens'].includes(item.again) || rooms;
        const { ok, why } = choose ? { ok: !layout.refused(item.id), why: layout.refused(item.id) } : layout.buy(item.id);
        if (!ok) return redraw(() => shop({ error: text(why, { n: price - state.coins }) }), `[data-id=${item.id}]`);
        if (rooms) return plan.cover(item);
        if (choose) return plan.build(item);
        audio.play('end');
        if (item.outfit) game.wear();
        game.changed();
        if (item.kitchen || item.place || item.again) return built(item);
        if (item.building) {
          state.fresh = [...new Set([...state.fresh, 'equipment', ...[['team', 'books'], ['seats', 'tables', 'outfits'], ['seats', 'tables', 'decor', 'plants', 'feasts']][item.building - 1]])];
          return built(item);
        }
        return redraw(() => shop({ bought: item }), item.layer ? '.bought button' : null);
      }, state.coins >= price ? 'green' : '');
      side.prepend(el('img', { src: pictureUrl('coin'), alt: text('coins'), width: 18, height: 18, style: 'vertical-align:-3px;margin-right:6px' }));
      side.setAttribute('aria-label', `${item.name}, ${price} ${text('coins').toLowerCase()}`);
    }
    side.dataset.id = item.id;
    const stored = state.storeroom[item.id];
    const name = el('h3', { textContent: item.name });
    if (stored) name.append(` (${text('storeroom').toLowerCase()}: ${stored})`);
    const face = item.outfit ? inOutfit(item.id) : item.batch ? el('span', { className: 'many' }, picture(iconOf(item))) : picture(iconOf(item));
    if (item.batch) face.dataset.many = `×${item.batch}`;
    const so = item.again && !locked && !mine && { n: state[item.again], max: mostOf(state, item), next: costOf(state, item) + item.more };
    const info = [item.text, so && text(so.n + 1 < so.max ? 'built_so_far' : 'built_last', so), item.recipe && text('made_of', { list: catalog.recipe(item.id).uses.map((s) => catalog.stock[s].name.toLowerCase()).join(', ') })].filter(Boolean).join(' ');
    return el('div', { className: `item${locked ? ' locked' : ''}` }, face, el('div', {}, name, el('p', { textContent: info })), side);
  }

  function shop({ bought = null, error = null, group: to = tab } = {}) {
    tab = to;
    state.fresh = state.fresh.filter((g) => g !== tab);
    const tabs = el('div', { className: 'tabs', role: 'tablist' }, ...GROUPS.map((group) => {
      const b = button(text(`tab_${group}`), () => {
        tab = group;
        audio.play('tap');
        shop();
        body.scrollTop = 0;
        body.querySelector('[aria-selected=true]').focus();
      }, state.fresh.includes(group) ? 'badge' : '');
      b.dataset.badge = text('new');
      b.role = 'tab';
      b.ariaSelected = String(group === tab);
      return b;
    }));
    const nodes = [tabs, ...(tab === 'buildings' && catalog.room.lowers.length ? [button(text('plan_open'), () => { audio.play('tap'); plan.arrange(); }, 'honey'), ...(catalog.room.kitchen ? [button(text('supply_open'), () => { audio.play('tap'); plan.supply(); }, 'honey')] : [])] : []), ...(tab === 'recipes' ? askedFor(catalog, state) : []), el('div', {}, ...catalog.items.filter((i) => i.price && i.group === tab).sort((a, b) => a.level - b.level).map(row))];
    if (error) nodes.push(el('div', { className: 'bought error', role: 'alert', textContent: error }));
    if (bought) {
      const line = el('div', { className: 'bought', role: 'status' }, el('span', { textContent: text('bought', { name: bought.name }) }));
      if (bought.layer) line.append(button(text('place_it'), () => { close(); game.decorate(bought.id); }, 'green'));
      nodes.push(line);
    }
    open(`${text('shop')} · ${state.coins} ${text('coins').toLowerCase()}`, nodes);
  }

  function built(item) {
    open(item.name, [el('p', { textContent: text(item.kitchen ? 'built_kitchen' : item.place ? 'built_lake' : item.again ? { rooms: 'built_room', kitchens: 'built_kitchens', sites: 'built_cafe' }[item.again] : ['built', 'built_big', 'built_deep'][item.building - 1]) }), el('div', { className: 'stack' }, item.building !== 1 ? button(text('shop'), () => { close(); shop(); }, 'green') : button(text('team'), () => manage('team'), 'green'), button(text('back'), close))], { card: true });
  }

  // ---------- pantry ----------
  function pantry({ error = null } = {}) {
    const rows = Object.entries(catalog.stock).filter(([id]) => state.recipes.some((r) => catalog.recipe(r).uses.includes(id))).map(([id, s]) => {
      const uses = state.recipes.map(catalog.recipe).filter((r) => r.uses.includes(id)).map((r) => r.name.toLowerCase()).join(', ');
      const coming = cafe.coming(id);
      const order = button(text('pantry_order', { size: s.size, n: s.crate }), () => {
        const { ok, why } = cafe.order(id);
        audio.play(ok ? 'ingredient' : 'tap');
        if (ok) game.changed();
        redraw(() => pantry({ error: ok ? null : text(why, { n: s.crate - state.coins }) }), `[data-id=${id}]`);
      }, 'green');
      order.dataset.id = id;
      return el('div', { className: 'item' }, picture(stockUrl(id)), el('div', {},
        el('h3', { textContent: `${s.name}: ${text('pantry_left', { n: state.stock[id], max: cafe.capacity() })}` }),
        el('p', { textContent: [text('pantry_for', { list: uses }), coming && text('pantry_coming', { n: coming })].filter(Boolean).join('. ') })), order);
    });
    rows.unshift(el('p', { textContent: text('pantry_help') }));
    if (error) rows.push(el('p', { className: 'error', role: 'alert', textContent: error }));
    open(`${text('pantry')} · ${state.coins} ${text('coins').toLowerCase()}`, rows);
  }

  // ---------- wardrobe ----------
  // whose: pip, or team for everybody who works here. Both choose from the same outfits.
  function wardrobe(whose = 'pip') {
    const mine = state.owned.filter((id) => catalog.item(id).outfit);
    const [first] = crew(state);
    const team = whose === 'team' && first;
    const nameOfOutfit = (id) => (id === null && team ? text('cream_apron') : [null, GREEN].includes(id) ? text('green_apron') : catalog.item(id).name);
    const rows = (team ? [null, GREEN, ...mine] : [null, ...mine]).map((id) => {
      const on = (team ? state.uniform : state.outfit) === id;
      const wearIt = button(text(on ? (team ? 'team_wearing' : 'wearing') : team ? 'team_wear' : 'wear'), () => {
        if (team) layout.dressTeam(id);
        else {
          layout.dress(id);
          game.wear();
        }
        audio.play('end');
        game.changed();
        redraw(() => wardrobe(whose), `[data-id=${id ?? 'own'}]`);
      }, on ? '' : 'green');
      wearIt.disabled = on;
      wearIt.dataset.id = id ?? 'own';
      return el('div', { className: 'item' }, team ? inOutfit(id, helperFace(catalog, game.art, first.id, id)) : inOutfit(id), el('h3', { textContent: nameOfOutfit(id) }), wearIt);
    });
    if (first) rows.unshift(el('div', { className: 'tabs', role: 'tablist' }, ...['pip', 'team'].map((who) => {
      const b = button(text(`wardrobe_${who}`), () => {
        audio.play('tap');
        redraw(() => wardrobe(who), '[aria-selected=true]', true);
      });
      b.role = 'tab';
      b.ariaSelected = String(who === whose);
      return b;
    })));
    if (!mine.length) rows.push(el('p', { textContent: text('wardrobe_empty') }));
    rows.push(button(text('shop'), () => { tab = 'outfits'; shop(); }));
    open(text('wardrobe_title'), rows);
  }

  const plan = createPlan({ ...game, open, close, button, built, back: () => shop() });
  const fair = createFairPanel({ ...game, open, close, redraw, button, pantry: () => pantry() });
  const manage = createManage({ ...game, open, close, redraw, button, fair, supply: (leave) => plan.supply(leave) });

  // ---------- settings ----------
  function settings({ sure = false } = {}) {
    if (sure) {
      return open(text('start_again'), [el('p', { textContent: text('start_again_sure') }), el('div', { className: 'stack' },
        button(text('yes_clear'), () => game.restart(null), 'red'), button(text('cancel'), () => settings()))], { card: true });
    }
    return open(text('settings'), [el('div', { className: 'stack' },
      button(text(audio.muted ? 'sound_off' : 'sound_on'), () => { audio.setMuted(!audio.muted); game.keepSound(); settings(); }),
      button(text(state.notesOff ? 'notes_off' : 'notes_on'), () => { state.notesOff = !state.notesOff; game.changed(); settings(); }),
      button(text('replay'), () => { Object.assign(state, { steps: 0, did: {}, notesOff: false, hushed: [] }); game.changed(); close(); }),
      button(text('save_title'), () => saving())),
    button(text('start_again'), () => settings({ sure: true })),
    el('a', { href: 'licences.html', target: '_blank', rel: 'noopener', textContent: text('fonts') })]);
  }

  // ---------- saving ----------
  const lastFile = () => (state.copied ? text('file_last', { when: new Date(state.copied).toLocaleString('en-GB', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }) }) : text('file_never'));
  function saving({ message = null, use = null } = {}) {
    if (use) {
      return open(text('use_title'), [el('p', { textContent: text('use_about', { day: use.day, level: level(catalog, use.renown), coins: use.coins }) }), el('p', { textContent: text('use_code_sure') }), el('div', { className: 'stack' },
        button(text('yes_use'), () => game.restart(use) || saving({ message: text('code_unsaved') }), 'red'), button(text('cancel'), () => saving()))], { card: true });
    }
    const note = el('p', { className: message ? 'error' : '', role: 'status', textContent: message ?? lastFile() });
    const load = (content) => {
      const result = save.fromCode(content);
      if (result.ok) saving({ use: result.state });
      else Object.assign(note, { className: 'error', textContent: text('bad_code') });
    };
    // Without a list of allowed kinds: some phones would grey out the file.
    const pick = el('input', { type: 'file', hidden: true, onchange: () => pick.files[0]?.text().then(load, () => load('')) });
    const code = el('textarea', { value: save.code(state), spellcheck: false, ariaLabel: text('save_code') });
    return open(text('save_title'), [el('p', { className: game.unsafe ? 'error' : '', textContent: text(game.unsafe ? 'save_unsafe' : 'save_safe') }),
      el('div', { className: 'row' }, button(text('file_make'), () => {
        game.makeFile();
        Object.assign(note, { className: '', textContent: lastFile() });
      }, 'green'), button(text('file_open'), () => pick.click())), pick, note,
      el('p', { textContent: text('save_brave') }),
      el('h3', { textContent: text('save_code') }), el('p', { textContent: text('save_code_help') }), code,
      el('div', { className: 'row' }, button(text('copy'), () => {
        code.value = save.code(state);
        code.select();
        navigator.clipboard?.writeText(code.value).then(() => Object.assign(note, { className: '', textContent: text('copied') }), () => {});
      }), button(text('use_code'), () => load(code.value)))]);
  }

  // ---------- notebook ----------
  function notes() {
    const { open: all, done } = notebook(catalog, state);
    const [now, small] = [all.filter((o) => !o.small), all.filter((o) => o.small)];
    const head = (key) => el('h3', { className: 'part', textContent: text(key) });
    const page = ({ title, knew, note, dish, goal }) => el('div', { className: 'story' }, el('h3', { textContent: title }),
      ...knew.map((line) => el('p', { textContent: line })), el('p', { className: 'next', textContent: dish ? `${note} ${text('notebook_dish', { dish })}` : note }),
      ...(goal ? [button(text('notebook_go'), () => { close(); cafe.use(goal.id, goal.seat); }, 'honey')] : []));
    const over = ({ title, end, note, gift }) => el('div', { className: 'item' }, picture(pictureUrl(`${gift}_0`)),
      el('div', {}, el('h3', { textContent: `${title}: ${end}` }), el('p', { textContent: note }), el('p', { textContent: text('notebook_gift', { gift: catalog.item(gift).name.toLowerCase() }) })));
    const wish = ({ name, line, left, picture: icon, seat, local, ideas }) => el('div', { className: 'item' }, picture(pictureUrl(icon)), el('div', {},
      el('h3', { textContent: `${name} · ${text(left > 1 ? 'request_left' : 'request_last', { n: left })}` }), el('p', { textContent: line }),
      el('p', { textContent: [local && seat === null && text('request_moved'), ideas.length ? text('request_ideas', { list: new Intl.ListFormat('en-GB', { type: 'disjunction' }).format(ideas.slice(0, 4).map((i) => i.name.toLowerCase())) }) : text('request_ideas_none')].filter(Boolean).join(' ') })),
    button(text(seat === null ? 'request_open' : 'request_show'), () => { close(); game.decorate(null, seat); }, 'green'));
    const unusual = visitorsOf(catalog, state);
    const expected = ({ name, hints, here }) => el('div', { className: 'story' }, el('h3', { textContent: name }), ...hints.map((line) => el('p', { textContent: line })), ...(here ? [] : [el('p', { className: 'next', textContent: text('notebook_visitor_open') })]));
    const content = ({ name, note, gift }) => el('div', { className: 'item' }, picture(pictureUrl(`${gift}_0`)),
      el('div', {}, el('h3', { textContent: name }), el('p', { textContent: note }), el('p', { textContent: text('notebook_gift', { gift: catalog.item(gift).name }) })));
    const strangers = [...unusual.open.map(expected), ...unusual.done.map(content)];
    const wishes = requestsOf(catalog, state);
    open(text('notebook'), [
      ...(wishes.length ? [head('notebook_requests'), ...wishes.map(wish)] : []),
      ...(now.length ? [head('notebook_open'), ...now.map(page)] : []),
      ...(strangers.length ? [head('notebook_visitors'), ...strangers] : []),
      ...(small.length ? [head('notebook_small'), ...small.map(page)] : []),
      ...(done.length ? [head('notebook_done'), ...done.map(over)] : []),
      ...(all.length || done.length || wishes.length || strangers.length ? [] : [el('p', { textContent: text('notebook_empty') })])]);
  }

  // ---------- cards ----------
  const list = (names) => new Intl.ListFormat('en-GB').format(names);
  function levelCard({ level: n, opens, guests }) {
    const nodes = [];
    if (opens.length) nodes.push(el('p', { textContent: text('level_opens', { list: list(opens.map((id) => catalog.item(id).name.toLowerCase())) }) }));
    if (guests.length) nodes.push(el('p', { textContent: text('level_guests', { list: list(guests.map((id) => catalog.guest(id).name)) }) }));
    if (n === catalog.levels.length) nodes.push(el('p', { textContent: text('level_top') }));
    const look = button(text('shop'), () => { tab = catalog.item(opens[0]).group; close(); shop(); }, 'red');
    nodes.push(el('div', { className: 'stack' }, ...(opens.length ? [look] : []), button(text('back'), close)));
    audio.play('end');
    open(text('level_up', { n }), nodes, { card: true });
  }
  function closing(summary) {
    const facts = [['served', summary.served], ['earned', summary.earned], ['spent', summary.spent], ...(crew(state).length ? [['wages', summary.wages]] : []), ['reputation', `${stars(state.mood)} / 5`]].flatMap(([key, n]) => [el('span', { textContent: text(key) }), el('b', { textContent: n })]);
    audio.play('end', 0.9);
    const { feast } = summary;
    const marks = feast?.stars ? [el('div', { className: 'facts' }, ...Object.entries(feast.stars).flatMap(([key, won]) => [el('span', { textContent: text(`fair_${key}${won ? '' : '_not'}`) }), el('b', { textContent: won ? '★' : '☆', ariaLabel: text(won ? 'fair_star' : 'fair_no_star') })]))] : [];
    const party = feast && el('p', { className: 'party', textContent: text(feast.prize ? 'feast_done_prize' : feast.done ? 'feast_done' : 'feast_quiet', { name: catalog.festivals.find((f) => f.id === feast.id).name, n: feast.reward, prize: feast.prize && catalog.item(feast.prize).name.toLowerCase() }) });
    const guest = nextEvening(catalog, state);
    const file = button(text('file_make'), () => { game.makeFile(); file.textContent = text('file_made'); });
    open(text('day_done', { n: summary.day }), [...(party ? [party] : []), ...marks, el('p', { textContent: guest ? text('stays_card', guest) : text('closing_text') }), el('div', { className: 'facts' }, ...facts), el('div', { className: 'stack' },
      ...(guest ? [button(text('sit_with', guest), () => { close(); game.evening(); }, 'honey')] : []),
      button(text('shop'), () => { close(); shop(); }),
      button(text('decorate'), () => { close(); game.decorate(); }, 'green'),
      ...(crew(state).length ? [button(text('shift_title'), () => { close(); manage('team'); })] : []),
      button(text('next_day'), () => { close(); game.openUp(); }, 'red'),
      file,
      button(text('back'), close))], { card: true });
  }

  // Every other café, and the way there.
  function cafes() {
    open(text('cafes_title'), [el('p', { textContent: text('cafes_help', { place: catalog.place(state.place).name }) }), ...state.others.map((c, i) => {
      const facts = [...(c.closed ? [text('cafes_shut')] : []), text('cafes_line', { day: c.day, stars: stars(c.mood), guests: c.guests.length, earned: c.today.earned }), ...(managed(c) ? [] : [text('cafes_alone')])];
      const go = button(text('cafes_go'), () => { close(); game.travel(i); }, 'honey');
      go.setAttribute('aria-label', `${text('cafes_go')}: ${nameOf(catalog, c)}`);
      return el('div', { className: 'item' }, picture(pictureUrl(catalog.place(c.place).roof)), el('div', {}, el('h3', { textContent: nameOf(catalog, c) }), el('p', { textContent: facts.join(' ') })), go);
    })]);
  }

  // Without a manager the day ends here when Pip leaves.
  function leaving(go) {
    open(text('leaving'), [el('p', { textContent: text('leaving_text') }), el('div', { className: 'stack' }, button(text('leaving_yes'), () => { close(); go(); }, 'red'), button(text('cancel'), close))], { card: true });
  }
  function finale() {
    audio.play('end');
    open(text('finale_title'), [el('img', { src: pictureUrl('golden_mushroom_0'), alt: '', width: 96 }), el('p', { textContent: text('finale') }), el('div', { className: 'stack' }, button(text('back'), close, 'green'))], { card: true });
  }

  $('#sheet-close').onclick = close;
  dialog.addEventListener('click', (e) => {
    const r = dialog.getBoundingClientRect();
    if (e.target === dialog && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)) close();
  });

  // Stays until the page is reloaded.
  function elsewhere() {
    const title = text('elsewhere');
    if (dialog.open && $('#sheet-title').textContent === title) return;
    open(title, [el('p', { textContent: text('elsewhere_text') }), button(text('reload'), () => location.reload(), 'red')], { card: true });
    body.querySelector('button').focus();
  }

  return {
    shop,
    elsewhere,
    leaving,
    cafes,
    pantry,
    fair,
    wardrobe,
    manage,
    notebook: notes,
    settings,
    saving,
    get open() {
      return dialog.open;
    },
    // Cards wait their turn until nothing else is going on.
    later(kind, data) {
      queue.push([kind, data]);
    },
    showNext() {
      if (!queue.length || dialog.open) return;
      const [kind, data] = queue.shift();
      ({ level: levelCard, closing, finale })[kind](data);
    },
  };
}
