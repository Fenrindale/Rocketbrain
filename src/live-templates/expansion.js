'use strict';

// Fills a live template: which text it writes at a place, where its variables stand in it, and how the values that nobody wrote
// follow the ones that were written. It knows no editor.

const { evaluate, parseExpression } = require('./functions');

const FIXED = new Set(['END', 'SELECTION']);
/** "for ($TYPE$ ...": the text and the variables in their order. $$ is the sign itself. */
function piecesOf(text) {
  const pieces = []; let last = 0;
  const put = value => { if (!value) return; const before = pieces.at(-1); if (before?.text !== undefined) before.text += value; else pieces.push({ text: value }); };
  for (const match of text.matchAll(/\$([\p{L}\p{N}_]*)\$/gu)) { put(text.slice(last, match.index)); if (match[1]) pieces.push({ name: match[1] }); else put('$'); last = match.index + match[0].length; }
  put(text.slice(last)); return pieces;
}
/** The variables of a template in the order they are asked for: as they are listed, then those that only stand in the text. */
function variablesOf({ text, variables = [] }) {
  const names = [...new Set(piecesOf(text).flatMap(piece => piece.name && !FIXED.has(piece.name) ? [piece.name] : []))];
  return [...variables.filter(item => names.includes(item.name)), ...names.filter(name => !variables.some(item => item.name === name)).map(name => ({ name, expression: '', default: '', skip: false }))];
}
const read = text => { try { return parseExpression(text); } catch { return undefined; } };

/** Code moved to another indentation: its own common one goes. */
function reindented(text, indent, eol) {
  const lines = text.replace(/\r\n?/gu, '\n').split('\n'), rest = lines.slice(1).filter(line => line.trim()), common = rest.reduce((least, line) => Math.min(least, /^[ \t]*/u.exec(line)[0].length), Infinity);
  return lines.map((line, index) => index ? line.trim() ? indent + line.slice(Number.isFinite(common) ? common : 0) : '' : line.trimStart()).join(eol);
}

const PACKAGE_NAME = /(?<![\p{L}\p{N}_$.])((?:\p{Ll}[\p{L}\p{N}_]*\.)+)(\p{Lu}[\p{L}\p{N}_$]*)/gu;
/**
 * Java names without their package. known: { imports: [{ name, simple, isStatic }], types, packageName } of the file.
 * Answers the text and what has to be imported for it.
 */
function shortened(text, known, { shorten = true, staticImport = false } = {}) {
  const imports = [];
  // Texts in quotes keep what they say.
  const parts = text.split(/("(?:\\.|[^"\\\r\n])*")/u);
  const result = parts.map((part, index) => index % 2 ? part : part.replace(PACKAGE_NAME, (whole, path, simple, at) => {
    const packageName = path.slice(0, -1), name = `${packageName}.${simple}`, behind = /^\.([\p{L}_$][\p{L}\p{N}_$]*)\(/u.exec(part.slice(at + whole.length));
    if (staticImport && behind) { const item = { name: `${name}.${behind[1]}`, isStatic: true }; if (!imports.some(other => other.name === item.name)) imports.push(item); return '\u0000'; }
    if (!shorten) return whole;
    const list = known?.imports ?? [], same = [...list, ...imports].find(item => !item.isStatic && (item.simple ?? item.name.slice(item.name.lastIndexOf('.') + 1)) === simple);
    if (same ? same.name !== name : known?.types?.includes(simple) && packageName !== known.packageName) return whole;
    if (!same && packageName !== 'java.lang' && packageName !== known?.packageName && !list.some(item => item.name === `${packageName}.*`)) imports.push({ name, isStatic: false });
    return simple;
  }).replace(/\u0000\./gu, '')).join('');
  return { text: result, imports };
}

/**
 * One template at one place. env: what the functions read (functions.js), and selection: the code that is surrounded.
 * layout: { indent: of the line it stands in, unit: one step, eol }. short: what becomes of a text with Java names.
 */
class Expansion {
  constructor(template, env, { indent = '', unit = '    ', eol = '\n' } = {}, short = text => ({ text, imports: [] })) {
    this.template = template; this.env = env; this.short = short; this.imports = new Map(); this.edited = new Set(); this.values = {}; this.rows = {}; this.known = {}; this.completes = {};
    this.variables = variablesOf(template).map(item => ({ ...item, expression: read(item.expression), fallback: read(item.default) }));
    const step = line => line.replace(/^(?: {4})+/u, spaces => unit.repeat(spaces.length / 4));
    this.pieces = piecesOf(template.text).map(piece => piece.text === undefined ? piece : { text: this.take(piece.text.split('\n').map((line, index) => index ? `${indent}${step(line)}` : line).join(eol)) });
    // The code that is surrounded stands as deep as its sign.
    const at = this.pieces.findIndex(piece => piece.name === 'SELECTION');
    if (at >= 0) { const before = this.pieces.slice(0, at).map(piece => piece.text ?? '').join(''), deep = before.includes('\n') ? /^[ \t]*/u.exec(before.slice(before.lastIndexOf('\n') + 1))[0] : indent; this.values.SELECTION = reindented(env.selection ?? '', deep, eol); }
    if (!this.pieces.some(piece => piece.name === 'END')) this.pieces.push({ name: 'END' });
    this.compute();
  }
  take(text) { const { text: plain, imports } = this.short(text); for (const item of imports) this.imports.set(`${item.isStatic ? 'static ' : ''}${item.name}`, item); return plain; }
  /** Works out what nobody wrote. Several rounds, since one value may need another one that is asked for later. */
  compute() {
    for (let round = 0; round < 5; round++) {
      let changed = false;
      for (const item of this.variables) {
        if (this.edited.has(item.name) && round) continue;
        const env = { ...this.env, values: { ...this.values }, ...this.around(item.name), taken: this.variables.filter(other => other !== item && this.rows[other.name] === undefined && this.edited.has(other.name)).map(other => this.values[other.name]) };
        const result = evaluate(item.expression, env), isKnown = result?.text !== undefined && result.text !== '', rows = result?.rows?.map(row => ({ ...row, text: this.take(row.text) }));
        this.rows[item.name] = rows; this.known[item.name] = isKnown; this.completes[item.name] = result?.complete === true; if (this.edited.has(item.name)) continue;
        const value = isKnown ? this.take(result.text) : evaluate(item.fallback, env)?.text ?? ''; if (this.values[item.name] !== value) { this.values[item.name] = value; changed = true; }
      }
      if (!changed) break;
    }
    return this;
  }
  /** The text before and behind the first place of a variable. */
  around(name) { const at = this.pieces.findIndex(piece => piece.name === name), text = list => list.map(piece => piece.text ?? this.values[piece.name] ?? '').join(''); return { before: text(this.pieces.slice(0, at)), after: text(this.pieces.slice(at + 1)) }; }
  /** The variables that are asked for. */
  get stops() { return this.variables.filter(item => !(item.skip && this.known[item.name] && !this.edited.has(item.name))).map(item => item.name); }
  write(values, edited = Object.keys(values)) { for (const name of edited) this.edited.add(name); Object.assign(this.values, values); return this.compute(); }
  /** The text with the places of its variables. END is a place without a length. */
  render() {
    let text = ''; const places = [];
    for (const piece of this.pieces) { if (piece.text !== undefined) { text += piece.text; continue; } const value = piece.name === 'END' ? '' : this.values[piece.name] ?? ''; places.push({ name: piece.name, start: text.length, end: text.length + value.length }); text += value; }
    return { text, places };
  }
  /** What an editor without templates of its own understands: "${1:i}", "$0". */
  snippet() {
    const { text, places } = this.render(), order = this.stops, escape = value => value.replace(/[\\$}]/gu, '\\$&'), seen = new Set(); let result = '', last = 0;
    for (const { name, start, end } of places) {
      result += escape(text.slice(last, start)); last = end; const index = order.indexOf(name) + 1, value = text.slice(start, end);
      if (name === 'END') result += '$0'; else if (!index) result += escape(value);
      else if (seen.has(name)) result += `\${${index}}`;
      else { seen.add(name); const rows = this.rows[name]?.map(row => row.text).filter(item => !item.includes('\n')); result += rows?.length > 1 ? `\${${index}|${rows.map(item => item.replace(/[\\,|$}]/gu, '\\$&')).join(',')}|}` : `\${${index}:${escape(value)}}`; }
    }
    return result + escape(text.slice(last));
  }
}

module.exports = { Expansion, piecesOf, shortened, variablesOf };
