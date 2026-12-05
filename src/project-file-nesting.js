'use strict';

const MAX_RULES = 32;
const MAX_CHILD_SUFFIXES = 8;
const SUFFIX = /^[\p{L}\p{N}._+-]{1,64}$/u;
const DEFAULT_FILE_NESTING = Object.freeze({enabled: false, rules: Object.freeze([
  Object.freeze({parentSuffix: '.ts', childSuffixes: Object.freeze(['.js', '.js.map'])})
])});

function normalizeFileNesting(value = DEFAULT_FILE_NESTING) {
  if (!value || typeof value !== 'object' || typeof value.enabled !== 'boolean' ||
      !Array.isArray(value.rules) || value.rules.length > MAX_RULES) {
    throw Error('Choose file nesting rules and an enabled state.');
  }
  const parents = new Set();
  const rules = value.rules.map(raw => {
    const parentSuffix = raw?.parentSuffix;
    if (typeof parentSuffix !== 'string' || !SUFFIX.test(parentSuffix) || parentSuffix === '.' ||
        parents.has(parentSuffix)) throw Error('Choose a unique parent file suffix without wildcards or paths.');
    parents.add(parentSuffix);
    if (!Array.isArray(raw.childSuffixes) || !raw.childSuffixes.length ||
        raw.childSuffixes.length > MAX_CHILD_SUFFIXES) {
      throw Error('Choose one to eight child file suffixes.');
    }
    const children = new Set();
    for (const suffix of raw.childSuffixes) {
      if (typeof suffix !== 'string' || !SUFFIX.test(suffix) || suffix === '.' ||
          suffix === parentSuffix || children.has(suffix)) {
        throw Error('Choose distinct child file suffixes without wildcards or paths.');
      }
      children.add(suffix);
    }
    return {parentSuffix, childSuffixes: [...children]};
  });
  return {enabled: value.enabled, rules};
}

function groupFileNames(fileNames, settings) {
  const groups = new Map();
  if (!settings.enabled || !settings.rules.length) return groups;
  const visible = new Set(fileNames);
  const candidates = [...visible].sort((a, b) => a.localeCompare(b));
  const parentOf = new Map();
  for (const rule of settings.rules) {
    for (const parent of candidates) {
      if (!parent.endsWith(rule.parentSuffix) || parent.length <= rule.parentSuffix.length) continue;
      const stem = parent.slice(0, -rule.parentSuffix.length);
      for (const childSuffix of rule.childSuffixes) {
        const child = stem + childSuffix;
        if (child !== parent && visible.has(child) && !parentOf.has(child)) parentOf.set(child, parent);
      }
    }
  }
  const rootOf = name => {
    let cursor = name;
    const visited = new Set();
    while (parentOf.has(cursor)) {
      if (visited.has(cursor)) return undefined;
      visited.add(cursor);
      cursor = parentOf.get(cursor);
    }
    return cursor;
  };
  for (const child of fileNames) {
    if (!parentOf.has(child)) continue;
    const root = rootOf(child);
    if (!root || root === child) continue;
    if (!groups.has(root)) groups.set(root, []);
    groups.get(root).push(child);
  }
  return groups;
}

module.exports = {DEFAULT_FILE_NESTING, normalizeFileNesting, groupFileNames};
