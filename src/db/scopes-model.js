'use strict';

const MAX_SCOPES = 32;
const MAX_PATTERN = 512;
const ID = /^scope:[a-z0-9-]{1,64}$/u;

function parseAtom(source) {
  if (typeof source !== 'string' || !source.startsWith('file:')) throw Error('Use a file: pattern.');
  const body = source.slice(5);
  if (!body || /[\\:?\x00-\x1f\x7f{}()[\]$]/u.test(body) ||
      body.startsWith('/') && body !== '//*' || body.split('/').some(part => part === '.' || part === '..')) {
    throw Error('Scope paths must stay inside an attached directory.');
  }
  if (body === '//*') return { kind: 'recursive', target: '' };
  if (/^\*\.[A-Za-z0-9_-]{1,16}$/u.test(body)) return { kind: 'extension', target: body.slice(1).toLowerCase() };
  const kind = body.endsWith('//*') ? 'recursive' : body.endsWith('/*') ? 'direct' : 'exact';
  const target = kind === 'recursive' ? body.slice(0, -3) : kind === 'direct' ? body.slice(0, -2) : body;
  if (!target || target.startsWith('/') || target.includes('*') || target.includes('//') ||
      target.split('/').some(part => !part || part === '.' || part === '..') ||
      /[!&|]/u.test(target)) throw Error('Use an exact file, directory /* or directory //* pattern.');
  return { kind, target: target.toLowerCase() };
}

function parseScopePattern(value) {
  if (typeof value !== 'string' || !value.trim() || value.length > MAX_PATTERN ||
      /[\x00-\x1f\x7f]/u.test(value)) throw Error('Enter a scope pattern of up to 512 characters.');
  const groups = value.trim().split(/\s*\|\|\s*/u);
  if (groups.length > 16 || groups.some(group => !group)) throw Error('Use up to sixteen OR branches.');
  return groups.map(group => {
    const terms = group.split(/\s*&&\s*/u);
    if (terms.length > 16 || terms.some(term => !term)) throw Error('Use up to sixteen terms per branch.');
    const parsed = terms.map((term, index) => {
      const excluded = term.startsWith('!');
      if (index === 0 && excluded) throw Error('Start each branch with an included file: pattern.');
      return { excluded, ...parseAtom(excluded ? term.slice(1) : term) };
    });
    return parsed;
  });
}

function normalizeScopes(value) {
  if (!Array.isArray(value) || value.length > MAX_SCOPES) throw Error('Choose up to 32 file scopes.');
  const ids = new Set(), names = new Set();
  return value.map(row => {
    const id = row?.id;
    const name = typeof row?.name === 'string' ? row.name.trim() : '';
    const pattern = typeof row?.pattern === 'string' ? row.pattern.trim() : '';
    if (!ID.test(id || '') || !name || name.length > 80 || /[\x00-\x1f\x7f]/u.test(name) ||
        ids.has(id) || names.has(name.toLowerCase())) throw Error('File scopes need unique names and identifiers.');
    parseScopePattern(pattern);
    ids.add(id); names.add(name.toLowerCase());
    return { id, name, pattern };
  });
}

function matchAtom(atom, relative) {
  if (atom.kind === 'extension') return relative.endsWith(atom.target);
  if (atom.kind === 'recursive') return !atom.target || relative.startsWith(atom.target + '/');
  if (atom.kind === 'direct') return relative.startsWith(atom.target + '/') &&
    !relative.slice(atom.target.length + 1).includes('/');
  return relative === atom.target;
}

function matchesScope(scope, relativePath) {
  if (!scope || typeof relativePath !== 'string') return false;
  const relative = relativePath.replaceAll('\\', '/').toLowerCase();
  if (!relative || relative.startsWith('/') || /^[a-z]:/u.test(relative) ||
      relative.split('/').some(part => !part || part === '.' || part === '..')) return false;
  let groups;
  try { groups = parseScopePattern(scope.pattern); }
  catch { return false; }
  return groups.some(terms => terms.every(term => matchAtom(term, relative) !== term.excluded));
}

// Whether a folder can hold files of the scope, so a tree can keep the folders on the way to them and leave the rest out.
// A branch fits when each included pattern can match under the folder and no excluded pattern leaves out the whole folder.
function couldAtomMatchUnder(atom, directory) {
  if (atom.kind === 'extension') return true;
  if (atom.kind === 'recursive') return !atom.target || atom.target === directory ||
    atom.target.startsWith(directory + '/') || directory.startsWith(atom.target + '/');
  if (atom.kind === 'direct') return atom.target === directory || atom.target.startsWith(directory + '/');
  return atom.target.startsWith(directory + '/');
}
function excludesFolder(atom, directory) {
  return atom.kind === 'recursive' && (!atom.target || directory === atom.target || directory.startsWith(atom.target + '/'));
}
function scopeMayContain(scope, directoryPath) {
  if (!scope || typeof directoryPath !== 'string') return false;
  const directory = directoryPath.replaceAll('\\', '/').toLowerCase();
  if (directory.startsWith('/') || /^[a-z]:/u.test(directory) ||
      (directory && directory.split('/').some(part => !part || part === '.' || part === '..'))) return false;
  let groups;
  try { groups = parseScopePattern(scope.pattern); }
  catch { return false; }
  if (!directory) return true;
  return groups.some(terms => terms.every(term => term.excluded ? !excludesFolder(term, directory) : couldAtomMatchUnder(term, directory)));
}

module.exports = { parseScopePattern, normalizeScopes, matchesScope, scopeMayContain };
