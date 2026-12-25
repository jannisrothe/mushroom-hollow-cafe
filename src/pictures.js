// Which pictures the game needs, and loading them.
// Names follow one pattern: fern_0 (thing, direction), mouse_walk, mouse_sit_2, mouse_b_sit_2 (the second drawing of a kind), mouse_sit_2_mask, dish_mint_tea, floor_oak.

// Left is the right side mirrored. A table looks the same from behind.
export const pieceDirs = (item) => (item.turns ? item.table ? [0, 3] : [0, 2, 3] : [0]);

// Every picture of a helper.
const HELPER = ['walk_0', 'walk_2', 'walk_3', 'work_2', 'work_3'];

export function pictureNames(catalog, sprites) {
  const names = [...sprites.other];
  for (const item of catalog.items) {
    if (item.layer) names.push(...pieceDirs(item).map((dir) => `${item.id}_${dir}`));
    if (item.floor) names.push(`floor_${item.floor}`);
    if (item.wallpaper) names.push(`wall_${item.wallpaper}`);
  }
  for (const { thing } of catalog.quests.flatMap((q) => q.steps)) if (thing && !names.includes(thing)) names.push(thing);
  names.push(...catalog.favours.lost.things.map((t) => t.id));
  names.push(`floor_${catalog.start.floor}`, `wall_${catalog.start.wallpaper}`);
  for (const { hat } of catalog.items) if (hat) names.push(...[0, 2, 3].map((dir) => `hat_${hat}_${dir}`));
  for (const { id } of catalog.recipes) names.push(`dish_${id}`);
  for (const { id } of catalog.guests) names.push(`${id}_walk`, ...[0, 2, 3].map((dir) => `${id}_sit_${dir}`));
  for (const { id, others } of catalog.guests) if (others) for (const pose of ['walk', 'sit_0', 'sit_2', 'sit_3']) names.push(`${id}_${pose}_mask`, `${id}_b_${pose}`, `${id}_b_${pose}_mask`);
  names.push(...[0, 2, 3].flatMap((dir) => [`pip_walk_${dir}`, `courier_walk_${dir}`]), ...HELPER.map((pose) => `staff_${pose}`));
  return names;
}

// Of an unusual visitor. Only fetched when one of them is expected.
export const visitorPictures = ({ id, ball }) => [`${id}_walk`, ...[0, 2, 3].map((dir) => `${id}_sit_${dir}`), ...(ball ? [0, 1, 2].map((n) => `${id}_ball_${n}`) : [])];

export const pictureUrl = (name) => `assets/pixel/${name}.webp`;

// Ingredients come in crates, or as they are.
const CRATES = ['acorns', 'leaves', 'bread', 'flour', 'fruit', 'pumpkins', 'dandelions'];
export const stockUrl = (id) => pictureUrl(CRATES.includes(id) ? `crate_${id}` : id);

export async function loadPictures(names) {
  const load = (name) => new Promise((done, fail) => {
    const image = new Image();
    image.onload = () => done([name, image]);
    image.onerror = () => fail(new Error(name));
    image.src = pictureUrl(name);
  });
  return Object.fromEntries(await Promise.all(names.map(load)));
}

// Pip in another outfit: the green apron in a new colour, and a hat on every step of the walk.
// Where the hat sits, as parts of one frame: middle, lower edge, width.
// Room above the head for tall hats, as part of the height.
const HEADROOM = 0.2;
const HATS = { 0: [0.5, 0.2, 0.62], 2: [0.5, 0.2, 0.62], 3: [0.62, 0.2, 0.6] };
export function dressPip(catalog, art, id) {
  const { cloth, hat } = id ? catalog.item(id) : {};
  const colour = cloth && [1, 3, 5].map((i) => parseInt(cloth.slice(i, i + 2), 16));
  return Object.fromEntries([0, 2, 3].map((dir) => {
    const image = art[`pip_walk_${dir}`];
    const above = Math.round(image.height * HEADROOM);
    const canvas = Object.assign(document.createElement('canvas'), { width: image.width, height: image.height + above, headroom: HEADROOM });
    const c = canvas.getContext('2d');
    c.imageSmoothingEnabled = false;
    c.drawImage(image, 0, above);
    if (colour) {
      const page = c.getImageData(0, 0, canvas.width, canvas.height);
      const { data } = page;
      for (let i = 0; i < data.length; i += 4) {
        const [r, g, b] = [data[i], data[i + 1], data[i + 2]];
        // Only the olive cloth: quills are redder, fur is lighter.
        if (data[i + 3] && g > r * 0.78 && g > b * 1.35 && r < 185) for (let k = 0; k < 3; k++) data[i + k] = Math.min(255, (colour[k] * g) / 118);
      }
      c.putImageData(page, 0, 0);
    }
    if (hat) {
      const picture = art[`hat_${hat}_${dir}`];
      const w = image.width / 4;
      const [x, y, wide] = HATS[dir];
      const high = (wide * w * picture.height) / picture.width;
      for (let i = 0; i < 4; i++) c.drawImage(picture, (i + x - wide / 2) * w, above + y * image.height - high, wide * w, high);
    }
    return [`pip_walk_${dir}`, canvas];
  }));
}

// A helper from the front, for a list. Nothing of it is kept.
export function helperFace(catalog, art, who, uniform) {
  const mine = Object.create(art);
  dressHelper(catalog, mine, who, uniform, ['walk_0']);
  return mine[`${who}_walk_0`];
}

// One set of helper pictures, coloured for each of them when they are first seen: the blue scarf and the brown spines.
// uniform: the outfit everybody in the team wears, null for their own cream apron and cap.
export const GREEN = 'green_apron';
const OLIVE = '#7a6c22';
// Where a hat sits on a helper: the middle, how far below the quills its edge is, and the width. Bent over a station the head is further forward.
const ON_HELPER = { 0: [0.5, 0.15, 0.6], 2: [0.5, 0.17, 0.6], 3: [0.58, 0.16, 0.58] };
// Their own little cap.
const CAP = { hat: 'mushroom', edge: 0.05, wide: 0.32 };
const BENT = { work_3: { 2: 0.1 } };
const rgb = (colour) => [1, 3, 5].map((i) => parseInt(colour.slice(i, i + 2), 16));
export function dressHelper(catalog, art, who, uniform = null, poses = HELPER) {
  if (art[`${who}_walk_0`]?.uniform !== uniform) {
    const { id, scarf, spines } = catalog.helper(who);
    const cloth = rgb(scarf);
    const { hat, cloth: dyed = OLIVE } = uniform === null ? CAP : uniform === GREEN ? {} : catalog.item(uniform);
    const apron = uniform && rgb(dyed);
    for (const pose of poses) {
      const image = art[`staff_${pose}`];
      const headroom = hat ? HEADROOM : 0;
      const above = Math.round(image.height * headroom);
      const canvas = Object.assign(document.createElement('canvas'), { width: image.width, height: image.height + above, headroom, uniform });
      const c = canvas.getContext('2d');
      c.imageSmoothingEnabled = false;
      c.drawImage(image, 0, above);
      const page = c.getImageData(0, 0, canvas.width, canvas.height);
      const { data } = page;
      for (let i = 0; i < data.length; i += 4) {
        const [r, g, b] = [data[i], data[i + 1], data[i + 2]];
        // Cream cloth is paler than fur, and the eyes are further up.
        const pale = apron && i > data.length * 0.5 && r > 165 && g > r * 0.8 && b > r * 0.62;
        if (pale) for (let k = 0; k < 3; k++) data[i + k] = Math.min(255, (apron[k] * g) / 205);
        else if (b > r + 25 && b > g + 15) for (let k = 0; k < 3; k++) data[i + k] = Math.min(255, (cloth[k] * b) / 215);
        else if (r > 60 && r < 178 && r > g * 1.35 && g > b) for (let k = 0; k < 3; k++) data[i + k] = Math.min(255, data[i + k] * spines[k]);
      }
      c.putImageData(page, 0, 0);
      if (hat) {
        const dir = pose.at(-1);
        const picture = art[`hat_${hat}_${dir}`];
        const w = image.width / 4;
        const [x, edge, wide] = uniform === null ? [ON_HELPER[dir][0], CAP.edge, CAP.wide] : ON_HELPER[dir];
        const high = (wide * w * picture.height) / picture.width;
        for (let i = 0; i < 4; i++) {
          // The first row with quills in this frame.
          let top = 0;
          while (top < canvas.height && !data[(top * canvas.width + Math.round((i + x) * w)) * 4 + 3]) top++;
          c.drawImage(picture, (i + x + (BENT[pose]?.[i] ?? 0) - wide / 2) * w, top + edge * image.height - high, wide * w, high);
        }
      }
      art[`${id}_${pose}`] = canvas;
    }
  }
}
