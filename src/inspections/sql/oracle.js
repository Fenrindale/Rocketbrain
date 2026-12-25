'use strict';

const { insert } = require('./report');
const { isCutShort } = require('./routines-flow');

// Inspections of Oracle: heads of packages and object types without a body, routines that are declared and never written, and routines of one name that a call cannot tell apart.

/** Whether a routine has its statements, or says what it calls in Java or C instead. PIPELINED USING and AGGREGATE USING name a type that does the work. */
const isWritten = (model, routine) => Boolean(routine.body || routine.isExternal) || usesType(model, routine);
function usesType(model, routine) { for (let at = model.tokenAt(routine.target.end); model.tokens[at]?.end <= routine.end; at++) if (model.tokens[at].upper === 'USING') return true; return false; }

/**
 * The lists in which routines stand beside each other: what a package or its body holds, the body of an object type, and DECLARE of a block. As in the original, neither the routines that
 * another one declares for itself are looked at, nor those that all parts of a compound trigger share.
 */
function routineLists(model) {
  const lists = [], branched = new Map(), isBranched = node => { const { from } = model.statementOf(node); if (!branched.has(from)) branched.set(from, hasBranches(model, from)); return branched.get(from); };
  const add = (node, list, what = node.kind) => { const routines = list.filter(({ kind }) => kind === 'create-routine'); if (routines.length && !isCutShort(model, node) && !isBranched(node)) lists.push({ node, what, routines }); };
  for (const node of model.all('package', 'create-type', 'block')) if (node.kind === 'package') { if (isWhole(model, node)) add(node, node.declarations, node.isBody ? 'body' : 'head'); } else if (node.kind === 'block') { if (node.declareToken || node.timing) add(node, node.declarations); } else if (node.isBody) add(node, node.members ?? [], 'type');
  return lists;
}
/** A head that holds statements has lost its word BODY, and one with other words behind its name is half typed. */
const isWhole = (model, node) => node.isBody || AFTER_NAME.has(model.tokenAfter(node.target)?.upper) && !node.declarations.some(({ body }) => body);
const AFTER_NAME = new Set(['ACCESSIBLE', 'AS', 'AUTHID', 'IS']);
/** Whether $IF stands between a token and the next line with a slash: a routine may be there twice then, or end twice, of which only one counts. */
function hasBranches(model, from) { const { tokens } = model; let at = from; while (tokens[at] && tokens[at].kind !== 'end') at++; return model.hasBranches({ start: tokens[from].start, end: tokens[at]?.start ?? model.text.length }); }

const BEFORE_BODY = new Set(['CREATE', 'REPLACE', 'EDITIONABLE', 'NONEDITIONABLE']);
/** The names of the packages or types that the text gives a body, half typed ones too. */
function bodiesOf(model, word) {
  const { tokens } = model, found = new Set(); for (let at = 1; at < tokens.length - 2; at++) {
    if (tokens[at].upper !== word || tokens[at + 1].upper !== 'BODY' || !BEFORE_BODY.has(tokens[at - 1].upper)) continue; let name = at + 2; if (tokens[name].upper === 'IF' && tokens[name + 1]?.upper === 'NOT') name += 3; while (tokens[name + 1]?.value === '.' && tokens[name + 2]) name += 2; if (tokens[name]) found.add(model.key(tokens[name]));
  } return found;
}

const OraMissingBodyInspection = {
  dialects: ['oracle'],
  check({ model, report }) {
    // No catalog tells which packages and types of a database have a body, so nothing is missing where there is one.
    if (model.catalog) return; const bodies = {}, isAlone = ({ target }, word) => !(bodies[word] ??= bodiesOf(model, word)).has(model.key(target.parts.at(-1)));
    for (const node of model.all('package')) if (!node.isBody && isWhole(model, node) && node.declarations.some(({ kind }) => kind === 'create-routine' || kind === 'cursor-definition') && isAlone(node, 'PACKAGE')) report(node.target, `${model.textOf(node.target)} declares routines or cursors, but this text has no body for the package.`);
    for (const node of model.all('create-type')) if (!node.isBody && node.members?.some(member => !isWritten(model, member)) && isAlone(node, 'TYPE')) report(node.target, `${model.textOf(node.target)} has methods, but this text has no body for the type.`);
  }
};

/** The words of a place in capitals, but names in quotes as they are. */
function wordsOf(model, { start, end }) { let found = ''; for (let at = model.tokenAt(start); model.tokens[at]?.end <= end; at++) { const token = model.tokens[at]; found += ' ' + (token.upper ?? model.textOf(token)); } return found; }
/** What the head of a definition has to repeat: the name of the routine, and names, modes and types of its parameters. Defaults and results do not count, nor whether it is a procedure or a function. */
const headOf = (model, { parameters, target }) => [model.key(target.parts.at(-1)), ...parameters.map(({ mode = 'IN', name, type }) => `${model.key(name)} ${mode}${wordsOf(model, type)}`)].join('\n');

/** Tells whether a routine may be written in a part of the statement that is not understood, half typed for example: its name stands there, or a routine without a name. */
function looseRoutines(model, node) {
  const names = new Set(), isRoutine = ({ upper }) => upper === 'PROCEDURE' || upper === 'FUNCTION'; let isNameless = false; model.walk(model.statementOf(node).tree, part => {
    // A pragma without its semicolon takes the next routine with it. Names before that are only those the pragma is about.
    const own = part.kind === 'other' ? model.tokens.slice(model.tokenAt(part.start), model.tokenAt(part.end)) : [], from = own.findIndex(isRoutine), hidden = part.kind === 'unknown' ? part.hidden : from < 0 ? [] : own.slice(from);
    hidden.forEach((token, at) => { if (token.kind === 'word' || token.kind === 'name') names.add(model.key(token)); if (isRoutine(token) && !['word', 'name'].includes(hidden[at + 1]?.kind)) isNameless = true; }); return true;
  });
  return ({ target }) => isNameless || names.has(model.key(target.parts[0]));
}

const OraUnmatchedForwardDeclarationInspection = {
  dialects: ['oracle'],
  check({ model, report }) {
    for (const { node, routines, what } of routineLists(model)) {
      // The head of a package leaves the statements to its body, and the body of a type has no declarations. A second declaration takes the first one's place.
      if (what === 'head' || what === 'type') continue; const heads = routines.map(routine => headOf(model, routine)), last = new Map(heads.map((head, at) => [head, at])); let loose;
      for (const [at, routine] of routines.entries()) if (!isWritten(model, routine) && last.get(heads[at]) === at && !(loose ??= looseRoutines(model, node))(routine)) {
        const place = [routine.start, model.tokenBefore({ start: routine.end - 1 }).end], indent = /^[ \t]*/u.exec(model.text.slice(model.text.lastIndexOf('\n', routine.start - 1) + 1))[0], end = model.text.includes('\r\n') ? '\r\n' : '\n';
        report(place, `${model.textOf(routine.target)} is only declared here, its statements are missing.`, { fixes: [{ name: 'Add definition', edits: [insert(routine.end, `${end}${end}${indent}${model.text.slice(...place)} IS BEGIN NULL; END;`)] }] });
      }
    }
  }
};

// The types that the original takes for one when it compares the parameters of two routines, asked pair by pair. The first name of each line stands for all.
const FAMILY = new Map([
  'NUMBER|INTEGER|INT|SMALLINT|NUMERIC|DECIMAL|DEC|FLOAT|REAL|DOUBLE PRECISION', 'PLS_INTEGER|BINARY_INTEGER|SIMPLE_INTEGER|NATURAL|NATURALN|POSITIVE|POSITIVEN|SIGNTYPE', 'BINARY_FLOAT|SIMPLE_FLOAT', 'BINARY_DOUBLE|SIMPLE_DOUBLE',
  'VARCHAR2|VARCHAR|CHAR|CHARACTER|STRING|NCHAR|NVARCHAR2|LONG|RAW|LONG RAW|UROWID|CHAR VARYING|CHARACTER VARYING|NCHAR VARYING|NATIONAL CHAR|NATIONAL CHARACTER|NATIONAL CHAR VARYING|NATIONAL CHARACTER VARYING', 'CLOB|NCLOB', 'SYS_REFCURSOR',
  'DATE|TIMESTAMP|TIMESTAMP WITH TIME ZONE|TIMESTAMP WITH LOCAL TIME ZONE|TIME|TIME WITH TIME ZONE|TIMESTAMP_UNCONSTRAINED|TIMESTAMP_TZ_UNCONSTRAINED|TIMESTAMP_LTZ_UNCONSTRAINED|TIME_UNCONSTRAINED|TIME_TZ_UNCONSTRAINED|DSINTERVAL_UNCONSTRAINED|YMINTERVAL_UNCONSTRAINED',
  'BLOB', 'BFILE', 'ROWID', 'BOOLEAN', 'JSON', 'VECTOR'
].flatMap(names => names.split('|').map((name, _, [first]) => [name, first])));

// Object types of the server: the original knows them by their name alone, whatever schema stands before it. Here capitals never count, there they do for some.
const SERVER_TYPES = new Set(('ANYDATA ANYDATASET ANYTYPE DBURITYPE EXPRESSION HTTPURITYPE MLSLABEL ORDAUDIO ORDDICOM ORDDOC ORDIMAGE ORDVIDEO SDO_GEOMETRY SDO_GEORASTER SDO_TOPO_GEOMETRY ' +
  'SI_AVERAGECOLOR SI_COLOR SI_COLORHISTOGRAM SI_FEATURELIST SI_POSITIONALCOLOR SI_STILLIMAGE SI_TEXTURE URITYPE XDBURITYPE XMLTYPE').split(' '));

const pathOf = (model, { parts, reference }) => parts.map(part => model.key(part)).join('.') + (reference ? `%${reference}` : '');
/** A key for the type of a parameter: two types with one key are the same for a call. */
function typeKey(model, type, numbers) {
  if (!type.parts.length || type.reference) return `${type.name} ${pathOf(model, type)}`; const first = model.tokens[model.tokenAt(type.start)], path = pathOf(model, type); if (first !== type.parts[0]) return model.textOf(type);
  if (/^(?:(?:SYS\.)?STANDARD|SYS)\.[^.]+$|^[^.]+$/iu.test(path)) { const family = FAMILY.get(type.name.toUpperCase()); if (family) return family; if (first.upper === 'INTERVAL') return model.textOf(type); }
  const own = model.typeDefinition(type), last = type.parts.at(-1).upper; if (own?.kind !== 'type-definition') return SERVER_TYPES.has(last) ? `SERVER ${last}` : `TYPE ${path}`; const { base, what } = own;
  if (what === 'REF CURSOR') return base ? `CURSOR ${pathOf(model, base)}` : 'SYS_REFCURSOR';
  // A subtype of a type of the server is that type; one of another type is only compared with other subtypes of it.
  if (what === 'SUBTYPE' && base && !numbers.busy.has(own)) { numbers.busy.add(own); const key = typeKey(model, base, numbers); numbers.busy.delete(own); return FAMILY.has(key) || key.startsWith('CURSOR ') ? key : `SUBTYPE ${pathOf(model, base)}`; }
  if (!numbers.has(own)) numbers.set(own, numbers.size); return `OWN ${numbers.get(own)}`;
}

const TRAITS = new Set(['MAP', 'ORDER', 'MEMBER', 'STATIC', 'CONSTRUCTOR', 'OVERRIDING', 'FINAL', 'INSTANTIABLE', 'NOT']);
/** The head of a routine up to its last parameter. A comment that stands right before CREATE belongs to it, as in the original. */
function headPlace(model, routine) {
  const { target } = routine, open = model.tokenAfter(target), end = open?.value === '(' && open.close ? open.close.end : target.end; let { start } = routine;
  if (routine.isLocal) for (let at = model.tokenAt(start) - 1; TRAITS.has(model.tokens[at]?.upper); at--) ({ start } = model.tokens[at]);
  else for (let at = model.comments.findLastIndex(comment => comment.end <= start); at >= 0 && /^[ \t\r]*\n?[ \t\r]*$/u.test(model.text.slice(model.comments[at].end, start)); at--) ({ start } = model.comments[at]);
  return [start, end];
}

const OraOverloadInspection = {
  dialects: ['oracle'],
  check({ model, report }) {
    const numbers = Object.assign(new Map(), { busy: new Set() }), short = place => model.textOf(place).replaceAll(/\s+/gu, ' ');
    const signature = ({ parameters, returns, target }) => `${short(target)}${parameters.length ? `(${parameters.map(({ name, type }) => `${short(name)} ${short(type)}`).join(', ')})` : ''}${returns ? ` return ${short(returns)}` : ''}`;
    /** isWhole: the routines the text creates; schemas keep them apart. */
    const compare = (routines, { isHead = false, isWhole = false }) => {
      // The original compares the names as they are written, so f and F are two.
      const groups = new Map(); for (const routine of routines) { const { parameters, target, what } = routine, key = [what, model.textOf(target.parts.at(-1)), !isHead && isWritten(model, routine), ...parameters.map(({ type }) => typeKey(model, type, numbers))].join('\n'), list = groups.get(key); if (list) list.push(routine); else groups.set(key, [routine]); }
      for (const list of groups.values()) for (const routine of list) {
        const others = list.filter(other => other !== routine && !(isWhole && isApart(model, routine, other))); if (!others.length) continue; const what = routine.what.toLowerCase(), named = others.slice(0, 3).map(signature).join(', ') + (others.length > 3 ? ` and ${others.length - 3} more` : '');
        report(headPlace(model, routine), isWhole ? `This text creates the ${what} ${short(routine.target)} more than once with parameters of the same types.` : `A call cannot tell this ${what} from ${named}: their parameters have the same types.`);
      }
    };
    for (const { routines, what } of routineLists(model)) if (routines.length > 1) compare(routines, { isHead: what === 'head' }); const created = model.all('create-routine').filter(routine => !routine.isLocal); if (created.length > 1) compare(created, { isWhole: true });
  }
};
/** Whether two names say different schemas. */
const isApart = (model, { target: a }, { target: b }) => a.parts.length > 1 && b.parts.length > 1 && !model.same(a.parts.at(-2), b.parts.at(-2));

module.exports = { OraMissingBodyInspection, OraOverloadInspection, OraUnmatchedForwardDeclarationInspection };
