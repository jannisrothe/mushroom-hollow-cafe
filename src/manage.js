// The Manage panel: team, menu and books.
import { roomName, surfaces } from './covers.js';
import { el } from './dom.js';
import { EVENINGS, endingOf, hearts, past } from './evenings.js';
import { fairOf } from './fair.js';
import { feastOf, feastsOpen, resting } from './feasts.js';
import { level } from './layout.js';
import { newsOf, priceLevel, priceOf } from './menu.js';
import { helperFace, pictureUrl } from './pictures.js';
import { stars } from './reputation.js';
import { TRAINING, crew, hasArea, hasPlace, perks, postsOf, roomOf, tablesOf, wageOf } from './staff.js';

const MENU_LEVEL = 6;
const PRICES = ['low', 'fair', 'high'];
const JOBS = ['kitchen', 'drinks', 'serve', 'manage'];

// The lake café, with a capital at the start of a line.
export const nameOf = (catalog, { place }) => catalog.place(place).name.replace(/^./, (a) => a.toUpperCase());
export const menuOpen = (catalog, state) => level(catalog, state.renown) >= MENU_LEVEL;

// What guests asked for most and could not have.
export const askedFor = (catalog, state) => {
  const list = Object.entries(state.asked).sort((a, b) => b[1] - a[1]).slice(0, 4);
  return list.length ? [el('h3', { textContent: catalog.text('asked_for') }), el('div', { className: 'facts' }, ...list.flatMap(([id, n]) => [el('span', { textContent: catalog.recipe(id).name }), el('b', { textContent: n })]))] : [];
};

// open, redraw and button come from panels.js.
export function createManage({ catalog, state, cafe, audio, changed, art, open, close, areas, redraw, button, supply, fair }) {
  const { text } = catalog;
  let tab = 'team';
  // Whose cards show: those who wait in one room, and those with one job.
  const only = { room: 'all', job: 'all' };

  const act = (action, focus) => {
    const result = action() ?? { ok: true };
    audio.play(result.ok ? 'ingredient' : 'tap');
    if (result.ok) changed();
    redraw(() => show(tab, result.ok ? null : text(result.why, { n: result.short })), focus);
  };
  const short = (cost, result) => (result.why === 'coins_short' ? { ...result, short: cost - state.coins } : result);
  const jobName = (job) => text(`job_${job}`);

  function face(id) {
    const image = helperFace(catalog, art, id, state.uniform);
    const canvas = el('canvas', { width: 128, height: 128 });
    const c = canvas.getContext('2d');
    c.imageSmoothingEnabled = false;
    const w = image.width / 4;
    // Down to the chin, however tall the hat is.
    const down = w + (image.height * image.headroom) / (1 + image.headroom);
    const wide = (128 * w) / down;
    c.drawImage(image, w, 0, w, down, 64 - wide / 2, 0, wide, 128);
    return canvas;
  }

  function choice(label, options, value, pick, id) {
    const select = el('select', { ariaLabel: label, onchange: () => pick(select.value) }, ...options.map(([key, name]) => el('option', { value: key, textContent: name })));
    select.value = value;
    select.dataset.id = id;
    return select;
  }

  // What the manager got done today.
  const deeds = () => {
    const done = Object.entries(state.deeds).map(([what, n]) => text(`deed_${what}`, { n }));
    return done.length ? text('deeds', { list: new Intl.ListFormat('en-GB').format(done) }) : text('deeds_none');
  };
  // What the manager looks after, each of it to switch on or off.
  const duties = (name) => el('fieldset', { className: 'duties' }, el('legend', { textContent: text('managing', { name }) }), el('p', { textContent: deeds() }), ...Object.keys(state.managing).map((duty) => {
    const box = el('input', { type: 'checkbox', checked: state.managing[duty], onchange: () => act(() => { state.managing[duty] = box.checked; }, `[data-id=duty-${duty}]`) });
    box.dataset.id = `duty-${duty}`;
    return el('label', {}, box, text(`managing_${duty}`));
  }));

  // What the button for somebody's places says.
  function placeOf(h) {
    const n = postsOf(catalog, state, h).length;
    if (!hasArea(h)) return n ? text(n > 1 ? 'posts_set' : 'posts_set_one', { n }) : text('posts_set_all');
    const { tables, seats } = cafe.team.covers(h.id);
    return tablesOf(catalog, state, h).length ? text(tables === 1 ? 'tables_set_one' : 'tables_set', { n: tables, seats }) : text('tables_set_all');
  }

  // What somebody is like now, and after the next training.
  function skills(h) {
    const line = (n) => {
      const { quick, walk, good, tip, carries, seats } = perks(catalog, state, h, n);
      return text(`perks_${h.job === 'drinks' ? 'kitchen' : h.job}${n > 1 ? '' : '_first'}`, { quick, walk, good, tip, carries, seats });
    };
    return [text('perks_now', { list: line(h.skill) }), ...(TRAINING[h.skill - 1] ? [text('perks_next', { n: h.skill + 1, wage: perks(catalog, state, h, h.skill + 1).wage, list: line(h.skill + 1) })] : [])].map((textContent) => el('p', { className: 'perks', textContent }));
  }

  // Whether somebody works. While the café is closed this is about tomorrow.
  const shift = (id, on) => act(() => cafe.team.setShift(id, on), `[data-id=shift-${id}]`);
  function shiftOf(h) {
    const away = state.resting.includes(h);
    const box = el('input', { type: 'checkbox', checked: !h.off, onchange: () => shift(h.id, box.checked) });
    box.dataset.id = `shift-${h.id}`;
    return el('label', { className: 'shift' }, box, text(h.off ? (away ? 'shift_off' : 'shift_leaving') : away ? 'shift_back' : 'shift_on'));
  }

  // One row of buttons to choose from. list: [what, its name, how many]
  function pick(what, all, list) {
    if (list.length < 2) return [];
    return [el('div', { className: 'tabs', role: 'group', ariaLabel: text(`team_by_${what}`) }, ...[['all', text(`team_all_${what}`), all], ...list].map(([value, name, n]) => {
      const b = button(`${name} · ${n}`, () => {
        audio.play('tap');
        only[what] = value;
        redraw(() => show('team'), `[data-id=only-${what}-${value}]`);
      });
      b.dataset.id = `only-${what}-${value}`;
      b.ariaPressed = String(value === only[what]);
      return b;
    }))];
  }
  // The rows to choose from, and everybody chosen under the name of their job.
  function chosen(card) {
    // By name, so that nobody moves when they get a day off.
    const name = (h) => catalog.helper(h.id).name;
    const all = crew(state).sort((a, b) => name(a).localeCompare(name(b))).map((h) => ({ h, room: roomOf(catalog, state, h) }));
    const rooms = surfaces(catalog).map(({ key }) => [key, roomName(catalog, key), all.filter((a) => a.room === key).length]).filter(([, , n]) => n);
    if (!rooms.some(([key]) => key === only.room)) only.room = 'all';
    const here = all.filter((a) => only.room === 'all' || a.room === only.room).map((a) => a.h);
    const teams = JOBS.map((job) => [job, text(`team_${job}`), here.filter((h) => h.job === job).length]).filter(([, , n]) => n);
    if (!teams.some(([job]) => job === only.job)) only.job = 'all';
    return [...pick('room', all.length, rooms), ...pick('job', here.length, teams),
      ...teams.filter(([job]) => only.job === 'all' || job === only.job).flatMap(([job, name]) => [el('h3', { textContent: name }), ...here.filter((h) => h.job === job).map(card)])];
  }

  function team() {
    const mine = chosen((h) => {
      const who = catalog.helper(h.id);
      const cost = TRAINING[h.skill - 1];
      const train = button(cost ? text('train', { n: cost }) : text('trained'), () => act(() => short(cost, cafe.team.train(h.id)), `[data-id=${TRAINING[h.skill] ? 'train' : 'job'}-${h.id}]`), cost && state.coins >= cost ? 'green' : '');
      train.disabled = !cost;
      train.dataset.id = `train-${h.id}`;
      return el('div', { className: 'item helper' }, face(h.id), el('div', {},
        el('h3', { textContent: `${who.name} · ${text('skill', { n: h.skill })}` }),
        el('p', { textContent: `${text('favourite', { job: jobName(h.best).toLowerCase() })} ${text('wage', { n: cafe.team.wage(h.id) })}` }), shiftOf(h), ...skills(h),
        choice(text('job_of', { name: who.name }), cafe.team.jobs().map((j) => [j, jobName(j)]), h.job, (job) => act(() => cafe.team.setJob(h.id, job), `[data-id=job-${h.id}]`), `job-${h.id}`), ...(hasPlace(h) && !state.resting.includes(h) ? [button(placeOf(h), () => { close(); areas(h.id); }, 'small')] : []), ...(h.job === 'manage' ? [duties(who.name)] : [])), train);
    });
    const fee = cafe.team.fee();
    const roles = cafe.team.applicants().map(({ job, id }) => {
      const who = catalog.helper(id);
      const hire = button(text('hire', { n: fee }), () => act(() => short(fee, cafe.team.hire(job)), `[data-id=hire-${job}]`), state.coins >= fee ? 'green' : '');
      hire.dataset.id = `hire-${job}`;
      return el('div', { className: 'item helper' }, face(id), el('div', {}, el('h3', { textContent: `${who.name} · ${jobName(job)}` }), el('p', { textContent: `${who.text} ${text(`role_${job}`)} ${text('wage', { n: wageOf(catalog, { skill: 1, job }) })}` })), hire);
    });
    return [el('p', { textContent: text(crew(state).length ? 'team_help' : 'team_empty') }), ...(catalog.room.kitchen && catalog.room.lowers.length ? [button(text('supply_open'), () => { audio.play('tap'); supply(() => show('team')); }, 'honey')] : []), ...mine,
      el('h3', { textContent: text('hire_title') }), ...roles];
  }

  function menu() {
    if (!menuOpen(catalog, state)) return [el('p', { textContent: text('menu_locked', { n: MENU_LEVEL }) })];
    return [el('p', { textContent: text('menu_help') }), ...state.recipes.map((id) => {
      const recipe = catalog.recipe(id);
      const off = state.off.includes(id);
      const toggle = button(text(off ? 'off_menu' : 'on_menu'), () => act(() => cafe.menu.toggle(id), `[data-id=on-${id}]`), off ? '' : 'green');
      toggle.dataset.id = `on-${id}`;
      toggle.ariaPressed = String(!off);
      return el('div', { className: `item${off ? ' off' : ''}` }, el('img', { src: pictureUrl(`dish_${id}`), alt: '' }), el('div', {},
        el('h3', { textContent: `${recipe.name} · ${priceOf(catalog, state, id)} ${text('coins').toLowerCase()}` }),
        choice(text('price_of', { name: recipe.name }), PRICES.map((p) => [p, text(`price_${p}`)]), priceLevel(state, id), (p) => act(() => cafe.menu.setPrice(id, p), `[data-id=price-${id}]`), `price-${id}`)), toggle);
    })];
  }

  // How close each regular is to the next evening.
  function regulars() {
    const { stories, hearts: needed } = catalog.evenings;
    const now = level(catalog, state.renown);
    const rows = stories.filter(({ who }) => catalog.guest(who).level <= now).map(({ who, evenings }) => {
      const { name, favourite } = catalog.guest(who);
      const { done, leans } = past(state, who);
      const n = hearts(state, who);
      const next = needed[done];
      const facts = [text(next === undefined ? 'hearts_now' : n >= next ? 'hearts_ready' : 'hearts_next', { n, name, next }), text('loves', { dish: catalog.recipe(favourite).name.toLowerCase() })];
      if (done) facts.push(text(done > EVENINGS ? 'evenings_more' : 'evenings_had', { n: done }));
      if (done >= EVENINGS) facts.push(`${endingOf(evenings.at(-1), leans).title}.`);
      return el('div', { className: 'item' }, el('img', { src: pictureUrl(`${who}_sit_0`), alt: '' }), el('div', {}, el('h3', { textContent: name }), el('p', { textContent: facts.join(' ') })));
    });
    return rows.length && state.size > 1 ? [el('h3', { textContent: text('regulars') }), el('p', { textContent: text('hearts_help') }), ...rows] : [];
  }

  function books() {
    const fact = (label, value) => [el('span', { textContent: label }), el('b', { textContent: value })];
    const block = (title, ...facts) => [el('h3', { textContent: title }), el('div', { className: 'facts' }, ...facts.flat())];
    const list = (counts) => Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([id, n]) => fact(catalog.recipe(id).name, n));
    const nodes = [];
    const news = newsOf(catalog, state);
    if (news) nodes.push(el('p', { textContent: news.text }));
    nodes.push(...block(text('today'), fact(text('reputation'), `${stars(state.mood)} / 5`), fact(text('fills'), text('fills_of', { n: cafe.full(), seats: cafe.seats() })), fact(text('served'), state.today.served), fact(text('earned'), state.today.earned), fact(text('spent'), state.today.spent), ...(state.closed ? [] : [fact(text('wages_due'), cafe.team.wages())])));
    // Before the first dish of the day the last day still says something.
    const some = (counts) => Object.keys(counts ?? {}).length > 0;
    if (some(state.today.sold)) nodes.push(...block(text('best_today'), ...list(state.today.sold)));
    else if (some(state.last?.sold)) nodes.push(...block(text('best_day', { n: state.last.day }), ...list(state.last.sold)));
    if (some(state.sold)) nodes.push(...block(text('best_sellers'), ...list(state.sold)));
    if (state.others.length) nodes.push(...block(text('others_title'), ...state.others.map((c) => fact(nameOf(catalog, c), text('others_line', { stars: stars(c.mood), earned: c.today.earned })))));
    const { last } = state;
    if (last) nodes.push(...block(text('yesterday', { n: last.day }), fact(text('served'), last.served), fact(text('earned'), last.earned), fact(text('spent'), last.spent), fact(text('wages'), last.wages), fact(text('left_over'), last.earned - last.spent - last.wages)));
    nodes.push(...askedFor(catalog, state), ...regulars());
    return nodes;
  }

  function feasts() {
    const { next, today, held } = state.feast;
    const name = (id) => catalog.festivals.find((f) => f.id === id).name;
    const wait = resting(state);
    const buffet = fairOf(state);
    const now = buffet ? text('fair_today', { name: name(today), n: buffet.guests }) : today ? text('feasts_today', { name: name(today), n: state.today.served, goal: feastOf(catalog, state).goal })
      : next ? text('feasts_next', { name: name(next) }) : wait ? text(wait > 1 ? 'feasts_wait' : 'feasts_wait_one', { n: wait }) : null;
    return [el('p', { textContent: text('feasts_help') }), ...(now ? [el('p', { className: 'party', textContent: now })] : []), ...catalog.festivals.map((f) => {
      const planned = next === f.id;
      const host = button(planned ? text('feasts_cancel') : text('feasts_plan', { n: f.cost }), () => act(() => short(f.cost, planned ? cafe.feasts.cancel() : cafe.feasts.plan(f.id)), `[data-id=feast-${f.id}]`), !planned && !now && state.coins >= f.cost ? 'green' : '');
      host.disabled = Boolean(now) && !planned;
      host.dataset.id = `feast-${f.id}`;
      const list = new Intl.ListFormat('en-GB').format(f.likes.map((s) => text(`likes_${s}`)));
      const lay = f.buffet && (planned || buffet) ? [button(text(buffet ? 'fair_buffet' : 'fair_title'), fair, 'honey')] : [];
      const times = held[f.id];
      return el('div', { className: 'item' }, el('img', { src: pictureUrl(`${f.prize}_0`), alt: '' }), el('div', {}, el('h3', { textContent: f.name }), el('p', { textContent: f.about }),
        el('p', { textContent: [f.buffet ? text('fair_card') : text('feasts_likes', { list, goal: f.goal, reward: f.reward }), times ? text(times > 1 ? 'feasts_held' : 'feasts_held_one', { n: times }) : text('feasts_prize', { prize: catalog.item(f.prize).name.toLowerCase() }), ...(state.placed.some((p) => f.likes.includes(catalog.station(p.item))) ? [] : [text('feasts_missing')])].join(' ') }), ...lay), host);
    })];
  }

  function show(which = tab, error = null) {
    tab = which;
    state.fresh = state.fresh.filter((g) => g !== tab);
    if (tab === 'menu' && menuOpen(catalog, state)) state.did.menu = true;
    if (tab === 'books' && state.last) state.last.seen = true;
    const tabs = el('div', { className: 'tabs', role: 'tablist' }, ...['team', 'menu', ...(feastsOpen(state) ? ['feasts'] : []), 'books'].map((name) => {
      const b = button(text(name), () => {
        audio.play('tap');
        redraw(() => show(name), '[aria-selected=true]', true);
      }, state.fresh.includes(name) ? 'badge' : '');
      b.dataset.badge = text('new');
      b.role = 'tab';
      b.ariaSelected = String(name === tab);
      return b;
    }));
    const nodes = [tabs, ...{ team, menu, feasts, books }[tab]()];
    if (error) nodes.push(el('div', { className: 'bought error', role: 'alert', textContent: error }));
    open(`${text(tab)} · ${state.coins} ${text('coins').toLowerCase()}`, nodes);
  }
  return show;
}
