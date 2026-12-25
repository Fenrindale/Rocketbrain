'use strict';

const { words } = require('../../db/syntax/reader');
const { Token, tokenize } = require('../../db/syntax/tokens');
const { isCutShort } = require('./routines-flow');

// Variables, cursors and parameters of routines that nothing uses.

/** The words that PL/SQL never takes for a name. A text with such a variable is broken, so nothing is told of it. */
const RESERVED = words('ALL ALTER AND ANY AS ASC BETWEEN BY CASE CHECK CLUSTER COLUMNS COMPRESS CONNECT CREATE DECLARE DEFAULT DESC DISTINCT DROP ELSE END EXCEPTION EXCLUSIVE FETCH FOR FROM GOTO GRANT GROUP HAVING IDENTIFIED IF IN INDEX INDEXES INSERT INTERSECT INTO IS LIKE LOCK MINUS MODE NOCOMPRESS NOT NOWAIT NULL OF ON OPTION OR ORDER OVERLAPS PUBLIC RESOURCE REVOKE SELECT SHARE SIZE SQL START SUBTYPE TABLE THEN TO TYPE UNION UNIQUE UPDATE VALUES VIEW WHEN WHERE WITH');

const SqlUnusedVariableInspection = {
  dialects: ['mysql', 'mariadb', 'postgresql', 'oracle', 'sqlserver', 'h2'],
  check({ model, dialect, report }) {
    if (dialect === 'h2') { ofSession(model, name => report(name, `The variable ${model.textOf(name)} gets a value, but nothing reads it.`, { shown: 'unused' })); return; }
    const isOracle = dialect === 'oracle', isServer = dialect === 'sqlserver', { isPostgres } = model, tell = (name, what) => report(name, `The ${what} ${model.textOf(name)} is declared, but nothing uses it.`, { shown: 'unused' }); let alone, dynamic, loose;
    const isUsed = (definition, name) => {
      if (model.usagesOf(definition).some(node => !isServer || node.start < definition.start || node.end > definition.end) || (loose ??= looseNames(model))(definition, name) || isPostgres && isOfFunction(model, definition)) return true;
      // $IF … $THEN v number; $ELSE v date; $END
      if (isOracle && definition.parent?.declarations?.includes(definition) && definition.parent.declarations.some(other => other !== definition && other.name && model.same(other.name, name) && model.usagesOf(other).length)) return true;
      if (isServer) return !model.routineAround(definition) && (alone ??= usesFromAlone(model))(definition, name); return (isOracle || model.isMysql) && (dynamic ??= dynamicUses(model)).has(definition);
    };
    const look = (definition, name, what) => { if (name && !(isServer && what === 'variable' && name.kind !== 'variable') && !isCutShort(model, definition) && !isUsed(definition, name)) tell(name, what); };
    // What the head of a package declares may be used elsewhere. DECLARE CURSOR as a statement of PostgreSQL is for the program that sends it.
    for (const node of model.all('variable-definition', 'alias-definition', 'cursor-definition')) if (!(node.parent?.kind === 'package' && !node.parent.isBody) && !(isPostgres && !node.parent) && !isBehindTable(node.parent, node) && !(isOracle && node.name.kind === 'word' && RESERVED.has(node.name.upper))) look(node, node.name, node.kind === 'cursor-definition' ? 'cursor' : 'variable');
    // FOR makes its own variable in Oracle and MariaDB; in PL/pgSQL only where it counts or goes through a cursor.
    for (const node of model.all('loop')) if (node.variable && (isOracle ? !isInHead(model, node) : dialect === 'mariadb' || isPostgres && node.type === 'FOR' && (node.items || node.source))) look(node, node.variable, 'variable');
    // OUT of PostgreSQL is a column of the result. A body in plain quotes is not read, so nothing can be told of what it uses.
    for (const { body, parameters } of model.all('create-routine')) if (body?.kind === 'block' && body.token?.quote !== "'") for (const node of parameters) if (!(isPostgres && node.mode === 'OUT')) look(node, node.name ?? node.type, 'parameter');
  }
};
/** A DECLARE of SQL Server that begins with a table should hold no other variable; the original does not read those behind it. */
const isBehindTable = (parent, node) => parent?.kind === 'declare' && Boolean(parent.variables[0].table) && parent.variables[0] !== node;
/** Whether the head of a FOR loop of Oracle names its variable: the original finds it there already. */
function isInHead(model, loop) {
  let found = false; for (const part of [loop.query, loop.source, ...loop.items ?? []]) if (part) model.walk(part, node => { if (node.kind === 'name' || node.kind === 'table' && node.parts.length === 1) found ||= model.same(node.parts[0], loop.variable); return !found; }); return found;
}
/**
 * Tells whether the name of a definition stands somewhere around it where no node holds it: in a part that is not understood, half typed for example, or in one that the reader passes over, such as
 * the options of a hint. It may be the variable there, so nothing is told.
 */
function looseNames(model) {
  const isServer = model.dialect === 'sqlserver', read = new Set(), places = new Map(), batches = new Map(), lists = [model.tokens];
  for (const { tree } of model.statements) if (tree) model.walk(tree, node => {
    // SET ROWCOUNT @x, BEGIN TRANSACTION @x and others of SQL Server hold the variable as no more than a word.
    const isPlain = !isServer || node.returnVariable || node.kind.endsWith('-definition') || node.kind === 'argument' || node.kind === 'variable' || Boolean(node.parts);
    for (const part in node) if (part !== 'hidden') for (const item of Array.isArray(node[part]) ? node[part] : [node[part]]) if (item instanceof Token && (isPlain || item.kind !== 'variable')) read.add(item.start); if (node.kind === 'block' && node.token?.inside) { const [from, to] = node.token.inside; lists.push(tokenize(model.text, model.dialect, { from, to }).tokens); }
  });
  const put = (token, at) => { if (!['word', 'name', 'variable', 'parameter'].includes(token.kind)) return; const key = model.key(token), list = places.get(key); if (list) list.push(at); else places.set(key, [at]); };
  // The name of an argument may be a parameter of any routine: tidy(level => 1 depth => 2).
  const named = new Set();
  for (const tokens of lists) tokens.forEach((token, at) => { if (read.has(token.start)) return; put(token, token.start); if (tokens[at + 1]?.value === '=>') named.add(model.key(token)); });
  // The text of an EXECUTE IMMEDIATE that is half typed.
  if (model.dialect === 'oracle' || model.isMysql) for (const { hidden } of model.all('unknown')) for (const token of hidden) if (token.kind === 'string') for (const inner of tokenize(token.value, model.dialect).tokens) put(inner, token.start);
  for (const { batch, start, end } of model.statements) batches.set(batch, [batches.get(batch)?.[0] ?? start, end]);
  return (definition, name) => {
    if (definition.kind === 'parameter-definition' && definition.name && named.has(model.key(name))) return true; const around = isServer ? model.routineAround(definition) : model.ancestor(definition, 'block', 'create-routine', 'create-trigger', 'package') ?? (definition.kind === 'loop' ? definition : undefined), [from, to] = around ? [around.start, around.end] : batches.get(model.statementOf(definition).batch), isAround = at => at >= from && at < to;
    const number = definition.kind === 'parameter-definition' && model.isPostgres ? `$${definition.parent.parameters.indexOf(definition) + 1}` : undefined; return Boolean(definition.name ?? definition.variable) && places.get(model.key(name))?.some(isAround) || Boolean(number) && Boolean(places.get(number)?.some(isAround));
  };
}
/** Whether h.b stands in a function h that has a parameter h too: b is the parameter of the function there, before it can be a field of the other. */
function isOfFunction(model, { kind, name, parent }) {
  const own = kind === 'parameter-definition' && name && parent.kind === 'create-routine' ? model.key(parent.target.parts.at(-1)) : undefined; if (own === undefined || !parent.parameters.some(other => other.name && model.key(other.name) === own)) return false;
  return model.all('name', 'column').some(({ parts, start, end }) => parts?.length === 2 && start >= parent.start && end <= parent.end && model.key(parts[0]) === own && model.same(parts[1], name));
}
/** Tells whether another batch uses a variable or cursor. As in the original a DECLARE of SQL Server that stands alone between two lines with GO counts for the whole script. */
function usesFromAlone(model) {
  const batches = new Map(), sizes = new Map(), names = new Set(), add = (token, batch) => { const key = model.key(token), found = batches.get(key); if (found) found.add(batch); else batches.set(key, new Set([batch])); };
  for (const { name } of model.all('variable-definition', 'cursor-definition', 'parameter-definition')) if (name) names.add(name); for (const { returnVariable } of model.all('create-routine')) if (returnVariable) names.add(returnVariable);
  for (const { from, to, batch } of model.statements) { sizes.set(batch, (sizes.get(batch) ?? 0) + 1); for (let at = from; at < to; at++) { const token = model.tokens[at]; if (token.kind === 'variable' && !names.has(token)) add(token, batch); } }
  for (const { cursor, start } of model.all('open', 'fetch', 'close', 'deallocate')) if (cursor.kind === 'name') add(cursor.parts.at(-1), model.statementOf({ start }).batch);
  return (definition, name) => { const { batch, tree } = model.statementOf(definition); return sizes.get(batch) === 1 && (tree === definition || tree === definition.parent) && [...batches.get(model.key(name)) ?? []].some(other => other !== batch); };
}
/** The variables in the texts that are run with EXECUTE IMMEDIATE or PREPARE. The original reads such a text as if it stood in the place of the statement. */
function dynamicUses(model) {
  const found = new Set(), add = (node, tokens) => {
    for (const [at, token] of tokens.entries()) if ((token.kind === 'word' || token.kind === 'name') && tokens[at - 1]?.value !== '.' && tokens[at - 1]?.upper !== 'AS') { const key = model.key(token); for (let up = node, own; up && (own = model.variable(up, key)); up = up.parent) found.add(own); }
  };
  for (const node of model.all('execute-string', 'other')) {
    if (node.kind === 'other' && node.word !== 'PREPARE' && node.word !== 'EXECUTE') continue; const own = []; for (let at = model.tokenAt(node.start); at < model.tokens.length && model.tokens[at].start < node.end; at++) own.push(model.tokens[at]);
    if (own.filter(token => token.kind === 'string').length === 1) for (const token of own) if (token.kind === 'string' && model.text[token.start] === "'" && !own.some(other => other.value === '(' && other.end <= token.start)) add(node, tokenize(token.value, model.dialect).tokens);
  } return found;
}
/** SET @x = 1 of H2 makes a variable for the session. */
function ofSession(model, tell) {
  const sets = model.all('set-option').map(node => node.words[0]).filter(token => token?.kind === 'variable'); if (!sets.length) return; const own = new Set(sets), used = new Set(model.tokens.filter(token => token.kind === 'variable' && !own.has(token)).map(token => model.key(token))); for (const token of sets) if (!used.has(model.key(token))) tell(token);
}

module.exports = { SqlUnusedVariableInspection };
