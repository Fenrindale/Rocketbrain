'use strict';

// JSONPath as the HTTP client's variables and scripts use it: names, quoted names, indices, slices, lists, wildcards, search in
// depth, filters and the functions at the end of a path. A path that can name one place only gives that value, others a list.

function readPath(text) {
  let at = 0; const steps = [];
  const fail = message => { throw Error(`${message} in the path ${text}`); };
  const blank = () => { while (/\s/u.test(text[at] ?? '')) at++; };
  const quoted = () => {
    const quote = text[at++]; let value = '';
    while (at < text.length && text[at] !== quote) { if (text[at] === '\\') at++; value += text[at++] ?? ''; }
    if (text[at++] !== quote) fail('A quoted name has no end');
    return value;
  };
  const word = () => { const found = /^[^\s.[\]()'",]+/u.exec(text.slice(at)); if (!found) fail('A name is missing'); at += found[0].length; return found[0]; };
  // What stands between ?( and its closing bracket; quoted text may hold brackets.
  const filter = () => {
    const start = ++at; let depth = 1;
    while (at < text.length) {
      const letter = text[at];
      if (letter === '"' || letter === "'") { quoted(); continue; }
      if (letter === '(') depth++; else if (letter === ')' && !--depth) break;
      at++;
    }
    if (depth) fail('A filter has no end');
    return readFilter(text.slice(start, at++));
  };
  const bracket = () => {
    at++; blank(); let step;
    if (text[at] === '*') { at++; step = { kind: 'all' }; }
    else if (text[at] === '?') { at++; blank(); if (text[at] !== '(') fail('A filter needs brackets'); step = { kind: 'filter', test: filter() }; }
    else {
      const items = [];
      for (;;) {
        blank();
        if (text[at] === '"' || text[at] === "'") items.push({ name: quoted() });
        else {
          const found = /^(-?\d+)?(?:\s*(:)\s*(-?\d+)?(?:\s*:\s*(-?\d+)?)?)?/u.exec(text.slice(at)); if (!found[0]) fail('An index is missing');
          at += found[0].length; const number = value => value === undefined ? undefined : Number(value);
          items.push(found[2] ? { slice: [number(found[1]), number(found[3]), number(found[4])] } : { index: Number(found[1]) });
        }
        blank(); if (text[at] !== ',') break; at++;
      }
      step = { kind: 'pick', items };
    }
    blank(); if (text[at++] !== ']') fail('A bracket has no end');
    return step;
  };
  blank(); if (text[at] === '$' || text[at] === '@') at++; else if (at < text.length && text[at] !== '[' && text[at] !== '.') steps.push({ kind: 'pick', items: [{ name: word() }] });
  while (at < text.length) {
    blank(); if (at >= text.length) break;
    if (text[at] === '[') { steps.push(bracket()); continue; }
    if (text[at] !== '.') fail(`"${text[at]}" does not belong`);
    at++;
    const deep = text[at] === '.'; if (deep) at++;
    let step;
    if (text[at] === '*') { at++; step = { kind: 'all' }; }
    else if (text[at] === '[') step = bracket();
    else { const name = word(); if (text[at] === '(') { const close = text.indexOf(')', at); if (close < 0 || text.slice(at + 1, close).trim()) fail('A function takes no values'); at = close + 1; step = { kind: 'call', name }; } else step = { kind: 'pick', items: [{ name }] }; }
    steps.push(deep ? { ...step, deep: true } : step);
  }
  return steps;
}

// A filter is a small expression of its own: paths, values, comparisons, !, && and ||.
function readFilter(text) {
  const tokens = []; let rest = text.trim();
  while (rest) {
    const found = /^(?:(&&|\|\||==|!=|<=|>=|=~|<|>|!|\(|\))|([@$](?:\.\.?[\w$-]+(?:\(\))?|\.\.?\*|\[(?:"[^"]*"|'[^']*'|[^\]"'])*\])*)|"((?:\\.|[^"\\])*)"|'((?:\\.|[^'\\])*)'|(-?\d+(?:\.\d+)?(?:e[+-]?\d+)?)|\/((?:\\.|[^/\\])+)\/([a-z]*)|(true|false|null|in|nin|contains|size|empty)\b|(\[[^\]]*\]))\s*/iu.exec(rest);
    if (!found) throw Error(`The filter "${text}" cannot be read`);
    rest = rest.slice(found[0].length);
    if (found[1]) tokens.push({ sign: found[1] });
    else if (found[2]) { const steps = readPath(found[2]), root = found[2][0] === '$'; tokens.push({ path: steps, root }); }
    else if (found[3] !== undefined || found[4] !== undefined) tokens.push({ value: (found[3] ?? found[4]).replace(/\\(.)/gu, '$1') });
    else if (found[5] !== undefined) tokens.push({ value: Number(found[5]) });
    else if (found[6] !== undefined) tokens.push({ value: new RegExp(found[6], found[7].replace(/[^imsu]/gu, '')) });
    else if (found[8]) { const name = found[8].toLowerCase(); tokens.push(['true', 'false', 'null'].includes(name) ? { value: JSON.parse(name) } : { sign: name }); }
    else tokens.push({ value: JSON.parse(found[9].replace(/'((?:[^'\\]|\\.)*)'/gu, (_, value) => JSON.stringify(value))) });
  }
  let at = 0;
  const value = token => token && 'path' in token ? (item, root) => { const found = walk([token.root ? root : item], token.path); return definite(token.path) ? found.length ? found[0] : undefined : found; } : () => token?.value;
  const compare = { '==': (a, b) => same(a, b), '!=': (a, b) => !same(a, b), '<': (a, b) => typeof a === typeof b && a < b, '<=': (a, b) => typeof a === typeof b && a <= b, '>': (a, b) => typeof a === typeof b && a > b, '>=': (a, b) => typeof a === typeof b && a >= b,
    '=~': (a, b) => b instanceof RegExp && typeof a === 'string' && b.test(a), in: (a, b) => Array.isArray(b) && b.some(item => same(a, item)), nin: (a, b) => !Array.isArray(b) || !b.some(item => same(a, item)), contains: (a, b) => Array.isArray(a) ? a.some(item => same(item, b)) : typeof a === 'string' && a.includes(String(b)),
    size: (a, b) => (Array.isArray(a) || typeof a === 'string') && a.length === b, empty: (a, b) => (Array.isArray(a) || typeof a === 'string') && (a.length === 0) === b };
  const one = () => {
    const token = tokens[at++];
    if (token?.sign === '!') { const inner = one(); return (item, root) => !inner(item, root); }
    if (token?.sign === '(') { const inner = either(); if (tokens[at++]?.sign !== ')') throw Error(`The filter "${text}" has no end`); return inner; }
    if (!token || token.sign) throw Error(`The filter "${text}" cannot be read`);
    const left = value(token), sign = tokens[at]?.sign;
    if (!sign || !Object.hasOwn(compare, sign)) return (item, root) => { const found = left(item, root); return 'path' in token ? found !== undefined && !(Array.isArray(found) && !definite(token.path) && !found.length) : !!found; };
    at++; const other = tokens[at++]; if (!other || other.sign) throw Error(`The filter "${text}" cannot be read`);
    const right = value(other); return (item, root) => compare[sign](left(item, root), right(item, root));
  };
  const both = () => { let left = one(); while (tokens[at]?.sign === '&&') { at++; const first = left, second = one(); left = (item, root) => first(item, root) && second(item, root); } return left; };
  const either = () => { let left = both(); while (tokens[at]?.sign === '||') { at++; const first = left, second = both(); left = (item, root) => first(item, root) || second(item, root); } return left; };
  const test = either(); if (at < tokens.length) throw Error(`The filter "${text}" cannot be read`);
  return test;
}

const same = (a, b) => a === b || typeof a === 'object' && typeof b === 'object' && a !== null && b !== null && JSON.stringify(a) === JSON.stringify(b);
const children = value => Array.isArray(value) ? value : value && typeof value === 'object' ? Object.values(value) : [];
// What a function made of a list is one value again.
const definite = steps => steps.slice(steps.findLastIndex(step => step.kind === 'call') + 1).every(step => !step.deep && (step.kind === 'call' || step.kind === 'pick' && step.items.length === 1 && !step.items[0].slice));
const calls = {
  length: value => Array.isArray(value) || typeof value === 'string' ? value.length : value && typeof value === 'object' ? Object.keys(value).length : undefined, size: value => calls.length(value),
  keys: value => value && typeof value === 'object' ? Object.keys(value) : undefined, sum: value => numbers(value).reduce((all, item) => all + item, 0), min: value => numbers(value).length ? Math.min(...numbers(value)) : undefined,
  max: value => numbers(value).length ? Math.max(...numbers(value)) : undefined, avg: value => numbers(value).length ? calls.sum(value) / numbers(value).length : undefined, first: value => value?.[0], last: value => value?.at?.(-1),
};
const numbers = value => (Array.isArray(value) ? value : []).filter(item => typeof item === 'number');

// Follows the steps from one or more places. A place knows its value and, through `up`, the way to it. With `leaf` a name that is
// missing at the end of the path counts as null; with `strict` a missing name is an error.
function trace(places, steps, root, { leaf = false, strict = false } = {}) {
  let now = places; const inner = (up, key, value) => ({ value, key, up }), below = place => Array.isArray(place.value) ? place.value.map((value, index) => inner(place, index, value)) : place.value && typeof place.value === 'object' ? Object.entries(place.value).map(([key, value]) => inner(place, key, value)) : [];
  for (const [index, step] of steps.entries()) {
    if (step.kind === 'call') { if (!Object.hasOwn(calls, step.name)) throw Error(`The function ${step.name}() is not known`); const one = definite(steps.slice(0, index)); if (one && !now.length) continue; now = [calls[step.name](one ? now[0].value : now.map(place => place.value))].filter(item => item !== undefined).map(value => ({ value })); continue; }
    if (step.deep) { const all = []; const visit = place => { all.push(place); for (const item of below(place)) if (item.value && typeof item.value === 'object') visit(item); }; now.forEach(visit); now = all; }
    now = now.flatMap(place => {
      const { value } = place; if (step.kind === 'all') return below(place);
      if (step.kind === 'filter') return below(place).filter(item => step.test(item.value, root));
      return step.items.flatMap(item => {
        if (item.name !== undefined) {
          if (!value || typeof value !== 'object' || Array.isArray(value)) return []; if (Object.hasOwn(value, item.name)) return [inner(place, item.name, value[item.name])]; if (leaf && index === steps.length - 1) return [inner(place, item.name, null)];
          if (strict) throw Error(`Nothing stands at ${placeText(inner(place, item.name))}`); return [];
        }
        if (!Array.isArray(value)) return []; const at = index => inner(place, index, value[index]);
        if (item.slice) { const [from, to, by = 1] = item.slice; if (by <= 0) throw Error('A slice needs a step of one or more'); return [...value.keys()].slice(from, to).filter((_, index) => index % by === 0).map(at); }
        const own = item.index < 0 ? value.length + item.index : item.index; return value[own] === undefined ? [] : [at(own)];
      });
    });
  }
  return now;
}
const walk = (values, steps, root = values[0]) => trace(values.map(value => ({ value })), steps, root).map(place => place.value);
const keyText = key => typeof key === 'number' ? `[${key}]` : `['${key.replace(/[\\']/gu, '\\$&')}']`;
const placeText = place => { let text = ''; for (let now = place; now?.up; now = now.up) text = keyText(now.key) + text; return `$${text}`; };
// The way a path would go when nothing of it is missing.
const writtenPath = steps => `$${steps.map(step => step.kind === 'call' ? `.${step.name}()` : (step.deep ? '..' : '') + (step.kind === 'all' ? '[*]' : step.kind === 'filter' ? '[?]' : step.items.length === 1 && !step.items[0].slice ? keyText(step.items[0].name ?? step.items[0].index) : '[…]')).join('')}`;

// `{found, many, value}`: `many` tells a path that can name several places, whose value is a list.
function queryPath(value, path) {
  const steps = typeof path === 'string' ? readPath(path) : path, now = walk([value], steps);
  return definite(steps) ? { found: now.length > 0, many: false, value: now[0] } : { found: now.length > 0, many: true, value: now };
}
// What a script gets: the value, the list, or null where a single place is missing.
const jsonPath = (value, path) => { const { found, many, value: result } = queryPath(typeof value === 'string' ? JSON.parse(value) : value, String(path)); return many || found ? result : null; };

// What the window for JSON paths shows: the values, or the places they stand at. `quiet` answers a path that leads nowhere with an
// empty result, `list` puts a single value into a list, `leaf` and `strict` are those of trace.
function evaluatePath(value, path, { places = false, quiet = false, list = false, leaf = false, strict = false } = {}) {
  const steps = readPath(path), one = definite(steps), root = { value }; let found;
  try { found = trace([root], steps, value, { leaf, strict }); } catch (error) { if (!quiet) throw error; found = []; }
  if (places) { if (one && !found.length && !quiet) throw Error(`Nothing stands at ${writtenPath(steps)}`); return found.map(placeText); }
  if (!one || list) { if (one && !found.length && !quiet) throw Error(`Nothing stands at ${writtenPath(steps)}`); return found.map(place => place.value); }
  if (!found.length) { if (quiet) return null; throw Error(`Nothing stands at ${writtenPath(steps)}`); } return found[0].value;
}

module.exports = { evaluatePath, jsonPath, queryPath, readPath };
