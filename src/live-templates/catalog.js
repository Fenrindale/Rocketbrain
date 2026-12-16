'use strict';

// The live templates of this installation: the built-in ones, what was changed in them, and one's own. The setting
// rocketbrain.liveTemplates only holds what differs from the built-in ones.

const { BUILTINS, keyOf } = require('./builtins');

const EXPAND = ['default', 'space', 'tab', 'enter', 'none'];
const ABBREVIATION = /^[^\s$\0]{1,60}$/u, VARIABLE = /^[\p{L}\p{N}_]{1,60}$/u, LIMIT = 500;
const text = (value, most) => typeof value === 'string' && value.length <= most && !value.includes('\0');

/** A template as it is written in the setting, checked; nothing when it can't be one. */
function checkedTemplate(value) {
  if (!value || typeof value !== 'object' || !ABBREVIATION.test(value.abbreviation ?? '') || !text(value.text, 20000) || !value.text) return undefined;
  const variables = (Array.isArray(value.variables) ? value.variables : []).filter(item => VARIABLE.test(item?.name ?? '')).slice(0, 60)
    .map(item => ({ name: item.name, expression: text(item.expression, 500) ? item.expression : '', default: text(item.default, 500) ? item.default : '', skip: item.skip === true }));
  return { group: text(value.group, 100) && value.group.trim() ? value.group.trim() : 'user', abbreviation: value.abbreviation, description: text(value.description, 300) ? value.description.replace(/\s+/gu, ' ').trim() : '', text: value.text.replace(/\r\n?/gu, '\n'), variables,
    contexts: (Array.isArray(value.contexts) ? value.contexts : []).filter(id => typeof id === 'string' && id.length <= 80).slice(0, 300), reformat: value.reformat !== false, staticImport: value.staticImport === true, shorten: value.shorten !== false,
    expandWith: EXPAND.includes(value.expandWith) ? value.expandWith : 'default', ...typeof value.of === 'string' ? { of: value.of } : {} };
}

/** The snippets of the older setting rocketbrain.java.liveTemplates: "${1:value}" becomes a variable. */
function fromSnippet({ prefix, body, description } = {}) {
  if (typeof prefix !== 'string' || typeof body !== 'string') return undefined;
  const variables = new Map(), put = (number, fallback = '') => { const name = `V${number}`; if (!variables.has(name) || fallback) variables.set(name, { name, expression: '', default: fallback ? `"${fallback.replace(/[\\"]/gu, '\\$&')}"` : '', skip: false }); return `$${name}$`; };
  const code = body.replace(/\r\n?/gu, '\n').replace(/\t/gu, '    ').replace(/\\([\\$}])|\$\{(\d+):([^{}]*)\}|\$\{(\d+)\}|\$(\d+)|\$/gu, (whole, escaped, number, fallback, bare, plain) => escaped !== undefined ? escaped === '$' ? '$$' : escaped
    : number !== undefined ? put(number, fallback) : (bare ?? plain) === undefined ? '$$' : (bare ?? plain) === '0' ? '$END$' : put(bare ?? plain));
  return checkedTemplate({ group: 'user', abbreviation: prefix, description: description ?? '', text: code, variables: [...variables.values()].sort((a, b) => Number(a.name.slice(1)) - Number(b.name.slice(1))), contexts: ['java'] });
}

/**
 * setting: rocketbrain.liveTemplates. older: { liveTemplates, liveTemplatesDisabled } of rocketbrain.java, which count until the
 * settings have taken them over (taken).
 * Answers { templates, groups, expandWith }; a template has isBuiltin, isChanged and isOn.
 */
function catalogOf(setting = {}, older = {}) {
  const value = setting && typeof setting === 'object' ? setting : {}; if (value.taken === true) older = {};
  const removed = new Set(Array.isArray(value.removed) ? value.removed : []), offs = new Set([...Array.isArray(value.off) ? value.off : [], ...(Array.isArray(older.liveTemplatesDisabled) ? older.liveTemplatesDisabled : []).map(name => `Java/${name}`)]);
  const own = (Array.isArray(value.templates) ? value.templates : []).slice(0, LIMIT).map(checkedTemplate).filter(Boolean), changed = new Map(own.filter(item => item.of).map(item => [item.of, item])), builtinKeys = new Set(BUILTINS.map(keyOf));
  const templates = BUILTINS.filter(item => !removed.has(keyOf(item))).map(item => { const other = changed.get(keyOf(item)); return other ? { ...item, ...other, of: keyOf(item), isChanged: true } : { ...item, of: keyOf(item) }; });
  for (const item of [...(Array.isArray(older.liveTemplates) ? older.liveTemplates : []).map(fromSnippet).filter(Boolean), ...own.filter(template => !template.of || !builtinKeys.has(template.of))]) {
    const { of, ...plain } = item, at = templates.findIndex(other => !other.isBuiltin && keyOf(other) === keyOf(plain)); if (at >= 0) templates[at] = plain; else templates.push(plain); void of;
  }
  for (const item of templates) item.isOn = !offs.has(keyOf(item));
  const groups = [...new Set([...templates.map(item => item.group), ...(Array.isArray(value.groups) ? value.groups : []).filter(name => text(name, 100) && name.trim())])];
  return { templates, groups, expandWith: ['tab', 'space', 'enter'].includes(value.expandWith) ? value.expandWith : 'tab', hasOlder: [older.liveTemplates, older.liveTemplatesDisabled].some(list => Array.isArray(list) && list.length > 0) };
}

module.exports = { EXPAND, catalogOf, checkedTemplate, fromSnippet };
