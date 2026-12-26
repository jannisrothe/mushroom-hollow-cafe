// After closing a regular may stay for a talk. The words are in data/evenings.json.
import { learn } from './layout.js';
import { createBeats } from './talk.js';

export const EVENINGS = 5;
const FROM = 2;
export const hearts = (state, who) => state.hearts[who] ?? 0;
export const past = (state, who) => state.evenings[who] ?? { done: 0, leans: [] };

// After the story there are talks that come round again and again.
function eveningOf(catalog, who, done) {
  const later = catalog.evenings.later[who];
  return done < EVENINGS ? catalog.evenings.stories.find((s) => s.who === who).evenings[done] : later[(done - EVENINGS) % later.length];
}

// Who would like to stay tonight: { who, name, n, title }, or null. One evening a day.
export function nextEvening(catalog, state) {
  if (state.size < FROM || !state.closed || state.stayed === state.day) return null;
  const { stories, hearts: needed } = catalog.evenings;
  const least = (list) => list.toSorted((a, b) => past(state, a.who).done - past(state, b.who).done)[0];
  // Whoever's story is over still likes to stay, every other day.
  const first = least(stories.filter(({ who }) => past(state, who).done < EVENINGS && hearts(state, who) >= needed[past(state, who).done]))
    ?? (state.day % 2 ? undefined : least(stories.filter(({ who }) => past(state, who).done >= EVENINGS)));
  if (!first) return null;
  const n = past(state, first.who).done + 1;
  return { who: first.who, name: catalog.guest(first.who).name, n, title: eveningOf(catalog, first.who, n - 1).title };
}

// Which of the two endings five evenings lead to. In a draw the last word counts.
export function endingOf(evening, leans) {
  const count = (end) => leans.filter((l) => l === end).length;
  const [best] = Object.keys(evening.endings).sort((a, b) => count(b) - count(a) || leans.lastIndexOf(b) - leans.lastIndexOf(a));
  return evening.endings[best];
}

// One evening, a beat at a time, see talk.js.
// Nothing is kept until finish().
export function createEvening(catalog, state, who) {
  const { done, leans: before } = past(state, who);
  const evening = eveningOf(catalog, who, done);
  const leans = [...before];
  const talk = createBeats(evening.steps, leans);
  let ending = null;

  // How it ends is clear once everything else is said.
  function next() {
    talk.next();
    if (talk.beat.kind !== 'end' || !evening.endings || ending) return;
    ending = endingOf(evening, leans);
    talk.say(ending.steps);
  }

  return {
    who,
    name: catalog.guest(who).name,
    n: done + 1,
    title: evening.title,
    gift: evening.gift,
    get beat() {
      return talk.beat;
    },
    get ending() {
      return ending;
    },
    next,
    drinks: () => state.recipes.map(catalog.recipe).filter((r) => r.mood),
    // Returns whether it was what they needed.
    drink(id) {
      const { mood, step } = talk.beat;
      const fits = catalog.recipe(id).mood === mood;
      talk.say(fits ? step.match : step.other);
      return fits;
    },
    reply: talk.reply,
    finish() {
      state.evenings[who] = { done: done + 1, leans };
      state.stayed = state.day;
      const { stock, n, item } = evening.gift;
      if (stock) state.stock[stock] += n;
      else if (!catalog.item(item).recipe) state.storeroom[item] = (state.storeroom[item] ?? 0) + 1;
      else if (!state.recipes.includes(item)) learn(catalog, state, item);
    },
  };
}
