'use strict';

// XPath 1.0 over the tree of xml-tree.js. A name without a prefix stands for elements written without one, also where the document
// has a default namespace. Variables and the namespace axis are not known.

const axes = new Set(['ancestor', 'ancestor-or-self', 'attribute', 'child', 'descendant', 'descendant-or-self', 'following', 'following-sibling', 'parent', 'preceding', 'preceding-sibling', 'self']);
const kinds = new Set(['comment', 'text', 'processing-instruction', 'node']), word = /[\p{L}_][\p{L}\p{N}\p{M}_.·-]*/u.source;
const shape = new RegExp(`\\s*(?:(\\d+(?:\\.\\d*)?|\\.\\d+)|"([^"]*)"|'([^']*)'|(\\.\\.|::|//|!=|<=|>=|[()[\\].@,/|+=<>*$-])|(${word}(?::(?:${word}|\\*))?))`, 'uy');

class XPathProblem extends Error { constructor(message, at) { super(message); this.name = 'XPathProblem'; this.at = at; } }

function tokens(text) {
  const list = []; shape.lastIndex = 0;
  while (text.slice(shape.lastIndex).trim()) {
    const from = shape.lastIndex, found = shape.exec(text); if (!found) throw new XPathProblem(`"${text.slice(from).trim().slice(0, 12)}" does not belong in an XPath expression`, from);
    const at = shape.lastIndex - found[0].trimStart().length, before = list.at(-1), operand = before && !['@', '::', '(', '[', ',', 'operator'].includes(before.kind === 'sign' ? before.value : before.kind);
    if (found[1] !== undefined) list.push({ kind: 'number', value: Number(found[1]), at });
    else if (found[2] !== undefined || found[3] !== undefined) list.push({ kind: 'text', value: found[2] ?? found[3], at });
    else if (found[4]) {
      const value = found[4];
      if (value === '*') list.push(operand ? { kind: 'operator', value, at } : { kind: 'name', value, at });
      else list.push({ kind: ['/', '//', '|', '+', '-', '=', '!=', '<', '<=', '>', '>='].includes(value) ? 'operator' : 'sign', value, at });
    } else if (operand && ['and', 'or', 'mod', 'div'].includes(found[5])) list.push({ kind: 'operator', value: found[5], at });
    else {
      // A name before :: is an axis, and "child::a" must not be read as the name "child:…".
      list.push({ kind: 'name', value: found[5], at });
    }
  }
  return list;
}

function parseXPath(text) {
  const list = tokens(text); let at = 0; if (!list.length) throw new XPathProblem('The expression is empty', 0);
  const fail = message => { throw new XPathProblem(message, list[at]?.at ?? text.length); };
  const is = (value, kind) => list[at]?.value === value && list[at].kind !== 'text' && (!kind || list[at].kind === kind), take = value => is(value) ? (at++, true) : false, need = value => { if (!take(value)) fail(`"${value}" is missing here`); };
  const predicates = () => { const all = []; while (take('[')) { all.push(either()); need(']'); } return all; };
  const step = () => {
    if (take('..')) return { axis: 'parent', test: { kind: 'node' }, filters: [] }; if (take('.')) return { axis: 'self', test: { kind: 'node' }, filters: [] };
    let axis = 'child'; if (take('@')) axis = 'attribute'; else if (list[at + 1]?.value === '::' && list[at].kind === 'name') { axis = list[at].value; if (!axes.has(axis)) fail(`The axis ${axis} is not known`); at += 2; }
    const token = list[at]; if (token?.kind !== 'name') fail('The name of an element is missing'); at++; let test;
    if (kinds.has(token.value) && is('(')) { at++; test = { kind: token.value }; if (token.value === 'processing-instruction' && list[at]?.kind === 'text') test.name = list[at++].value; need(')'); } else { const cut = token.value.indexOf(':'); test = { kind: 'name', prefix: cut < 0 ? '' : token.value.slice(0, cut), local: token.value.slice(cut + 1), at: token.at }; }
    return { axis, test, filters: predicates() };
  };
  const deep = () => ({ axis: 'descendant-or-self', test: { kind: 'node' }, filters: [] });
  const steps = first => { const all = [...first ? [first] : [step()]]; for (;;) { if (take('//')) all.push(deep(), step()); else if (take('/')) all.push(step()); else return all; } };
  const begins = () => { const token = list[at]; return token && (token.kind === 'name' || token.kind === 'sign' && ['.', '..', '@'].includes(token.value)); };
  const path = () => {
    const token = list[at]; if (!token) fail('The expression ends too early');
    if (take('//')) return { kind: 'path', root: true, steps: [deep(), ...steps()] }; if (take('/')) return { kind: 'path', root: true, steps: begins() ? steps() : [] };
    let first;
    if (token.kind === 'number' || token.kind === 'text') { at++; first = { kind: 'value', value: token.value }; }
    else if (take('(')) { first = either(); need(')'); }
    else if (token.kind === 'name' && list[at + 1]?.value === '(' && !kinds.has(token.value)) {
      at += 2; const given = []; if (!take(')')) { do given.push(either()); while (take(',')); need(')'); }
      const own = calls[token.value]; if (!own) { at = list.indexOf(token); fail(`The function ${token.value}() is not known`); } if (given.length < own[0] || given.length > own[1]) { at = list.indexOf(token); fail(`${token.value}() takes another number of values`); } first = { kind: 'call', name: token.value, given };
    } else if (is('$')) fail('Variables are not known here');
    if (!first) { if (!begins()) fail(`"${token.value}" does not belong here`); return { kind: 'path', steps: steps() }; }
    const filters = predicates(); if (filters.length) first = { kind: 'filter', from: first, filters };
    if (take('//')) return { kind: 'path', from: first, steps: [deep(), ...steps()] }; if (take('/')) return { kind: 'path', from: first, steps: steps() };
    return first;
  };
  const binary = (inner, signs) => { const next = () => { let left = inner(); while (list[at]?.kind === 'operator' && signs.includes(list[at].value)) { const sign = list[at++].value; left = { kind: 'both', sign, left, right: inner() }; } return left; }; return next; };
  const union = binary(path, ['|']), minus = () => take('-') ? { kind: 'minus', value: minus() } : union(), either = (...levels) => levels.length ? undefined : whole();
  const whole = [['*', 'div', 'mod'], ['+', '-'], ['<', '<=', '>', '>='], ['=', '!='], ['and'], ['or']].reduce((inner, signs) => binary(inner, signs), minus);
  const tree = whole(); if (at < list.length) fail(`"${list[at].value}" does not belong here`);
  return tree;
}

const textOf = node => node.type === 'element' || node.type === 'document' ? node.children.map(child => child.type === 'comment' || child.type === 'instruction' ? '' : textOf(child)).join('') : node.value;
const asText = value => Array.isArray(value) ? value.length ? textOf(value[0]) : '' : typeof value === 'number' ? Object.is(value, -0) ? '0' : String(value) : String(value);
const asNumber = value => typeof value === 'number' ? value : typeof value === 'boolean' ? Number(value) : /^\s*-?(?:\d+(?:\.\d*)?|\.\d+)\s*$/u.test(asText(value)) ? Number(asText(value)) : NaN;
const asTruth = value => Array.isArray(value) ? value.length > 0 : typeof value === 'number' ? !!value : typeof value === 'string' ? value.length > 0 : value;
const blanks = text => text.trim().replace(/[ \t\r\n]+/gu, ' '), first = (given, at) => given.length ? given[0][0] : at.node, one = (given, at) => given.length ? asText(given[0]) : textOf(at.node);
const round = value => Number.isFinite(value) ? Math.floor(value + 0.5) : value;
// The fewest and the most values a function takes, and what it does with them.
const calls = Object.assign(Object.create(null), {
  last: [0, 0, (_, at) => at.size], position: [0, 0, (_, at) => at.position], count: [1, 1, ([nodes]) => set(nodes).length], id: [1, 1, ([value], at) => { const ids = new Set((Array.isArray(value) ? value.map(textOf).join(' ') : asText(value)).split(/\s+/u)); return all(top(at.node)).filter(node => node.type === 'element' && node.attributes.some(item => (item.name === 'id' || item.name === 'xml:id') && ids.has(item.value))); }],
  'local-name': [0, 1, (given, at) => first(given, at)?.local ?? ''], 'namespace-uri': [0, 1, (given, at) => first(given, at)?.uri ?? ''], name: [0, 1, (given, at) => { const node = first(given, at); return node && ['element', 'attribute', 'instruction'].includes(node.type) ? node.name : ''; }],
  string: [0, 1, one], concat: [2, 99, given => given.map(asText).join('')], 'starts-with': [2, 2, ([a, b]) => asText(a).startsWith(asText(b))], contains: [2, 2, ([a, b]) => asText(a).includes(asText(b))],
  'substring-before': [2, 2, ([a, b]) => { const found = asText(a).indexOf(asText(b)); return found < 0 ? '' : asText(a).slice(0, found); }], 'substring-after': [2, 2, ([a, b]) => { const found = asText(a).indexOf(asText(b)); return found < 0 ? '' : asText(a).slice(found + asText(b).length); }],
  substring: [2, 3, ([text, from, length]) => { const start = round(asNumber(from)), end = length === undefined ? Infinity : start + round(asNumber(length)); return [...asText(text)].filter((_, index) => index + 1 >= start && index + 1 < end).join(''); }],
  'string-length': [0, 1, (given, at) => [...one(given, at)].length], 'normalize-space': [0, 1, (given, at) => blanks(one(given, at))], translate: [3, 3, ([text, from, to]) => { const source = [...asText(from)], target = [...asText(to)]; return [...asText(text)].map(letter => { const found = source.indexOf(letter); return found < 0 ? letter : target[found] ?? ''; }).join(''); }],
  boolean: [1, 1, ([value]) => asTruth(value)], not: [1, 1, ([value]) => !asTruth(value)], true: [0, 0, () => true], false: [0, 0, () => false], lang: [1, 1, ([value], at) => { const wanted = asText(value).toLowerCase(); for (let node = at.node; node; node = node.parent) { const own = node.attributes?.find(item => item.name === 'xml:lang'); if (own) return own.value.toLowerCase() === wanted || own.value.toLowerCase().startsWith(`${wanted}-`); } return false; }],
  number: [0, 1, (given, at) => asNumber(given.length ? given[0] : textOf(at.node))], sum: [1, 1, ([nodes]) => set(nodes).reduce((sum, node) => sum + asNumber(textOf(node)), 0)], floor: [1, 1, ([value]) => Math.floor(asNumber(value))], ceiling: [1, 1, ([value]) => Math.ceil(asNumber(value))], round: [1, 1, ([value]) => round(asNumber(value))],
});

function set(value) { if (!Array.isArray(value)) throw new XPathProblem('Nodes are expected here, not a value', 0); return value; }
const top = node => { let now = node; while (now.parent) now = now.parent; return now; };
const all = node => [node, ...(node.children ?? []).flatMap(all)];
const above = node => { const list = []; for (let now = node.parent; now; now = now.parent) list.push(now); return list; };
const siblings = (node, after) => { if (!node.parent || node.type === 'attribute') return []; const list = node.parent.children, at = list.indexOf(node); return after ? list.slice(at + 1) : list.slice(0, at).reverse(); };
const along = {
  self: node => [node], child: node => node.children ?? [], parent: node => node.parent ? [node.parent] : [], attribute: node => node.attributes ?? [], descendant: node => all(node).slice(1), 'descendant-or-self': all,
  ancestor: above, 'ancestor-or-self': node => [node, ...above(node)], 'following-sibling': node => siblings(node, true), 'preceding-sibling': node => siblings(node, false),
  following: node => [node, ...above(node)].flatMap(item => siblings(item, true).flatMap(all)), preceding: node => [node, ...above(node)].flatMap(item => siblings(item, false).flatMap(other => all(other).reverse())),
};
const ordered = nodes => [...new Set(nodes)].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));

function fits(node, { test, axis }, scope) {
  if (test.kind === 'node') return true; if (test.kind === 'text') return node.type === 'text'; if (test.kind === 'comment') return node.type === 'comment'; if (test.kind === 'processing-instruction') return node.type === 'instruction' && (test.name === undefined || test.name === node.name);
  if (node.type !== (axis === 'attribute' ? 'attribute' : 'element')) return false; if (test.local !== '*' && test.local !== node.local) return false;
  if (!test.prefix) return test.local === '*' || !node.prefix;
  // A prefix stands for its namespace in the root element of the document; one that only the document knows further in is compared as written.
  return Object.hasOwn(scope, test.prefix) ? scope[test.prefix] === node.uri : test.prefix === node.prefix;
}

function compare(sign, left, right) {
  const test = (a, b) => sign === '=' ? a === b : sign === '!=' ? a !== b : sign === '<' ? a < b : sign === '<=' ? a <= b : sign === '>' ? a > b : a >= b, equal = sign === '=' || sign === '!=';
  if (Array.isArray(left) && Array.isArray(right)) { const others = right.map(textOf); return left.some(node => { const own = textOf(node); return others.some(other => equal ? test(own, other) : test(asNumber(own), asNumber(other))); }); }
  if (Array.isArray(left) || Array.isArray(right)) {
    const nodes = Array.isArray(left) ? left : right, value = Array.isArray(left) ? right : left, turned = !Array.isArray(left), pair = (a, b) => turned ? test(b, a) : test(a, b);
    if (typeof value === 'boolean') return pair(equal ? nodes.length > 0 : Number(nodes.length > 0), equal ? value : Number(value));
    return nodes.some(node => equal && typeof value === 'string' ? pair(textOf(node), value) : pair(asNumber(textOf(node)), asNumber(value)));
  }
  if (!equal) return test(asNumber(left), asNumber(right));
  if (typeof left === 'boolean' || typeof right === 'boolean') return test(asTruth(left), asTruth(right)); if (typeof left === 'number' || typeof right === 'number') return test(asNumber(left), asNumber(right)); return test(asText(left), asText(right));
}

function evaluate(tree, at) {
  const choose = (nodes, filters) => filters.reduce((left, filter) => left.filter((node, index) => { const value = evaluate(filter, { ...at, node, position: index + 1, size: left.length }); return typeof value === 'number' ? value === index + 1 : asTruth(value); }), nodes);
  switch (tree.kind) {
    case 'value': return tree.value;
    case 'minus': return -asNumber(evaluate(tree.value, at));
    case 'call': return calls[tree.name][2](tree.given.map(item => evaluate(item, at)), at);
    case 'filter': return choose(ordered(set(evaluate(tree.from, at))), tree.filters);
    case 'path': {
      let now = tree.root ? [top(at.node)] : tree.from ? set(evaluate(tree.from, at)) : [at.node];
      for (const step of tree.steps) now = ordered(now.flatMap(node => choose(along[step.axis](node).filter(item => fits(item, step, at.scope)), step.filters)));
      return now;
    }
    default: {
      const { sign } = tree; if (sign === 'or') return asTruth(evaluate(tree.left, at)) || asTruth(evaluate(tree.right, at)); if (sign === 'and') return asTruth(evaluate(tree.left, at)) && asTruth(evaluate(tree.right, at));
      const left = evaluate(tree.left, at), right = evaluate(tree.right, at); if (sign === '|') return ordered([...set(left), ...set(right)]); if (['=', '!=', '<', '<=', '>', '>='].includes(sign)) return compare(sign, left, right);
      const a = asNumber(left), b = asNumber(right); return sign === '+' ? a + b : sign === '-' ? a - b : sign === '*' ? a * b : sign === 'div' ? a / b : a % b;
    }
  }
}

// The value of an expression for a document: nodes in the order of the text, a text, a number or true/false. `each` reads it as a
// pattern that is tried on every node, as in a stylesheet.
function selectXPath(document, expression, { each = false } = {}) {
  const tree = typeof expression === 'string' ? parseXPath(expression) : expression, scope = document.root.scope, from = node => ({ node, position: 1, size: 1, scope });
  if (!each) return evaluate(tree, from(document));
  return ordered([document, ...all(document).slice(1)].flatMap(node => set(evaluate(tree, from(node)))));
}

module.exports = { XPathProblem, parseXPath, selectXPath, textOf, asText };
