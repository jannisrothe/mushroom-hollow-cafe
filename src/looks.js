// What a guest looks like: the pictures of their kind, coloured and dressed. Made when somebody is first seen,
// and forgotten some time after they have gone.
const KEEP = 20000;
// Room above the head for tall hats, as part of the height.
const HEADROOM = 0.2;
const RIM = '#4a2a16';
const BOW = ['.##.....##.', '#oo##.##oo#', '#ooo###ooo#', '#oooo#oooo#', '#ooo###ooo#', '#oo##.##oo#', '.##.....##.'];
const FLOWER = ['..##.##..', '.#oo#oo#.', '#ooo#ooo#', '.##+++##.', '#oo+++oo#', '#oo+++oo#', '.##o#o##.', '..#o#o#..', '...#.#...'];
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

export function createWardrobe(catalog, art) {
  const made = new Map();
  const pages = new Map();

  // The pixels of a picture. Reading them is slow, so only once.
  function pixels(name) {
    if (!pages.has(name)) {
      const image = art[name];
      const c = Object.assign(document.createElement('canvas'), { width: image.width, height: image.height }).getContext('2d', { willReadFrequently: true });
      c.drawImage(image, 0, 0);
      pages.set(name, c.getImageData(0, 0, image.width, image.height));
    }
    return pages.get(name);
  }

  function dye(name, look) {
    const from = pixels(name);
    const mask = pixels(`${name}_mask`).data;
    const page = new ImageData(new Uint8ClampedArray(from.data), from.width, from.height);
    const { data } = page;
    for (const [part, colour] of [[0, look.cloth], [1, look.fur]]) {
      if (!colour) continue;
      const to = rgb(colour);
      for (let i = 0; i < data.length; i += 4) {
        if (mask[i + part] < 128) continue;
        // As much lighter or darker than usual as it was.
        const light = Math.max(data[i], data[i + 1], data[i + 2]) / mask[i + 2];
        for (let k = 0; k < 3; k++) data[i + k] = to[k] * light;
      }
    }
    return page;
  }

  function dots(c, grid, x, y, wide, colour) {
    const d = Math.max(2, Math.round(wide / grid[0].length));
    const [left, top] = [Math.round(x - (d * grid[0].length) / 2), Math.round(y - (d * grid.length) / 2)];
    grid.forEach((row, j) => [...row].forEach((dot, i) => {
      if (dot === '.') return;
      c.fillStyle = { '#': RIM, o: colour, '+': '#f0b83c' }[dot];
      c.fillRect(left + i * d, top + j * d, d, d);
    }));
  }

  function lens(c, x, y, r, narrow = 1) {
    c.fillStyle = RIM;
    const d = Math.max(3, Math.round(r / 6));
    for (let a = 0; a < 48; a++) c.fillRect(Math.round((x + Math.cos((a * Math.PI) / 24) * r * narrow) / d) * d, Math.round((y + Math.sin((a * Math.PI) / 24) * r) / d) * d, d, d);
  }

  // One frame of a picture. dx, dy: how far the head has moved since the first one.
  function wear(c, pose, look, w, h, step) {
    const fit = catalog.fit(look.drawing);
    const [ex, ey] = pose === 'walk' ? fit.walk[step] : pose === '3' ? fit.side : [0, 0];
    const [dx, dy] = pose === 'walk' ? [ex - fit.walk[0][0], ey - fit.walk[0][1]] : [0, 0];
    const [hx, hy, hw] = fit.head[pose];
    const [x, y] = [(hx + dx) * w, (hy + dy) * h];
    const side = pose === '3' || pose === 'walk';
    if (look.wears === 'hat') {
      const picture = art[`hat_${look.hat}_${side ? 3 : pose}`];
      const high = (hw * w * picture.height) / picture.width;
      c.drawImage(picture, x - (hw * w) / 2, y - high, hw * w, high);
    }
    if (look.wears === 'bow') dots(c, BOW, x + hw * w * (side ? -0.1 : 0.32) * (pose === '2' ? -1 : 1), y - h * 0.02, w * 0.26, look.trim);
    if (look.wears === 'flower') dots(c, FLOWER, x + hw * w * (side ? -0.05 : 0.34) * (pose === '2' ? -1 : 1), y, w * 0.2, look.trim);
    if (look.wears === 'tie' && pose !== '2') dots(c, BOW, (fit.neck[0] + dx + (side ? 0.1 : 0)) * w, (fit.neck[1] + dy) * h, w * (side ? 0.2 : 0.26), look.trim);
    if (look.wears === 'glasses' && pose !== '2') {
      const r = fit.lens * w;
      if (side) {
        lens(c, ex * w, ey * h, r, 0.8);
        c.fillRect(Math.round((ex - 0.2) * w), Math.round(ey * h), Math.round(0.2 * w - r * 0.8), 4);
      } else {
        const [a, b, eye] = fit.front;
        for (const one of [a, b]) lens(c, one * w, eye * h, r);
        c.fillRect(Math.round(a * w + r), Math.round(eye * h), Math.round((b - a) * w - r * 2) + 3, 4);
      }
    }
  }

  function make(pose, look) {
    const page = dye(`${look.drawing}_${pose === 'walk' ? 'walk' : `sit_${pose}`}`, look);
    const headroom = ['hat', 'bow', 'flower'].includes(look.wears) ? HEADROOM : 0;
    const above = Math.round(page.height * headroom);
    const canvas = Object.assign(document.createElement('canvas'), { width: page.width, height: page.height + above, headroom: above / page.height });
    const c = canvas.getContext('2d');
    c.imageSmoothingEnabled = false;
    c.putImageData(page, 0, above);
    const frames = pose === 'walk' ? 4 : 1;
    for (let i = 0; i < frames; i++) {
      c.save();
      c.translate((i * page.width) / frames, above);
      wear(c, pose, look, page.width / frames, page.height, i);
      c.restore();
    }
    return canvas;
  }

  return {
    // pose: 'walk', or the direction somebody sits in: 0, 2 or 3.
    picture(g, pose) {
      const look = catalog.look(g);
      if (g.ball !== undefined) return art[`${g.who}_ball_${g.ball}`];
      if (!look) return art[`${g.who}_${pose === 'walk' ? pose : `sit_${pose}`}`];
      const now = performance.now();
      const id = `${g.who} ${g.name} ${look.cousin ? g.id : ''} ${pose}`;
      if (!made.has(id)) {
        for (const [old, { used }] of made) if (now - used > KEEP) made.delete(old);
        const image = make(String(pose), look);
        const fresh = { image };
        made.set(id, fresh);
        // A finished picture is drawn much faster than a canvas. Until it is ready the canvas will do.
        createImageBitmap(image).then((fast) => { fresh.image = Object.assign(fast, { headroom: image.headroom }); }, () => {});
      }
      const entry = made.get(id);
      entry.used = now;
      return entry.image;
    },
    get size() {
      return made.size;
    },
  };
}
