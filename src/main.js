// Starts the game and connects the rules (cafe, layout, notes) to the screen.
import { createAreas } from './areas.js';
import { createAudio } from './audio.js';
import { createBench } from './bench.js';
import { createCafe } from './cafe.js';
import { createCatalog } from './catalog.js';
import { drawHands, handFor } from './cursors.js';
import { createDecorate } from './decorate.js';
import { el } from './dom.js';
import { createEveningScreen } from './evening-screen.js';
import { feastOf } from './feasts.js';
import { createGuide } from './guide.js';
import { hatches, seatPiece } from './grid.js';
import { bindInput } from './input.js';
import { createLayout, level } from './layout.js';
import { createMaking } from './making.js';
import { LOW, whatNow } from './notes.js';
import { hasStar } from './quests.js';
import { createPanels } from './panels.js';
import { dressPip, loadPictures, pictureNames, stockUrl, visitorPictures } from './pictures.js';
import { stars } from './reputation.js';
import { createPlaces } from './places.js';
import { createSave } from './save.js';
import { fairOf } from './fair.js';
import { createLaying } from './laying.js';
import { createSeating } from './seating.js';
import { calling, visitorHere } from './visitors.js';
import { managed } from './staff.js';
import { createBeats } from './talk.js';
import { createView } from './view.js';

const $ = (s) => document.querySelector(s);
// Everything in the café goes a little slower than the clock on the wall.
const CALM = 0.85;
const SOUND = 'mushroom-hollow-muted';
const storage = (() => {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
})();

// What the browser remembers with this page in this tab, also when it stores nothing else.
const tabStorage = {
  getItem: (key) => history.state?.[key] ?? null,
  setItem: (key, value) => history.replaceState({ ...history.state, [key]: value }, ''),
  removeItem: (key) => history.state?.[key] && history.replaceState({ ...history.state, [key]: undefined }, ''),
};

async function readData() {
  const names = ['items', 'recipes', 'guests', 'text', 'levels', 'managing', 'evenings', 'festivals', 'looks', 'quests', 'favours', 'wishes', 'visitors', 'sprites'];
  const files = await Promise.all(names.map(async (name) => {
    const response = await fetch(`data/${name}.json`);
    if (!response.ok) throw new Error(name);
    return response.json();
  }));
  return Object.fromEntries(names.map((name, i) => [name, files[i]]));
}

function play({ sprites, ...data }, catalog, art) {
  const { text } = catalog;
  // The walking pictures without any outfit stay in art, Pip wears a copy.
  const plain = { ...art };
  const save = createSave(storage, catalog, tabStorage);
  const { state, note } = save.load();
  const cafe = createCafe(catalog, state);
  const places = createPlaces(catalog, state, cafe);
  const wear = () => Object.assign(art, dressPip(catalog, plain, state.outfit));
  wear();
  const layout = createLayout(catalog, state);
  const audio = createAudio();
  const view = createView($('#room'), catalog, sprites, art);
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  let talking = false;
  let sayLeft = 0;
  // The browser keeps nothing: only a game file is safe.
  let unsafe = false;
  let leaving = false;
  let elsewhere = false;

  for (const node of document.querySelectorAll('[data-text]')) node.textContent = text(node.dataset.text);
  for (const node of document.querySelectorAll('[data-label]')) node.setAttribute('aria-label', text(node.dataset.label));

  function say(message, seconds = 5) {
    $('#say').textContent = message;
    $('#say').hidden = false;
    sayLeft = seconds;
  }
  function store() {
    if (leaving) return;
    const before = unsafe;
    unsafe = save.store(state) !== true;
    if (unsafe === before) return;
    $('#save').classList.toggle('red', unsafe);
    if (unsafe) say(text('save_failed'), 20);
  }
  // Downloads the café as a file.
  function makeFile() {
    state.copied = Date.now();
    const [date, time] = new Date(state.copied - new Date().getTimezoneOffset() * 60000).toISOString().split('T');
    const href = URL.createObjectURL(new Blob([save.file(state)], { type: 'application/json' }));
    el('a', { href, download: `mushroom-hollow-${date}-${time.slice(0, 5).replace(':', '')}.json` }).click();
    setTimeout(() => URL.revokeObjectURL(href), 60000);
    audio.play('end');
    store();
  }

  // ---------- talking ----------
  // done: when everything is said. left: when Pip goes back to work before that.
  function talk({ guest, who, name, ball }, beats, done, left) {
    const image = who ? view.face({ id: guest, who, name, ball }) ?? art.star : art[beats.thing];
    const c = $('#talk canvas').getContext('2d');
    c.imageSmoothingEnabled = false;
    c.clearRect(0, 0, 168, 168);
    // With a hat a little more fits in.
    const side = Math.min(image.width, image.height) + (image.headroom ?? 0) * image.height * 0.7;
    if (who) c.drawImage(image, (image.width - side) / 2, 0, side, side, 6, 10, 156, 156);
    else c.drawImage(image, 24, 28, 120, (120 * image.height) / image.width);
    $('#talk strong').textContent = name ?? '';
    const show = ({ text: line, kind }, buttons) => {
      $('#talk p').textContent = line;
      $('#talk p').className = kind;
      $('.replies').replaceChildren(...buttons.map(([label, act]) => el('button', { textContent: label, onclick: () => { audio.play('tap'); act(); } })));
      $('.replies button').focus({ preventScroll: true });
    };
    const end = (then) => {
      talking = false;
      $('#talk').hidden = true;
      $('#room').focus({ preventScroll: true });
      then();
      store();
    };
    // A question comes together with the line before it.
    const go = () => {
      const { beat } = beats;
      if (beats.last) return show(beat, [[text('back'), () => end(done)]]);
      beats.next();
      const on = beats.beat.kind === 'ask' ? beats.beat.replies.map(([say], i) => [say, () => { beats.reply(i); go(); }]) : [[text('evening_next'), go]];
      return show(beat, [...on, [text('talk_leave'), () => end(left)]]);
    };
    talking = true;
    $('#say').hidden = true;
    $('#talk').hidden = false;
    go();
  }

  // ---------- what happened in the café ----------
  const bench = createBench(catalog, art, audio);
  function react(event) {
    if (event.type === 'say') {
      const line = text(event.key, event.values);
      say(event.name ? `${event.name}: ${line}` : line);
    }
    if (event.type === 'closed') dayOver(event.summary);
    if (event.type === 'news') say(text('news', { text: event.text }), 10);
    if (event.type === 'rate') view.pop(state, { guest: event.guest }, event.points > 0 ? '+' : '-', 'star');
    if (event.type === 'heart') view.pop(state, { guest: event.guest }, '+', 'heart');
    // Only what Pip does makes a sound. In a full café everything else would never stop ringing.
    if (event.by && event.type !== 'coins') return;
    if (event.type === 'order') audio.play('tap');
    if (event.type === 'serve') audio.play('serve');
    if (event.type === 'chat') {
      const done = () => cafe.chat(event.guest);
      talk(event, createBeats(event.steps), done, done);
    }
    if (event.type === 'quest') {
      const step = cafe.quests.talk(event.quest, event.guest);
      talk(event, step, () => { if (step.finish()) audio.play('end'); }, () => {});
    }
    if (event.type === 'visitor') {
      const words = cafe.visitors.talk(event.guest);
      talk(event, words, () => { if (words.finish()) audio.play('end'); }, () => {});
    }
    if (event.type === 'visitor_door') {
      $('#say').hidden = true;
      seating.start(event);
    }
    if (event.type === 'open') panels[event.panel]();
    if (event.type === 'coins') {
      if (!event.by) audio.play('ingredient', 1.2);
      view.pop(state, { piece: event.table }, `+${event.coins}`);
      // Soon, and not for every single coin: with many cafés a save takes a moment.
      saveIn = Math.min(saveIn, 5);
    }
    if (event.type === 'make') {
      bench.show(createMaking(event.orders.map((o) => catalog.recipe(o.recipe)), state.upgrades), (qualities) => {
        if (qualities) cafe.finishMaking(qualities);
        else cafe.cancelMaking();
        $('#room').focus({ preventScroll: true });
      });
    }
    if (event.type === 'level') {
      state.fresh = [...new Set([...state.fresh, ...event.opens.map((id) => catalog.item(id).group), ...(state.size ? ['team', ...(event.level === 6 ? ['menu'] : [])] : [])])];
      panels.later('level', event);
      store();
    }
  }

  // ---------- panels and buttons ----------
  const decorate = createDecorate({
    catalog, state, layout, view, audio, changed: store, closed: () => $('#room').focus({ preventScroll: true }),
  });
  const openDecorate = (id, seat) => {
    $('#say').hidden = true;
    decorate.start(id, seat);
  };
  const panels = createPanels({
    catalog, state, cafe, layout, audio, art, save, changed: store, decorate: openDecorate, evening: () => openEvening(), areas: (id) => openAreas(id), lay: () => { $('#say').hidden = true; laying.start(); }, openUp, wear, travel: (to) => travel(to),
    pipIn: (id) => dressPip(catalog, plain, id).pip_walk_0,
    keepSound() {
      try {
        storage.setItem(SOUND, audio.muted ? '1' : '');
      } catch {
        // Sound simply starts on again next time.
      }
    },
    makeFile,
    get unsafe() {
      return unsafe;
    },
    restart(next) {
      if (next && !save.store(next)) return false;
      if (!next) save.clear();
      leaving = true;
      location.reload();
      return true;
    },
  });
  const areas = createAreas({ catalog, state, cafe, view, audio, changed: store, closed: () => $('#room').focus({ preventScroll: true }) });
  const openAreas = (id) => {
    $('#say').hidden = true;
    areas.start(id);
  };
  const seating = createSeating({ catalog, cafe, view, audio, changed: store, closed: () => $('#room').focus({ preventScroll: true }), decorate: () => openDecorate() });
  const laying = createLaying({ catalog, state, view, audio, changed: store, closed: () => { $('#room').focus({ preventScroll: true }); panels.fair(); } });
  // What takes the taps and keys while the café stands still.
  const tool = () => [decorate, areas, seating, laying].find((t) => t.open) ?? null;
  const evening = createEveningScreen({
    catalog, state, art, audio, changed: store,
    left(piece) {
      $('#room').focus({ preventScroll: true });
      if (piece) openDecorate(piece);
    },
  });
  const openEvening = () => {
    $('#say').hidden = true;
    evening.start();
  };
  const act = (panel, tab) => {
    if (!panel) say(whatNow(catalog, state).text, 7);
    if (panel === 'pantry') panels.pantry();
    if (panel === 'shop') panels.shop({ group: tab });
    if (['team', 'menu', 'books'].includes(panel)) panels.manage(panel);
    if (panel === 'decorate') openDecorate();
    if (panel === 'areas') openAreas();
    if (panel === 'evening') openEvening();
    if (panel === 'travel') setOff();
    if (panel === 'close') closeUp();
    if (panel === 'open') openUp();
    if (panel === 'visitor') goToVisitor();
    if (panel === 'fair') panels.fair();
  };
  // Over to whoever is unusual, unless they would rather be left alone.
  function goToVisitor() {
    const g = visitorHere(catalog, state);
    if (g && calling(g)) cafe.use(g.door === undefined ? g.table : 'visitor', g.seat);
    else if (g) panels.notebook();
  }
  // The first time only the door shuts. Whoever can't wait for the last guests asks a second time.
  function closeUp() {
    if (state.closing) dayOver(cafe.close());
    else {
      cafe.lastOrders();
      say(text('last_orders'), 7);
      store();
    }
  }
  function dayOver(summary) {
    // Asks the browser not to clear the café when it runs out of room.
    navigator.storage?.persist?.().catch(() => {});
    panels.later('closing', summary);
    store();
  }
  // In the morning, and once more for the guests of the fair.
  function openUp() {
    if (fairOf(state)?.phase === 'prepare') cafe.fair.open();
    else cafe.open();
    audio.play('arrive');
    store();
  }
  // With more than one other café there is a choice.
  const setOff = () => (state.others.length > 1 ? panels.cafes() : travel(0));
  function travel(to, sure = false) {
    if (!sure && !state.closed && !managed(state)) {
      panels.leaving(() => travel(to, true));
      return;
    }
    places.travel(to);
    view.cam.ready = view.cam.free = false;
    audio.play('arrive');
    say(text(state.others[to].closed ? 'left_closed' : 'left_open', { place: catalog.place(state.place).name }), 8);
    store();
  }
  function elsewhereNews(event) {
    if (event.type === 'level') react(event);
    // With many cafés that would never stop. Their list and the books tell it too.
    else if (state.others.length < 4) say(text('other_day', { place: catalog.place(event.from.place).name, ...event.summary, stars: stars(event.from.mood) }), 8);
  }
  const guide = createGuide(catalog, state, art, { audio, act, changed: store });

  $('#shop').onclick = () => act('shop');
  $('#manage').onclick = () => panels.manage();
  $('#decorate').onclick = () => act('decorate');
  $('#stock').onclick = () => act('pantry');
  $('#close-up').onclick = () => (state.closed || fairOf(state)?.phase === 'prepare' ? openUp() : closeUp());
  $('#travel').onclick = setOff;
  $('#save').onclick = () => panels.saving();
  $('#settings').onclick = () => panels.settings();
  $('#notebook').onclick = () => panels.notebook();
  $('#now').onclick = () => say(whatNow(catalog, state).text, 7);
  const zoom = (step, at) => {
    view.zoom(step, at);
    zoomButtons();
  };
  function zoomButtons() {
    $('#zoom-in').disabled = !view.canZoom(1);
    $('#zoom-out').disabled = !view.canZoom(-1);
  }
  $('#zoom-in').onclick = () => zoom(1);
  $('#zoom-out').onclick = () => zoom(-1);
  $('#level').onclick = () => {
    const now = level(catalog, state.renown);
    say(now === catalog.levels.length ? text('renown_top', { n: now }) : text('renown', { n: now, left: Math.ceil((catalog.levels[now] - state.renown) / 2) }));
  };
  $('#stars').onclick = () => say(text('reputation_help', { n: stars(state.mood), seats: cafe.seats(), full: cafe.full() }), 12);
  $('#level').onkeydown = (e) => e.key === 'Enter' && $('#level').onclick();

  // ---------- pointer and keys ----------
  const busy = () => talking || bench.open || panels.open || evening.open;
  function useThing(found) {
    if (!found) return false;
    const { kind, ref } = found;
    if (kind === 'find') {
      cafe.use(ref.id);
      return true;
    }
    if (kind === 'dish') {
      cafe.use(ref.at, undefined, ref.guest);
      return true;
    }
    if (kind === 'guest') {
      if (ref.state === 'leaving') return false;
      if (ref.door !== undefined) cafe.use('visitor');
      else cafe.use(ref.table, ref.seat);
      return true;
    }
    const item = catalog.item(ref.item);
    if (item.wardrobe) {
      panels.wardrobe();
      return true;
    }
    if (item.station || item.store || item.hatch || item.table) {
      cafe.use(ref.id);
      return true;
    }
    if (item.layer === 'top') return useThing({ kind: 'piece', ref: state.placed.find((p) => p.id === ref.on) });
    const guest = state.guests.find((g) => seatPiece(g.seat) === ref.id && g.state !== 'leaving');
    const left = Object.entries(state.tables).find(([, list]) => list.some((t) => seatPiece(t.seat) === ref.id));
    if (guest) cafe.use(guest.table, guest.seat);
    else if (left) cafe.use(Number(left[0]), ref.id);
    return Boolean(guest || left);
  }
  let byKeys = false;
  const hands = drawHands();
  for (const [name, css] of Object.entries(hands)) document.documentElement.style.setProperty(`--${name}`, css);
  // Where the mouse is over the room, null when it is elsewhere.
  let mouse = null;
  function showHand() {
    if (!mouse) return;
    let hand = null;
    if (decorate.open) hand = decorate.show.ghost ? 'hold' : view.thingAt(...mouse, ['seat']) ? 'point' : view.thingAt(...mouse, ['piece']) && 'grab';
    else if (areas.open) hand = areas.held ? 'hold' : view.thingAt(...mouse, ['helper']) || areas.onPiece(...mouse) ? 'point' : areas.over(...mouse) && 'grab';
    else if (laying.open) hand = laying.onPiece(...mouse) && 'point';
    else if (seating.open) hand = view.thingAt(...mouse, ['seat']) && 'point';
    else if (!busy()) hand = handFor(catalog, state, view.thingAt(...mouse)) ?? (view.thingAt(...mouse, ['helper']) && 'menu');
    $('#room').style.cursor = hand === 'menu' ? 'context-menu' : hands[hand] ?? '';
  }
  const input = bindInput($('#room'), {
    free: () => !busy(),
    hover(at) {
      mouse = at;
      if (decorate.open) decorate.hover(at);
      showHand();
    },
    tap(x, y) {
      if (busy()) return;
      if (tool()) {
        tool().tap(x, y);
        return;
      }
      byKeys = false;
      view.cam.free = false;
      if (useThing(view.thingAt(x, y))) return;
      const cell = view.toCell(x, y);
      cafe.walkTo(cell);
      view.ring(cell);
    },
    // A right-click on a helper: their tables or stations. The left one never means them, they walk through everything.
    menu(x, y) {
      const helper = !busy() && (!tool() || areas.open) && view.thingAt(x, y, ['helper'])?.ref;
      if (!helper) return false;
      audio.play('tap');
      openAreas(helper.id);
      return true;
    },
    zoom,
    dragStart: (x, y) => tool()?.dragStart(x, y),
    drag(x, y, dx, dy) {
      if (tool()) tool().drag(x, y, dx, dy);
      else view.pan(dx, dy);
    },
    drop: (x, y, cancelled) => tool()?.drop(cancelled),
    key(name, direction) {
      if (tool()) {
        tool().key(name, direction);
        return;
      }
      byKeys = true;
      if (name === 'move') view.cam.free = false;
      if (name === 'use' || name === 'KeyE') {
        const near = cafe.nearest();
        if (near && !(near.seat === undefined && near.id !== 'visitor' && !String(near.id).startsWith('find_') && useThing({ kind: 'piece', ref: state.placed.find((p) => p.id === near.id) ?? hatches(catalog.room).find((o) => o.id === near.id) }))) cafe.use(near.id, near.seat);
      }
    },
  });
  document.addEventListener('click', () => audio.unlock(), { capture: true });
  document.addEventListener('visibilitychange', () => {
    audio.setHidden(document.hidden);
    if (document.hidden) store();
  });
  addEventListener('pagehide', store);
  // Without a file made just now, closing the page would lose the café.
  addEventListener('beforeunload', (e) => {
    if (unsafe && !leaving && Date.now() - state.copied > 120000) e.preventDefault();
  });
  // Two tabs would overwrite each other, so the one that hasn't just saved stops.
  addEventListener('storage', (e) => {
    if (leaving || !save.isOurs(e)) return;
    leaving = true;
    elsewhere = true;
  });

  // ---------- the bar at the top ----------
  let bar = '';
  function hud() {
    const now = level(catalog, state.renown);
    const [from, to] = [catalog.levels[now - 1], catalog.levels[now] ?? state.renown];
    // The main ingredients, and the two others that run lowest.
    const used = new Set(state.recipes.flatMap((r) => catalog.recipe(r).uses));
    const main = new Set(['acorns', 'leaves', 'bread', 'flour']);
    const rare = [...used].filter((id) => !main.has(id) && state.stock[id] <= LOW).sort((a, b) => state.stock[a] - state.stock[b]).slice(0, 2);
    const stocks = Object.keys(catalog.stock).filter((id) => used.has(id) && (main.has(id) || rare.includes(id)));
    const fair = fairOf(state);
    const early = fair?.phase === 'prepare';
    const key = JSON.stringify([early && Math.ceil(fair.left), fair?.come, state.coins, Math.round(state.mood), state.renown, state.stock, stocks, cafe.light(), state.closed, state.closing, state.day, state.feast.today, state.today.served, state.fresh, state.size, state.place, state.others.length, state.quests.open.length, state.quests.done.length, state.guests.some((g) => hasStar(catalog, state, g))]);
    if (key === bar) return;
    bar = key;
    $('#coins').textContent = state.coins;
    $('#level strong').textContent = text('level', { n: now });
    $('#level b').style.width = `${to > from ? ((state.renown - from) / (to - from)) * 100 : 100}%`;
    $('#stars i').style.width = `${Math.round(state.mood)}%`;
    $('#stars').setAttribute('aria-label', text('reputation_of', { n: stars(state.mood) }));
    $('#stock').replaceChildren(...stocks.map((id) => el('span', { className: state.stock[id] <= LOW ? 'short' : '' }, el('img', { src: stockUrl(id), alt: catalog.stock[id].name }), String(state.stock[id]))));
    const feast = feastOf(catalog, state);
    $('#day').textContent = early ? text('fair_until', { time: `${Math.floor(Math.ceil(fair.left) / 60)}:${String(Math.ceil(fair.left) % 60).padStart(2, '0')}` }) : fair ? text('fair_count', { n: fair.come, of: fair.guests }) : feast ? text('feast_count', { name: feast.name, n: state.today.served, goal: feast.goal }) : `${text('day', { n: state.day })} · ${text(state.closed ? 'closed_time' : state.closing ? 'closing_time' : cafe.light() === 'evening' ? 'evening_time' : cafe.light())}`;
    $('#close-up').hidden = fair ? !early && !state.closing : cafe.light() !== 'evening' && !state.closing;
    $('#close-up').textContent = text(early ? 'fair_start' : state.closed ? 'next_day' : state.closing ? 'send_home' : 'close_up');
    const managing = ['team', 'menu', 'books', 'feasts'];
    $('#manage').hidden = !state.size;
    const star = state.guests.some((g) => hasStar(catalog, state, g));
    $('#notebook').classList.toggle('badge', star);
    $('#notebook').dataset.badge = '★';
    $('#travel').hidden = !state.others.length;
    if (state.others.length) $('#travel').textContent = text(state.others.length > 1 ? 'travel_many' : `travel_${state.others[0].place}`);
    for (const [id, fresh] of [['shop', state.fresh.some((g) => !managing.includes(g))], ['manage', state.fresh.some((g) => managing.includes(g))]]) {
      $(`#${id}`).classList.toggle('badge', fresh);
      $(`#${id}`).dataset.badge = text('new');
    }
  }

  // Crates on the way, with the time that is left.
  let shownTrips = '';
  let near = null;
  function trips() {
    const clock = (left) => `${Math.floor(left / 60)}:${String(Math.floor(left % 60)).padStart(2, '0')}`;
    const list = state.deliveries.map((d) => [Object.keys(d.crates), clock(Math.ceil(d.left))]);
    if (state.courier && Object.keys(state.courier.crates).length) list.unshift([Object.keys(state.courier.crates), text('delivery_at_door')]);
    const key = JSON.stringify(list);
    if (key === shownTrips) return;
    shownTrips = key;
    $('#trips').replaceChildren(...list.map(([crates, when]) => el('li', { className: 'pill' }, ...crates.slice(0, 4).map((id) => el('img', { src: stockUrl(id), alt: catalog.stock[id].name })), when)));
  }

  // The pictures of whoever unusual comes next, well before they are at the door.
  let fetching = null;
  function fetchVisitor() {
    const { who } = state.visitors;
    if (!who || who === fetching || art[`${who}_walk`]) return;
    fetching = who;
    // Without a connection: once more in a while.
    loadPictures(visitorPictures(catalog.visitor(who))).then((all) => Object.assign(art, all), () => setTimeout(() => { fetching = null; }, 10000));
  }

  // ---------- running ----------
  let last = performance.now();
  let slow = 0;
  // Stands still with the café, so nobody walks on the spot.
  let moving = 0;
  let saveIn = 30;
  let framed = null;
  function frame(time) {
    const dt = Math.min((time - last) / 1000, 0.1);
    // The café itself.
    const calm = dt * CALM;
    last = time;
    const arranging = Boolean(tool());
    const paused = talking || panels.open || arranging || evening.open;
    if (!paused) {
      moving += calm;
      const direction = input.direction();
      if (direction) cafe.steer(...direction);
      cafe.tick(calm);
      places.tick(calm);
      if (places.finale()) panels.later('finale');
    }
    for (const event of cafe.events()) react(event);
    for (const event of places.events()) elsewhereNews(event);
    if (sayLeft > 0 && (sayLeft -= dt) <= 0) $('#say').hidden = true;
    if ((saveIn -= dt) <= 0) {
      saveIn = 30;
      store();
    }
    if (elsewhere) panels.elsewhere();
    else if (!talking && !bench.open && !arranging && !evening.open) panels.showNext();
    if ((slow -= dt) <= 0) {
      slow = 0.2;
      hud();
      fetchVisitor();
      trips();
      showHand();
      near = byKeys && !busy() ? cafe.nearest()?.at : null;
      guide.update(talking || arranging);
      $('#bar').hidden = talking || arranging;
      $('#board').hidden = $('#trips').hidden = talking || arranging;
      $('#stock').disabled = arranging;
      $('#ui > header').hidden = arranging && innerHeight < 460;
      // Measured once for every tool. The room must not jump whenever a panel has more to say.
      const panel = arranging && (decorate.open ? '#decor' : areas.open ? '#area' : laying.open ? '#laying' : '#seat');
      const frameOf = `${panel} ${innerWidth} ${innerHeight}`;
      if (frameOf !== framed) Object.assign(view.cam, { fit: arranging, inset: panel ? $(panel).offsetHeight + 30 : 74 });
      framed = frameOf;
      zoomButtons();
      if (!evening.open) audio.setPaused(panels.open);
    }
    bench.draw(dt);
    if (evening.open) evening.draw(dt, still.matches);
    else view.draw(state, {
      dt, time: moving, still: still.matches, decorating: decorate.open, ...tool()?.show,
      point: talking || areas.open || seating.open || laying.open ? null : guide.point, low: guide.low, near: busy() ? null : near,
    });
    requestAnimationFrame(frame);
  }

  try {
    audio.setMuted(storage.getItem(SOUND) === '1');
  } catch {
    // No storage, no memory of the sound setting.
  }
  store();
  if (note) say(text(`save_${note}`), 12);
  $('.loading').remove();
  $('#ui').hidden = false;
  $('#room').focus({ preventScroll: true });
  requestAnimationFrame(frame);
  // For checks in the browser console.
  window.hollow = { state, cafe, places, layout, view, catalog, store };
}

try {
  const data = await readData();
  const catalog = createCatalog(data);
  play(data, catalog, await loadPictures(pictureNames(catalog, data.sprites)));
} catch (error) {
  console.error(error);
  $('.loading').textContent = "The café couldn't load. Check your connection and reload the page.";
}
