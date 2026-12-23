// Making one order by hand, or up to four of the same station together: grind, pour, finish for drinks; slice, spread or bake, finish for food. Rules only, drawn by bench.js.
const TURN = Math.PI * 2;
const TAPS = 3;
export const GOOD = [0.68, 0.84];
export const MARK = [0.4, 0.6];
export const BREAD = [6, 5];
export const HEAT = [0.5, 0.8];
const SLIDE = 0.35;
const COVERED = 0.8 * BREAD[0] * BREAD[1];
// Turns of the handle for every further cup.
const MORE = 0.5;
const STEPS = ['grind', 'pour', 'slice', 'spread', 'bake', 'finish'];
const within = (value, [low, high]) => value >= low && value <= high;

export function createMaking(recipes, upgrades) {
  const steps = STEPS.filter((s) => recipes.some((r) => r.actions.includes(s)));
  const turns = TURN * ((upgrades.includes('better_grinder') ? 2 : 3) + MORE * (recipes.length - 1));
  const speed = upgrades.includes('bigger_kettle') ? 0.4 : 0.3;
  let step = 0;
  let angle = 0;
  let turned = 0;
  const fills = recipes.map(() => 0);
  let cup = 0;
  let pouring = false;
  let taps = 0;
  const turn = (radians) => {
    angle += radians;
    turned = Math.min(turns, turned + Math.abs(radians));
  };
  let slid = 0;
  let cut = false;
  const covered = recipes.map(() => new Set());
  const kinds = (part) => new Set(recipes.map((r) => r[part]).filter(Boolean));
  const title = (verb, part) => `${verb}_${kinds(part).size > 1 ? 'many' : [...kinds(part)][0]}`;
  const spreadOver = () => covered.reduce((sum, c) => sum + Math.min(COVERED, c.size), 0) / COVERED / covered.length;
  let fire = 0.4;
  let baked = 0;
  let steady = 0;
  let baking = 0;
  const knife = () => (slid % 2 < 1 ? slid % 2 : 2 - (slid % 2));
  const action = () => steps[step] ?? null;
  const ready = () => ({ grind: turned >= turns, pour: fills.every((f) => f > 0.3) && !pouring, slice: cut, spread: covered.every((c) => c.size >= COVERED), bake: baked >= 1, finish: taps >= TAPS })[action()] ?? false;

  return {
    recipes,
    get action() { return action(); },
    get ready() { return ready(); },
    get done() { return step >= steps.length; },
    get angle() { return angle; },
    get fills() { return fills; },
    // The cup that is being filled.
    get cup() { return cup; },
    get pouring() { return pouring; },
    get taps() { return taps; },
    get progress() { return { grind: turned / turns, pour: fills.reduce((sum, f) => sum + f, 0) / fills.length, slice: Number(cut), spread: spreadOver(), bake: Math.min(1, baked), finish: taps / TAPS }[action()] ?? 1; },
    // From 0 to 1 along the loaf.
    get knife() { return knife(); },
    get cut() { return cut; },
    // For every slice the parts that are covered, counted row by row.
    get covered() { return covered; },
    get fire() { return fire; },
    get qualities() { return fills.map((fill) => ({ slice: within(knife(), MARK), bake: steady > baking * 0.6 }[steps[0]] ?? within(fill, GOOD) ? 'good' : 'fine')); },
    get title() { return { finish: title('finish', 'topping'), spread: title('spread', 'spread') }[action()] ?? action(); },
    get button() { return step === steps.length - 1 ? 'btn_done' : { grind: 'btn_grind', pour: 'btn_poured' }[action()] ?? 'btn_next'; },
    turn(radians) {
      if (action() === 'grind') turn(radians);
    },
    // Pouring again after the green line fills the next cup.
    pour(on) {
      if (on && !pouring && fills[cup] >= GOOD[0] && cup < fills.length - 1) cup++;
      pouring = on && action() === 'pour';
    },
    tick(seconds) {
      if (action() === 'grind' && upgrades.includes('self_grinder') && turned < turns) turn(TURN * seconds);
      if (action() === 'bake' && baked < 1) {
        const warm = within(fire, HEAT);
        baked += (warm ? 0.2 : 0.07) * seconds;
        baking += seconds;
        if (warm) steady += seconds;
        fire = Math.max(0, fire - 0.2 * seconds);
      }
      if (action() === 'slice' && !cut) slid += SLIDE * seconds;
      if (pouring) fills[cup] = Math.min(1, fills[cup] + speed * seconds);
    },
    // One push of the bellows.
    fan() {
      if (action() === 'bake') fire = Math.min(1, fire + 0.15);
    },
    slice() {
      if (action() === 'slice') cut = true;
    },
    // Covers a slice around a spot (0 to 1 both ways), or without one the next few bare parts.
    spread(slice, u, v) {
      if (action() !== 'spread') return;
      const [w, h] = BREAD;
      const parts = Array.from({ length: w * h }, (_, i) => i);
      const spread = covered[slice ?? Math.max(0, covered.findIndex((c) => c.size < COVERED))];
      const near = (i) => Math.hypot(((i % w) + 0.5) / w - u, (Math.floor(i / w) + 0.5) / h - v) < 0.18;
      for (const i of u === undefined ? parts.filter((p) => !spread.has(p)).slice(0, 3) : parts.filter(near)) spread.add(i);
    },
    finish() {
      if (action() === 'finish') taps = Math.min(TAPS, taps + 1);
    },
    next() {
      if (ready()) step++;
    },
  };
}
