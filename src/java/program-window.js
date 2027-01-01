'use strict';
const fs = require('node:fs');

// Whether a program of Windows opens windows and has no console: the header of its file says so. Such a program is started as it is. Started
// hidden, as those are that write to a console, it would open its first window hidden too.
const WINDOWED = 2, HEAD = 4096;
function isWindowed(file, { platform = process.platform } = {}) {
  if (platform !== 'win32' || !/\.exe$/iu.test(file)) return false;
  let handle;
  try {
    handle = fs.openSync(file, 'r');
    const read = (at, length) => { const bytes = Buffer.alloc(length); return fs.readSync(handle, bytes, 0, length, at) === length ? bytes : undefined; };
    const start = read(0, 64); if (start?.toString('latin1', 0, 2) !== 'MZ') return false;
    const at = start.readUInt32LE(60); if (at > HEAD) return false;
    const head = read(at, 94);
    return head?.toString('latin1', 0, 4) === 'PE\0\0' && head.readUInt16LE(92) === WINDOWED;
  } catch { return false; }
  finally { if (handle !== undefined) fs.closeSync(handle); }
}

module.exports = { isWindowed };
