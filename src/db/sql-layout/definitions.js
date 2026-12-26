'use strict';

const { plainly } = require('./builder');
const { clauses, elementsOf, gapOf, listOf, partOf, partsOf, table, wordsOf } = require('./clauses');
const { bareOptions, headless, optionsOf } = require('./definitions-options');
const { NULLS, WITHOUT_NULL, body, columnsOf, enclosed, isMySql, isNullity } = require('./definitions-parts');
const { behind, source } = require('./definitions-views');
const { GAPS } = require('./engine');
const { AS_WRITTEN } = require('./queries');

// CREATE TABLE: columns and constraints.

// ---- Constraints

/** Of Oracle everything behind REFERENCES belongs to it. */
const REFERENCED = table('ON_DELETE DEFERRABLE NOT_DEFERRABLE -ENABLE -DISABLE -VALIDATE -NOVALIDATE -RELY -NORELY'), ACTIONS = new Set(['DELETE', 'UPDATE']);
/** What may stand behind the words of a constraint. */
const CONSTRAINT = {
  usual: 'ON_DELETE ON_UPDATE ON_DELETE_NO ON_UPDATE_NO ON USING MATCH DEFERRABLE NOT_DEFERRABLE COMMENT KEY_BLOCK_SIZE FOR WITH -NOT -NO -ENABLE -DISABLE -VALIDATE -NOVALIDATE -RELY -NORELY -ENFORCED',
  postgresql: 'ON_DELETE ON_UPDATE ON_DELETE_NO ON_UPDATE_NO DEFERRABLE NOT_DEFERRABLE INCLUDE WHERE -WITH -USING -NOT -NO',
  oracle: 'ON_DELETE USING DEFERRABLE NOT_DEFERRABLE -NOT -NO -ENABLE -DISABLE -VALIDATE -NOVALIDATE -RELY -NORELY'
};
CONSTRAINT.sqlserver = `${CONSTRAINT.usual} NOT_NULL`; for (const dialect in CONSTRAINT) CONSTRAINT[dialect] = table(CONSTRAINT[dialect], { REFERENCES: { rule: references } }); for (const dialect of ['usual', 'sqlserver']) Object.assign(CONSTRAINT[dialect].get('WITH')[0], { list: 'parts', props: { isNest: true } });
for (const own of [...Object.values(CONSTRAINT), REFERENCED]) for (const list of own.values()) for (const entry of list) if (ACTIONS.has(entry.words[1]) || entry.words.includes('DEFERRABLE')) entry.setting = 'CONSTRAINT_WRAP_4';
/** The same without the lines of their own for ON DELETE and ON UPDATE. */
const WITHOUT_LINES = new Map([...Object.values(CONSTRAINT), REFERENCED].map(own => { const plain = new Map([...own].map(([word, list]) => [word, list.map(entry => ({ ...entry, setting: undefined }))])); plain.list = own.list; return [own, plain]; }));
/** Of a constraint without a name that ends with SET NULL no setting of the group CONSTRAINT moves anything, but in Oracle ON DELETE. */
const isNulled = (at, node) => !node.name && at.leaves[at.indexOf(node.end) - 1]?.token?.upper === 'NULL' && !isDeferrable(at, node);
/** Lays out a node without the words behind the one with the number `first`. */
function without(at, first, build) { const { end } = at; at.end = Math.min(end, first); try { return build(); } finally { at.end = end; } }
/** EXCLUDE USING gist (a WITH =) WHERE (…) */
const EXCLUDE = table('WHERE', { USING: { size: 1 } });
/** Of a column, the rules without a name that Wrap KEY/CHECK puts into a line of their own. */
const KEYS = new Set(['PRIMARY KEY', 'UNIQUE', 'CHECK', 'REFERENCES', 'FOREIGN KEY']), isKey = (at, word) => KEYS.has(word) || word === 'COLLATE' && at.dialect === 'sqlite';
/** Whether DEFERRABLE stands behind a constraint: the reader gives it as one of its own. */
const DEFERRABLE = new Set(['postgresql', 'sqlite', 'generic']), isDeferrable = (at, node) => { const next = at.indexOf(node.end), word = at.leaves[next]?.token?.upper; return DEFERRABLE.has(at.dialect) && (word === 'DEFERRABLE' || word === 'NOT' && at.leaves[next + 1]?.token?.upper === 'DEFERRABLE'); };
/** Whether something stands behind the table that REFERENCES names. Oracle does not count it, and in SQL Server NOT NULL belongs to it. */
function hasActions(at, node) {
  const { dialect } = at; if (dialect === 'oracle') return false; const next = at.indexOf(node.end);
  for (let index = at.at; index < next; index++) { const word = at.leaves[index].token?.upper; if (word === 'ON' || word === 'MATCH' && dialect !== 'postgresql' && dialect !== 'h2' && dialect !== 'hsqldb') return true; }
  return isDeferrable(at, node) || dialect === 'sqlserver' && at.leaves[next]?.token?.upper === 'NOT';
}
/** REFERENCES bed (id): the columns stand one step to the right of the table, and this one of the word. */
function references(at, node, box, { indent, parts, end }) {
  const isWrapped = at.style.CONSTRAINT_WRAP_3 && (node.columns || node.name && !isMySql(at) || hasActions(at, node)) && !isNulled(at, node), own = at.open(box, { indent: box.kids.length ? indent : 0, gap: isWrapped ? GAPS.LINE : undefined }); own.goesOn = true; at.take(own); if (!node.table || at.isOver) return own; const target = at.open(own, { indent: at.step }); target.goesOn = true; at.node(node.table, target); if (at.sign('(')) listOf(at, parts, target, 'under');
  if (at.dialect === 'postgresql' && at.is('MATCH')) { at.take(own); at.take(own); } if (at.dialect === 'oracle') clauses(at, node, own, REFERENCED, { end, parts }); return own;
}
/** The constraints that the name before them has a block for: CONSTRAINT c PRIMARY KEY (a). */
const APART = new Set(['PRIMARY KEY', 'FOREIGN KEY', 'CHECK', 'UNIQUE']);
/** Whether STORED and VIRTUAL stand beside AS (…) and not in it. */
const isBeside = at => isMySql(at) || at.dialect === 'h2' || at.dialect === 'generic';
const isExpression = at => at.dialect === 'sqlserver' || at.dialect === 'h2';
/** Words that the reader takes for a constraint of their own, but that belong to the one before them. */
const TAILS = new Set(['DEFERRABLE', 'INITIALLY', 'USING', 'ENABLE', 'DISABLE', 'VALIDATE', 'NOVALIDATE', 'RELY', 'NORELY', 'CLUSTERED', 'NONCLUSTERED', 'ENFORCED', 'NOT']), COMPUTED = new Set(['STORED', 'VIRTUAL', 'PERSISTED', 'PERSISTENT']);


/** The elements of a new table, each with its own rule; nothing in the only one stands in a column. One that the reader only passes over has its words further to the right than the first one: LIKE u INCLUDING ALL, PERIOD FOR SYSTEM_TIME (a, b). */
function elements(at, box, nodes, node) {
  const { inTable } = at, columns = columnsOf(at, nodes), parts = node ? partsOf(node) : undefined, byStart = new Map(nodes.map(item => [item.start, item])), all = node ? elementsOf(at)?.items.map(item => byStart.get(item.start) ?? item) ?? nodes : nodes; at.inTable = columns; if (all.length === 1) columns.isLoose = true;
  body(at, box, all, (item, own) => { columns.line = own; if (item.kind) at.node(item, own); else { own.goesOn = true; wordsOf(at, parts, own, item.end, { indent: at.step }); } }); at.inTable = inTable;
}

/** A foreign table keeps its line: the original does not lay it out as a table. */
function foreign(at, node, box) {
  at.until(box, node.open); enclosed(at, box, [...node.columns, ...node.constraints].sort((a, b) => a.start - b.start), (item, list) => at.node(item, list, { indent: at.step, gap: AS_WRITTEN })); optionsOf(at, node, box, node.end);
}

/** Whether the original takes the parenthesis for the names of the columns that a query has: CREATE TABLE t (a, b) AS SELECT …. In Oracle and HSQLDB they may have attributes, but in Oracle no options behind them; other databases have a table there. */
function isNaming(at, node) {
  if (at.dialect === 'oracle') { let index = at.indexOf(node.close.end); while (at.leaves[index]?.isComment) index++; return at.leaves[index]?.token?.upper === 'AS'; }
  return at.dialect === 'hsqldb' || (at.dialect === 'postgresql' || at.dialect === 'generic') && node.columns.every(({ constraints }) => !constraints.length);
}

/** Whether something with lines of its own stands behind the elements of a table: 'lines' for a query with several clauses, true for every other one and for a LOB of Oracle. */
function fullness(at, node) {
  if (node.query) return at.dialect === 'postgresql' || at.dialect === 'generic' ? undefined : node.query.from || node.query.body?.from ? 'lines' : true; return at.dialect === 'oracle' && at.leaves.slice(at.at).some(({ token }) => token?.upper === 'LOB');
}

// ---- The rules

const rules = {
  'create-table'(node, box, at) {
    // Behind /*!50001 a table stands where the line begins.
    box.isAnchor = !isMySql(at) || !/\/\*M?!\d*\s*$/u.test(at.text.slice(Math.max(0, at.leaf.start - 20), at.leaf.start)); box.goesOn = true; at.within = node.parent?.kind === 'create-schema' ? [at.at, at.indexOf(node.end)] : undefined; at.isPacked = false; at.isFull = fullness(at, node); if (node.open && at.next(1, 'FOREIGN')) { foreign(at, node, box); return; } const end = node.query?.start ?? node.end;
    if (node.open && node.query && isNaming(at, node)) {
      // CREATE TABLE t (a, b) AS SELECT …: only names.
      at.until(box, node.open); listOf(at, partsOf(node), box, 'under parts', { indent: at.step, gap: AS_WRITTEN }); if (at.dialect === 'postgresql') bareOptions(at, node, box, partsOf(node), end);
    } else if (isMySql(at) && node.open && node.like?.length && !node.columns.length) { at.until(box, node.open); listOf(at, partsOf(node), box, 'parts'); } else if (node.open) { at.until(box, node.open); elements(at, box, [...node.columns, ...node.constraints].sort((a, b) => a.start - b.start), node); optionsOf(at, node, box, end); } else headless(at, node, box, end);
    if (node.query && !at.has(node.query.end)) { while (at.leaf && !at.is('AS') && !at.has(node.query.start)) at.take(box, { gap: gapOf(at) }); if (at.leaf) at.leaf.isLevel = true; at.word(box, 'AS', { indent: 0, gap: at.style.VIEW_WRAP_AS && !at.style.TABLE_COLLAPSE ? GAPS.LINE : undefined }); source(at, box, node.query, true); behind(at, box, true); }
  },
  // The table that a function gives back, and a variable that is a table.
  'table-definition'(node, box, at) { elements(at, box, [...node.columns ?? [], ...node.constraints ?? []].sort((a, b) => a.start - b.start)); },
  // A member of an object type: only its type stands in a column.
  'field-definition'(node, box, at) { const { inTable: columns, style } = at; box.goesOn = true; at.until(box, node.name.end); if (node.type) at.node(node.type, box, { indent: at.step, column: columns && style.TABLE_TYPES_ALIGN ? columns.of('type', node) : undefined, from: columns?.line }); plainly(node, box, at); },
  'column-definition'(node, box, at) {
    const { inTable: columns, style, isFlat, step } = at, from = columns?.line, { constraints } = node, isKnown = !isMySql(at) || !node.type || TYPES[at.dialect].has(at.leaves[at.indexOf(node.type.start)].token.upper), isPlain = !isKnown || isMySql(at) && constraints.some(item => item.word === 'OTHER' && /^(?:IN)?VISIBLE$/u.test(at.leaves[at.indexOf(item.start)].token.upper));
    // Each kind once in a line. What MySQL's grammar in the original does not know stands in no column, and neither does what follows it.
    let isPast = isPlain; const used = new Set(), of = (kind, isOn) => { if (!columns || !isOn || (kind === 'type' ? !isKnown : isPast) || used.has(kind)) return undefined; used.add(kind); return columns.of(kind, node); }; at.isFlat = false; box.goesOn = true; const { further } = at, isFurther = further?.isOn && !at.leaf.lines && style.TABLE_ALTER_ITEM_WRAP !== 1 && style.TABLE_ALTER_ITEM_ALIGN; if (further) further.isOn = further.isSeen; at.until(box, node.name.end); let next = 0;
    if (node.type) {
      const column = of('type', style.TABLE_TYPES_ALIGN), own = at.open(box, { indent: step, column, from, isNear: column !== undefined && !columns.isLoose }); at.node(node.type, own);
      // The character set of MySQL is a part of the type.
      if (isMySql(at)) while (constraints[next]?.word === 'COLLATE' || constraints[next]?.word === 'OTHER' && at.is('CHARACTER', 'CHARSET')) at.node(constraints[next++], own, { indent: at.step });
    }
    // IDENTITY of H2 is a type of its own, and AS (…) and GENERATED stand where the type would. In SQL Server everything behind AS belongs to it.
    else if ((constraints[0]?.word === 'IDENTITY' || constraints[0]?.word === 'GENERATED' && (at.is('AS') || !isMySql(at))) && at.has(constraints[0].start)) { const column = of('type', style.TABLE_TYPES_ALIGN), own = at.node(constraints[next++], box, { indent: step, column, from, isNear: column !== undefined && !columns.isLoose }); if (at.dialect === 'sqlserver') while (next < constraints.length) at.node(constraints[next++], own, { indent: step }); }
    let isBehindDefault = false; while (next < constraints.length) {
      // Behind an attribute that the original does not know nothing stands in a column. NOT NULL behind DEFAULT has none either where defaults are aligned and types are not.
      const item = constraints[next++]; if (item.word === 'NULL' && WITHOUT_NULL.has(at.dialect)) isPast = true; const column = !at.has(item.start) ? undefined : item.word === 'DEFAULT' ? of('default', style.TABLE_DEFAULTS_ALIGN) : isNullity(at, constraints, next - 1) && !(isBehindDefault && !style.TABLE_TYPES_ALIGN && style.TABLE_DEFAULTS_ALIGN) ? of('null', style.TABLE_NULLABILITIES_ALIGN) : undefined; isBehindDefault ||= item.word === 'DEFAULT';
      at.until(box, item.start); if (isFlat && item.word === 'NOT NULL' && at.dialect === 'sqlserver') { at.until(box, item.end, { indent: step }); continue; } const isBelow = at.is('CONSTRAINT') && style.CONSTRAINT_WRAP_1 && isApart(at, item) || style.CONSTRAINT_WRAP_2 && !item.name && isKey(at, item.word) && !isNulled(at, item); if (isBelow && further) further.isSeen = further.isOn = true; const own = at.open(box, isBelow ? { indent: isFurther ? at.step * 2 : at.step, gap: GAPS.LINE } : { indent: step, column, from, isNear: column !== undefined && !columns.isLoose }); own.goesOn = true; let last = at.indexOf(item.end) - 1; if (!(item.word === 'GENERATED' && isBeside(at) && COMPUTED.has(at.leaves[last].token?.upper) || item.word === 'PRIMARY KEY' && at.leaves[last].token?.upper === 'AUTOINCREMENT')) last++; const inner = without(at, last, () => at.node(item, own)); if (!at.has(item.end)) at.take(box, { indent: step });
      // DEFERRABLE, STORED and the like: the reader gives them as constraints of their own, but they belong to the one before them.
      const isTail = other => { const first = at.leaves[at.indexOf(other.start)].token.upper; return other.word === 'OTHER' && (TAILS.has(first) || COMPUTED.has(first) && !isBeside(at)) || at.dialect === 'sqlserver' && item.word === 'GENERATED' && other.word === 'NOT NULL' && at.leaves[at.at - 1].token?.upper === 'PERSISTED'; }; while (next < constraints.length && isTail(constraints[next])) { const { end } = constraints[next++]; if (inner) clauses(at, node, inner, CONSTRAINT[at.dialect] ?? CONSTRAINT.usual, { end }); }
    }
  },
  constraint(node, box, at) {
    box.goesOn = true; const { word } = node, isOfTable = Boolean(node.columns) || !NULLS.has(word) && node.parent?.kind !== 'column-definition', all = CONSTRAINT[at.dialect] ?? CONSTRAINT.usual, given = at.is('EXCLUDE') ? EXCLUDE : at.dialect !== 'oracle' && (isNulled(at, node) || !DEFERRABLE.has(at.dialect) && word !== 'FOREIGN KEY' && word !== 'REFERENCES') ? WITHOUT_LINES.get(all) : all, parts = partsOf(node); let own = box;
    // The name in a line of its own: ADD CONSTRAINT⏎c.
    if (node.parent?.kind === 'alter-action') box.isNest = true;
    // CONSTRAINT d DEFAULT 5 FOR a of SQL Server.
    if (at.is('CONSTRAINT') && at.next(2, 'DEFAULT') && isOfTable) { at.take(box); at.take(box); own = at.open(box, { indent: at.step }); at.take(own); while (at.leaf && !at.is('FOR')) { const kid = parts.of(at, node.end); if (kid) partOf(at, kid, own); else at.take(own); } clauses(at, node, box, given, { parts }); return; }
    if (at.is('CONSTRAINT')) { at.take(box); if (node.name) at.until(box, node.name.end); const isBelow = at.style.CONSTRAINT_WRAP_2 && APART.has(word) && (isOfTable || !isMySql(at)); if (isOfTable ? !(isMySql(at) && (word === 'UNIQUE' || word === 'INDEX')) : APART.has(word) && (isBelow || word !== 'UNIQUE') && !at.is('REFERENCES')) { own = at.open(box, { indent: at.step, gap: isBelow ? GAPS.LINE : undefined }); own.goesOn = true; } }
    // What follows ON in the second line of a foreign key stands below that line, and so do the options of a key with a name.
    own.isNest = (word === 'CHECK' || at.dialect === 'sqlserver' && (word === 'PRIMARY KEY' || word === 'UNIQUE')) && (own !== box || !isOfTable) || (word === 'FOREIGN KEY' || word === 'REFERENCES' || at.dialect === 'sqlserver' && word === 'GENERATED') && (own === box ? !node.name : true) && !at.leaf?.lines;
    while (at.leaf && !at.sign('(') && !at.is('REFERENCES', 'USING', 'WITH', 'NOT', 'ON', 'COMMENT') && !(node.value && at.has(node.value.start))) at.take(own);
    if (at.is('USING') && isMySql(at)) { const how = at.open(own, { indent: at.step }); how.goesOn = true; at.take(how); at.take(how); }
    // MASKED WITH (…) and the options behind HASH: the original does not know the clause.
    if (at.dialect === 'sqlserver' && at.is('WITH') && (word === 'OTHER' || at.leaves[at.at - 1].token?.upper === 'HASH')) { wordsOf(at, parts, own, node.end, { indent: at.step }); return; }
    // The parenthesis belongs to the condition in H2, and in SQL Server to what a column is computed from.
    if (at.sign('(') && node.value && (word === 'GENERATED' && isExpression(at) || word === 'CHECK' && (at.dialect === 'h2' || at.dialect === 'oracle'))) { const inner = () => at.dialect === 'h2' || at.dialect === 'sqlserver' ? GAPS.TIGHT : gapOf(at, true), isWithin = at.dialect === 'oracle' && word === 'CHECK', paren = isWithin ? own : at.open(own, { indent: at.step }); if (isWithin) at.take(own, { indent: at.step }); else { paren.goesOn = true; at.take(paren); } partOf(at, node.value, paren, { indent: at.step, gap: inner() }); while (at.leaf && !at.sign(')')) at.take(paren); at.take(paren, { gap: inner(), indent: isWithin ? at.step : undefined }); }
    if (word === 'IDENTITY' && at.sign('(')) listOf(at, parts, own, at.next(1, 'START', 'INCREMENT', 'MINVALUE', 'MAXVALUE', 'CACHE', 'NO', 'SEQUENCE') || at.dialect !== 'sqlserver' ? 'options' : 'parts'); if (at.sign('(') && node.columns?.length) listOf(at, parts, own, 'under'); clauses(at, node, own, given, { parts });
  },
  type(node, box, at) {
    box.goesOn = true; const isCharacters = () => isMySql(at) && box.kids.length > 0 && at.is('CHARACTER', 'CHARSET'); while (!at.isOver && !at.sign('(') && !at.sign('[') && !isCharacters()) at.take(box); const name = at.leaves[at.at - 1]?.token?.upper, isList = name === 'ENUM' || name === 'SET';
    if (at.sign('(') && !isList) at.take(box, { gap: name === 'IDENTITY' ? GAPS.SPACE : GAPS.NONE }); else if (at.sign('(')) { const own = at.open(box, { indent: at.step, gap: GAPS.CLOSE }); own.goesOn = true; at.take(own); const props = { indent: at.step }; while (!at.isOver && !isCharacters()) at.take(own, at.leaves[at.at - 1]?.text === ',' || at.sign(',') ? { ...props, gap: AS_WRITTEN } : props); }
    while (!at.isOver) { if (isCharacters()) { const own = at.open(box, { indent: at.step }); own.goesOn = true; at.rest(own); return; } at.take(box, at.sign('[') || at.sign('(') ? { gap: GAPS.TIGHT } : at.sign(')') || at.leaves[at.at - 1].text === '(' ? { gap: GAPS.NONE } : at.sign(',') && at.style.CORTEGE_SPACE_BEFORE_COMMA ? { gap: GAPS.SPACE } : at.leaves[at.at - 1].text === ',' && !at.style.CORTEGE_SPACE_AFTER_COMMA ? { gap: GAPS.TIGHT } : undefined); }
  }
};

/** The types that the original knows for MySQL and MariaDB: a column with another one stands beside those of the table. */
const TYPES = { mysql: new Set(('BIT BOOL BOOLEAN TINYINT SMALLINT MEDIUMINT MIDDLEINT INT INTEGER INT1 INT2 INT3 INT4 INT8 BIGINT DECIMAL DEC NUMERIC FIXED FLOAT FLOAT4 FLOAT8 DOUBLE REAL DATE DATETIME TIMESTAMP TIME YEAR CHAR CHARACTER NCHAR NATIONAL NVARCHAR VARCHAR BINARY VARBINARY ' +
  'TINYBLOB BLOB MEDIUMBLOB LONGBLOB TINYTEXT TEXT MEDIUMTEXT LONGTEXT LONG ENUM SET JSON GEOMETRY POINT LINESTRING POLYGON MULTIPOINT MULTILINESTRING MULTIPOLYGON GEOMETRYCOLLECTION SERIAL').split(' ')) }; TYPES.mariadb = new Set([...TYPES.mysql, 'NUMBER', 'CLOB', 'VARCHAR2', 'UUID']);
/** Whether CONSTRAINT with a name begins a line in the definition of a column: where the database has names for this kind. */
function isApart(at, { word }) {
  const { dialect } = at; if (dialect === 'mysql' || dialect === 'mariadb') return false; if (word === 'DEFAULT') return dialect !== 'oracle' && dialect !== 'h2'; return word !== 'NOT NULL' && word !== 'NULL' || dialect !== 'sqlserver';
}

module.exports = { rules, body, columnsOf, source };
