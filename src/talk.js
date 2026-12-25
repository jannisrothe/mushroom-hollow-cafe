// A talk, a beat at a time. A beat is { kind: 'line' | 'scene', text }, { kind: 'ask', replies }, { kind: 'drink', mood, step } or { kind: 'end' }.
// leans: what the answers that count lean to, added to as they are given.
export function createBeats(steps, leans = []) {
  const left = [...steps];
  let beat = null;

  function next() {
    const step = left.shift();
    if (step === undefined) beat = { kind: 'end' };
    else if (step.drink) beat = { kind: 'drink', mood: step.drink, step };
    else if (step.ask) beat = { kind: 'ask', replies: step.ask };
    else if (/^\(.*[^)]$/.test(step)) {
      // Done first, then said.
      const end = step.indexOf(')');
      say([step.slice(0, end + 1), step.slice(end + 1).trim()]);
    } else if (step.startsWith('(')) beat = { kind: 'scene', text: step.slice(1, -1) };
    else beat = { kind: 'line', text: step };
  }
  // What comes right now, before the rest.
  function say(lines) {
    left.unshift(...[lines].flat());
    next();
  }
  next();

  return {
    get beat() {
      return beat;
    },
    // Whether nothing comes after this one.
    get last() {
      return !left.length && ['line', 'scene'].includes(beat.kind);
    },
    next,
    say,
    reply(i) {
      const [, answer, lean] = beat.replies[i];
      if (lean) leans.push(lean);
      say(answer);
    },
  };
}
