'use strict';

// What an XML document says about its elements, and the schemas that can be written from it: a DTD, an XML Schema and RELAX NG in
// both of its forms. A schema drawn from one document describes that document; it is a start to be completed by hand.

const { textOf } = require('./xpath');

const elements = node => node.children.filter(child => child.type === 'element');
const every = node => [node, ...elements(node).flatMap(every)];
const unique = list => [...new Set(list)];
const escaped = value => value.replace(/&/gu, '&amp;').replace(/</gu, '&lt;').replace(/"/gu, '&quot;').replace(/\n/gu, '&#10;').replace(/\t/gu, '&#9;');

// The names below one element, each with how often it stands there, in an order that fits all of the given occurrences. Where no
// order fits, the names may follow each other freely.
function contentOf(nodes) {
  const lists = nodes.map(node => elements(node)), names = unique(lists.flat().map(child => child.name)), count = new Map(names.map(name => [name, { name, min: Infinity, max: 0 }])), after = new Map(names.map(name => [name, new Set()])); let free = false;
  for (const list of lists) {
    const runs = list.map(child => child.name).filter((name, index, all) => name !== all[index - 1]); if (new Set(runs).size !== runs.length) free = true;
    runs.forEach((name, index) => { for (const later of runs.slice(index + 1)) after.get(name).add(later); });
    for (const item of count.values()) { const own = list.filter(child => child.name === item.name).length; item.min = Math.min(item.min, own); item.max = Math.max(item.max, own); }
  }
  const left = [...names], order = [];
  while (!free && left.length) { const next = left.find(name => !left.some(other => other !== name && after.get(other).has(name))); if (next === undefined) free = true; else { order.push(next); left.splice(left.indexOf(next), 1); } }
  return { free, items: (free ? names : order).map(name => { const item = count.get(name); return { name, optional: item.min === 0, many: item.max > 1 }; }) };
}

// One kind of element: its attributes, what it holds, and its texts.
function describe(nodes) {
  const attributes = unique(nodes.flatMap(node => node.attributes.map(item => item.name))).map(name => { const own = nodes.flatMap(node => node.attributes.filter(item => item.name === name)); return { name, uri: own[0].uri, local: own[0].local, required: own.length === nodes.length, values: own.map(item => item.value) }; });
  const content = contentOf(nodes), text = nodes.some(node => node.children.some(child => child.type === 'text' && child.value.trim())), leaf = !content.items.length;
  return { name: nodes[0].name, local: nodes[0].local, uri: nodes[0].uri, nodes, attributes, content, leaf, mixed: text && !leaf, values: leaf ? nodes.map(textOf) : [], child: name => nodes.flatMap(node => elements(node).filter(item => item.name === name)) };
}
// The kinds of all elements by name, each below the first that holds it.
function kindsOf(document) {
  const all = every(document.root), groups = new Map(); for (const node of all) { const list = groups.get(node.name); if (list) list.push(node); else groups.set(node.name, [node]); }
  const kinds = new Map(); const visit = name => { if (kinds.has(name)) return; const kind = describe(groups.get(name)); kinds.set(name, kind); for (const child of unique(kind.nodes.flatMap(elements).map(item => item.name))) visit(child); };
  visit(document.root.name); return [...kinds.values()];
}

// The declarations of a DTD, one per entry and without indent.
const dtdLines = document => kindsOf(document).flatMap(kind => {
  const names = unique(kind.nodes.flatMap(elements).map(item => item.name)), content = names.length ? `(${[...kind.mixed ? ['#PCDATA'] : [], ...names].join('|')})*` : '(#PCDATA)';
  const spaces = kind.nodes.flatMap(node => node.declared ?? []).map(item => ({ name: item.name, fixed: item.value })), attributes = [...new Map(spaces.map(item => [item.name, item])).values(), ...kind.attributes];
  return [{ text: `<!ELEMENT ${kind.name} ${content}>` }, ...attributes.length ? [{ text: `<!ATTLIST ${kind.name}`, more: attributes.map((item, index) => `${item.name} CDATA ${item.fixed !== undefined ? `#FIXED "${escaped(item.fixed)}"` : item.required ? '#REQUIRED' : '#IMPLIED'}${index === attributes.length - 1 ? '>' : ''}`) }] : []];
});
const dtdFile = (document, { indent = 4, encoding = 'UTF-8' } = {}) => [`<?xml version="1.0" encoding="${encoding}"?>`, ...dtdLines(document).map(item => item.more ? `${item.text}\n${item.more.map(line => ' '.repeat(indent) + line).join('\n')}` : item.text)].join('\n\n') + '\n';

const forms = [['boolean', /^(?:true|false)$/u], ['int', /^[+-]?\d{1,9}$/u], ['long', /^[+-]?\d{1,18}$/u], ['integer', /^[+-]?\d+$/u], ['decimal', /^[+-]?(?:\d+\.\d*|\.\d+|\d+)$/u], ['double', /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)[eE][+-]?\d+$/u],
  ['date', /^\d{4}-\d\d-\d\d(?:Z|[+-]\d\d:\d\d)?$/u], ['dateTime', /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)?$/u], ['time', /^\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)?$/u]];
const typeOf = (values, smart) => smart && values.length && values.every(value => value.trim()) ? forms.find(([, form]) => values.every(value => form.test(value.trim())))?.[0] ?? 'string' : 'string';
// Texts that repeat among a few values are listed; numbers and dates are not.
const listed = (values, type, limit) => { const own = unique(values); return type === 'string' && values.length > 1 && own.length > 1 && own.length <= limit && own.length < values.length ? own : undefined; };

const designs = ['types', 'nested', 'elements'];
// An XML Schema. `design`: named types with local elements, everything nested, or global elements with local types.
function xsdFile(document, { design = 'types', smart = false, limit = 10, indent = 2, encoding = 'UTF-8' } = {}) {
  if (!designs.includes(design)) throw Error('This design of a schema is not known.');
  const out = [], pad = level => ' '.repeat(indent * level), put = (level, text) => out.push(pad(level) + text), space = document.root.uri, own = space ? 'own:' : '', foreign = node => node.uri !== space, names = new Map(), pending = [];
  const occurs = ({ optional, many }) => `${optional ? ' minOccurs="0"' : ''}${many ? ' maxOccurs="unbounded"' : ''}`;
  const simple = (level, head, values) => { const type = typeOf(values, smart), list = listed(values, type, limit); if (!list) { put(level, `${head.replace(/ name="[^"]*"/u, name => `${name} type="xs:${type}"`)}/>`); return; } put(level, `${head}>`); enumeration(level + 1, list); put(level, `</${/^<(\S+)/u.exec(head)[1]}>`); };
  const enumeration = (level, list) => { put(level, '<xs:simpleType>'); put(level + 1, '<xs:restriction base="xs:string">'); for (const value of list) put(level + 2, `<xs:enumeration value="${escaped(value)}"/>`); put(level + 1, '</xs:restriction>'); put(level, '</xs:simpleType>'); };
  const attributes = (level, kind) => { for (const item of kind.attributes.filter(item => !item.uri)) simple(level, `<xs:attribute name="${item.name}"${item.required ? ' use="required"' : ''}`, item.values); if (kind.attributes.some(item => item.uri)) put(level, '<xs:anyAttribute namespace="##other" processContents="lax"/>'); };
  const body = (level, kind) => {
    if (kind.leaf) { put(level, '<xs:simpleContent>'); put(level + 1, `<xs:extension base="xs:${typeOf(kind.values, smart)}">`); attributes(level + 2, kind); put(level + 1, '</xs:extension>'); put(level, '</xs:simpleContent>'); return; }
    const { free, items } = kind.content, others = items.filter(item => foreign(kind.child(item.name)[0])), mine = items.filter(item => !others.includes(item)), loose = free || others.length > 0;
    put(level, loose ? '<xs:choice minOccurs="0" maxOccurs="unbounded">' : '<xs:sequence>');
    for (const item of mine) element(level + 1, describe(kind.child(item.name)), loose ? '' : occurs(item)); if (others.length) put(level + 1, '<xs:any namespace="##other" processContents="lax"/>');
    put(level, loose ? '</xs:choice>' : '</xs:sequence>'); attributes(level, kind);
  };
  const plain = kind => kind.leaf && !kind.attributes.length;
  const complex = (level, kind, name = '') => { put(level, `<xs:complexType${name ? ` name="${name}"` : ''}${kind.mixed ? ' mixed="true"' : ''}>`); body(level + 1, kind); put(level, '</xs:complexType>'); };
  const element = (level, kind, more) => {
    if (design === 'elements') { put(level, `<xs:element ref="${own}${kind.local}"${more}/>`); return; }
    if (plain(kind)) { simple(level, `<xs:element name="${kind.local}"${more}`, kind.values); return; }
    if (design === 'nested') { put(level, `<xs:element name="${kind.local}"${more}>`); complex(level + 1, kind); put(level, '</xs:element>'); return; }
    // All elements of a name share one type.
    if (!names.has(kind.name)) { names.set(kind.name, `${kind.local}Type`); pending.push(kind.name); } put(level, `<xs:element name="${kind.local}" type="${own}${names.get(kind.name)}"${more}/>`);
  };
  out.push(`<?xml version="1.0" encoding="${encoding}"?>`, `<xs:schema${space ? ' attributeFormDefault="unqualified"' : ''} elementFormDefault="qualified"${space ? ` targetNamespace="${escaped(space)}" xmlns:own="${escaped(space)}"` : ''} xmlns:xs="http://www.w3.org/2001/XMLSchema">`);
  const kinds = kindsOf(document), byName = new Map(kinds.map(kind => [kind.name, kind]));
  if (design === 'elements') for (const kind of kinds.filter(kind => !foreign(kind))) { if (plain(kind)) simple(1, `<xs:element name="${kind.local}"`, kind.values); else { put(1, `<xs:element name="${kind.local}">`); complex(2, kind); put(1, '</xs:element>'); } }
  else { element(1, design === 'nested' ? describe([document.root]) : byName.get(document.root.name), ''); while (pending.length) { const name = pending.shift(); complex(1, byName.get(name), names.get(name)); } }
  out.push('</xs:schema>'); return out.join('\n') + '\n';
}

// RELAX NG: one named pattern per kind of element. Names of other namespaces keep their prefix, which the grammar declares.
const prefixesOf = document => [...new Map(every(document.root).flatMap(node => [...node.prefix ? [[node.prefix, node.uri]] : [], ...node.attributes.filter(item => item.prefix && item.prefix !== 'xml').map(item => [item.prefix, item.uri])])).entries()];
const occurrence = ({ optional, many }) => many ? optional ? 'zeroOrMore' : 'oneOrMore' : optional ? 'optional' : '';
function rngFile(document, { indent = 4, encoding = 'UTF-8' } = {}) {
  const out = [], put = (level, text) => out.push(' '.repeat(indent * level) + text), kinds = kindsOf(document), space = kinds.find(kind => !kind.nodes[0].prefix)?.uri ?? '', label = name => name.replace(':', '.'), within = (level, tag, text) => { if (!tag) { put(level, text); return; } put(level, `<${tag}>`); put(level + 1, text); put(level, `</${tag}>`); };
  out.push(`<?xml version="1.0" encoding="${encoding}"?>`, `<grammar${space ? ` ns="${escaped(space)}"` : ''}${prefixesOf(document).map(([prefix, uri]) => ` xmlns:${prefix}="${escaped(uri)}"`).join('')} xmlns="http://relaxng.org/ns/structure/1.0" datatypeLibrary="http://www.w3.org/2001/XMLSchema-datatypes">`);
  put(1, '<start>'); put(2, `<ref name="${label(document.root.name)}"/>`); put(1, '</start>');
  for (const kind of kinds) {
    put(1, `<define name="${label(kind.name)}">`); put(2, `<element name="${kind.name}">`);
    for (const item of kind.attributes) { const level = item.required ? 3 : 4; if (!item.required) put(3, '<optional>'); const type = typeOf(item.values, true); if (type === 'string') put(level, `<attribute name="${item.name}"/>`); else { put(level, `<attribute name="${item.name}">`); put(level + 1, `<data type="${type}"/>`); put(level, '</attribute>'); } if (!item.required) put(3, '</optional>'); }
    const { free, items } = kind.content, type = typeOf(kind.values, true);
    if (kind.leaf) put(3, kind.values.some(value => value) ? type === 'string' ? '<text/>' : `<data type="${type}"/>` : '<empty/>');
    else {
      let level = 3; if (kind.mixed) put(level++, '<mixed>'); if (free) { put(level, '<zeroOrMore>'); if (items.length > 1) { put(level + 1, '<choice>'); level++; } level++; }
      for (const item of items) within(level, free ? '' : occurrence(item), `<ref name="${label(item.name)}"/>`);
      if (free) { level--; if (items.length > 1) { put(level, '</choice>'); level--; } put(level, '</zeroOrMore>'); } if (kind.mixed) put(3, '</mixed>');
    }
    put(2, '</element>'); put(1, '</define>');
  }
  out.push('</grammar>'); return out.join('\n') + '\n';
}
const compactWords = new Set(['attribute', 'default', 'datatypes', 'div', 'element', 'empty', 'external', 'grammar', 'include', 'inherit', 'list', 'mixed', 'namespace', 'notAllowed', 'parent', 'start', 'string', 'text', 'token']);
function rncFile(document, { indent = 4, width = 120 } = {}) {
  const kinds = kindsOf(document), space = kinds.find(kind => !kind.nodes[0].prefix)?.uri ?? '', label = name => { const own = name.replace(':', '.'); return compactWords.has(own) ? `\\${own}` : own; }, quote = value => `"${value.replace(/"/gu, '\\x{22}')}"`, signs = { zeroOrMore: '*', oneOrMore: '+', optional: '?', '': '' };
  const data = values => { const type = typeOf(values, true); return type === 'string' ? 'text' : `xsd:${type}`; };
  const parts = kinds.map(kind => {
    const { free, items } = kind.content, held = kind.leaf ? [kind.values.some(value => value) ? data(kind.values) : 'empty'] : free ? [items.length > 1 ? `(${items.map(item => label(item.name)).join(' | ')})*` : `${label(items[0].name)}*`] : items.map(item => label(item.name) + signs[occurrence(item)]);
    const list = [...kind.attributes.map(item => `attribute ${item.name} { ${data(item.values)} }${item.required ? '' : '?'}`), ...kind.mixed ? [`mixed { ${held.join(', ')} }`] : held.length === 1 && held[0] === 'empty' && kind.attributes.length ? [] : held], line = `${label(kind.name)} = element ${kind.name} { ${list.join(', ')} }`;
    return line.length <= width ? line : `${label(kind.name)} =\n${' '.repeat(indent)}element ${kind.name} {\n${list.map(item => ' '.repeat(indent * 2) + item).join(',\n')}\n${' '.repeat(indent)}}`;
  });
  const heads = [...space ? [`default namespace = ${quote(space)}`] : [], ...prefixesOf(document).map(([prefix, uri]) => `namespace ${prefix} = ${quote(uri)}`)];
  return [...heads, ...heads.length ? [''] : [], `start = ${label(document.root.name)}`, ...parts].join('\n') + '\n';
}

module.exports = { describe, dtdFile, dtdLines, kindsOf, rncFile, rngFile, xsdFile };
