'use strict';

// Which schemas of a data source are read, for the engines whose driver tells the catalog (docs/desktop-05740-schemas-to-read.md). MySQL and MariaDB
// have a list of their own (src/db/shown-schemas.js).
//
// A scope is a set of rules, as the original has them: all schemas, the default one, some by name and some by a regular expression. A name stays in the
// scope while the server does not have it, and what a rule finds is asked anew with each refresh.

const PREFIX = 'rocketbrain.schemaScope.';
const MOST_NAMES = 150, MOST_PATTERNS = 20, LONGEST = 200;

const isName = value => typeof value === 'string' && value !== '' && value.length <= LONGEST && !value.includes('\0');
const textsOf = (value, most) => Array.isArray(value) ? [...new Set(value.filter(isName))].slice(0, most) : [];
const usual = () => ({ all: false, standard: true, names: [], patterns: [] });

/** A scope with nothing but its rules in it. One without a rule reads the default schema, as the original does. */
function scopeOf(value) {
  const scope = { all: value?.all === true, standard: value?.standard === true, names: textsOf(value?.names, MOST_NAMES), patterns: textsOf(value?.patterns, MOST_PATTERNS) };
  if (scope.all || scope.standard || scope.names.length || scope.patterns.length) return scope;
  // Every schema that was named has been hidden: nothing is read until one is chosen again.
  return value?.none === true ? { ...scope, none: true } : usual();
}
/** A scope without some of its names (Hide Schemas); undefined where none of them is in it by its name. */
function hideIn(scope, schemas) {
  const own = scopeOf(scope), names = own.names.filter(name => !schemas.includes(name));
  return names.length === own.names.length ? undefined : scopeOf({ ...own, names, none: true });
}
const isUsual = scope => { const { all, standard, names, patterns } = scopeOf(scope); return !all && standard && !names.length && !patterns.length; };

/** What the worker of a driver gets (runtime/jdbc/DriverWorker.java, catalog): the rules one after the other, or nothing for the default schema alone. */
function wireScope(scope) {
  if (scope === undefined || isUsual(scope)) return '';
  const { all, standard, names, patterns, none } = scopeOf(scope);
  if (none) return 'X';
  return [...all ? ['A'] : [], ...standard ? ['D'] : [], ...names.map(name => `N${name}`), ...patterns.map(pattern => `P${pattern}`)].join('\0');
}

/** Why a regular expression cannot be a rule. The worker reads it with the expressions of Java, which know what is written here in the same way. */
function whyNoPattern(pattern) {
  if (!isName(pattern)) return `Enter a regular expression of at most ${LONGEST} characters.`;
  try { new RegExp(pattern, 'u'); } catch { return 'This is not a regular expression.'; }
  return undefined;
}

/** The scopes of the data sources, kept in the workspace. */
function createSchemaScopes({ memento }) {
  return {
    get: id => scopeOf(memento.get(PREFIX + id)),
    /** Answers whether it is another one now. */
    async set(id, value) {
      const next = scopeOf(value), before = scopeOf(memento.get(PREFIX + id));
      if (JSON.stringify(next) === JSON.stringify(before)) return false;
      await memento.update(PREFIX + id, isUsual(next) ? undefined : next);
      return true;
    },
    forget: id => memento.update(PREFIX + id, undefined)
  };
}

module.exports = { createSchemaScopes, hideIn, scopeOf, isUsual, wireScope, whyNoPattern };