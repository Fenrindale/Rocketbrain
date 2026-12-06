'use strict';

const ID = /^scope:[a-z0-9-]{1,64}$/u;
const NAME_LIMIT = 80;
const MAX_SCOPES = 20;
const MAX_RULES = 40;

function parseRule(value) {
  if (typeof value !== 'string' || value.length > 300 || !value.startsWith('file:')) {
    throw Error('Use a project-relative file: path in the scope.');
  }
  const body = value.slice(5);
  const kind = body.endsWith('//*') ? 'recursive' : body.endsWith('/*') ? 'direct' : 'exact';
  const target = kind === 'recursive' ? body.slice(0, -3) : kind === 'direct' ? body.slice(0, -2) : body;
  if ((!target && kind !== 'recursive') || target.startsWith('/') || target.includes('\\') ||
      target.includes(':') || target.includes('*') || target.includes('?') || target.includes('//') ||
      /[{}()[\]!&|\p{Cc}]/u.test(target) ||
      (target && target.split('/').some(part => !part || part === '.' || part === '..'))) {
    throw Error('Scope paths must stay inside the project and use only supported file: patterns.');
  }
  return { kind, target };
}

function normalizeScopes(value) {
  if (!Array.isArray(value) || value.length > MAX_SCOPES) throw Error('Choose up to twenty Project scopes.');
  const ids = new Set(), names = new Set();
  return value.map(input => {
    if (!input || !ID.test(input.id || '')) throw Error('A Project scope has an invalid identifier.');
    const name = typeof input.name === 'string' ? input.name.trim() : '';
    if (!name || name.length > NAME_LIMIT || /[\r\n\0]/u.test(name)) throw Error('Enter a Project scope name of up to 80 characters.');
    if (ids.has(input.id) || names.has(name.toLocaleLowerCase())) throw Error('Project scope names must be unique.');
    ids.add(input.id); names.add(name.toLocaleLowerCase());
    const include = normalizeRules(input.include, 'include');
    const exclude = normalizeRules(input.exclude, 'exclude');
    if (!include.length) throw Error(`Scope ${name} needs at least one included path.`);
    return { id: input.id, name, include, exclude };
  });
}

function normalizeRules(value, label) {
  if (!Array.isArray(value) || value.length > MAX_RULES) throw Error(`Choose up to forty ${label} paths per scope.`);
  const rules = value.map(rule => typeof rule === 'string' ? rule.trim() : rule);
  for (const rule of rules) parseRule(rule);
  if (new Set(rules).size !== rules.length) throw Error(`Remove repeated ${label} paths from the scope.`);
  return rules;
}

function matchesFile(rule, relative) {
  const { kind, target } = parseRule(rule);
  if (kind === 'exact') return relative === target;
  if (kind === 'recursive') return !target || relative.startsWith(target + '/');
  return relative.startsWith(target + '/') && !relative.slice(target.length + 1).includes('/');
}

function couldContainFile(rule, directory) {
  const { kind, target } = parseRule(rule);
  if (!directory) return true;
  if (kind === 'exact') return target.startsWith(directory + '/');
  if (kind === 'recursive') return !target || target === directory ||
    target.startsWith(directory + '/') || directory.startsWith(target + '/');
  return target === directory || target.startsWith(directory + '/');
}

function excludedDirectory(rule, directory) {
  const { kind, target } = parseRule(rule);
  return kind === 'recursive' && (!target || directory === target || directory.startsWith(target + '/'));
}

function scopeVisible(scope, relative, directory) {
  if (!relative) return scope.include.length > 0;
  if (directory) return scope.include.some(rule => couldContainFile(rule, relative)) &&
    !scope.exclude.some(rule => excludedDirectory(rule, relative));
  return scope.include.some(rule => matchesFile(rule, relative)) &&
    !scope.exclude.some(rule => matchesFile(rule, relative));
}

module.exports = { normalizeScopes, parseRule, scopeVisible };
