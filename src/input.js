// Turns pointer and keyboard events into taps, drags and held keys.
const SLOP = 7;
// A finger that rests this long means the same as a right-click.
const HOLD = 500;
// How far the wheel turns for one step of zooming.
const TURN = 80;
const DIRECTIONS = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0], KeyW: [0, -1], KeyS: [0, 1], KeyA: [-1, 0], KeyD: [1, 0] };

export function bindInput(canvas, { tap, menu, dragStart, drag, drop, key, zoom, free, hover }) {
  const held = new Set();
  let down = null;
  let resting = null;
  // menu says whether there was something to open. Otherwise the tap or drag goes on.
  const ask = (x, y) => {
    if (menu(x, y)) down = null;
  };
  canvas.addEventListener('pointerdown', (e) => {
    if (down || e.button > 0) return;
    canvas.focus({ preventScroll: true });
    canvas.setPointerCapture(e.pointerId);
    down = { id: e.pointerId, x: e.clientX, y: e.clientY, lastX: e.clientX, lastY: e.clientY, moved: false };
    clearTimeout(resting);
    if (e.pointerType === 'touch') resting = setTimeout(() => down && !down.moved && ask(down.x, down.y), HOLD);
  });
  canvas.addEventListener('pointermove', (e) => {
    // Only a mouse can be over something without touching it.
    if (e.pointerType === 'mouse') hover([e.clientX, e.clientY]);
    if (e.pointerId !== down?.id) return;
    if (!down.moved) {
      if (Math.hypot(e.clientX - down.x, e.clientY - down.y) < SLOP) return;
      down.moved = true;
      dragStart(down.x, down.y);
    }
    drag(e.clientX, e.clientY, e.clientX - down.lastX, e.clientY - down.lastY);
    down.lastX = e.clientX;
    down.lastY = e.clientY;
  });
  const end = (e, cancelled) => {
    if (e.pointerId !== down?.id) return;
    clearTimeout(resting);
    const { moved } = down;
    down = null;
    if (moved) drop(e.clientX, e.clientY, cancelled);
    else if (!cancelled) tap(e.clientX, e.clientY);
  };
  canvas.addEventListener('pointerup', (e) => end(e, false));
  canvas.addEventListener('pointercancel', (e) => end(e, true));

  canvas.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    // Some phones send this for a long touch too, which is counted above.
    if (e.pointerType !== 'touch') ask(e.clientX, e.clientY);
  });
  canvas.addEventListener('pointerleave', () => hover(null));
  let rolled = 0;
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    if (!free()) return;
    // Some mice count in lines. Two fingers pinching on a trackpad arrive as a tiny turn with ctrl.
    rolled += e.deltaY * (e.deltaMode ? 30 : e.ctrlKey ? 8 : 1);
    if (Math.abs(rolled) < TURN) return;
    zoom(rolled < 0 ? 1 : -1, [e.clientX, e.clientY]);
    rolled = 0;
  }, { passive: false });

  addEventListener('keydown', (e) => {
    if (!free() || e.ctrlKey || e.metaKey || e.altKey || e.target.closest?.('input, textarea')) return;
    if (e.key === '+' || e.key === '=' || e.key === '-') {
      zoom(e.key === '-' ? -1 : 1);
      return;
    }
    const onButton = e.target.closest?.('button, a');
    if (DIRECTIONS[e.code]) {
      e.preventDefault();
      held.add(e.code);
      key('move', DIRECTIONS[e.code]);
    } else if (!onButton && (e.code === 'Enter' || e.code === 'Space')) {
      e.preventDefault();
      if (!e.repeat) key('use');
    } else if (!e.repeat) key(e.code);
  });
  addEventListener('keyup', (e) => held.delete(e.code));
  addEventListener('blur', () => held.clear());

  return {
    // The direction the held keys add up to, or null.
    direction() {
      if (!free()) held.clear();
      const [x, y] = [...held].reduce((sum, code) => [sum[0] + DIRECTIONS[code][0], sum[1] + DIRECTIONS[code][1]], [0, 0]);
      return x || y ? [x, y] : null;
    },
  };
}
