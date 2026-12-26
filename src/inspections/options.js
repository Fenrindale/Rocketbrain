'use strict';

// The options of the inspections. options.json holds the panels the originals show: the kind of each control (a check box when it names none),
// its label, its name in the profile file, its usual value and what stands inside of it. Here are the values a profile gives them, and which of
// them a check reads: the page shows the others as well, but they cannot be changed.
// saved: the name in the file where it is another one; the items of a list, or the rows of a table, are then one text with commas. A list without
// it is written item by item. attribute: the value is an attribute of the inspection itself.

const PANELS = require('./options.json');
const { encode, readXml } = require('./profile');

// What the checks outside of the Java inspector read, for the empty blocks of an open file.
const READ_HERE = ['CatchMayIgnoreException.m_ignoreCatchBlocksWithComments', 'EmptyStatementBody.commentsAreContent', 'EmptyStatementBody.m_reportEmptyBlocks'];

const known = new Map();
/** The options of an inspection by name. A column of a table is a list that knows its table. */
function optionsOf(id) {
  if (!known.has(id)) {
    const found = new Map(), add = item => {
      if (item.name) found.set(item.name, item);
      for (const column of item.columns ?? []) found.set(column.name, { kind: 'list', table: item, ...column });
      item.children?.forEach(add);
    };
    if (Object.hasOwn(PANELS, id)) PANELS[id].forEach(add);
    known.set(id, found);
  }
  return known.get(id);
}

/** The options "Inspection.option" that a source asks for, with a "!" before the option when a check asks whether it is off. The name of the inspection may
 * stand in a constant of the file, or come from outside: then it is one of those the file names. */
function namesIn(source) {
  const texts = [...source.matchAll(/"([A-Za-z]\w*)"/gu)].map(([, text]) => text), constants = new Map([...source.matchAll(/\b([A-Z]\w*) = "([A-Za-z]\w*)"/gu)].map(([, name, text]) => [name, text]));
  const joined = [...source.matchAll(/\b(\w+) \+ "\.!?([\w@ .]+)"/gu)].flatMap(([, name, option]) => (constants.has(name) ? [constants.get(name)] : texts).map(id => `${id}.${option}`));
  return [...joined, ...[...source.matchAll(/"([A-Za-z]\w*\.!?[\w@ .]+)"/gu)].map(([, name]) => name.replace('!', ''))];
}
/** The options that these Java sources ask for: { Inspection: [names] }. scripts/build.js keeps them in java-inspector-options.json, so that nobody has to read the sources for them. */
const optionsIn = sources => { const asked = new Set(Object.values(sources).flatMap(namesIn)); return Object.fromEntries(Object.keys(PANELS).sort().map(id => [id, [...optionsOf(id).keys()].filter(name => asked.has(`${id}.${name}`))]).filter(([, names]) => names.length)); };
let read;
function readNames() {
  if (!read) {
    const java = new Set(Object.entries(require('./java-inspector-options.json')).flatMap(([id, names]) => names.map(name => `${id}.${name}`))), own = wanted => new Map(Object.keys(PANELS).map(id => [id, [...optionsOf(id).keys()].filter(name => wanted.has(`${id}.${name}`))]).filter(([, names]) => names.length));
    // The SQL inspections say themselves which options they have.
    const sql = Object.entries(require('./sql').INSPECTIONS).flatMap(([id, { options = {} }]) => Object.keys(options).map(name => `${id}.${name}`)); read = { java: own(java), all: own(new Set([...java, ...READ_HERE, ...sql])) };
  }
  return read;
}
/** The names of the options of an inspection that change what is reported. */
const usableOptions = id => readNames().all.get(id) ?? [];

const isSame = (left, right) => Array.isArray(left) ? Array.isArray(right) && left.length === right.length && left.every((item, index) => item === right[index]) : left === right;
const isPlain = (value, most) => typeof value === 'string' && value.length <= most && !/[\0-\x1f]/u.test(value);
/** Whether a value can stand in an option. */
function fits({ kind, choices, min, max }, value) {
  if (!kind) return typeof value === 'boolean';
  if (kind === 'number') return Number.isSafeInteger(value) && value >= min && value <= max;
  if (kind === 'choice') return choices.some(([key]) => key === value);
  if (kind === 'list') return Array.isArray(value) && value.length <= 5000 && value.every(item => isPlain(item, 2000));
  return isPlain(value, 10_000);
}

/** Where an option stands in the file: in an attribute of the inspection, or in an element with this key. The naming conventions keep what belongs to
 * one kind of name together in an extension, and MissingJavadoc what belongs to one kind of declaration in an option: owner is that element, part the option in it. */
function placeOf(id, { name, saved, table, attribute }) {
  if (attribute) return { attribute };
  const at = name.indexOf('.'), owner = at < 0 ? name : name.slice(0, at), part = at < 0 ? '' : name.slice(at + 1);
  if (/NamingConvention$/u.test(id) && /NamingConvention$/u.test(owner)) return { key: `extension ${owner}`, owner, part };
  if (owner.endsWith('_SETTINGS')) return { key: `option ${owner}`, owner, part };
  return { key: `option ${table?.saved ?? saved ?? name}` };
}
const parsed = new WeakMap();
// The elements a profile keeps for an inspection: "option NAME", "extension NAME".
function savedIn(kept) {
  if (!parsed.has(kept)) parsed.set(kept, new Map(kept.map(source => readXml(source).children[0]).filter(Boolean).map(item => [`${item.name} ${item.attributes.name}`, item])));
  return parsed.get(kept);
}
const TAGS = 'REQUIRED_TAGS', isTag = part => part.startsWith(`${TAGS}.`);
const itemsOf = element => element.children.flatMap(({ name, attributes, ...rest }) => name === 'item' ? [attributes.itemvalue ?? ''] : name === 'option' ? [attributes.value ?? ''] : itemsOf(rest));
const cut = text => text.trim() ? text.split(',').map(item => item.trim()) : [];
const optionIn = (element, name) => element?.children.find(item => item.name === 'option' && item.attributes.name === name)?.attributes.value;
// A value as the file has it, read as what the option is.
const typed = ({ kind }, text) => text === undefined ? undefined : kind === 'number' ? /^-?\d+$/u.test(text) ? Number(text) : undefined : kind ? text : text === 'true';
function savedValue(id, option, saved, more) {
  const { attribute, key, owner, part } = placeOf(id, option); if (attribute) return typed(option, more?.[attribute]);
  const element = saved.get(key), value = element?.attributes.value; if (!element) return undefined;
  if (owner && element.name === 'extension') return part ? typed(option, optionIn(element, part)) : typed(option, element.attributes.enabled);
  if (owner) { const own = element.children.find(item => item.name === 'Options'); return isTag(part) ? optionIn(own, TAGS)?.includes(part.slice(TAGS.length + 1)) : typed(option, optionIn(own, part)); }
  if (option.table?.saved) { const { columns } = option.table, at = columns.findIndex(column => column.name === option.name); return cut(value ?? '').filter((_, index) => index % columns.length === at); }
  if (option.kind === 'list') return value === undefined ? itemsOf(element) : cut(value).filter(Boolean);
  return typed(option, value);
}
/** The values of the options of an inspection: what the profile says, else the usual ones. */
function optionValues(id, tool) {
  const saved = savedIn(tool?.kept ?? []);
  return Object.fromEntries([...optionsOf(id)].map(([name, option]) => { const own = savedValue(id, option, saved, tool?.more); return [name, own === undefined || option.kind === 'choice' && !fits(option, own) ? option.usual : own]; }));
}
/** The options that don't have their usual value. */
const changedOptions = (id, tool) => Object.fromEntries(Object.entries(optionValues(id, tool)).filter(([name, value]) => !isSame(value, optionsOf(id).get(name).usual)));

const line = (name, value) => `<option name="${encode(name)}" value="${encode(value)}" />`;
// An element that holds several options, with all of them.
function writtenOwner(id, key, values) {
  const own = [...optionsOf(id).values()].map(option => ({ ...placeOf(id, option), value: values[option.name] })).filter(item => item.key === key), { owner } = own[0], parts = own.filter(item => item.part && !isTag(item.part)), tags = own.filter(item => isTag(item.part));
  if (key.startsWith('extension')) return [`<extension name="${owner}" enabled="${values[owner]}">`, ...parts.map(item => `  ${line(item.part, item.value)}`), '</extension>'].join('\n');
  return [`<option name="${owner}">`, '  <Options>', ...parts.map(item => `    ${line(item.part, item.value)}`),
    ...tags.length ? [`    ${line(TAGS, tags.filter(item => item.value).map(item => item.part.slice(TAGS.length + 1)).join(''))}`] : [], '  </Options>', '</option>'].join('\n');
}
function written(option, values, old) {
  const name = option.table?.saved ?? option.saved ?? option.name, value = values[option.name];
  if (option.table?.saved) { const [first, ...rest] = option.table.columns.map(column => values[column.name]); return line(name, first.flatMap((item, index) => [item, ...rest.map(column => column[index] ?? '')]).join(',')); }
  if (option.kind !== 'list') return line(name, value); if (option.saved) return line(name, value.join(','));
  // The originals write lists in two forms: the one that stands in the file stays.
  const own = old?.children.find(item => item.name === 'list' || item.name === 'set')?.name, start = `<option name="${encode(name)}">`;
  if (own) return [start, ...value.length ? [`  <${own}>`, ...value.map(item => `    <option value="${encode(item)}" />`), `  </${own}>`] : [`  <${own} />`], '</option>'].join('\n');
  return [start, '  <value>', ...value.length ? [`    <list size="${value.length}">`, ...value.map((item, index) => `      <item index="${index}" class="java.lang.String" itemvalue="${encode(item)}" />`), '    </list>'] : ['    <list size="0" />'], '  </value>', '</option>'].join('\n');
}
/** Gives an inspection of a profile these options; one that is not named gets its usual value. What stands in the file and says the same stays as it is. */
function withOptions(id, tool, changes = {}) {
  const values = optionValues(id, tool), kept = [...tool.kept ?? []], more = { ...tool.more }, touched = new Map();
  for (const [name, option] of optionsOf(id)) {
    const value = Object.hasOwn(changes, name) ? changes[name] : option.usual; if (isSame(value, values[name]) || !fits(option, value)) continue;
    values[name] = value; const { attribute, key } = placeOf(id, option); if (attribute) more[attribute] = String(value); else touched.set(key, option);
  }
  for (const [key, option] of touched) {
    const at = kept.findIndex(source => savedIn([source]).has(key)), old = at < 0 ? undefined : savedIn([kept[at]]).get(key);
    const next = placeOf(id, option).owner ? writtenOwner(id, key, values) : option.kind === 'choice' && values[option.name] === 'null' ? undefined : written(option, values, old);
    // "Nothing" is no value in the file.
    if (next !== undefined) kept.splice(at < 0 ? kept.length : at, at < 0 ? 0 : 1, next); else if (at >= 0) kept.splice(at, 1);
  }
  return { ...tool, kept, ...Object.keys(more).length ? { more } : {} };
}

/** The options as the Java inspector is asked about them: "Inspection.option" when it is ticked, "Inspection.option=value" when it is no tick. The items of a list have commas between them.
 * One that is off and usually ticked is told as well, in both ways a check can ask for it. */
function chosenOptions(tools) {
  const asked = [];
  for (const [id, names] of readNames().java) {
    if (!tools[id]) continue; const values = optionValues(id, tools[id]);
    for (const name of names) {
      const value = values[name]; if (typeof value !== 'boolean') asked.push(`${id}.${name}=${String(value).replace(/[\t\r\n]+/gu, ' ')}`);
      else if (value) asked.push(`${id}.${name}`); else if (optionsOf(id).get(name).usual) asked.push(`${id}.!${name}`, `${id}.${name}=false`);
    }
  }
  return asked;
}

module.exports = { PANELS, READ_HERE, changedOptions, chosenOptions, optionValues, optionsIn, optionsOf, usableOptions, withOptions };
