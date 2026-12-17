'use strict';

// The popup Refactor This of the desktop build: which refactorings fit the caret, in the order and the groups of IntelliJ IDEA
// (docs/desktop-03210-class-refactorings.md). What Rocketbrain can't do yet is there, but can't be chosen.

const { declarationAt, isName } = require('./introduce');
const { partsAround } = require('./java-syntax');
const M = require('./class-members');

const JAVA = 'rocketbrain.java.';
// id: label, key, what runs, group.
const ROWS = {
  rename: ['Rename…', 'Shift+F6', 'rocketbrain.refactoring.rename', 0], signature: ['Change Signature…', 'Ctrl+F6', `${JAVA}changeSignature`, 0],
  variable: ['Introduce Variable…', 'Ctrl+Alt+V', `${JAVA}extractVariable`, 1], constant: ['Introduce Constant…', 'Ctrl+Alt+C', `${JAVA}extractConstant`, 1], field: ['Introduce Field…', 'Ctrl+Alt+F', `${JAVA}extractField`, 1], parameter: ['Introduce Parameter…', 'Ctrl+Alt+P', `${JAVA}introduceParameter`, 1],
  functionalParameter: ['Introduce Functional Parameter…', 'Ctrl+Alt+Shift+P', `${JAVA}introduceFunctionalParameter`, 1], functionalVariable: ['Introduce Functional Variable…', '', `${JAVA}introduceFunctionalVariable`, 1], parameterObject: ['Introduce Parameter Object…', '', `${JAVA}introduceParameterObject`, 1], method: ['Extract Method…', 'Ctrl+Alt+M', `${JAVA}extractMethod`, 1],
  delegate: ['Extract Delegate…', '', `${JAVA}extractDelegate`, 1], interface: ['Extract Interface…', '', `${JAVA}extractInterface`, 1], superclass: ['Extract Superclass…', '', `${JAVA}extractSuperclass`, 1],
  inline: ['Inline…', 'Ctrl+Alt+N', `${JAVA}inlineMethod`, 2], duplicates: ['Find Method Duplicates and Replace with Calls…', '', `${JAVA}findJavaDuplicates`, 2],
  move: ['Move…', 'F6', `${JAVA}moveSelected`, 3], copy: ['Copy Class…', 'F5', `${JAVA}copy`, 3], delete: ['Safe Delete…', 'Alt+Delete', `${JAVA}safeDelete`, 3],
  up: ['Pull Members Up…', '', `${JAVA}pullUpMembers`, 4], down: ['Push Members Down…', '', `${JAVA}pushDownMembers`, 4],
  migration: ['Type Migration…', 'Ctrl+Shift+F6', `${JAVA}typeMigration`, 5], static: ['Make Static…', '', `${JAVA}makeStatic`, 5], instance: ['Convert To Instance Method…', '', `${JAVA}convertToInstanceMethod`, 5],
  useInterface: ['Use Interface Where Possible…', '', `${JAVA}useInterface`, 6], delegation: ['Replace Inheritance with Delegation…', '', `${JAVA}replaceInheritanceWithDelegation`, 6], encapsulate: ['Encapsulate Fields…', '', `${JAVA}encapsulateFields`, 7]
};
const INLINE = { method: 'Inline Method…', constructor: 'Inline Method…', field: 'Inline Field…', parameter: 'Inline Parameter…', local: 'Inline Variable', symbol: 'Inline Variable', type: 'Inline to Anonymous Class' };
const CAN_INLINE = new Set(['method', 'field', 'local', 'symbol']);

/**
 * What stands at the caret, from the text alone: {zone, part, kind, own, member, isName}.
 * zone: 'selection' | 'body' (inside of code) | 'head' (a declaration) | 'nothing'. kind: what the name declares, if it does.
 */
function placeAt(text, start, end, caret = end) {
  const file = M.source(text), token = file.tokens.find(item => item.start <= caret && caret <= item.end && isName(item.value)), own = file.parts.some(node => node.type === 'type') ? M.classAt(text, caret, file) : undefined;
  const around = partsAround(file.parts, caret), offset = token?.start, before = token && file.tokens[file.tokens.indexOf(token) - 1]?.value, base = { own, token, offset };
  if (start !== end) return { ...base, zone: 'selection' };
  const member = own?.members.find(item => item.kind !== 'initializer' && item.start <= caret && caret <= item.stop), node = around.find(item => item.type === 'method' || item.type === 'initializer' || item.type === 'field' || item.type === 'type');
  const value = node?.type === 'field' && member?.kind === 'field' && member.value !== undefined && caret > member.nameAt[1], isBody = node?.type === 'initializer' || value || node?.body && node.type === 'method' && caret > node.body.start && caret < node.body.end;
  if (isBody) {
    const declaration = token && declarationAt(text, offset), isOwn = !!declaration && declaration.name?.[0] === offset && !value;
    return token ? { ...base, zone: 'body', kind: isOwn ? 'local' : undefined } : { ...base, zone: 'nothing' };
  }
  if (!token || !own) return { ...base, zone: 'nothing' };
  const isType = own.node.name[0] === offset, isOver = item => item?.nameAt && item.nameAt[0] === offset, parameter = member?.parameters?.find(item => item.name && item.name[0] <= caret && caret <= item.name[1]);
  const kind = isType ? 'class' : isOver(member) ? member.kind : parameter ? 'parameter' : before === '@' ? 'annotation' : 'type';
  if (!isType && !member && caret > own.node.body.start) return { ...base, zone: 'nothing' };
  return { ...base, zone: 'head', kind, member: isType ? undefined : member };
}

/** The refactorings for a place. symbol: the kind of what a name in code belongs to. hasSubtypes, hasSupertypes: of the class around. */
function refactoringsFor(place, { symbol, hasSubtypes = true } = {}) {
  const { zone, kind, own, member } = place, introduced = ['constant', 'field', 'parameter', 'functionalParameter'], rows = [];
  const add = (id, label) => rows.push(label ? { id, label } : { id }), isClass = own?.kind === 'class', inner = own?.path.includes('.');
  const extracted = () => { add('delegate'); add('interface'); if (isClass) add('superclass'); }, inline = what => rows.push({ id: 'inline', label: INLINE[what] ?? INLINE.type, ...CAN_INLINE.has(what) ? {} : { off: true } });
  if (zone === 'selection') { if (place.token) add('rename'); add('variable'); introduced.forEach(id => add(id)); add('functionalVariable'); add('method'); if (place.token) inline(symbol ?? 'symbol'); add('copy'); return rows; }
  if (zone === 'body') {
    add('rename');
    if (kind === 'local') { introduced.forEach(id => add(id)); inline('local'); add('copy'); add('delete'); add('migration'); return rows; }
    if (['method', 'constructor'].includes(symbol)) add('signature');
    add('variable'); introduced.forEach(id => add(id)); add('method'); inline(['class', 'interface'].includes(symbol) ? 'type' : symbol ?? 'symbol'); add('copy'); return rows;
  }
  if (zone === 'nothing') { if (own) extracted(); rows.push({ id: 'inline', off: true }); add('copy'); return rows; }
  const isMethod = member && ['method', 'constructor'].includes(member.kind), isName_ = ['method', 'constructor', 'field', 'class', 'interface'].includes(kind), isWhole = kind === 'class' && !member;
  add('rename'); if (isMethod && kind !== 'annotation' || isWhole) add('signature');
  if (isMethod) add('parameterObject'); extracted(); inline(isWhole || ['type', 'annotation'].includes(kind) ? 'type' : kind); if (isMethod) add('duplicates');
  if (kind === 'method') add('move', member.isStatic ? 'Move Members…' : 'Move Instance Method…'); else if (kind === 'field' && member.isStatic) add('move', 'Move Members…'); else if (isWhole || kind === 'field' && inner) { if (inner || isWhole) add('move', inner ? 'Move Inner Class…' : 'Move Class…'); }
  add('copy'); if (isName_ || kind === 'parameter') add('delete'); add('up'); if (hasSubtypes) add('down');
  if (member && !['annotation', 'constructor'].includes(kind)) add('migration');
  if (kind === 'method' && !member.isAbstract) add(member.isStatic ? 'instance' : 'static');
  if (isWhole) { add('useInterface'); add('delegation'); } if (kind === 'field') add('encapsulate');
  return rows;
}
/** The rows as the popup draws them. */
function popupRows(list) {
  let last;
  return list.map(item => { const [label, key, command, group] = ROWS[item.id], isNext = group !== last, isFirst = last === undefined; last = group; return { label: item.label ?? label, key, ...item.off || !command ? { off: true } : {}, ...isNext && !isFirst ? { line: true } : {}, ...isNext && group === 1 ? { title: 'Extract/Introduce' } : {} }; });
}

function createRefactorThis(tools) {
  const { place, symbol, execute, request } = tools;
  return async function refactorThis() {
    const at = place(), here = placeAt(at.text, at.start, at.end, at.caret), found = here.token && here.zone !== 'head' ? await symbol(at, here.offset).catch(() => undefined) : undefined;
    let hasSubtypes = true;
    if (here.zone === 'head') try {
      const [item] = await request('textDocument/prepareTypeHierarchy', { textDocument: { uri: at.uri.toString() }, position: positionOf(at.text, here.own.node.name[0]) }) ?? [];
      if (item) hasSubtypes = (await request('typeHierarchy/subtypes', { item }) ?? []).length > 0;
    } catch { /* The row is there and says itself when nothing fits. */ }
    const rows = refactoringsFor(here, { symbol: found?.target.kind, hasSubtypes }), index = await execute('rocketbrain.desktop.refactoring.choose', { title: 'Refactor This', rows: popupRows(rows) });
    if (index !== undefined && index !== null && rows[index]) return () => execute(ROWS[rows[index].id][2]);
    return undefined;
  };
}
const positionOf = (text, offset) => { const before = text.slice(0, offset).split('\n'); return { line: before.length - 1, character: before.at(-1).length }; };

module.exports = { ROWS, createRefactorThis, placeAt, popupRows, refactoringsFor };
