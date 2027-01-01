'use strict';

// Automatically resolve conflicts in import statements (Settings > Tools > Diff & Merge): a conflict whose three texts are nothing but
// imports takes what each side added and loses what each side took away. docs/desktop-05890-merge-window.md

const { linesOf } = require('./merge3');

const JAVA = /^import\s+(static\s+)?([\w.$]+(?:\.\*)?)\s*;?$/, KOTLIN = /^import\s+()([\w.`]+(?:\.\*)?)(?:\s+as\s+(\w+))?\s*;?$/;
const FORMS = Object.freeze({ java: JAVA, groovy: JAVA, gradle: JAVA, kt: KOTLIN, kts: KOTLIN });

/** The resolved lines, or undefined where the texts hold something else or one name would come from two places. */
function resolveImports(file, { base, ours, theirs }) {
  const form = FORMS[/\.(\w+)$/.exec(file)?.[1].toLowerCase()];
  if (!form) return undefined;
  const [had, mine, other] = [base, ours, theirs].map(linesOf), key = line => line.trim().replace(/\s+/g, ' ').replace(/\s*;$/, '');
  const all = [...had, ...mine, ...other].filter(line => line.trim());
  if (!all.length || all.some(line => !form.test(line.trim()))) return undefined;
  const before = new Set(had.map(key)), kept = new Set(other.map(key)), end = /\r\n/.test(ours + theirs) ? '\r\n' : '\n';
  const result = mine.filter(line => !key(line) || kept.has(key(line)) || !before.has(key(line)));
  let at = 0;
  for (const line of other) {
    const name = key(line), there = name ? result.findIndex(item => key(item) === name) : -1;
    if (there >= 0) at = there + 1;
    else if (name && !before.has(name)) result.splice(at++, 0, line);
  }
  // One simple name, two classes: that is for a person to decide.
  const names = new Map();
  for (const line of result) {
    const [, isStatic, full, alias] = form.exec(line.trim()) ?? [];
    if (!full || isStatic || full.endsWith('*')) continue;
    const name = alias ?? full.split('.').at(-1);
    if (names.has(name) && names.get(name) !== full) return undefined;
    names.set(name, full);
  }
  return result.map(line => line.endsWith('\n') ? line : line + end).join('');
}

module.exports = { resolveImports };
