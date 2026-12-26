// A talk after closing: draws the two at the table and shows what is said. The rules are in evenings.js.
import { el } from './dom.js';
import { EVENINGS, createEvening, nextEvening } from './evenings.js';
import { pictureUrl } from './pictures.js';

const $ = (s) => document.querySelector(s);
const [WIDE, HIGH] = [1024, 688];
const TABLE = 452;
// How tall each of them is at the table.
const TALL = { bramble: 270, clover: 270, moss: 236, fern: 228 };
const PIP = 262;
const FLIES = Array.from({ length: 7 }, (_, i) => [400 + ((i * 97) % 225), 125 + ((i * 61) % 205), i * 1.7]);

// game: { catalog, state, art, audio, changed(), left(piece) }
export function createEveningScreen({ catalog, state, art, audio, changed, left }) {
  const { text } = catalog;
  const dialog = $('#evening');
  const c = $('#evening canvas').getContext('2d');
  c.imageSmoothingEnabled = false;
  let evening = null;
  let cup = null;
  let time = 0;
  let spoke = 0;
  const hearts = [];

  const button = (label, act, className = '') => el('button', { textContent: label, className, onclick: () => { audio.play('tap'); act(); } });

  function show(name, line, buttons, kind = '') {
    $('#evening strong').textContent = name;
    $('#evening p').textContent = line;
    $('#evening p').className = kind;
    $('#evening .replies').className = `replies${evening.beat.kind === 'drink' ? ' drinks' : ''}`;
    $('#evening .replies').replaceChildren(...buttons);
    $('#evening .replies').scrollTop = 0;
    $('#evening .replies button').focus({ preventScroll: true });
  }

  function next() {
    const { beat, name } = evening;
    if (beat.kind === 'end') return present();
    // What was said last stays, to answer to and as a hint for the drink.
    const said = $('#evening p').textContent;
    if (beat.kind === 'ask') {
      return show($('#evening strong').textContent, said, beat.replies.map(([say], i) => button(say, () => { evening.reply(i); next(); })), $('#evening p').className);
    }
    if (beat.kind === 'drink') {
      return show(text('evening_drink', { name }), said, evening.drinks().map((r) => {
        const b = button('', () => pour(r));
        b.append(el('img', { src: pictureUrl(`dish_${r.id}`), alt: '' }), el('span', {}, r.name, el('small', { textContent: catalog.evenings.moods[r.mood] })));
        return b;
      }), $('#evening p').className);
    }
    if (beat.kind === 'line') spoke = 0.5;
    return show(beat.kind === 'line' ? name : '', beat.text, [button(text('evening_next'), () => { evening.next(); next(); })], beat.kind === 'scene' ? 'scene' : '');
  }

  function pour(recipe) {
    cup = recipe.id;
    const fits = evening.drink(recipe.id);
    audio.play('serve');
    if (fits) for (let i = 0; i < 4; i++) hearts.push({ x: 690 + i * 22, y: 270 - (i % 2) * 18, life: 2 + i * 0.25 });
    next();
  }

  // The evening is over: only now is anything kept.
  function present() {
    const { name, gift, ending } = evening;
    evening.finish();
    audio.play('end', 0.8);
    changed();
    $('#evening-leave').hidden = true;
    if (ending) $('#evening-title').textContent = ending.title;
    const item = gift.item && catalog.item(gift.item);
    const what = item ? item.name : catalog.stock[gift.stock].name.toLowerCase();
    const note = text(!item ? 'gift_stock' : item.recipe ? 'gift_recipe' : 'gift_item', { name, n: gift.n, what });
    show(name, `${gift.text}\n${note}`, [
      ...(item?.layer ? [button(text('place_it'), () => close(item.id), 'green')] : []),
      button(text('evening_end'), () => close(), item?.layer ? '' : 'green'),
    ]);
  }

  function close(piece = null) {
    evening = null;
    audio.setEvening(false);
    dialog.close();
    left(piece);
  }
  $('#evening-leave').onclick = () => {
    audio.play('tap');
    close();
  };
  dialog.addEventListener('cancel', (e) => {
    e.preventDefault();
    close();
  });

  // ---------- the picture ----------
  // foot: the middle of the lower edge. frames: how many poses the picture holds, the first one is used.
  function person(image, foot, tall, { mirror = false, frames = 1, lift = 0 } = {}) {
    const w = image.width / frames;
    const scale = tall / image.height;
    c.save();
    c.translate(foot[0], foot[1] - lift);
    if (mirror) c.scale(-1, 1);
    c.drawImage(image, 0, 0, w, image.height, (-w * scale) / 2, -tall, w * scale, tall);
    c.restore();
  }
  function shade(x, y, w) {
    c.fillStyle = 'rgb(30 12 6 / .35)';
    c.beginPath();
    c.ellipse(x, y, w, w * 0.22, 0, 0, 7);
    c.fill();
  }

  function draw(dt, still) {
    time += dt;
    spoke = Math.max(0, spoke - dt);
    c.drawImage(art.evening, 0, 0, WIDE, HIGH);
    const flicker = still ? 0 : Math.sin(time * 7) * 0.02 + Math.sin(time * 11.3) * 0.015;
    if (!still) {
      for (const [x, y, at] of FLIES) {
        const glow = Math.max(0, Math.sin(time * 1.3 + at));
        c.globalAlpha = glow;
        c.fillStyle = '#ffe98a';
        const [fx, fy] = [x + Math.sin(time * 0.5 + at) * 14, y + Math.cos(time * 0.4 + at) * 10].map((v) => Math.round(v / 3) * 3);
        // Behind the bars of the window.
        if (Math.abs(fx + 3 - 512) > 14 && Math.abs(fy + 3 - 207) > 14 && Math.hypot(fx - 512, fy - 207) < 118) c.fillRect(fx, fy, 6, 6);
      }
      c.globalAlpha = 1;
    }
    const { who } = evening;
    shade(300, 588, 78);
    shade(738, 594, 88);
    person(art.pip_walk_3, [300, 592], PIP * (1 + (art.pip_walk_3.headroom ?? 0)), { frames: 4 });
    person(art.armchair_3, [752, 600], 250, { mirror: true });
    person(art[`${who}_sit_3`], [734, 560], TALL[who], { mirror: true, lift: still ? 0 : Math.round(Math.sin(spoke * Math.PI * 4) * 4) });
    if (cup) for (const x of [438, 578]) person(art[`dish_${cup}`], [x, TABLE], 58);
    // Candle light in the middle, dark towards the edges.
    const light = c.createRadialGradient(512, 400, 60, 512, 400, 640);
    light.addColorStop(0, `rgb(255 196 110 / ${0.16 + flicker})`);
    light.addColorStop(0.45, 'rgb(60 24 20 / .12)');
    light.addColorStop(1, 'rgb(14 8 24 / .62)');
    c.fillStyle = light;
    c.fillRect(0, 0, WIDE, HIGH);
    for (const h of [...hearts]) {
      if ((h.life -= dt) <= 0) hearts.splice(hearts.indexOf(h), 1);
      c.globalAlpha = Math.max(0, Math.min(1, h.life));
      c.drawImage(art.heart, h.x, h.y - (3 - h.life) * 26, 27, 24);
    }
    c.globalAlpha = 1;
  }

  return {
    get open() {
      return evening !== null;
    },
    start() {
      const guest = nextEvening(catalog, state);
      if (!guest) return;
      evening = createEvening(catalog, state, guest.who);
      cup = null;
      hearts.length = 0;
      $('#evening-leave').hidden = false;
      $('#evening-title').textContent = guest.n > EVENINGS ? guest.title : text('evening_of', { n: guest.n, all: EVENINGS, title: guest.title });
      audio.setEvening(true);
      draw(0, true);
      dialog.showModal();
      next();
    },
    draw,
  };
}
