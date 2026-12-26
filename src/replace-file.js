'use strict';

const { randomUUID } = require('node:crypto');
const fs = require('node:fs');

// Windows refuses to put a file in the place of another one for a moment while a virus scanner or another program has the old one open.
const BUSY = new Set(['EPERM', 'EACCES', 'EBUSY']), TRIES = 10, pause = attempt => attempt * 20;

/** Renames a file to a name that may be taken. before is asked again ahead of every further try and can refuse it. */
async function renameOver(from, to, { rename = fs.promises.rename, before } = {}) {
  for (let attempt = 1; ; attempt++) {
    try { return await rename(from, to); }
    catch (error) {
      if (attempt === TRIES || !BUSY.has(error?.code)) throw error;
      await new Promise(done => setTimeout(done, pause(attempt))); await before?.();
    }
  }
}

/** The same for code that cannot wait otherwise: at most a third of a second. */
function renameOverSync(from, to, rename = fs.renameSync) {
  for (let attempt = 1; ; attempt++) {
    try { return rename(from, to); }
    catch (error) {
      if (attempt === 6 || !BUSY.has(error?.code)) throw error;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, pause(attempt));
    }
  }
}

/** Puts a file in place in one step. */
async function replaceFile(file, content) {
  const part = `${file}.${randomUUID().slice(0, 8)}`;
  try { await fs.promises.writeFile(part, content); await renameOver(part, file); }
  // Also what a full disk cut off: each try would leave another part.
  catch (error) { await fs.promises.rm(part, { force: true }).catch(() => {}); throw error; }
}

module.exports = { renameOver, renameOverSync, replaceFile };
