'use strict';

// Settings as the extension host of Code OSS answers them. It writes a line to its log for each read that does not fit the scope of the
// setting in package.json: a `resource` setting read without a resource (null stands for any), and a window setting read for one.

const { contributes } = require('../../package.json');

const scopes = new Map();
for (const { properties = {} } of [contributes.configuration].flat()) for (const [key, { scope = 'window' }] of Object.entries(properties)) scopes.set(key, scope);

/** What is wrong with a read of `key`; `scope` is the second argument of getConfiguration. Undefined where nothing is. */
function wrongScope(key, scope) {
  const resource = scope === null || scope?.scheme ? scope : scope?.uri;
  if (scopes.get(key) === 'resource' && resource === undefined) return `${key} without a resource`;
  if (scopes.get(key) === 'window' && resource) return `${key} for a resource`;
  return undefined;
}

/** `warned` takes a line for each such read. A setting has its value of `values`, else the one the reader falls back to. */
function scopedSettings(values = {}) {
  const warned = [];
  return { warned, getConfiguration(section, scope) {
    const full = key => section ? `${section}.${key}` : key;
    return { get(key, fallback) { const line = wrongScope(full(key), scope); if (line) warned.push(line); return values[full(key)] ?? fallback; }, inspect: key => ({ key: full(key), globalValue: values[full(key)] }) };
  } };
}

module.exports = { scopes, wrongScope, scopedSettings };
