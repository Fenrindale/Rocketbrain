'use strict';

const { isDeepStrictEqual } = require('node:util');

/** The key of work that no data source may be busy for. */
const everySource = Symbol('every data source');

/**
 * Lets the work of one data source wait for that source only. `run(key, work)` starts when all that was asked for the same key before it
 * is over, however it ended. An array of keys stands for several sources at once, `everySource` for all of them. Work never asks for its
 * own key again and waits for the answer: that would wait for itself. `isFree(key)`: nothing of that key is asked for or under way.
 */
function createSourceQueue() {
  const asked = new Set(); // In the order of asking.
  const keysOf = key => key === everySource ? null : new Set([key].flat());
  const meeting = keys => [...asked].filter(other => !keys || !other.keys || [...keys].some(id => other.keys.has(id)));
  return { isFree: key => !meeting(keysOf(key)).length, run(key, work) {
    const keys = keysOf(key), before = meeting(keys).map(other => other.over), entry = { keys };
    asked.add(entry);
    const result = Promise.all(before).then(work), leave = () => { asked.delete(entry); };
    entry.over = result.then(leave, leave);
    return result;
  } };
}

/**
 * Two actions that need the same connection share one attempt: `start()` is not called again while what it was called for with the same
 * request is unfinished. `pending` is a Map with the latest request of each `name`.
 */
function sharedAttempt(pending, name, request, start) {
  const known = pending.get(name);
  if (known && isDeepStrictEqual(known.request, request)) return known.result;
  const attempt = { request, result: start() }, over = () => { if (pending.get(name) === attempt) pending.delete(name); };
  pending.set(name, attempt);
  attempt.result.then(over, over);
  return attempt.result;
}

module.exports = { createSourceQueue, everySource, sharedAttempt };
