// Which pictures the game needs, and loading them.
// Names follow one pattern: fern_0 (thing, direction), mouse_walk, mouse_sit_2, mouse_b_sit_2 (the second drawing of a kind), mouse_sit_2_mask, dish_mint_tea, floor_oak.

// Left is the right side mirrored. A table looks the same from behind.
export const pieceDirs = (item) => (item.turns ? item.table ? [0, 3] : [0, 2, 3] : [0]);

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
  names.push(...[0, 2, 3].flatMap((dir) => [`pip_walk_${dir}`, `staff_walk_${dir}`, `courier_walk_${dir}`]), 'staff_work_2', 'staff_work_3');
  return names;
}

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

// One set of helper pictures, coloured for each of them when they are first seen: the blue scarf and the brown spines.
export function dressHelper(catalog, art, who) {
  if (!art[`${who}_walk_0`]) {
    const { id, scarf, spines } = catalog.helper(who);
    const cloth = [1, 3, 5].map((i) => parseInt(scarf.slice(i, i + 2), 16));
    for (const pose of ['walk_0', 'walk_2', 'walk_3', 'work_2', 'work_3']) {
      const image = art[`staff_${pose}`];
      const canvas = Object.assign(document.createElement('canvas'), { width: image.width, height: image.height });
      const c = canvas.getContext('2d');
      c.drawImage(image, 0, 0);
      const page = c.getImageData(0, 0, canvas.width, canvas.height);
      const { data } = page;
      for (let i = 0; i < data.length; i += 4) {
        const [r, g, b] = [data[i], data[i + 1], data[i + 2]];
        if (b > r + 25 && b > g + 15) for (let k = 0; k < 3; k++) data[i + k] = Math.min(255, (cloth[k] * b) / 215);
        else if (r > 60 && r < 178 && r > g * 1.35 && g > b) for (let k = 0; k < 3; k++) data[i + k] = Math.min(255, data[i + k] * spines[k]);
      }
      c.putImageData(page, 0, 0);
      art[`${id}_${pose}`] = canvas;
    }
  }
}
