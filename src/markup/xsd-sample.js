'use strict';

// Reads an XML Schema with the files it includes and writes a document that fits it: every element and attribute once, with a
// comment where the schema leaves a choice. Values are the plainest ones their type allows.

const { readXml } = require('./xml-tree');

const XSD = 'http://www.w3.org/2001/XMLSchema';
const parts = (node, ...names) => node ? node.children.filter(child => child.type === 'element' && child.uri === XSD && (!names.length || names.includes(child.local))) : [];
const read = (node, name) => node?.attributes.find(item => item.name === name)?.value;
const fail = message => { throw Error(message); };

// `open(location, from)` gives `{text, path}` of a file named by the schema, or nothing.
function readSchema(text, { path = '', open = () => undefined } = {}) {
  const found = { element: new Map(), attribute: new Map(), type: new Map(), group: new Map(), attributeGroup: new Map() }, seen = new Set(), owners = new Map(); let first;
  const visit = (source, file, taken) => {
    const root = readXml(source).root; if (root.local !== 'schema' || root.uri !== XSD) fail('The file is not an XML Schema.');
    const own = read(root, 'targetNamespace') ?? taken ?? '', info = { space: own, root, elements: read(root, 'elementFormDefault') === 'qualified', attributes: read(root, 'attributeFormDefault') === 'qualified', chameleon: taken !== undefined && read(root, 'targetNamespace') === undefined }; first ??= info;
    for (const node of parts(root)) {
      if (['include', 'redefine', 'import'].includes(node.local)) { const place = read(node, 'schemaLocation'), key = place && `${file}\n${place}`; if (!place || seen.has(key)) continue; seen.add(key); const other = open(place, file); if (other && !seen.has(other.path)) { seen.add(other.path); visit(other.text, other.path, node.local === 'import' ? undefined : own); } if (node.local !== 'redefine') continue; }
      for (const item of node.local === 'redefine' ? parts(node) : [node]) { const kind = item.local === 'complexType' || item.local === 'simpleType' ? 'type' : item.local, name = read(item, 'name'); if (found[kind] && name) { found[kind].set(`{${own}}${name}`, item); owners.set(item, info); } }
    }
  };
  seen.add(path); visit(text, path);
  // The schema file that a part stands in decides which names carry a namespace.
  const infoOf = node => { for (let now = node; now; now = now.parent) if (owners.has(now)) return owners.get(now); return first; };
  const resolve = (node, name) => { const [prefix, local] = name.includes(':') ? name.split(':') : ['', name], info = infoOf(node), uri = node.scope[prefix] ?? ''; return { uri: !uri && info.chameleon ? info.space : uri, local }; };
  return { found, info: first, infoOf, resolve };
}
const schemaElements = schema => [...schema.found.element].filter(([key]) => key.startsWith(`{${schema.info.space}}`)).map(([, node]) => read(node, 'name'));

// ----- Values

const textKinds = new Set(['string', 'normalizedString', 'token', 'anySimpleType', 'anyType', 'anyAtomicType']), limits = { byte: [-128, 127], short: [-32768, 32767], unsignedByte: [0, 255], unsignedShort: [0, 65535], nonNegativeInteger: [0], unsignedInt: [0], unsignedLong: [0], positiveInteger: [1], nonPositiveInteger: [undefined, 0], negativeInteger: [undefined, -1] };
const whole = new Set(['integer', 'int', 'long', ...Object.keys(limits)]), broken = new Set(['decimal', 'double', 'float']);
const plain = { boolean: 'true', date: '2026-01-31', dateTime: '2026-01-31T12:00:00', dateTimeStamp: '2026-01-31T12:00:00Z', time: '12:00:00', duration: 'P1D', yearMonthDuration: 'P1M', dayTimeDuration: 'P1D', gYear: '2026', gYearMonth: '2026-01', gMonth: '--01', gMonthDay: '--01-31', gDay: '---31', anyURI: 'http://example.org/', QName: 'name', Name: 'name', NCName: 'name', NMTOKEN: 'token', NMTOKENS: 'token token', language: 'en', hexBinary: '0F', base64Binary: 'AA==', ENTITY: 'name', ENTITIES: 'name', NOTATION: 'name' };

// The shortest text of a pattern as XML Schema writes it: the first of several ways, and everything optional left out.
function patternText(pattern) {
  let at = 0; const classes = { d: '0', w: 'a', s: ' ', i: 'a', c: 'a', D: 'a', W: '-', S: 'a', I: '0', C: ' ', n: '\n', r: '\r', t: '\t' };
  const escape = () => { const letter = pattern[++at]; at++; if (letter === 'p' || letter === 'P') { const end = pattern.indexOf('}', at), name = pattern.slice(at + 1, end); at = end + 1; return letter === 'P' ? '-' : name.startsWith('N') ? '0' : name === 'Lu' ? 'A' : name.startsWith('L') || name.startsWith('Is') ? 'a' : name.startsWith('P') ? '.' : name.startsWith('Z') ? ' ' : '+'; } return Object.hasOwn(classes, letter) ? classes[letter] : letter; };
  const many = () => { const sign = pattern[at]; if (sign === '?' || sign === '*') { at++; return 0; } if (sign === '+') { at++; return 1; } const found = /^\{(\d+)(?:,\d*)?\}/u.exec(pattern.slice(at)); if (!found) return 1; at += found[0].length; return Math.min(1000, Number(found[1])); };
  const within = () => { const from = at; let depth = 0; do { if (pattern[at] === '\\') at++; else if (pattern[at] === '[') depth++; else if (pattern[at] === ']') depth--; at++; } while (depth && at < pattern.length); let test; try { test = new RegExp(`^${pattern.slice(from, at).replace(/\\i/gu, '\\p{L}_:').replace(/\\c/gu, '\\p{L}\\p{N}._:-').replace(/-\[[^\]]*\]\]$/u, ']')}$`, 'u'); } catch { return 'a'; } const last = /-\[([^\]]*)\]\]$/u.exec(pattern.slice(from, at)); let not; try { not = last && new RegExp(`^[${last[1]}]$`, 'u'); } catch { not = undefined; } return [...'aA0-_. /:+abcdefghijklmnopqrstuvwxyzBCDEFGHIJKLMNOPQRSTUVWXYZ123456789!"#$%&\'()*,;<=>?@[\\]^`{|}~€é'].find(letter => test.test(letter) && !not?.test(letter)) ?? 'a'; };
  const branch = () => { let text = ''; while (at < pattern.length && pattern[at] !== '|' && pattern[at] !== ')') { let one; if (pattern[at] === '(') { at++; one = ways(); at++; } else if (pattern[at] === '[') one = within(); else if (pattern[at] === '\\') one = escape(); else { one = pattern[at] === '.' ? 'a' : String.fromCodePoint(pattern.codePointAt(at)); at += one.length; } text += one.repeat(many()); } return text; };
  const ways = () => { const text = branch(); while (pattern[at] === '|') { at++; branch(); } return text; };
  return ways();
}

function sampleValue(schema, type, ids = { next: 1 }) {
  const facets = {}, values = []; let patterns, base = type, name;
  for (let depth = 0; base && depth < 30; depth++) {
    if (base.builtin) { name = base.builtin; break; }
    const { node } = base, inner = parts(node, 'restriction', 'list', 'union')[0]; if (!inner) { name = 'string'; break; }
    if (inner.local === 'list') { const item = typeAt(schema, inner, 'itemType'), one = sampleValue(schema, item, ids); return Array(Math.max(1, Math.min(50, Number(facets.length ?? facets.minLength ?? 2)))).fill(one).join(' '); }
    if (inner.local === 'union') { const first = read(inner, 'memberTypes')?.trim().split(/\s+/u)[0]; base = first ? named(schema, inner, first) : { node: parts(inner, 'simpleType')[0] }; continue; }
    for (const item of parts(inner)) { const value = read(item, 'value'); if (value === undefined) continue; if (item.local === 'enumeration') { if (!facets.listed) values.push(value); } else if (item.local !== 'pattern') facets[item.local] ??= value; }
    if (values.length) facets.listed = true; patterns ??= parts(inner, 'pattern').map(item => read(item, 'value')).find(value => value !== undefined); base = typeAt(schema, inner, 'base');
  }
  if (values.length) return values[0]; if (patterns !== undefined) return patternText(patterns);
  const least = facets.minInclusive ?? facets.minExclusive, most = facets.maxInclusive ?? facets.maxExclusive;
  if (whole.has(name) || broken.has(name)) {
    const step = broken.has(name) && name !== 'integer' ? 0.5 : 1, [low, high] = limits[name] ?? [], from = least === undefined ? low : Number(least) + (facets.minInclusive === undefined ? step : 0), to = most === undefined ? high : Number(most) - (facets.maxInclusive === undefined ? step : 0);
    let value = broken.has(name) && facets.fractionDigits !== '0' ? 1.5 : 1; if (from !== undefined && value < from) value = from; if (to !== undefined && value > to) value = to; return String(value);
  }
  if (least !== undefined && !textKinds.has(name)) return least; if (most !== undefined && !textKinds.has(name)) return most; if (name === 'ID') return `id${ids.next++}`; if (name === 'IDREF' || name === 'IDREFS') return 'id1'; if (Object.hasOwn(plain, name)) return plain[name];
  const size = Number(facets.length ?? 0), min = size || Number(facets.minLength ?? 0), max = size || Number(facets.maxLength ?? Infinity); return 'string'.repeat(Math.max(1, Math.ceil(Math.min(min, 10000) / 6))).slice(0, Math.max(min, Math.min(max, 6)));
}

// ----- Types

const named = (schema, node, name) => { const { uri, local } = schema.resolve(node, name); if (uri === XSD || uri === 'http://www.w3.org/XML/1998/namespace') return { builtin: local }; const type = schema.found.type.get(`{${uri}}${local}`); return type ? { node: type } : fail(`The type ${name} is not declared.`); };
const typeAt = (schema, node, label) => { const name = read(node, label); if (name) return named(schema, node, name); const own = parts(node, 'simpleType', 'complexType')[0]; return own ? { node: own } : { builtin: node.local === 'element' ? 'anyType' : 'anySimpleType' }; };
const isComplex = type => type.node?.local === 'complexType';
const target = (schema, kind, node) => { const name = read(node, 'ref'); if (!name) return node; const { uri, local } = schema.resolve(node, name); return schema.found[kind].get(`{${uri}}${local}`) ?? (uri === 'http://www.w3.org/XML/1998/namespace' ? undefined : fail(`${name} is not declared.`)); };

// What a complex type holds, with what it takes from the types below it.
function shapeOf(schema, node, depth = 0) {
  if (depth > 30) fail('A type builds on itself.');
  const inner = parts(node, 'simpleContent', 'complexContent')[0], step = inner && parts(inner, 'extension', 'restriction')[0], holder = step ?? node, base = step && typeAt(schema, step, 'base'), below = base && isComplex(base) ? shapeOf(schema, base.node, depth + 1) : undefined;
  const own = new Map(below?.attributes), take = (from, level = 0) => { for (const item of parts(from, 'attribute', 'attributeGroup')) { if (item.local === 'attributeGroup') { if (level < 20) take(target(schema, 'attributeGroup', item), level + 1); continue; } const real = target(schema, 'attribute', item), key = read(item, 'ref') ?? read(item, 'name'); if (read(item, 'use') === 'prohibited') own.delete(key); else own.set(key, { item, real }); } }; take(holder);
  const content = parts(holder, 'sequence', 'choice', 'all', 'group'), particles = step?.local === 'extension' ? [...below?.particles ?? [], ...content] : content;
  return { attributes: own, particles, mixed: (inner ? read(inner, 'mixed') ?? read(node, 'mixed') : read(node, 'mixed')) === 'true' || step?.local === 'extension' && below?.mixed === true, value: inner?.local === 'simpleContent' ? below?.value ?? (step.local === 'restriction' && parts(step, 'simpleType')[0] ? { node: parts(step, 'simpleType')[0] } : base) : undefined };
}

const clean = (value, quote) => value.replace(/&/gu, '&amp;').replace(/</gu, '&lt;').replace(/>/gu, '&gt;').replace(quote ? /"/gu : /$^/gu, '&quot;');

function sampleDocument(schema, name, { indent = 2 } = {}) {
  const { space } = schema.info, start = schema.found.element.get(`{${space}}${name}`) ?? fail(`The schema has no element ${name}.`), lines = [], spaces = new Map(), ids = { next: 1 }, pad = level => ' '.repeat(indent * level); let count = 0;
  const prefixOf = uri => { if (!uri) return ''; if (!spaces.has(uri)) { const given = Object.entries(schema.info.root.scope).find(([prefix, value]) => value === uri && prefix && prefix !== 'xml')?.[0]; let own = given ?? 'ns'; for (let next = 2; [...spaces.values()].includes(own); next++) own = `${given ?? 'ns'}${next}`; spaces.set(uri, own); } return `${spaces.get(uri)}:`; };
  const note = (level, text) => lines.push(`${pad(level)}<!--${text}-->`), bounds = node => { const max = read(node, 'maxOccurs') ?? '1'; return { min: Number(read(node, 'minOccurs') ?? 1), max: max === 'unbounded' ? Infinity : Number(max) }; };
  const occurs = (level, node) => { const { min, max } = bounds(node); if (max === 1) { if (!min) note(level, 'May be left out:'); } else note(level, max === Infinity ? `${min} or more times:` : min === max ? `${min} times:` : `${min} to ${max} times:`); return Math.min(Math.max(min, 1), 50); };
  const element = (level, node, stack) => {
    if (++count > 20_000) fail('The document for this schema would be too large.');
    let real = target(schema, 'element', node); if (read(real, 'abstract') === 'true') { const info = schema.infoOf(real), key = `{${info.space}}${read(real, 'name')}`; real = [...schema.found.element.values()].find(item => { const group = read(item, 'substitutionGroup'); if (!group || read(item, 'abstract') === 'true') return false; const { uri, local } = schema.resolve(item, group); return `{${uri}}${local}` === key; }) ?? real; }
    const info = schema.infoOf(real), top = real.parent.local === 'schema' || real.parent.local === 'redefine', label = `${prefixOf(top || (read(real, 'form') ?? (info.elements ? 'qualified' : '')) === 'qualified' ? info.space : '')}${read(real, 'name')}`, type = typeAt(schema, real, 'type'), line = lines.length, given = read(real, 'fixed') ?? read(real, 'default'); lines.push('');
    let head = `<${label}`, inside;
    if (isComplex(type)) {
      const shape = shapeOf(schema, type.node);
      for (const { item, real: other } of shape.attributes.values()) { const own = read(item, 'name') ?? read(item, 'ref'), from = other && schema.infoOf(other), global = !!read(item, 'ref'), tag = other && (global || (read(other, 'form') ?? (from.attributes ? 'qualified' : '')) === 'qualified') ? `${prefixOf(from.space)}${read(other, 'name')}` : own, value = read(item, 'fixed') ?? read(item, 'default') ?? (other ? read(other, 'fixed') ?? read(other, 'default') ?? sampleValue(schema, typeAt(schema, other, 'type'), ids) : own === 'xml:lang' ? 'en' : 'string'); head += ` ${tag}="${clean(value, true)}"`; }
      if (shape.value) inside = given ?? sampleValue(schema, shape.value, ids);
      else if (!stack.includes(type.node)) { const below = [...stack, type.node]; if (shape.mixed) lines.push(`${pad(level + 1)}text`); for (const item of shape.particles) particle(level + 1, item, below); if (shape.mixed && lines.length > line + 2) lines.push(`${pad(level + 1)}text`); }
    } else inside = given ?? sampleValue(schema, type, ids);
    if (lines.length > line + 1) { lines[line] = `${pad(level)}${head}>`; lines.push(`${pad(level)}</${label}>`); } else lines[line] = `${pad(level)}${head}${inside ? `>${clean(inside)}</${label}>` : '/>'}`;
  };
  const particle = (level, node, stack, groups = 0) => {
    if (read(node, 'maxOccurs') === '0') return; if (groups > 30) fail('A group builds on itself.');
    if (node.local === 'element') { const times = occurs(level, node); for (let turn = 0; turn < times; turn++) element(level, node, stack); return; }
    if (node.local === 'any') { occurs(level, node); note(level, 'Any elements may stand here'); return; }
    if (node.local === 'group') { const { min, max } = bounds(node); if (min !== 1 || max !== 1) occurs(level, node); for (const item of parts(target(schema, 'group', node), 'sequence', 'choice', 'all')) particle(level, item, stack, groups + 1); return; }
    const inner = parts(node, 'element', 'sequence', 'choice', 'group', 'any'), { min, max } = bounds(node); if (!inner.length) return; if (min !== 1 || max !== 1) occurs(level, node); if (node.local === 'choice' && inner.length > 1) note(level, `Choose one of the next ${inner.length}:`);
    for (const item of inner) particle(level, item, stack, groups + 1);
  };
  element(0, start, []); const declared = [...spaces].map(([uri, prefix]) => ` xmlns:${prefix}="${clean(uri, true)}"`).join(''); lines[0] = lines[0].replace(/^<[^\s/>]+/u, tag => tag + declared);
  return lines.join('\n') + '\n';
}

module.exports = { patternText, readSchema, sampleDocument, schemaElements };
