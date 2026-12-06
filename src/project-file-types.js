'use strict';

const path = require('node:path');

const STORAGE_KEY = 'rocketbrain.project.fileTypes.v1';
const ordinaryTextExtensions = new Set(['.txt', '.text', '.log', '.nfo']);
const validLanguage = value => typeof value === 'string' && /^[a-z][a-z0-9_-]{0,63}$/i.test(value);

function filePatternOptions(file) {
  const name = path.basename(file);
  if (!name || name === '.' || name === '..') throw Error('Choose a file with a name.');
  const extension = path.extname(name);
  return extension ? [name, `*${extension}`] : [name];
}

function validPattern(value) {
  return typeof value === 'string' && value.length > 0 && value.length <= 255 &&
    !/[\\/\x00-\x1f]/u.test(value) &&
    (value.startsWith('*.') ? /^\*\.[^*?\[\]{}]+$/u.test(value) : !/[*?\[\]{}]/u.test(value));
}

function patternMatches(pattern, file) {
  const name = path.basename(file);
  if (!validPattern(pattern)) return false;
  if (pattern.startsWith('*.')) return name.toLowerCase().endsWith(pattern.slice(1).toLowerCase());
  return name.toLowerCase() === pattern.toLowerCase();
}

function normalizeEntries(value) {
  if (!Array.isArray(value)) return [];
  const entries = [];
  for (const row of value.slice(0, 200)) {
    if (!row || !validPattern(row.pattern) || !['text', 'ide', 'external'].includes(row.mode) ||
        row.mode === 'ide' && !validLanguage(row.language)) continue;
    entries.push({ pattern: row.pattern, mode: row.mode,
      ...(row.mode === 'ide' ? { language: row.language } : {}) });
  }
  return entries;
}

function matchingEntry(entries, file) {
  const matches = normalizeEntries(entries).filter(entry => patternMatches(entry.pattern, file));
  matches.sort((a, b) => Number(a.pattern.startsWith('*.')) - Number(b.pattern.startsWith('*.')) ||
    b.pattern.length - a.pattern.length);
  return matches[0];
}

function unknownTextFile(document, file, associations = {}) {
  if (document?.languageId !== 'plaintext' || ordinaryTextExtensions.has(path.extname(file).toLowerCase())) return false;
  if (!associations || typeof associations !== 'object') return true;
  return !Object.keys(associations).some(pattern => patternMatches(pattern, file));
}

function shebangLanguage(text) {
  if (typeof text !== 'string') return undefined;
  const line = text.slice(0, 300).split(/\r?\n/u, 1)[0];
  if (!line.startsWith('#!')) return undefined;
  const command = line.slice(2).trim();
  if (/(?:^|[\\/\s])(?:bash|sh|zsh|fish)(?:\s|$)/u.test(command)) return 'shellscript';
  if (/(?:^|[\\/\s])python(?:\d+(?:\.\d+)?)?(?:\s|$)/u.test(command)) return 'python';
  if (/(?:^|[\\/\s])node(?:\.exe)?(?:\s|$)/u.test(command)) return 'javascript';
  return undefined;
}

module.exports = { STORAGE_KEY, filePatternOptions, validPattern, validLanguage, patternMatches,
  normalizeEntries, matchingEntry, unknownTextFile, shebangLanguage };
