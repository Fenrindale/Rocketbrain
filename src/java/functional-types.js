'use strict';

// A piece of code as a function: the functional interfaces of the JDK that fit, and the lambda that does the same
// (docs/desktop-03260-object-refactorings.md).

const M = require('./class-members');
const { partOf, usesOf, variablesOf } = require('./object-refactorings');

const BOXED = { int: 'Integer', long: 'Long', double: 'Double', boolean: 'Boolean', char: 'Character', byte: 'Byte', short: 'Short', float: 'Float' };
const boxed = type => BOXED[type] ?? type;
const FUNCTION = 'java.util.function';
// name: the types it is made with, the types of the parameters, the type of the result, the method. T, U and R are its own.
const TYPES = Object.entries({
  Runnable: ['', '', 'void', 'run', 'java.lang'],
  BiConsumer: ['T,U', 'T,U', 'void', 'accept'], BiFunction: ['T,U,R', 'T,U', 'R', 'apply'], BiPredicate: ['T,U', 'T,U', 'boolean', 'test'], BooleanSupplier: ['', '', 'boolean', 'getAsBoolean'],
  Comparator: ['T', 'T,T', 'int', 'compare', 'java.util'],
  Consumer: ['T', 'T', 'void', 'accept'], DoubleBinaryOperator: ['', 'double,double', 'double', 'applyAsDouble'], DoubleConsumer: ['', 'double', 'void', 'accept'], DoubleFunction: ['R', 'double', 'R', 'apply'], DoublePredicate: ['', 'double', 'boolean', 'test'],
  DoubleSupplier: ['', '', 'double', 'getAsDouble'], DoubleToIntFunction: ['', 'double', 'int', 'applyAsInt'], DoubleToLongFunction: ['', 'double', 'long', 'applyAsLong'], DoubleUnaryOperator: ['', 'double', 'double', 'applyAsDouble'],
  Function: ['T,R', 'T', 'R', 'apply'], IntBinaryOperator: ['', 'int,int', 'int', 'applyAsInt'], IntConsumer: ['', 'int', 'void', 'accept'], IntFunction: ['R', 'int', 'R', 'apply'], IntPredicate: ['', 'int', 'boolean', 'test'],
  IntSupplier: ['', '', 'int', 'getAsInt'], IntToDoubleFunction: ['', 'int', 'double', 'applyAsDouble'], IntToLongFunction: ['', 'int', 'long', 'applyAsLong'], IntUnaryOperator: ['', 'int', 'int', 'applyAsInt'],
  LongBinaryOperator: ['', 'long,long', 'long', 'applyAsLong'], LongConsumer: ['', 'long', 'void', 'accept'], LongFunction: ['R', 'long', 'R', 'apply'], LongPredicate: ['', 'long', 'boolean', 'test'], LongSupplier: ['', '', 'long', 'getAsLong'],
  LongToDoubleFunction: ['', 'long', 'double', 'applyAsDouble'], LongToIntFunction: ['', 'long', 'int', 'applyAsInt'], LongUnaryOperator: ['', 'long', 'long', 'applyAsLong'],
  ObjDoubleConsumer: ['T', 'T,double', 'void', 'accept'], ObjIntConsumer: ['T', 'T,int', 'void', 'accept'], ObjLongConsumer: ['T', 'T,long', 'void', 'accept'], Predicate: ['T', 'T', 'boolean', 'test'], Supplier: ['T', '', 'T', 'get'],
  ToDoubleBiFunction: ['T,U', 'T,U', 'double', 'applyAsDouble'], ToDoubleFunction: ['T', 'T', 'double', 'applyAsDouble'], ToIntBiFunction: ['T,U', 'T,U', 'int', 'applyAsInt'], ToIntFunction: ['T', 'T', 'int', 'applyAsInt'],
  ToLongBiFunction: ['T,U', 'T,U', 'long', 'applyAsLong'], ToLongFunction: ['T', 'T', 'long', 'applyAsLong']
}).map(([name, [own, parameters, result, method, from = FUNCTION]]) => ({ name, package: from, own: own ? own.split(',') : [], parameters: parameters ? parameters.split(',') : [], result, method })).sort((a, b) => a.name < b.name ? -1 : 1);

/** The interfaces for a piece of code with these types: {name, package, method, type}[]. type: as a variable of it is declared. */
function functionalTypes(parameters, result) {
  return TYPES.flatMap(item => {
    if (item.parameters.length !== parameters.length) return [];
    const taken = new Map(), fits = (wanted, type) => {
      if (!item.own.includes(wanted)) return wanted === type;
      if (type === 'void') return false; const next = boxed(type), old = taken.get(wanted); if (old) return old === next;
      taken.set(wanted, next); return true;
    };
    if (!item.parameters.every((wanted, index) => fits(wanted, parameters[index])) || !fits(item.result, result)) return [];
    return [{ name: item.name, package: item.package, method: item.method, type: item.name + (item.own.length ? `<${item.own.map(word => taken.get(word)).join(', ')}>` : ''),
      boxed: item.parameters.map((wanted, index) => item.own.includes(wanted) && !!BOXED[parameters[index]]), isBoxed: item.own.includes(item.result) && !!BOXED[result] }];
  });
}

const CHANGES = /^(?:(?:[-+*/%&|^]|<<|>>>?)?=|\+\+|--)$/u, SAME = ['==', '!='];
/**
 * Whether an object would be taken for itself where the code means its number: beside ==, behind a cast and in remove(index).
 * from, to: the numbers of the first and the last word of the value.
 */
function needsNumber({ tokens }, from, to = from) {
  const before = tokens[from - 1]?.value, after = tokens[to + 1]?.value; if (CHANGES.test(after ?? '') || ['++', '--'].includes(before)) return false;
  return SAME.includes(before) || SAME.includes(after) || before === ')' || before === '(' && after === ')' && tokens[from - 2]?.value === 'remove';
}
const numbered = (name, end = 2) => { for (let count = end; ; count++) if (!name.taken.has(`${name.word}${count}`)) return `${name.word}${count}`; };
/**
 * What a method does, as a lambda. parameters: for each one of the method {name} in the lambda, or {value} when it is taken from around;
 * boxed: the numbers of those that are objects in the lambda. order: the parameters of the lambda. taken: the names that stand for
 * something at its place. more: other edits in the body.
 */
function lambdaText(own, member, { parameters, boxed = [], order, taken, line, more = [] }) {
  const { file } = own, { text } = file, { body } = member.node, variables = variablesOf(file, member.node), eol = M.eolOf(text), used = new Set([...taken, ...variables.map(item => item.name)]), names = new Map();
  for (const variable of variables) {
    const index = member.nameAt && member.node.parameters.findIndex(item => item.name[0] === variable.start), given = parameters[index], word = given?.name ?? variable.name; if (given?.value !== undefined) { names.set(variable.start, given.value); continue; }
    const name = taken.has(word) ? numbered({ word, taken: used }, 1) : word; used.add(name); names.set(variable.start, name);
  }
  const edits = [...more, ...variables.filter(item => item.start >= body.start && names.get(item.start) !== item.name).map(item => ({ start: item.start, end: item.end, text: names.get(item.start) }))];
  for (const item of usesOf(file, member.node, variables)) {
    if (item.start < body.start) continue;
    const index = member.node.parameters.findIndex(one => one.name[0] === item.variable.start), at = file.tokens.findIndex(token => token.start === item.start), next = `${index >= 0 && boxed[index] && parameters[index].value === undefined && needsNumber(file, at) ? '(int) '.replace('int', member.parameters[index].type) : ''}${names.get(item.variable.start)}`;
    if (next !== item.name) edits.push({ start: item.start, end: item.end, text: next });
  }
  edits.sort((a, b) => a.start - b.start);
  const [only, ...others] = body.statements, isNoted = /\/[/*]/u.test(text.slice(body.start + 1, only?.start ?? body.end) + text.slice(only?.end ?? body.end, body.end)), list = order.map(index => names.get(member.node.parameters[index].name[0])), head = list.length === 1 ? list[0] : `(${list.join(', ')})`;
  if (only && !others.length && !isNoted && (only.type === 'expression' || only.type === 'return' && only.value)) {
    const from = only.type === 'return' ? only.start + /^return\s*/u.exec(text.slice(only.start))[0].length : only.start, to = only.start + text.slice(only.start, only.end).lastIndexOf(';');
    return `${head} -> ${M.indented(partOf(text, from, to, edits).trim(), own.indent + M.stepOf(own).repeat(2), line, eol)}`;
  }
  return `${head} -> ${M.indented(partOf(text, body.start, body.end, edits), own.indent + M.stepOf(own), line, eol)}`;
}

module.exports = { functionalTypes, lambdaText, needsNumber };
