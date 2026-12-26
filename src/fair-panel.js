// The pages of the Harvest Fair: setting the buffet the day before, and looking after it on the day.
import { el } from './dom.js';
import { KINDS, buffet, dishes, enough, fairOf, invited, lacking, planned, plates, roomOn, setPlates, suggest } from './fair.js';
import { pictureUrl } from './pictures.js';

const STEP = 5;
const KINDS_NEEDED = 3;

// open, close, redraw and button come from panels.js. lay(): choosing the tables on the map. pantry(): the page for crates.
export function createFairPanel({ catalog, state, cafe, audio, changed, open, close, redraw, button, lay, pantry, openUp }) {
  const { text } = catalog;
  const facts = (list) => el('div', { className: 'facts' }, ...list.flatMap(([key, n]) => [el('span', { textContent: text(key) }), el('b', { textContent: n })]));
  const names = (list) => new Intl.ListFormat('en-GB').format(list);
  const row = (r, note, ...buttons) => el('div', { className: 'item' }, el('img', { src: pictureUrl(`dish_${r.id}`), alt: '' }),
    el('div', {}, el('h3', { textContent: r.name }), el('p', { textContent: note })), el('div', { className: 'pair' }, ...buttons));
  const tap = (label, name, id, act, className = '') => {
    const b = button(label, () => { audio.play('ingredient'); act(); changed(); redraw(show, `[data-id="${id}"]`); }, className);
    b.dataset.id = id;
    b.setAttribute('aria-label', name);
    return b;
  };
  const missing = (menu) => {
    const list = lacking(catalog, state, menu).map(({ stock, n }) => ({ stock, n: n - cafe.coming(stock) })).filter(({ n }) => n > 0);
    return list.length ? [el('p', { className: 'error', textContent: text('fair_missing', { list: names(list.map(({ stock, n }) => `${n} ${catalog.stock[stock].name.toLowerCase()}`)) }) })] : [];
  };

  // What is on the buffet comes first, but nothing moves under the finger.
  let first = [];
  const sorted = () => { first = Object.keys(state.fair.menu); };
  // Before the day.
  function plan() {
    const { menu } = state.fair;
    const kinds = Object.keys(menu).length;
    const need = enough(catalog, state);
    const full = kinds >= KINDS;
    const all = dishes(catalog, state).sort((a, b) => first.includes(b.id) - first.includes(a.id));
    const advice = !buffet(catalog, state).length ? 'fair_no_table' : planned(state) < need * 0.8 ? 'fair_few' : planned(state) > need * 1.25 ? 'fair_many' : kinds < KINDS_NEEDED ? 'fair_kinds' : 'fair_good';
    open(text('fair_title'), [
      el('p', { textContent: text('fair_help') }),
      facts([['fair_guests', invited(catalog, state)], ['fair_planned', text('fair_of', { n: planned(state), of: need })], ['fair_room', roomOn(catalog, buffet(catalog, state))]]),
      el('p', { className: 'party', role: 'status', textContent: text(advice) }),
      ...missing(menu),
      el('div', { className: 'row' }, tap(text('fair_suggest'), text('fair_suggest'), 'suggest', () => { suggest(catalog, state); sorted(); }, 'honey'), button(text('fair_tables'), () => { close(); lay(); }), button(text('pantry'), pantry)),
      ...all.map((r) => {
        const n = menu[r.id] ?? 0;
        const less = tap('−', text('fair_less', { name: r.name }), `less-${r.id}`, () => setPlates(state, r.id, Math.ceil(n / STEP - 1) * STEP));
        const more = tap('+', text('fair_more', { name: r.name }), `more-${r.id}`, () => setPlates(state, r.id, Math.floor(n / STEP + 1) * STEP), 'green');
        less.disabled = !n;
        more.disabled = !n && full;
        return row(r, text(n === 0 ? 'fair_none' : 'fair_plates', { n }), less, more);
      }),
      ...(all.length ? [] : [el('p', { textContent: text('fair_no_dish') })]),
      el('div', { className: 'row' }, button(text('done'), close, 'green')),
    ]);
  }

  // On the day: what is there, what is on its way, and more of it.
  function look() {
    const run = fairOf(state);
    const there = plates(run);
    const soon = (id) => run.plates.filter((p) => p.recipe === id && p.state === 'waiting').length + (run.todo[id] ?? 0);
    const early = run.phase === 'prepare';
    const all = dishes(catalog, state).filter((r) => there[r.id] || soon(r.id) || state.fair.menu[r.id]);
    open(text('fair_buffet'), [
      el('p', { textContent: text(early ? 'fair_look_early' : 'fair_look', { n: run.guests - run.come }) }),
      ...missing(run.todo),
      ...all.map((r) => row(r, [text(there[r.id] ? 'fair_there' : 'fair_gone', { n: there[r.id] }), soon(r.id) && text('fair_soon', { n: soon(r.id) })].filter(Boolean).join(' '),
        tap(`+${STEP}`, text('fair_ask', { n: STEP, name: r.name }), `ask-${r.id}`, () => cafe.fair.more(r.id, STEP), 'green'))),
      el('div', { className: 'row' }, ...(early ? [button(text('fair_start'), () => { close(); openUp(); }, 'red')] : []), button(text('pantry'), pantry), button(text('back'), close)),
    ]);
  }
  const show = () => (fairOf(state) ? look() : plan());
  return () => {
    sorted();
    show();
  };
}
