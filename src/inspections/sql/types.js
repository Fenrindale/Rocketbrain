'use strict';

const { replace } = require('./report');
const { MsBuiltinInspection, SqlCallNotationInspection, SqlNamedArgumentsInspection, SqlSignatureInspection } = require('./types-calls');
const { SqlTypeInspection } = require('./types-compat');
const { SqlAddNotNullColumnInspection, SqlAutoIncrementDuplicateInspection } = require('./types-columns');
const { SqlInsertIntoGeneratedColumnInspection, SqlInsertNullIntoNotNullInspection, SqlInsertValuesInspection } = require('./types-insert');
const { SqlDtInspection } = require('./dates');
const { SqlStringLengthExceededInspection, SqlUnicodeStringLiteralInspection } = require('./types-text');

// Inspections of types and values: whether a value fits where it goes, and what is told about types.

const NEW_TYPES = { TEXT: 'varchar(max)', NTEXT: 'nvarchar(max)', IMAGE: 'varbinary(max)' };
const SqlDeprecateTypeInspection = {
  dialects: ['sqlserver', 'oracle'],
  check({ model, dialect, report }) {
    if (dialect === 'oracle') {
      // Those of a record and of a collection the original leaves alone.
      for (const type of model.all('type')) {
        const { name, parts, parent } = type; if (name !== 'LONG' || parts.length > 1 && parts[0].upper !== 'SYS' || parent.of === type || parent.kind === 'type-definition' && parent.what !== 'SUBTYPE' || parent.kind === 'field-definition' && parent.parent.kind === 'type-definition') continue;
        const place = [parts[0].start, parts.at(-1).end]; report(place, 'Oracle keeps the type long only for old tables. Use clob instead.', { fixes: [{ name: 'Replace deprecated type', edits: [replace(place, 'clob')] }] });
      } return;
    }
    for (const { name, parts, parent } of model.all('type')) {
      // [text] and dbo.text are types of somebody's own. The columns of a table variable the original leaves alone.
      const better = NEW_TYPES[name]; if (!better || parts.length > 1 || parts[0].quoted || model.ancestor(parent, 'table-definition')) continue;
      report(parts[0], `SQL Server will drop the type ${name.toLowerCase()} one day. Use ${better} instead.`, { fixes: [{ name: 'Replace deprecated type', edits: [replace(parts[0], better)] }] });
    }
  }
};

module.exports = {
  MsBuiltinInspection, SqlAddNotNullColumnInspection, SqlAutoIncrementDuplicateInspection, SqlCallNotationInspection, SqlDeprecateTypeInspection, SqlDtInspection, SqlInsertIntoGeneratedColumnInspection, SqlInsertNullIntoNotNullInspection, SqlInsertValuesInspection, SqlStringLengthExceededInspection,
  SqlNamedArgumentsInspection, SqlSignatureInspection, SqlTypeInspection, SqlUnicodeStringLiteralInspection
};
