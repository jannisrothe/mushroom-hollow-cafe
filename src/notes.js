// What the player should know right now: the first steps, the notice board and "What now?".
import { nextEvening } from './evenings.js';
import { isHatch, seats } from './grid.js';
import { lacks, level, owning } from './layout.js';
import { available, onMenu } from './menu.js';
import { hasStar } from './quests.js';
import { late } from './reputation.js';
import { calling, isVisitor, visitorHere } from './visitors.js';
import { fairOf, planned, plates } from './fair.js';
import { brought, crew, full, hasArea, jobs, madeBy, managed, postsOf, tablesOf, uncovered, unstaffed } from './staff.js';

export const LOW = 5;
const ORDER = [['greet', 'order'], ['make', 'make'], ['serve', 'serve'], ['collect', 'collect'], ['stock', 'crate'], ['shop', 'buy'], ['place', 'place']];
const STOCK_STEP = 4;
const SHOP_STEP = 5;

const pieceOf = (catalog, state, item) => state.placed.find((p) => p.item === item || catalog.station(p.item) === item)?.id;
const usedStocks = (catalog, state) => [...new Set(onMenu(state).map(catalog.recipe).filter((r) => pieceOf(catalog, state, r.station)).flatMap((r) => r.uses))];
const onTheWay = (state, stock) => [...state.deliveries, state.courier].some((d) => d?.crates[stock]);

// Things in the shop that would really add something: open, and not owned already.
function wanted(catalog, state) {
  const now = level(catalog, state.renown);
  return catalog.items.filter((i) => i.price && !i.again && i.level <= now
    && ![state.upgrades, state.recipes, state.owned].some((list) => list.includes(i.id))
    && !lacks(catalog, state, i) && !((i.building ?? Infinity) <= state.size)
    && !(i.recipe && !owning(catalog, state, catalog.recipe(i.id).station))
    && !(i.for && !owning(catalog, state, i.for))
    && !(i.station && owning(catalog, state, i.station)));
}

// After the first steps: one note for each new part of the café.
function news(catalog, state) {
  const now = level(catalog, state.renown);
  const at = (item) => (item.level ?? 1) <= now && (item.price ?? item.fee) <= state.coins;
  const open = (key) => !state.hushed.includes(key);
  if (!state.size) return open('build') && at(catalog.item('busy_cafe')) ? ['build', 'shop'] : null;
  if (!crew(state).length && !state.did.hire && open('hire')) return catalog.fees[0] <= state.coins ? ['hire', 'manage'] : null;
  if (!owning(catalog, state, 'oven') && open('oven')) return at(catalog.item('oven')) ? ['oven', 'shop'] : null;
  if (now >= 6 && !state.did.menu && open('menu')) return ['menu', 'manage'];
  if (now >= 10 && state.size < 2 && open('grow')) return at(catalog.item('big_building')) ? ['grow', 'shop'] : null;
  if (now >= 15 && state.size === 2 && open('deep')) return at(catalog.item('root_room')) ? ['deep', 'shop'] : null;
  return null;
}

export function advance(catalog, state) {
  while (state.steps < ORDER.length && state.did[ORDER[state.steps][1]]) state.steps++;
}

export function step(catalog, state) {
  if (state.notesOff) return null;
  const [name] = ORDER[state.steps] ?? [];
  const closed = state.hushed.includes(name);
  // Whoever doesn't want to go shopping still hears what else is new.
  if (!name || (closed && state.steps >= SHOP_STEP)) {
    const [key, button] = news(catalog, state) ?? [];
    return key ? { key, text: catalog.text(`step_${key}`), point: { button } } : null;
  }
  if (closed) return null;
  if (state.closed && ['greet', 'make', 'serve', 'collect'].includes(name)) return null;
  const show = (point, text = `step_${name}`, values = {}) => ({ key: name, text: catalog.text(text, values), point });
  const guest = (...states) => state.guests.find((g) => states.includes(g.state));
  if (name === 'greet') return guest('seated') ? show({ guest: guest('seated').id }) : show(null, 'step_wait');
  if (name === 'make') return show({ piece: pieceOf(catalog, state, 'coffee_machine') });
  const done = !state.pip.tray.length && state.ready[0];
  if (name === 'serve' && done) return show({ piece: done.at }, 'step_take');
  if (name === 'serve') return show(guest('waiting') ? { guest: guest('waiting').id } : null);
  if (name === 'collect') {
    const table = Object.keys(state.tables)[0];
    if (table) return show({ piece: Number(table) });
    return guest('enjoying') ? show({ guest: guest('enjoying').id }, 'step_enjoy') : show(null);
  }
  if (name === 'stock') return state.stock.acorns <= LOW ? show({ piece: pieceOf(catalog, state, 'pantry') }, 'step_stock', { n: state.stock.acorns }) : null;
  if (name === 'shop') return wanted(catalog, state).some((i) => i.price <= state.coins) ? show({ button: 'shop' }) : null;
  return show({ button: 'decorate' });
}

// So few plates left on the buffet are worth a word.
const LOW_BUFFET = 5;

const stationPanel = (catalog, state, station) => (owning(catalog, state, station) ? 'decorate' : 'shop');

// Orders that are not made yet. all: with the places on the buffet.
const undone = (catalog, state, all = false) => [...state.guests, ...(all ? fairOf(state)?.plates ?? [] : [])].filter((g) => g.state === 'waiting').flatMap((g) => g.wants.map((recipe) => ({ guest: g.id, recipe })))
  .filter((o) => ![...state.pip.tray, ...state.ready, ...state.staff.flatMap((h) => h.tray)].some((d) => d.guest === o.guest && d.recipe === o.recipe));

export function alerts(catalog, state) {
  const list = [];
  const add = (key, panel, values, tab) => list.push({ key, text: catalog.text(key, values), panel, tab });
  const unusual = visitorHere(catalog, state);
  if (unusual) add('visitor_board', 'visitor', { name: unusual.name });
  const short = usedStocks(catalog, state).filter((s) => !onTheWay(state, s));
  const names = (stocks) => new Intl.ListFormat('en-GB').format(stocks.map((s) => catalog.stock[s].name.toLowerCase()));
  const gone = short.filter((s) => state.stock[s] === 0);
  if (gone.length) add('gone', 'pantry', { name: names(gone) });
  if (!seats(catalog, state.placed).length) add('no_seat', 'decorate');
  if (!available(catalog, state).length) {
    const lost = onMenu(state).map((r) => catalog.recipe(r).station);
    if (available(catalog, { ...state, off: [] }).length) add('menu_empty', 'menu');
    else if (lost.every((s) => !pieceOf(catalog, state, s))) add('no_station', stationPanel(catalog, state, lost[0]), { name: catalog.item(lost[0]).name.toLowerCase() });
  }
  const low = short.filter((s) => state.stock[s] > 0 && state.stock[s] <= LOW && (s !== 'acorns' || state.notesOff || state.hushed.includes('stock') || state.steps > STOCK_STEP));
  if (low.length) add('low', 'pantry', { name: names(low) });
  if (state.guests.some((g) => late(g) > 1 && !isVisitor(catalog, g)) && available(catalog, state).length) add('slow', null);
  if (state.size) {
    const pile = ({ id }) => undone(catalog, state).filter((o) => catalog.recipe(o.recipe).station === id).length;
    const [{ id, name, n }] = catalog.items.filter((i) => i.station === i.id).map((i) => ({ ...i, n: pile(i) })).sort((a, b) => b.n - a.n);
    if (n >= 4) {
      // With every place taken, more helpers would only stand around.
      const crowded = full(catalog, state, id, undone(catalog, state));
      add(crowded ? 'piling_full' : 'piling', crowded ? 'shop' : 'team', { station: name.toLowerCase() });
    }
    if (state.guests.filter((g) => g.state === 'seated').length >= 4 && available(catalog, state).length) add('asking', 'team');
    const alone = uncovered(catalog, state).length;
    if (alone) add(alone > 1 ? 'uncovered' : 'uncovered_one', 'areas', { n: alone });
    const [empty] = unstaffed(catalog, state);
    if (empty) add('no_maker', 'areas', { station: catalog.item(empty).name.toLowerCase() });
    const missed = !state.closed && state.resting.find((h) => !state.staff.some((s) => s.job === h.job));
    if (missed) add('job_empty', 'team', { job: catalog.text(`job_${missed.job}`).toLowerCase() });
    const lost = state.staff.find((h) => h.posts.length && !postsOf(catalog, state, h).length);
    if (lost) add('posts_gone', 'areas', { name: catalog.helper(lost.id).name });
    const bare = state.staff.find((h) => hasArea(h) && h.tables.length && !tablesOf(catalog, state, h).length);
    if (bare) add('tables_gone', 'areas', { name: catalog.helper(bare.id).name });
  }
  const offered = available(catalog, state).map((r) => r.id);
  const [asked] = Object.entries(state.asked).filter(([id, n]) => n >= 3 && !offered.includes(id)).sort((a, b) => b[1] - a[1]);
  if (asked) {
    const { name, station } = catalog.recipe(asked[0]);
    add('asked', state.off.includes(asked[0]) ? 'menu' : !state.recipes.includes(asked[0]) ? 'shop' : pieceOf(catalog, state, station) ? 'pantry' : stationPanel(catalog, state, station), { name: name.toLowerCase() }, owning(catalog, state, station) ? 'recipes' : 'equipment');
  }
  if (state.size) {
    const shut = state.others.find((c) => c.closed && !managed(c));
    const lacking = state.others.find((c) => managed(c) && !jobs(catalog, { ...c, size: state.size, storeroom: {} }).every((job) => job === 'manage' || c.staff.some((h) => h.job === job)));
    if (shut) add('other_alone', 'travel', { place: catalog.place(shut.place).name });
    else if (lacking) add('other_short', 'travel', { place: catalog.place(lacking.place).name });
    if (state.last && !state.last.seen && state.last.wages > state.last.earned) add('wages_high', 'books');
    const bored = !state.closed && !state.closing && available(catalog, state).length && state.staff.find((h) => h.job !== 'manage' && h.idle > 90);
    if (bored) add('bored', 'team', { name: catalog.helper(bored.id).name });
  }
  // The door always keeps its place: on a small screen this is the only button for it.
  const fair = fairOf(state);
  const door = state.closed || state.closing || (fair ? fair.phase === 'prepare' : state.clock >= 320);
  const guest = nextEvening(catalog, state);
  if (door) list.splice(guest ? 1 : 2);
  if (guest) add('stays', 'evening', guest);
  const laid = fair ? Object.values(plates(fair)).reduce((sum, n) => sum + n, 0) : 0;
  // With guests still to come or to eat, and not much left.
  if (fair && fair.phase === 'open' && laid <= LOW_BUFFET) list.unshift({ key: 'fair_low', text: catalog.text('fair_low', { n: laid }), panel: 'fair' });
  if (state.closed && state.feast.next && state.place === 'hollow' && catalog.festivals.find((f) => f.id === state.feast.next).buffet && !planned(state)) list.unshift({ key: 'fair_unset', text: catalog.text('fair_unset'), panel: 'fair' });
  if (fair?.phase === 'prepare') add('fair_ready', 'open', { n: laid, of: planned(state) });
  else if (state.closed && state.feast.next && state.place === 'hollow') add('closed_feast', 'open', { name: catalog.festivals.find((f) => f.id === state.feast.next).name });
  else if (state.closed) add('closed', 'open');
  else if (state.closing) add('closing', 'close');
  else if (door) add('evening', 'close');
  return door && list.length > 3 ? [...list.slice(0, 2), list.at(-1)] : list.slice(0, 3);
}

export function whatNow(catalog, state) {
  const say = (key, values, extra) => ({ text: catalog.text(key, values), panel: null, ...extra });
  const carried = (g) => state.pip.tray.some((d) => d.guest === g.id);
  const waiting = state.guests.filter((g) => g.state === 'waiting');
  const drink = waiting.find(carried);
  if (drink) return say('now_serve', { name: drink.name });
  if (fairOf(state)?.plates.some((p) => state.pip.tray.some((d) => d.guest === p.id))) return say('now_buffet');
  const left = state.ready.find((r) => !brought(catalog, state, r));
  if (left) return isHatch(left.at) ? say('now_hatch') : say('now_ready', { station: catalog.item(catalog.station(state.placed.find((p) => p.id === left.at).item)).name.toLowerCase() });
  const unmade = undone(catalog, state, true).filter((o) => !madeBy(catalog, state, catalog.recipe(o.recipe).station));
  if (unmade.length) return say('now_make', { n: unmade.length, station: catalog.item(catalog.recipe(unmade[0].recipe).station).name.toLowerCase() });
  const urgent = alerts(catalog, state).find((a) => ['gone', 'no_seat', 'menu_empty', 'no_station'].includes(a.key));
  if (urgent) return { text: urgent.text, panel: urgent.panel };
  const seek = state.guests.find((g) => g.state === 'asking');
  if (seek) return say('now_seat', { name: seek.name });
  const asking = state.guests.find((g) => g.state === 'seated');
  if (asking) return say('now_greet', { name: asking.name });
  const unusual = visitorHere(catalog, state);
  if (unusual && calling(unusual)) return say('now_visitor', { name: unusual.name });
  if (Object.keys(state.tables).length) return say('now_collect');
  const star = state.guests.find((g) => hasStar(catalog, state, g));
  if (star) return say('now_star', { name: star.name });
  if (Object.keys(state.storeroom).length) return say('now_place', {}, { panel: 'decorate' });
  const ideas = wanted(catalog, state).sort((a, b) => b.price - a.price);
  const now = ideas.find((i) => i.price <= state.coins);
  const called = ({ name }) => name.toLowerCase().replace(/^the /, '');
  if (now) return say('now_buy', { name: called(now) }, { panel: 'shop' });
  const chatty = state.guests.find((g) => g.state === 'enjoying' && !g.chatted);
  if (chatty) return say('now_chat', { name: chatty.name });
  if (state.closed) return say('closed', {}, { panel: 'open' });
  const next = ideas.at(-1);
  return next ? say('now_save', { n: next.price - state.coins, name: called(next) }) : say('now_rest', {}, { panel: 'decorate' });
}
