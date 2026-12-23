// Old Moss's helper notes, the notice board and "What now?".
import { el } from './dom.js';
import { advance, alerts, step } from './notes.js';

const $ = (s) => document.querySelector(s);

export function createGuide(catalog, state, art, { audio, act, changed }) {
  let shown = '';
  let note = '';
  let key = null;
  let known = new Set();
  let point = null;
  let list = [];
  const face = $('#note canvas').getContext('2d');
  face.imageSmoothingEnabled = false;
  const moss = art.moss_sit_0;
  face.drawImage(moss, 0, 0, moss.width, moss.width * 0.8, 4, 8, 88, 88 * 0.8);

  $('#note button').onclick = () => {
    state.hushed.push(key);
    audio.play('tap');
    changed();
    guide.update(false);
    $('#room').focus({ preventScroll: true });
  };

  const guide = {
    get point() {
      return point;
    },
    get low() {
      return list.some((a) => a.panel === 'pantry');
    },
    update(quiet) {
      advance(catalog, state);
      const now = step(catalog, state);
      point = now?.point ?? null;
      key = now?.key;
      const words = quiet || !now ? '' : now.text;
      if (words !== note) {
        note = words;
        $('#note').hidden = !words;
        if (words) $('#note p').textContent = words;
      }
      for (const id of ['shop', 'decorate', 'manage']) $(`#${id}`).classList.toggle('point', !quiet && point?.button === id);

      list = alerts(catalog, state);
      const html = JSON.stringify(list);
      if (html === shown) return;
      shown = html;
      $('#board').replaceChildren(...list.map((a) => el('li', {}, el('button', { textContent: a.text, className: a.key === 'gone' || a.key === 'no_seat' ? 'urgent' : '', onclick: () => act(a.panel, a.tab) }))));
      const keys = new Set(list.map((a) => a.key));
      if (keys.has('gone') && !known.has('gone')) audio.play('clear', 0.7);
      known = keys;
    },
  };
  return guide;
}
