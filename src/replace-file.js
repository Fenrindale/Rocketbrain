'use strict';

const { randomUUID } = require('node:crypto');
const fs = require('node:fs');

/** Puts a file in place in one step. Windows refuses that for a moment while another program, such as a virus scanner, has the old one open. */
async function replaceFile(file, content) {
  const part = `${file}.${randomUUID().slice(0, 8)}`;
  try {
    await fs.promises.writeFile(part, content);
    for (let attempt = 1; ; attempt++) {
      try { return await fs.promises.rename(part, file); }
      catch (error) {
        if (attempt === 10 || !['EPERM', 'EACCES', 'EBUSY'].includes(error.code)) throw error;
        await new Promise(done => setTimeout(done, attempt * 20));
      }
    }
  } catch (error) {
    // Also what a full disk cut off: each try would leave another part.
    await fs.promises.rm(part, { force: true }).catch(() => {}); throw error;
  }
}

module.exports = { replaceFile };
