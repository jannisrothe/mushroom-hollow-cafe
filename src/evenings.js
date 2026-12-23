// After closing a regular may stay for a talk. The words are in data/evenings.json.
import { learn } from './layout.js';

export const EVENINGS = 5;
const FROM = 2;
export const hearts = (state, who) => state.hearts[who] ?? 0;
export const past = (state, who) => state.evenings[who] ?? { done: 0, leans: [] };

// Who would like to stay tonight: { who, name, n, title }, or null. One evening a day.
export function nextEvening(catalog, state) {
  if (state.size < FROM || state.place !== 'hollow' || !state.closed || state.stayed === state.day) return null;
  const { stories, hearts: needed } = catalog.evenings;
  const ready = stories.filter(({ who }) => past(state, who).done < EVENINGS && hearts(state, who) >= needed[past(state, who).done]);
  const [first] = ready.toSorted((a, b) => past(state, a.who).done - past(state, b.who).done);
  if (!first) return null;
  const n = past(state, first.who).done + 1;
  return { who: first.who, name: catalog.guest(first.who).name, n, title: first.evenings[n - 1].title };
}

// Which of the two endings five evenings lead to. In a draw the last word counts.
export function endingOf(evening, leans) {
  const count = (end) => leans.filter((l) => l === end).length;
  const [best] = Object.keys(evening.endings).sort((a, b) => count(b) - count(a) || leans.lastIndexOf(b) - leans.lastIndexOf(a));
  return evening.endings[best];
}

// One evening, a beat at a time. A beat is { kind: 'line' | 'scene', text }, { kind: 'drink', mood }, { kind: 'ask', replies } or { kind: 'end' }.
// Nothing is kept until finish().
export function createEvening(catalog, state, who) {
  const { done, leans: before } = past(state, who);
  const evening = catalog.evenings.stories.find((s) => s.who === who).evenings[done];
  const leans = [...before];
  const left = [...evening.steps];
  let beat = null;
  let ending = null;
  const lines = (said) => [said].flat();

  function next() {
    if (!left.length && evening.endings && !ending) {
      ending = endingOf(evening, leans);
      left.push(...ending.steps);
    }
    const step = left.shift();
    if (step === undefined) beat = { kind: 'end' };
    else if (step.drink) beat = { kind: 'drink', mood: step.drink, step };
    else if (step.ask) beat = { kind: 'ask', replies: step.ask };
    else if (step.startsWith('(')) beat = { kind: 'scene', text: step.slice(1, -1) };
    else beat = { kind: 'line', text: step };
  }
  next();

  return {
    who,
    name: catalog.guest(who).name,
    n: done + 1,
    title: evening.title,
    gift: evening.gift,
    get beat() {
      return beat;
    },
    get ending() {
      return ending;
    },
    next,
    drinks: () => state.recipes.map(catalog.recipe).filter((r) => r.mood),
    // Returns whether it was what they needed.
    drink(id) {
      const fits = catalog.recipe(id).mood === beat.mood;
      left.unshift(...lines(fits ? beat.step.match : beat.step.other));
      next();
      return fits;
    },
    reply(i) {
      const [, answer, lean] = beat.replies[i];
      if (lean) leans.push(lean);
      left.unshift(...lines(answer));
      next();
    },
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
