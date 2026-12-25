'use strict';

const { placeOf } = require('./report');

// Edits that keep words apart. In SQL much may stand side by side without a blank, as coalesce(a,0)as b does, and what takes the place of a part must not run into its neighbours.

const PART = /[\p{L}\p{M}\p{N}_$#@"'`]/u, SIGN = /[-+*/<>=~!@#%^&|?:]/u;
/** Whether two signs side by side would be read as one word, one text, one operator or a comment. */
const runInto = (before, after) => before !== undefined && after !== undefined && (PART.test(before) && PART.test(after) || SIGN.test(before) && SIGN.test(after));

/** The edits of a fix, with a blank where the text would run together. */
function apart(text, edits) {
  const sorted = [...edits].sort((a, b) => a[0] - b[0] || a[1] - b[1]); let end = -1, last;
  return sorted.map(([from, to, words], at) => {
    const before = from === end ? last : text[from - 1], after = sorted[at + 1]?.[0] === to ? undefined : text[to]; let made = words && runInto(before, words[0]) ? ` ${words}` : words;
    if (runInto(made ? made.at(-1) : before, after)) made += ' '; end = to; last = made ? made.at(-1) : before; return [from, to, made];
  });
}
const known = new WeakMap();
/** The bodies of routines that stand between single quotes. For the original these are texts and nothing more; between $$ they are SQL. */
function quotedBodies(model) { let found = known.get(model); if (!found) known.set(model, found = model.all('block').map(({ token }) => token).filter(token => token?.quote === "'")); return found; }
/** An inspection as this part gives it away: its fixes keep words apart, and it says nothing in a body between single quotes. */
const finished = inspection => ({ ...inspection, check(context) {
  const { model, report, text } = context, bodies = quotedBodies(model);
  return inspection.check({ ...context, report(place, message, { fixes, ...more } = {}) { const [start] = placeOf(place); if (!bodies.some(body => body.start <= start && start < body.end)) report(place, message, { ...more, fixes: fixes?.map(fix => fix?.edits ? { ...fix, edits: apart(text, fix.edits) } : fix) }); } });
} });

module.exports = { apart, finished };
