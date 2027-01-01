'use strict';

const { SaxesParser } = require('saxes');

// Virtual foreign keys, columns and views: relations and expressions the user adds to a data source without the server knowing of them
// (docs/desktop-05920-virtual-objects.md). They are kept in a project file in the form DataGrip 2026.3 writes, so both programs can use
// it. What stands in the file and is not known here stays in it. Nothing in this module may get into a statement of its own accord.

const LIMITS = { bytes: 2 * 1024 * 1024, depth: 16, nodes: 50000, name: 256, expression: 32 * 1024 };
const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', '\n': '&#10;', '\r': '&#13;', '\t': '&#9;' };
const escape = value => String(value).replace(/[&<>"\n\r\t]/gu, char => ESCAPES[char]);
const fold = name => String(name).toLowerCase(), same = (one, other) => fold(one) === fold(other);
const element = (name, attributes = {}, children = []) => ({ name, attributes, children });
const elements = (node, name) => (node?.children ?? []).filter(item => item.name === name);
const isName = value => typeof value === 'string' && value.length > 0 && value.length <= LIMITS.name && !/[\u0000-\u001f\u007f]/u.test(value);

// ----- The file

/** The tree of a file: { root, comments } or an error with a sentence for the user. An empty text is an empty file. */
function parseExternal(source) {
  const text = String(source ?? '').replace(/^\uFEFF/u, '');
  if (!text.trim()) return element('data');
  if (Buffer.byteLength(text) > LIMITS.bytes) throw Error('The external objects file is larger than 2 MiB.');
  if (/<!DOCTYPE|<!ENTITY/iu.test(text)) throw Error('The external objects file cannot have a DOCTYPE.');
  const top = element(''), stack = [top], parser = new SaxesParser({ xmlns: false });
  let count = 0;
  parser.on('error', error => { throw Error(`The external objects file cannot be read: ${String(error.message).slice(0, 200)}`); });
  parser.on('opentag', tag => {
    if (++count > LIMITS.nodes || stack.length > LIMITS.depth) throw Error('The external objects file has too many elements.');
    const node = element(tag.name, { ...tag.attributes }); stack.at(-1).children.push(node); stack.push(node);
  });
  parser.on('closetag', () => { stack.pop(); });
  parser.on('comment', value => { if (stack.length > 1) stack.at(-1).children.push({ comment: value }); });
  const word = value => { if (stack.length > 1 && value.trim()) stack.at(-1).text = (stack.at(-1).text ?? '') + value; };
  parser.on('text', word); parser.on('cdata', word);
  parser.write(text).close();
  const root = top.children[0];
  if (root?.name !== 'data') throw Error('This is not a file of external objects: its first element is not <data>.');
  return root;
}

function writeNode(node, level) {
  const space = '  '.repeat(level);
  if (node.comment !== undefined) return `${space}<!--${node.comment}-->`;
  const attributes = Object.entries(node.attributes).map(([key, value]) => ` ${key}="${escape(value)}"`).join(''), open = `${space}<${node.name}${attributes}`;
  const text = node.text === undefined ? '' : escape(node.text.trim());
  if (!node.children.length) return text ? `${open}>${text}</${node.name}>` : `${open}/>`;
  return [`${open}>`, ...(text ? [`${space}  ${text}`] : []), ...node.children.map(item => writeNode(item, level + 1)), `${space}</${node.name}>`].join('\n');
}
const serializeExternal = root => `<?xml version="1.0" encoding="UTF-8"?>\n${writeNode(root, 0)}\n`;

// ----- Paths: names from the outside in, divided by dots. A name with a dot or a quote in it stands in quotes; that form is ours.

function splitPath(path) {
  const parts = [], text = String(path ?? '');
  let at = 0;
  while (at < text.length) {
    if (text[at] === '"') {
      let value = ''; at++;
      for (;;) {
        if (at >= text.length) return undefined;
        if (text[at] !== '"') value += text[at++]; else if (text[at + 1] === '"') { value += '"'; at += 2; } else { at++; break; }
      }
      if (at < text.length && text[at] !== '.') return undefined;
      parts.push(value);
    } else { const end = text.indexOf('.', at), to = end < 0 ? text.length : end; parts.push(text.slice(at, to)); at = to; }
    if (text[at] === '.' && ++at === text.length) return undefined;
  }
  return parts.length && parts.every(isName) ? parts : undefined;
}
const joinPath = parts => parts.map(part => /[."]/u.test(part) ? `"${part.replaceAll('"', '""')}"` : part).join('.');
/** The path of a table or schema: { catalog, schema, name } without what the engine has none of. */
const pathOf = ({ catalog, schema, name }) => joinPath([catalog, schema, name].filter(part => part !== undefined && part !== null && part !== ''));

/**
 * Whether a path means an object. The file may name fewer levels than are known here, or more; those both know have to agree. A name
 * is the same in another case only when `exact` is false, which is so where the engine does not tell them apart.
 */
function pathMeans(path, address, exact = false) {
  const own = [address.catalog, address.schema, address.name].filter(part => part !== undefined && part !== null && part !== ''), parts = Array.isArray(path) ? path : splitPath(path);
  if (!parts?.length || !own.length) return false;
  const alike = exact ? (one, other) => one === other : same;
  for (let back = 1; back <= Math.min(parts.length, own.length); back++) if (!alike(parts.at(-back), own.at(-back))) return false;
  return true;
}

// ----- What is in the file

const listOf = value => String(value ?? '').split(',').map(item => item.trim()).filter(Boolean);
const setOf = root => elements(root, 'object-set');
const holders = (root, name) => setOf(root).flatMap(set => elements(set, name));

/** Everything known here, with the nodes it came from: { tables: [{ path, columns, keys }], schemas: [{ path, views }] }. */
function contentsOf(root) {
  const tables = holders(root, 'table').map(node => ({ node, path: splitPath(node.attributes.path),
    columns: elements(node, 'column').filter(item => isName(item.attributes.name)).map(item => ({ node: item, name: item.attributes.name, expression: item.attributes.expr ?? '' })),
    keys: elements(node, 'table').map(item => ({ node: item, name: isName(item.attributes.name) ? item.attributes.name : undefined, target: splitPath(item.attributes.path),
      from: listOf(item.attributes.from), to: listOf(item.attributes.to) })) })).filter(table => table.path);
  const schemas = holders(root, 'schema').map(node => ({ node, path: splitPath(node.attributes.path),
    views: elements(node, 'view').filter(item => isName(item.attributes.name)).map(item => ({ node: item, name: item.attributes.name, query: item.attributes.query ?? '' })) })).filter(schema => schema.path);
  return { tables, schemas };
}

const NOUNS = { key: 'virtual foreign key', column: 'virtual column', view: 'virtual view' };
/** What is wrong with a part, as a sentence, or nothing. */
function problemOf(kind, part, taken = []) {
  if (kind === 'key') {
    if (part.name !== undefined && part.name !== '' && !isName(part.name)) return 'Enter a shorter name without control characters.';
    if (!part.target) return 'Choose a target table for the virtual foreign key.';
    const { from = [], to = [] } = part;
    if (!from.length) return 'Add at least one column to the virtual foreign key.';
    if (from.length !== to.length || ![...from, ...to].every(isName)) return 'Choose a column and a target column in every line of the virtual foreign key.';
    if ([...from, ...to].some(name => name.includes(','))) return 'A column with a comma in its name cannot be part of a virtual foreign key.';
    if (new Set(from.map(fold)).size !== from.length || new Set(to.map(fold)).size !== to.length) return 'Every column can stand only once on each side of a virtual foreign key.';
  } else {
    if (!isName(part.name)) return `Enter a name for the ${NOUNS[kind]}.`;
    const text = kind === 'column' ? part.expression : part.query;
    if (typeof text !== 'string' || !text.trim()) return kind === 'column' ? 'Enter an expression for the virtual column.' : 'Enter a query for the virtual view.';
    if (text.length > LIMITS.expression) return 'This text is longer than 32,768 characters.';
  }
  if (part.name && taken.some(name => name && same(name, part.name))) return `There is already a ${NOUNS[kind]} named ${part.name}.`;
  return undefined;
}

const attributesOf = (kind, part) => kind === 'key' ? { path: typeof part.target === 'string' ? part.target : joinPath(part.target), ...(part.name && { name: part.name }), from: part.from.join(','), to: part.to.join(',') }
  : kind === 'column' ? { name: part.name, expr: part.expression } : { name: part.name, query: part.query };
const TAGS = { key: 'table', column: 'column', view: 'view' };

/** The element of a table or schema. `make` puts one there where it is missing, beside its like. */
function holderOf(root, kind, address, exact, make) {
  const tag = kind === 'view' ? 'schema' : 'table', found = holders(root, tag).filter(node => pathMeans(node.attributes.path, address, exact));
  // The one that names most levels is meant when the file has several.
  if (found.length || !make) return found.sort((one, other) => (splitPath(other.attributes.path)?.length ?? 0) - (splitPath(one.attributes.path)?.length ?? 0))[0];
  let set = setOf(root)[0]; if (!set) root.children.push(set = element('object-set'));
  const node = element(tag, { path: pathOf(address) }), last = set.children.findLastIndex(item => item.name === tag);
  set.children.splice(last < 0 ? set.children.length : last + 1, 0, node);
  return node;
}
/** What tells one part from another in the same table: its name, and for a key without one what it says. */
const identityOf = (kind, part) => kind !== 'key' ? fold(part.name) : JSON.stringify([part.name ? fold(part.name) : '', fold(typeof part.target === 'string' ? part.target : joinPath(part.target ?? [])), part.from.map(fold), part.to.map(fold)]);
const partsIn = (holder, kind) => elements(holder, TAGS[kind]).map(node => kind === 'key'
  ? { node, name: node.attributes.name || undefined, target: splitPath(node.attributes.path) ?? [], from: listOf(node.attributes.from), to: listOf(node.attributes.to) }
  : { node, name: node.attributes.name ?? '', ...(kind === 'column' ? { expression: node.attributes.expr ?? '' } : { query: node.attributes.query ?? '' }) });

/** Drops elements that hold nothing any more. What somebody else put into one keeps it. */
function tidy(root) {
  for (const set of setOf(root)) set.children = set.children.filter(node => !['table', 'schema'].includes(node.name) || node.children.length || node.text || Object.keys(node.attributes).some(key => key !== 'path'));
}

/**
 * Changes a file: { kind: 'key' | 'column' | 'view', address, before, after }. Without `before` a part is added, without `after` it is
 * dropped. The part of before has to be there still as it was, or somebody else changed the file meanwhile.
 */
function changeExternal(root, { kind, address, before, after }, exact = false) {
  if (!TAGS[kind]) throw Error('This is no virtual object.');
  const next = structuredClone(root), isIt = part => identityOf(kind, part) === identityOf(kind, before);
  // A file can name one table in several elements. What is changed stays in its own.
  const holder = before && holders(next, kind === 'view' ? 'schema' : 'table').find(node => pathMeans(node.attributes.path, address, exact) && partsIn(node, kind).some(isIt)) || holderOf(next, kind, address, exact, after !== undefined);
  const all = holder ? partsIn(holder, kind) : [], old = before && all.find(isIt);
  if (before && !old) throw Error(`The ${NOUNS[kind]}${before.name ? ` ${before.name}` : ''} is no longer in the file. Refresh and try again.`);
  if (after) {
    // A key by the same name may stand there from DataGrip, which gives it twice; it is only refused for what is made or renamed here.
    const isRenamed = !before || fold(before.name ?? '') !== fold(after.name ?? '');
    const problem = problemOf(kind, after, isRenamed ? all.filter(part => part !== old).map(part => part.name) : []);
    if (problem) throw Error(problem);
    const attributes = attributesOf(kind, after);
    if (old) {
      const { path, name, from, to, expr, query, ...others } = old.node.attributes;
      old.node.attributes = { ...attributes, ...others };
    } else {
      const node = element(TAGS[kind], attributes);
      // Columns stand before keys, as the original writes them.
      const last = holder.children.findLastIndex(item => item.name === TAGS[kind]);
      holder.children.splice(last >= 0 ? last + 1 : kind === 'column' ? 0 : holder.children.length, 0, node);
    }
  } else if (old) holder.children.splice(holder.children.indexOf(old.node), 1);
  tidy(next);
  return next;
}

/**
 * An object got another name: { kind: 'schema' | 'table' | 'column', address, name } with the address as it was. `columns`: [[old, new]] of
 * several columns of one table that got their names at once, also from each other. Every path that means the object is
 * written again, and the columns of the keys at both ends. The expression of a virtual column and the query of a view stay as they
 * are: only their author knows what stands in them. Answers the same tree when nothing named the object.
 */
function renameExternal(root, { kind, address, name, columns: given = [[address.column, name]] }, exact = false) {
  const next = structuredClone(root), alike = exact ? (one, other) => one === other : same, newName = column => given.find(([old]) => alike(column, old))?.[1] ?? column;
  let changed = false;
  const put = (node, back, level) => { const parts = splitPath(node.attributes.path); parts[parts.length - back] = name; node.attributes.path = joinPath(parts); changed = true; return level; };
  const visit = node => {
    const isSchema = node.name === 'schema', isTable = node.name === 'table'; if (!isSchema && !isTable) return;
    const parts = splitPath(node.attributes.path); if (!parts) return;
    if (kind === 'schema') {
      // The schema of a table is one level further out than that of a <schema>.
      const own = isSchema ? parts : parts.slice(0, -1);
      if (own.length && pathMeans(own, { catalog: address.catalog, schema: address.schema }, exact)) put(node, isSchema ? 1 : 2);
    } else if (isTable && kind === 'table') { if (pathMeans(parts, address, exact)) put(node, 1); }
  };
  const columns = (node, key) => {
    const list = listOf(node.attributes[key]), renamed = list.map(newName);
    if (renamed.some((item, at) => item !== list[at])) { node.attributes[key] = renamed.join(','); changed = true; }
  };
  for (const table of holders(next, 'table')) {
    const own = pathMeans(table.attributes.path, address, exact);
    for (const key of elements(table, 'table')) {
      if (kind === 'column') { if (own) columns(key, 'from'); if (pathMeans(key.attributes.path, address, exact)) columns(key, 'to'); }
      visit(key);
    }
    visit(table);
  }
  if (kind === 'schema') for (const schema of holders(next, 'schema')) visit(schema);
  return changed ? next : root;
}

// ----- The rules by name

const LETTER = /\p{L}/u, bothCases = char => { const lower = char.toLowerCase(), upper = char.toUpperCase(); return lower === upper || lower.length !== char.length || upper.length !== char.length ? undefined : [lower, upper]; };
/**
 * A pattern of Java as a RegExp for the whole text. (?i) in the middle of a pattern counts to the end of its group there, which JavaScript
 * has no word for, so the letters behind it are written in both cases. What JavaScript cannot say is refused.
 */
function javaPattern(source) {
  let out = '', at = 0, any = false; const outer = [];
  if (typeof source !== 'string' || !source || source.length > 500) throw Error('Enter a pattern of at most 500 characters.');
  while (at < source.length) {
    const char = source[at];
    if (char === '\\') {
      const next = source[at + 1]; if (next === undefined) throw Error('The pattern ends with a backslash.');
      if (next === 'Q') { const end = source.indexOf('\\E', at + 2), text = source.slice(at + 2, end < 0 ? source.length : end); out += [...text].map(one => literal(one, any)).join(''); at = end < 0 ? source.length : end + 2; continue; }
      if (/[AzZGXhHRNxu0pPkbB]/u.test(next) && !'bB'.includes(next)) throw Error(`\\${next} cannot be used in a rule.`);
      out += /[\p{L}\p{N}]/u.test(next) ? `\\${next}` : literal(next, false); at += 2; continue;
    }
    if (char === '[') {
      let end = at + 1; if (source[end] === '^') end++; if (source[end] === ']') end++;
      while (end < source.length && source[end] !== ']') { if (source[end] === '[' || source.startsWith('&&', end)) throw Error('A class inside another one cannot be used in a rule.'); end += source[end] === '\\' ? 2 : 1; }
      if (end >= source.length) throw Error('A class of characters has no end.');
      out += classOf(source.slice(at, end + 1), any); at = end + 1; continue;
    }
    if (char === '(') {
      const flags = /^\(\?([a-zA-Z]*)(?:-([a-zA-Z]+))?([:)])/u.exec(source.slice(at));
      if (flags) {
        if (/[^i]/u.test(flags[1] + (flags[2] ?? ''))) throw Error('Only the flag i can be used in a rule.');
        const next = flags[2] ? false : flags[1] ? true : any;
        if (flags[3] === ')') any = next; else { outer.push(any); any = next; out += '(?:'; }
        at += flags[0].length; continue;
      }
      if (/^\(\?>/u.test(source.slice(at))) throw Error('A group that does not go back cannot be used in a rule.');
      outer.push(any); const lead = /^\((?:\?(?:<?[=!]|<[A-Za-z]\w*>))?/u.exec(source.slice(at))[0]; out += lead; at += lead.length; continue;
    }
    if (char === ')') { if (!outer.length) throw Error('A bracket is closed that was not opened.'); any = outer.pop(); out += char; at++; continue; }
    if ('*+?}'.includes(char) && source[at + 1] === '+') throw Error('A repetition that does not go back cannot be used in a rule.');
    if ('.*+?|^${}'.includes(char)) { out += char; at++; continue; }
    const whole = String.fromCodePoint(source.codePointAt(at)); out += literal(whole, any); at += whole.length;
  }
  if (outer.length) throw Error('A bracket of the pattern has no end.');
  try { return new RegExp(`^(?:${out})$`, 'u'); } catch { throw Error('This is not a regular expression.'); }
}
function literal(char, any) {
  const both = any && LETTER.test(char) ? bothCases(char) : undefined;
  return both ? `[${both.join('')}]` : /[\\^$.*+?()[\]{}|/]/u.test(char) ? `\\${char}` : char;
}
function classOf(text, any) {
  if (!any) return text;
  const inner = text.slice(1, -1), extra = [];
  for (const [, from, to] of inner.matchAll(/(?<!\\)(\p{L})(?:-(\p{L}))?/gu)) {
    const first = bothCases(from), last = bothCases(to ?? from); if (!first || !last) continue;
    for (const side of [0, 1]) extra.push(to ? `${first[side]}-${last[side]}` : first[side]);
  }
  return `[${inner}${extra.join('')}]`;
}

/** What the second pattern of a rule becomes for a match of the first one, as Matcher.replaceAll of Java does it. Names go in as they are, so their signs mean nothing. */
function generatedPattern(match, target) {
  let out = '';
  for (let at = 0; at < target.length; at++) {
    if (target[at] === '\\') { if (++at === target.length) throw Error('The target pattern ends with a backslash.'); out += target[at]; }
    else if (target[at] === '$') {
      const found = /^\$(?:(\d)|\{([A-Za-z]\w*)\})/u.exec(target.slice(at)); if (!found) throw Error('$ needs the number of a group behind it.');
      const value = found[1] === undefined ? match.groups?.[found[2]] : match[Number(found[1])];
      if (found[1] === undefined ? !Object.hasOwn(match.groups ?? {}, found[2]) : Number(found[1]) >= match.length) throw Error(`The column pattern has no group ${found[1] ?? found[2]}.`);
      out += [...value ?? ''].map(char => literal(char, false)).join(''); at += found[0].length - 1;
    } else out += target[at];
  }
  return out;
}

const DEFAULT_RULES = Object.freeze([Object.freeze({ column: '(.*)_(?i)id', target: '$1\\\\.(?i)id' })]);
/** Every step of a rule for an example, for the window that checks it. */
function checkRule({ column, target }, { source = '', aim = '' } = {}) {
  const steps = { column: undefined, target: undefined, source: undefined, generated: '', aim: undefined };
  let first, match;
  try { first = javaPattern(column); } catch (error) { steps.column = error.message; }
  // A match with every group empty tells whether the target asks for a group that is not there.
  try { if (!target) throw Error('Enter a target pattern.'); if (first) generatedPattern(new RegExp(`${first.source}|`, 'u').exec(''), target); }
  catch (error) { steps.target = error.message; }
  if (first) { match = first.exec(source); if (!match) steps.source = 'The column does not fit the column pattern.'; } else steps.source = steps.column;
  if (!match || steps.target) { steps.aim = steps.target ?? steps.source; return steps; }
  try { steps.generated = generatedPattern(match, target); } catch (error) { steps.target = steps.aim = error.message; return steps; }
  try { if (!javaPattern(steps.generated).test(aim)) steps.aim = 'The target does not fit the generated pattern.'; } catch (error) { steps.target = steps.aim = error.message; }
  return steps;
}

// So many comparisons are made for one schema at most, for rules whose target names no table outright.
const MOST = 400000;
/**
 * The keys the rules find: [{ table, from: [column], target, to: [column] }] of the given tables { name, columns: [{ name }] }. A column does not
 * lead to itself. A pattern that is wrong finds nothing.
 */
function relationsByName(tables, rules = DEFAULT_RULES) {
  const found = [], byName = new Map(), generated = new Map(); let left = MOST;
  for (const table of tables) byName.set(table.name, table);
  const known = rules.flatMap(rule => { try { return [{ ...rule, first: javaPattern(rule.column) }]; } catch { return []; } });
  const aims = (rule, name) => {
    const key = JSON.stringify([rule.column, rule.target, name]); if (generated.has(key)) return generated.get(key);
    const list = []; generated.set(key, list);
    try {
      const match = rule.first.exec(name); if (!match) return list;
      const text = generatedPattern(match, rule.target), pattern = javaPattern(text), plain = /^((?:[\p{L}\p{N}_ -]|\\[^\p{L}\p{N}])+?)\\\./u.exec(text)?.[1]?.replace(/\\(.)/gu, '$1');
      // The usual rule names the table outright, so only that one is looked at.
      for (const table of plain === undefined ? tables : byName.has(plain) ? [byName.get(plain)] : []) for (const column of table.columns ?? []) {
        if (left-- <= 0) return list;
        if (pattern.test(`${table.name}.${column.name}`)) list.push({ table: table.name, column: column.name });
      }
    } catch { /* A rule that is wrong finds nothing. */ }
    return list;
  };
  for (const table of tables) for (const column of table.columns ?? []) for (const rule of known) for (const aim of aims(rule, column.name)) {
    if (aim.table === table.name && aim.column === column.name) continue;
    if (!found.some(item => item.table === table.name && item.from[0] === column.name && item.target === aim.table && item.to[0] === aim.column)) found.push({ table: table.name, from: [column.name], target: aim.table, to: [aim.column] });
  }
  return found;
}

// ----- The objects of a schema with their virtual parts

const pairsOf = (from, to) => from.map((name, at) => `${fold(name)}=${fold(to[at])}`).sort().join();
/**
 * What the file and the rules say of the tables of one schema: { tables: Map(name → { columns, keys }), views }. `schema` is { catalog, schema,
 * exact, tables: [{ name, columns: [{ name }], foreignKeys }] }. A key has `missing`, a sentence, when it leads nowhere now: such a key counts
 * nowhere, its row only says why. One to another schema cannot be looked at here and has `outside`. `byName` are the keys of the rules that no
 * real key and none of the file says already.
 */
function virtualOf(root, schema, rules = DEFAULT_RULES) {
  const { catalog, schema: own, exact = false } = schema, contents = contentsOf(root), tables = new Map(), alike = exact ? (one, other) => one === other : same;
  const columnOf = (table, name) => table.columns?.find(column => column.name === name) ?? table.columns?.find(column => alike(column.name, name));
  const isRead = table => (table.columns?.length ?? 0) > 0, addressOf = name => ({ catalog, schema: own, name });
  for (const table of schema.tables) {
    const entries = contents.tables.filter(entry => pathMeans(entry.path, addressOf(table.name), exact)); if (!entries.length) continue;
    const keys = entries.flatMap(entry => entry.keys).map(({ name, target, from, to }) => {
      const key = { ...(name && { name }), target: target ?? [], from, to }, aim = target && schema.tables.find(item => pathMeans(target, addressOf(item.name), exact));
      const inside = target && (target.length < 2 || alike(target.at(-2), own ?? target.at(-2)) && (target.length < 3 || catalog === undefined || catalog === '' || alike(target.at(-3), catalog)));
      if (!target || !from.length || from.length !== to.length) key.missing = 'The key names no columns.';
      else if (!inside) key.outside = true;
      else if (!aim) key.missing = `There is no table ${target.at(-1)}.`;
      const lost = key.missing ? undefined : isRead(table) && from.find(item => !columnOf(table, item)) || undefined, lostThere = !key.missing && aim && isRead(aim) ? to.find(item => !columnOf(aim, item)) : undefined;
      if (lost) key.missing = `${table.name} has no column ${lost}.`; else if (lostThere) key.missing = `${aim.name} has no column ${lostThere}.`;
      if (aim && !key.missing) Object.assign(key, { table: aim.name, from: from.map(item => columnOf(table, item)?.name ?? item), to: to.map(item => columnOf(aim, item)?.name ?? item) });
      return key;
    });
    tables.set(table.name, { columns: entries.flatMap(entry => entry.columns).map(({ name, expression }) => ({ name, expression })), keys, byName: [] });
  }
  for (const { table: name, from, target, to } of relationsByName(schema.tables, rules)) {
    const table = schema.tables.find(item => item.name === name), said = pairsOf(from, to);
    const isReal = (table.foreignKeys ?? []).some(key => alike(key.table ?? key.referencedTable ?? '', target) && pairsOf(...realPairs(key)) === said);
    const entry = tables.get(name); if (isReal || entry?.keys.some(key => key.table === target && pairsOf(key.from, key.to) === said)) continue;
    if (!entry) tables.set(name, { columns: [], keys: [], byName: [] });
    tables.get(name).byName.push({ table: target, from, to });
  }
  return { tables, views: contents.schemas.filter(entry => pathMeans(entry.path, { catalog, schema: own }, exact)).flatMap(entry => entry.views).map(({ name, query }) => ({ name, query })) };
}
/** The columns of a real key and those they stand for. Engines write them as names or as { name, referencedColumn }. */
function realPairs({ columns = [], referenced, referencedColumns }) {
  const there = referenced ?? referencedColumns ?? [];
  return [columns.map(column => typeof column === 'string' ? column : column.name), columns.map((column, at) => (typeof column === 'string' ? there[at] : column.referencedColumn ?? there[at]) ?? '')];
}

/** The usual name of the file for a source: its letters and numbers, with a line under for everything else. */
const externalFileName = source => `external-data-${String(source).replace(/[^\p{L}\p{N}_-]+/gu, '_').slice(0, 100) || 'source'}.xml`;

module.exports = { DEFAULT_RULES, LIMITS, parseExternal, serializeExternal, splitPath, joinPath, pathOf, pathMeans, contentsOf, problemOf, changeExternal, renameExternal, javaPattern, generatedPattern, checkRule, relationsByName, virtualOf, realPairs, externalFileName };
