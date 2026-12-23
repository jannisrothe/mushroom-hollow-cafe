// The close-up of making drinks and food: draws a making (see making.js) and passes on what the player does.
import { BREAD, GOOD, HEAT, MARK } from './making.js';

const $ = (s) => document.querySelector(s);
// The handle turns flat above the bowl, so its circle looks squashed.
const HUB = [480, 126];
const ARM = [150, 56];
const SPOUT = 134;
const CUP = { left: 362, width: 176, top: 268, base: 478 };
const DRINK = {
  acorn_coffee: ['#5b2f17', '#c98a4b'], mushroom_latte: ['#8a5530', '#ecd0a0'], berry_tea: ['#8c2f3c', '#c65a62'],
  pumpkin_spice: ['#a4581f', '#f0b765'], hot_chocolate: ['#4b2415', '#e9cfa8'], hazelnut_mocha: ['#52301c', '#dcb98a'], rosehip_tea: ['#a5304a', '#d9687c'], elderflower_tea: ['#c2a33e', '#ecd98a'],
  maple_coffee: ['#6b3a1a', '#e6c391'], iced_coffee: ['#7a4a26', '#c99a66'], dandelion_lemonade: ['#e8c53a', '#f8e68a'], spiced_cider: ['#b5651d', '#e39a4a'], blackberry_fizz: ['#5b2a6b', '#a765b8'],
  moss_matcha: ['#5f7f34', '#93b356'], mint_tea: ['#8a9a3e', '#bccb6b'],
};
const LOAF = { left: 210, width: 540, base: 494 };
const SLICE = { left: 290, top: 120, width: 380, height: 360 };
// Several side by side: how large each is, for one to four.
const CUPS = [1, 0.85, 0.75, 0.65];
const PLATES = [1, 0.85, 0.72, 0.55];
const SHELF = 494;
const SPREAD = { jam: '#a5283a', butter: '#f2d06b', honey: '#e39a26' };
const TOPPING = { mushrooms: '#8a5a34', nuts: '#b87a3c', jam: '#a5283a', cocoa: '#5b2f17', honey: '#e8a93a', moss: '#4f7a2c', mint: '#3f7d35', syrup: '#b5581a', butter: '#f2d06b' };

export function createBench(catalog, art, audio) {
  const dialog = $('#making');
  const canvas = $('#bench');
  const b = canvas.getContext('2d');
  let making = null;
  let ended = null;
  let last = null;
  let shake = 0;
  let rub = null;
  let puff = 0;
  let flame = 0;
  const layer = document.createElement('canvas');
  Object.assign(layer, { width: SLICE.width, height: SLICE.height });
  const l = layer.getContext('2d');

  function words() {
    $('#making-title').textContent = catalog.text(making.title);
    $('#making-help').textContent = catalog.text(making.action === 'pour' && making.fills.length > 1 ? 'pour_many' : `${making.action}_help`);
    $('#act').hidden = ['grind', 'spread'].includes(making.action);
    $('#act').textContent = catalog.text({ finish: 'btn_finish', slice: 'btn_slice', bake: 'btn_fan' }[making.action] ?? 'btn_pour');
    $('#act').disabled = making.action === 'slice' && making.cut;
    $('#next').textContent = catalog.text(making.button);
    $('#next').disabled = !making.ready;
  }

  const point = (e) => {
    const r = canvas.getBoundingClientRect();
    const k = Math.min(r.width / 960, r.height / 600);
    return [(e.clientX - r.left - (r.width - 960 * k) / 2) / k, (e.clientY - r.top - (r.height - 600 * k) / 2) / k];
  };
  const angleAt = ([x, y]) => {
    const [dx, dy] = [(x - HUB[0]) / ARM[0], (y - HUB[1]) / ARM[1]];
    return Math.hypot(dx, dy) < 0.25 ? null : Math.atan2(dy, dx);
  };
  function turn(radians) {
    const before = Math.floor(making.progress * 12);
    making.turn(radians);
    if (Math.floor(making.progress * 12) > before) audio.play('clear', 1.5);
    words();
  }
  function pour(on) {
    if (!making || making.action !== 'pour' || making.pouring === on) return;
    making.pour(on);
    if (on) audio.play('ingredient', 0.7);
    words();
  }
  function sprinkle() {
    making.finish();
    shake = 0.35;
    audio.play('ingredient', 1.1 + making.taps * 0.1);
    words();
  }
  function slice() {
    if (making.cut) return;
    making.slice();
    audio.play('clear', 1.2);
    words();
    $('#next').focus();
  }
  function fan() {
    making.fan();
    puff = 0.25;
    audio.play('clear', 0.6);
    words();
  }
  function spread(...spot) {
    const size = () => making.covered.reduce((sum, c) => sum + c.size, 0);
    const before = size();
    making.spread(...spot);
    if (size() > before) audio.play('ingredient', 0.8);
    words();
  }
  const press = () => ({ pour: () => pour(true), finish: sprinkle, slice, bake: fan }[making.action]?.());
  const middle = (i) => (960 / making.recipes.length) * (i + 0.5);
  // Which slice is under the pointer, and where on it.
  const onSlice = ([x, y]) => {
    const n = making.recipes.length;
    const i = Math.max(0, Math.min(n - 1, Math.floor((x / 960) * n)));
    const k = PLATES[n - 1];
    return [i, ((x - middle(i)) / k + 480 - SLICE.left) / SLICE.width, ((y - SHELF) / k + SHELF - SLICE.top) / SLICE.height];
  };
  // Draws every order in its own place on the worktop.
  function each(sizes, paint) {
    const k = sizes[making.recipes.length - 1];
    for (const [i, recipe] of making.recipes.entries()) {
      b.save();
      b.translate(middle(i), SHELF);
      b.scale(k, k);
      b.translate(-480, -SHELF);
      paint(recipe, i);
      b.restore();
    }
  }

  canvas.onpointerdown = (e) => {
    canvas.setPointerCapture(e.pointerId);
    if (making.action === 'spread') {
      rub = point(e);
      return spread(...onSlice(rub));
    }
    if (making.action !== 'grind') return press();
    last = angleAt(point(e));
    if (last !== null) turn(shortest(last - making.angle) * 0.001);
    return undefined;
  };
  const shortest = (d) => ((((d + Math.PI) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)) - Math.PI;
  canvas.onpointermove = (e) => {
    if (making?.action === 'spread' && canvas.hasPointerCapture(e.pointerId)) {
      rub = point(e);
      spread(...onSlice(rub));
    }
    if (making?.action !== 'grind' || !canvas.hasPointerCapture(e.pointerId)) return;
    const now = angleAt(point(e));
    if (now === null) return;
    if (last !== null) turn(shortest(now - last));
    last = now;
  };
  canvas.onpointerup = canvas.onpointercancel = () => {
    last = null;
    pour(false);
  };
  $('#act').onpointerdown = (e) => {
    e.target.setPointerCapture(e.pointerId);
    press();
  };
  $('#act').onpointerup = $('#act').onpointercancel = () => pour(false);
  dialog.onkeydown = (e) => {
    if (making.action === 'grind' && e.key.startsWith('Arrow')) {
      e.preventDefault();
      turn(e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -0.5 : 0.5);
    }
    if (making.action === 'spread' && e.key.startsWith('Arrow')) {
      e.preventDefault();
      spread();
    }
    if ((e.key === ' ' || e.key === 'Enter') && document.activeElement === $('#act')) {
      e.preventDefault();
      if (!e.repeat) press();
    }
  };
  dialog.onkeyup = (e) => (e.key === ' ' || e.key === 'Enter') && pour(false);
  addEventListener('blur', () => pour(false));
  $('#next').onclick = () => {
    audio.play('tap');
    making.next();
    if (making.done) return end();
    words();
    return ($('#act').hidden ? canvas : $('#act')).focus();
  };
  $('#step-away').onclick = end;
  function end() {
    if (!making) return;
    const qualities = making.done ? making.qualities : null;
    making = null;
    dialog.close();
    ended(qualities);
  }
  // For Escape. The browser may report this late, when the next drink is already open.
  dialog.onclose = () => !dialog.open && end();

  function handle() {
    const [hx, hy] = HUB;
    const [kx, ky] = [hx + Math.cos(making.angle) * ARM[0], hy + Math.sin(making.angle) * ARM[1]];
    const rect = (color, ...box) => {
      b.fillStyle = color;
      b.fillRect(...box);
    };
    const post = () => {
      rect('#3b2417', hx - 12, hy, 24, 72);
      rect('#8b7b6b', hx - 8, hy, 16, 68);
      rect('#b9a894', hx - 8, hy, 4, 68);
    };
    const arm = () => {
      for (const [h, color, dy] of [[24, '#3b2417', 12], [16, '#8b7b6b', 8], [4, '#b9a894', 8]]) {
        for (let i = 0; i <= 40; i++) rect(color, Math.round((hx + ((kx - hx) * i) / 40) / 4) * 4 - 6, Math.round((hy + ((ky - hy) * i) / 40) / 4) * 4 - dy, 12, h);
      }
    };
    const hub = () => b.drawImage(art.handle, 0, 52, 56, 47, hx - 28, hy - 24, 56, 47);
    const knob = () => {
      b.save();
      b.translate(Math.round(kx), Math.round(ky));
      if (kx < hx) b.scale(-1, 1);
      b.drawImage(art.handle, 145, 0, 64, 84, -32, -72, 64, 84);
      b.restore();
    };
    for (const part of ky < hy ? [knob, arm, post, hub] : [post, arm, hub, knob]) part();
  }

  function cup(recipe, i) {
    const { left, width, top, base } = CUP;
    const [dark, light] = DRINK[recipe.id];
    const fill = making.fills[i];
    const y = base - (base - top) * fill;
    if (making.action === 'pour' && i === making.cup) {
      const tea = recipe.station === 'tea_station';
      if (tea) {
        const k = 260 / art.kettle.width;
        b.save();
        b.translate(446, 146);
        b.rotate(making.pouring ? 0.32 : 0);
        b.drawImage(art.kettle, -260, -SPOUT * k, 260, art.kettle.height * k);
        b.restore();
      } else b.drawImage(art.spout, 350, 0, 199, 222);
      if (making.pouring) {
        b.fillStyle = dark;
        b.fillRect(442, tea ? 150 : 218, 14, y - (tea ? 150 : 218));
      }
    }
    b.drawImage(art.mug, 348, 236, 263, 279);
    b.globalAlpha = 0.9;
    b.fillStyle = dark;
    b.fillRect(left, y, width, base - y);
    if (fill > 0.02) {
      b.fillStyle = light;
      b.fillRect(left, y, width, 12);
    }
    b.globalAlpha = 1;
    if (making.action === 'pour') {
      const [high, low] = [base - (base - top) * GOOD[1], base - (base - top) * GOOD[0]];
      b.fillStyle = 'rgb(130 190 80 / .5)';
      b.fillRect(left, high, width, low - high);
      b.fillStyle = '#4c7a30';
      b.fillRect(306, high, 34, low - high);
      return;
    }
    const { topping } = recipe;
    if (!topping) return;
    b.fillStyle = TOPPING[topping];
    for (let i = 0; i < making.taps * 14; i++) b.fillRect(left + 6 + ((i * 61) % (width - 16)), y + ((i * 5) % 12), 8, 6);
    if (shake > 0) for (let i = 0; i < 8; i++) b.fillRect(left + 30 + ((i * 37) % 110), 190 + ((i * 29 + (0.35 - shake) * 300) % Math.max(20, y - 190)), 8, 8);
    held(topping, 100);
  }

  // The oven: keep the fire in the green while the bakes turn golden.
  function oven() {
    const w = 640;
    const h = (art.oven_mouth.height / art.oven_mouth.width) * w;
    const [left, top] = [150, 500 - h];
    b.drawImage(art.oven_mouth, left, top, w, h);
    const { fire } = making;
    const [cx, floor] = [left + w / 2, top + h * 0.82];
    for (let i = 0; i < 9; i++) {
      const flicker = Math.abs(Math.sin(flame * (5 + (i % 3)) + i * 1.7));
      const high = Math.round(((26 + 150 * fire) * (0.55 + 0.45 * flicker) * (1 - Math.abs(i - 4) * 0.12)) / 8) * 8;
      for (const [color, k] of [['#c8452f', 1], ['#e8902f', 0.66], ['#f7d264', 0.34]]) {
        b.fillStyle = color;
        // Rows of 8, narrower towards the tip.
        for (let up = 0; up < high * k; up += 8) {
          const w = Math.round(((44 * k) * Math.sqrt(1 - up / (high * k))) / 4) * 4;
          b.fillRect(cx - 134 + i * 34 - w / 2, floor - 34 - up, w, 8);
        }
      }
    }
    const n = making.recipes.length;
    const wide = [170, 150, 118, 96][n - 1];
    // Pale dough first, golden at the end.
    b.filter = `saturate(${0.35 + 0.65 * making.progress}) brightness(${1.35 - 0.35 * making.progress})`;
    for (const [i, { id }] of making.recipes.entries()) {
      const dish = art[`dish_${id}`];
      const high = (wide * dish.height) / dish.width;
      b.drawImage(dish, cx + (i - n / 2) * wide, floor + 34 - high, wide, high);
    }
    b.filter = 'none';
    const [mx, mt, mh] = [70, 90, 380];
    b.fillStyle = '#5d3a22';
    b.fillRect(mx - 6, mt - 6, 46, mh + 12);
    b.fillStyle = '#faf3e3';
    b.fillRect(mx, mt, 34, mh);
    b.fillStyle = '#9cc46e';
    b.fillRect(mx, mt + mh * (1 - HEAT[1]), 34, mh * (HEAT[1] - HEAT[0]));
    b.fillStyle = '#d2572f';
    b.fillRect(mx + 9, mt + mh * (1 - fire), 16, mh * fire);
    b.fillStyle = '#3b2417';
    b.fillRect(mx - 6, mt + mh * (1 - fire) - 3, 46, 6);
    const bw = 210;
    const bh = (art.bellows.height / art.bellows.width) * bw * (puff > 0 ? 0.7 : 1);
    b.drawImage(art.bellows, 640 + (puff > 0 ? -14 : 0), 490 - bh, bw, bh);
  }

  // Fresh from the oven, with something on top.
  function plate({ id, topping }) {
    const dish = art[`dish_${id}`];
    const [w, h] = [420, (420 * dish.height) / dish.width];
    b.drawImage(dish, 480 - w / 2, 490 - h, w, h);
    if (!topping) return;
    b.fillStyle = TOPPING[topping];
    if (shake > 0) for (let i = 0; i < 14; i++) b.fillRect(360 + ((i * 53) % 240), 150 + ((i * 47 + (0.35 - shake) * 500) % 160), 10, 10);
    held(topping, 90);
  }

  function held(topping, y) {
    const image = art[topping];
    const h = 150;
    const w = (image.width / image.height) * h;
    b.save();
    b.translate(480, y);
    b.rotate((topping === 'cocoa' ? Math.PI * 0.8 : 0) + (shake > 0 ? Math.sin(shake * 50) * 0.12 : 0));
    b.drawImage(image, -w / 2, -h / 2, w, h);
    b.restore();
  }

  // Bread instead of a cup: the loaf under a sliding knife, then the slices to cover.
  function loaf() {
    const { left, width, base } = LOAF;
    const h = (width / art.loaf.width) * art.loaf.height;
    const at = (k) => left + 40 + (width - 80) * k;
    b.drawImage(art.loaf, left, base - h, width, h);
    b.fillStyle = 'rgb(130 190 80 / .5)';
    b.fillRect(at(MARK[0]), base - h, at(MARK[1]) - at(MARK[0]), h);
    b.fillStyle = '#4c7a30';
    b.fillRect(at(MARK[0]), base - h - 14, at(MARK[1]) - at(MARK[0]), 10);
    const tall = 330;
    const wide = (art.bread_knife.width / art.bread_knife.height) * tall;
    b.drawImage(art.bread_knife, at(making.knife) - wide / 2, making.cut ? base - tall : 10, wide, tall);
  }

  function slab(recipe, i) {
    const { left, top, width, height } = SLICE;
    b.drawImage(art.slice, left, top, width, height);
    l.imageSmoothingEnabled = false;
    l.globalCompositeOperation = 'source-over';
    l.clearRect(0, 0, width, height);
    l.fillStyle = SPREAD[recipe.spread];
    const [cw, ch] = [width / BREAD[0], height / BREAD[1]];
    const whole = making.action !== 'spread' || making.ready;
    for (let part = 0; part < BREAD[0] * BREAD[1]; part++) {
      if (whole || making.covered[i].has(part)) l.fillRect((part % BREAD[0]) * cw - 4, Math.floor(part / BREAD[0]) * ch - 4, cw + 8, ch + 8);
    }
    // Only as far as the crust.
    l.globalCompositeOperation = 'destination-in';
    l.drawImage(art.slice, width * 0.08, height * 0.08, width * 0.84, height * 0.84);
    b.globalAlpha = 0.9;
    b.drawImage(layer, left, top);
    b.globalAlpha = 1;
    if (making.action === 'spread') {
      const pot = art[recipe.spread];
      const high = 150;
      const potWide = (pot.width / pot.height) * high;
      if (making.recipes.length === 1) b.drawImage(pot, 150 - potWide / 2, 490 - high, potWide, high);
      else b.drawImage(pot, 480 - potWide / 2, 110 - high, potWide, high);
      return;
    }
    const { topping } = recipe;
    if (!topping) return;
    const [count, pw, ph] = topping === 'nuts' ? [9, 24, 20] : [4, 56, 48];
    const part = (color, ...box) => {
      b.fillStyle = color;
      b.fillRect(...box);
    };
    for (let bit = 0; bit < making.taps * count; bit++) {
      const x = left + 50 + Math.round((((bit + 1) * 0.7549) % 1) * (width - 100 - pw) / 4) * 4;
      const y = top + 70 + Math.round((((bit + 1) * 0.5698) % 1) * (height - 120 - ph) / 4) * 4;
      const [dark, light] = ['#4a2916', '#f0d9b0'];
      if (topping === 'nuts') {
        part(dark, x + 4, y, 16, 20);
        part(dark, x, y + 4, 24, 12);
        part(TOPPING.nuts, x + 4, y + 4, 16, 12);
        part(light, x + 4, y + 4, 12, 8);
      } else {
        // A slice of mushroom: cap, gills and stalk.
        part(dark, x + 8, y, 40, 28);
        part(dark, x, y + 8, 56, 20);
        part(dark, x + 16, y + 24, 24, 24);
        part(TOPPING.mushrooms, x + 8, y + 4, 40, 8);
        part(light, x + 4, y + 12, 48, 12);
        part(TOPPING.mushrooms, x + 12, y + 20, 32, 4);
        part(light, x + 20, y + 24, 16, 20);
      }
    }
    held(topping, 80);
  }

  function spreader() {
    const w = 250;
    const h = (art.spreader.height / art.spreader.width) * w;
    const [x, y] = rub ?? [SLICE.left + SLICE.width, SLICE.top + SLICE.height / 2];
    b.drawImage(art.spreader, x - 40, y - h / 2, w, h);
  }

  return {
    get open() {
      return Boolean(making);
    },
    show(next, whenEnded) {
      making = next;
      ended = whenEnded;
      last = null;
      rub = null;
      words();
      dialog.showModal();
      ($('#act').hidden ? canvas : $('#act')).focus?.();
    },
    draw(dt) {
      if (!making) return;
      const wasReady = making.ready;
      making.tick(dt);
      shake = Math.max(0, shake - dt);
      puff = Math.max(0, puff - dt);
      flame += dt;
      if (making.ready !== wasReady) words();
      b.imageSmoothingEnabled = false;
      b.fillStyle = '#e9d3a5';
      b.fillRect(0, 0, 960, 600);
      b.fillStyle = '#a9693a';
      b.fillRect(0, 500, 960, 100);
      b.fillStyle = '#5d3a22';
      b.fillRect(0, 494, 960, 8);
      const [first] = making.recipes;
      if (making.action === 'grind') {
        b.drawImage(art.grinder, 368, 164, 225, 369);
        handle();
      } else if (making.action === 'bake') oven();
      else if (first.station === 'oven') each(PLATES, plate);
      else if (making.action === 'slice') loaf();
      else if (first.food) each(PLATES, slab);
      else each(CUPS, cup);
      if (making.action === 'spread') spreader();
      const dish = art[`dish_${first.id}`];
      const h = (130 * dish.height) / dish.width;
      if (making.recipes.length === 1 && first.station !== 'oven') b.drawImage(dish, 800, 490 - h, 130, h);
      b.fillStyle = '#5d3a22';
      b.fillRect(280, 548, 400, 30);
      b.fillStyle = '#faf3e3';
      b.fillRect(286, 554, 388, 18);
      b.fillStyle = '#5f7f3f';
      b.fillRect(286, 554, Math.round((388 * making.progress) / 4) * 4, 18);
    },
  };
}
