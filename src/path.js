// The shortest walk between two cells, in eight directions, without cutting corners.
// moved: cells that could be cleared if need be. Each counts as a long way round.
import { inside, key } from './grid.js';

const MOVES = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];

const WAYS = MOVES.map(([dx, dy]) => [dx, dy, Math.hypot(dx, dy)]);

const TOLL = 40;

export function findPath(room, filled, from, to, moved = null) {
  // The house can begin left of 0 and above it.
  const { left, top } = room;
  const w = room.w - left;
  const d = room.d - top;
  const at = (x, y) => (y - top) * w + x - left;
  const row = (i) => Math.floor(i / w) + top;
  const column = (i) => (i % w) + left;
  const open = (x, y) => inside(room, x, y) && !filled.has(key(x, y));
  if (!inside(room, ...from) || !inside(room, ...to)) return [];
  const cost = new Float64Array(w * d).fill(Infinity);
  const came = new Int32Array(w * d).fill(-1);
  // The way there with nothing in between, straight and diagonal.
  const guess = (i) => {
    const [x, y] = [Math.abs(to[0] - column(i)), Math.abs(to[1] - row(i))];
    return Math.max(x, y) + (Math.SQRT2 - 1) * Math.min(x, y);
  };
  const [first, goal] = [at(...from), at(...to)];
  cost[first] = 0;
  // A heap of [total, cell], the shortest first.
  const waiting = [];
  const push = (entry) => {
    let i = waiting.push(entry) - 1;
    while (i && waiting[(i - 1) >> 1][0] > entry[0]) {
      waiting[i] = waiting[(i - 1) >> 1];
      i = (i - 1) >> 1;
    }
    waiting[i] = entry;
  };
  const pop = () => {
    const [top] = waiting;
    const last = waiting.pop();
    if (!waiting.length) return top;
    let i = 0;
    for (let next = 1; next < waiting.length; next = 2 * i + 1) {
      if (next + 1 < waiting.length && waiting[next + 1][0] < waiting[next][0]) next += 1;
      if (waiting[next][0] >= last[0]) break;
      waiting[i] = waiting[next];
      i = next;
    }
    waiting[i] = last;
    return top;
  };
  push([guess(first), first]);
  while (waiting.length) {
    const [total, here] = pop();
    if (here === goal) break;
    // Found a shorter way here since.
    if (total > cost[here] + guess(here) + 1e-9) continue;
    const x = column(here);
    const y = row(here);
    for (const [dx, dy, length] of WAYS) {
      if (!open(x + dx, y + dy) || (dx && dy && (!open(x + dx, y) || !open(x, y + dy)))) continue;
      const next = at(x + dx, y + dy);
      const toll = moved ? [[x + dx, y + dy], [x + dx, y], [x, y + dy]].filter((cell) => moved.has(key(...cell))).length * TOLL : 0;
      if (cost[here] + length + toll >= cost[next] - 1e-9) continue;
      cost[next] = cost[here] + length + toll;
      came[next] = here;
      push([cost[next] + guess(next), next]);
    }
  }
  const path = [];
  for (let i = goal; came[i] >= 0; i = came[i]) path.unshift([column(i), row(i)]);
  return path;
}

export function nearestFree(room, filled, [x, y]) {
  let best = null;
  let distance = Infinity;
  // Close by first. The whole house only when there is nothing.
  for (const far of [1, 6, Infinity]) {
    for (let cy = Math.max(room.top, Math.ceil(y - far)); cy < room.d && cy <= y + far; cy++) {
      for (let cx = Math.max(room.left, Math.ceil(x - far)); cx < room.w && cx <= x + far; cx++) {
        const d = Math.hypot(cx - x, cy - y);
        if (d < distance && inside(room, cx, cy) && !filled.has(key(cx, cy))) [best, distance] = [[cx, cy], d];
      }
    }
    if (distance <= far) break;
  }
  return best;
}
