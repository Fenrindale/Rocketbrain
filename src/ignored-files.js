'use strict';

// Editor | File Types | Ignored Files and Folders: the editor's files.exclude, which the Rocketbrain Project view and the search
// for files also leave out. A pattern of one name (**/name or name, with * ? and {a,b}) hides every file or folder of that name;
// a pattern with a folder in it is left to the editor's own views.

const MAX_PATTERNS = 200;

// The folder of the project the patterns are for: each can have its own. Without one the value outside any folder is meant, and the
// editor wants to hear that (null), or it warns in its log each time.
function ignoredPatterns(vscode, resource = null) {
  let value;
  try { value = vscode?.workspace?.getConfiguration?.('files', resource)?.get?.('exclude'); } catch { return []; }
  if (!value || typeof value !== 'object' || Array.isArray(value)) return [];
  return Object.keys(value).filter(key => value[key] === true && key.length <= 255 && !/[\x00-\x1f]/u.test(key)).slice(0, MAX_PATTERNS);
}

const escapeRegExp = text => text.replace(/[.+^$()|[\]\\]/g, '\\$&');
function nameExpression(pattern) {
  let out = '', depth = 0;
  for (const char of pattern) {
    if (char === '*') out += '[^/]*';
    else if (char === '?') out += '[^/]';
    else if (char === '{') { depth++; out += '(?:'; }
    else if (char === '}' && depth) { depth--; out += ')'; }
    else if (char === ',' && depth) out += '|';
    else out += escapeRegExp(char);
  }
  return depth ? undefined : out;
}

// The names the patterns hide, as one test of a file or folder name.
function ignoredNameMatcher(patterns, caseless = process.platform === 'win32') {
  const expressions = [];
  for (const pattern of patterns) {
    const name = pattern.startsWith('**/') ? pattern.slice(3) : pattern;
    if (!name || name.includes('/') || name === '**') continue;
    const expression = nameExpression(name);
    if (expression) expressions.push(expression);
  }
  if (!expressions.length) return () => false;
  const test = new RegExp(`^(?:${expressions.join('|')})$`, caseless ? 'iu' : 'u');
  return name => test.test(name);
}

/** The tests of the project folders, each made once until the setting changes: `of(folder)` with a workspace folder or none. */
function createIgnoredNames(vscode) {
  const known = new Map();
  const changes = vscode.workspace.onDidChangeConfiguration?.(event => { if (event.affectsConfiguration('files.exclude')) known.clear(); });
  return {
    of(folder) {
      const key = folder?.uri.toString() ?? '';
      if (known.has(key)) return known.get(key);
      const ignored = ignoredNameMatcher(ignoredPatterns(vscode, folder?.uri));
      // Where nobody tells of a change, the setting is read each time.
      if (changes) known.set(key, ignored);
      return ignored;
    },
    dispose() { changes?.dispose(); known.clear(); }
  };
}

// The exclude glob of a search for files: the folders it always skips and every ignored pattern, with what is under it.
function excludeGlob(base, patterns) {
  const parts = [...base];
  for (const pattern of patterns) {
    if (/[{}]/u.test(pattern)) continue;
    const glob = pattern.startsWith('**/') || pattern.startsWith('/') ? pattern : `**/${pattern}`;
    parts.push(glob, `${glob}/**`);
  }
  return parts.length === 1 ? parts[0] : `{${parts.join(',')}}`;
}

module.exports = { ignoredPatterns, ignoredNameMatcher, createIgnoredNames, excludeGlob };
