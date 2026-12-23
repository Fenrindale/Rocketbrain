'use strict';

const { fileKey } = require('./dependency-builds');

// What a check has read of the files of a project, for the next check: it asks the disk for the stat of every file and reads those that are other ones.

// The times of files go by the ticks of the clock: a file written in this very tick could be written once more without a trace.
const TICK_MS = 20;
const markOf = stat => stat ? [stat.dev, stat.ino, stat.size, stat.mtimeMs, stat.ctimeMs].join('|') : 'none';

/** Keeps a value for each file as long as the file has the same time, size and identity. */
function createKeptFiles() {
  const kept = new Map();
  return {
    /**
     * `stat`: of the file, or of all the files the value is made of, where a missing one has none. `asked`: the time right before the disk
     * was asked for it. Answers the kept value, and keep() for what is read now.
     */
    at(file, stat, asked) {
      const key = fileKey(file), stats = [stat].flat(), mark = stats.map(markOf).join(), before = kept.get(key);
      const isSettled = stats.every(one => !one || [one.mtimeMs, one.ctimeMs].every(time => Math.abs(asked - time) >= TICK_MS));
      return { value: before?.mark === mark ? before.value : undefined,
        keep(value) { if (isSettled) kept.set(key, { mark, value }); else kept.delete(key); return value; } };
    }
  };
}

module.exports = { createKeptFiles, markOf };
