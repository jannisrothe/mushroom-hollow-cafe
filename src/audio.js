// Music and sound effects. Every failure ends in silence, never in a broken game.
const FILES = {
  music: 'cafe_day_bgm',
  tap: 'sfx_ui_tap',
  ingredient: 'sfx_ingredient_add',
  arrive: 'sfx_customer_arrive',
  serve: 'sfx_order_serve',
  clear: 'sfx_tray_clear',
  end: 'sfx_shift_complete',
};
// The same net loudness as the Godot version.
const LEVELS = { music: 0.75, tap: 0.63, effect: 0.79 };
const PAUSED_MUSIC = LEVELS.music * 0.45;

const createBrowserContext = () => new (window.AudioContext ?? window.webkitAudioContext)();

async function fetchBytes(path) {
  const response = await fetch(path);
  if (!response.ok) throw new Error(`${path}: ${response.status}`);
  return response.arrayBuffer();
}

export function createAudio({ createContext = createBrowserContext, fetchFile = fetchBytes } = {}) {
  const buffers = {};
  let context = null;
  let master = null;
  let musicGain = null;
  let music = null;
  let slow = 1;
  let loading = null;
  let muted = false;
  let paused = false;

  async function load(cue) {
    for (const extension of ['ogg', 'm4a']) {
      try {
        buffers[cue] = await context.decodeAudioData(await fetchFile(`assets/audio/${FILES[cue]}.${extension}`));
        return;
      } catch {
        // Older Safari can't decode ogg, so try the next format.
      }
    }
  }

  function gain(value, output) {
    const node = context.createGain();
    node.gain.value = value;
    node.connect(output);
    return node;
  }

  function start(cue, output, { rate = 1, loop = false } = {}) {
    if (!buffers[cue]) return null;
    const source = context.createBufferSource();
    source.buffer = buffers[cue];
    source.playbackRate.value = rate;
    source.loop = loop;
    source.connect(output);
    source.start();
    return source;
  }

  async function open() {
    context = createContext();
    master = gain(muted ? 0 : 1, context.destination);
    musicGain = gain(paused ? PAUSED_MUSIC : LEVELS.music, master);
    await Promise.all([context.resume(), ...Object.keys(FILES).map(load)]);
    music = start('music', musicGain, { loop: true, rate: slow });
  }

  return {
    get muted() {
      return muted;
    },
    // Browsers only allow sound after a tap, so call this from every tap.
    unlock() {
      loading ??= open().catch(() => {});
      if (context?.state !== 'running') context?.resume().catch(() => {});
      return loading;
    },
    play(cue, rate = 1) {
      if (master) start(cue, gain(cue === 'tap' ? LEVELS.tap : LEVELS.effect, master), { rate });
    },
    setMuted(value) {
      muted = value;
      if (master) master.gain.value = muted ? 0 : 1;
    },
    setPaused(value) {
      paused = value;
      if (musicGain) musicGain.gain.value = paused ? PAUSED_MUSIC : LEVELS.music;
    },
    // The same tune, slower and softer, for the evenings.
    setEvening(on) {
      slow = on ? 0.84 : 1;
      if (music) music.playbackRate.value = slow;
      this.setPaused(on);
    },
    setHidden(hidden) {
      (hidden ? context?.suspend() : context?.resume())?.catch(() => {});
    },
  };
}
