'use strict';

const fs = require('node:fs');
const path = require('node:path');

// Only emit bounded navigation phases. Java output can also contain project
// paths, server URLs, or diagnostic text that must stay out of test results.
const phaseLine = /\bdefinition ([a-z-]+);(?: reason ([a-z-]+);)? count (\d+); engine ([a-z-]+); mode ([a-z-]+)\s*$/;

function collectDefinitionPhases(logRoot) {
  const result = { logFiles: 0, events: [] };
  if (!fs.existsSync(logRoot)) return result;
  const pending = [{ folder: logRoot, depth: 0 }];
  while (pending.length) {
    const { folder, depth } = pending.pop();
    for (const entry of fs.readdirSync(folder, { withFileTypes: true })) {
      const full = path.join(folder, entry.name);
      if (entry.isDirectory() && depth < 6) pending.push({ folder: full, depth: depth + 1 });
      else if (entry.isFile() && entry.name === 'Rocketbrain Java.log') {
        result.logFiles++;
        for (const line of fs.readFileSync(full, 'utf8').split(/\r?\n/)) {
          const match = phaseLine.exec(line);
          if (match && result.events.length < 100) {
            result.events.push({ phase: match[1], ...(match[2] && { reason: match[2] }),
              count: Number(match[3]), engine: match[4], mode: match[5] });
          }
        }
      }
    }
  }
  return result;
}

module.exports = { collectDefinitionPhases };
