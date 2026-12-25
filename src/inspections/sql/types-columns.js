'use strict';

const { insert } = require('./report');

// Inspections of the columns that CREATE TABLE and ALTER TABLE make.

const has = (column, ...words) => column.constraints.some(rule => words.includes(rule.word));
const isSerial = type => /^(?:(?:BIG|SMALL)?SERIAL|SERIAL[248])$/u.test(type?.name ?? '');
const SqlAddNotNullColumnInspection = {
  check({ model, dialect, text, report }) {
    for (const { word, what, column, parent } of model.all('alter-action')) {
      if (word !== 'ADD' || what !== 'COLUMN' || !column || has(column, 'IDENTITY', 'GENERATED', 'AUTO_INCREMENT') || (model.isPostgres || model.isMysql) && isSerial(column.type)) continue; const name = column.name.value;
      // Behind another change in the same statement the original says nothing.
      if (parent.actions.some(action => action.start < column.start && action.word !== 'ADD')) continue;
      const key = column.constraints.find(rule => rule.word === 'PRIMARY KEY'); if (key) { if (!key.autoIncrement) report(column, `The rows that are there already have nothing to put into ${name}, and a primary key needs a value in each of them.`); continue; }
      // MySQL and MariaDB fill the rows with the zero of the type, SQL Server a rowversion by itself.
      const rule = column.constraints.find(item => item.word === 'NOT NULL'); if (!rule || model.isMysql || has(column, 'DEFAULT') || dialect === 'sqlserver' && /^(?:ROWVERSION|TIMESTAMP)$/u.test(column.type?.name ?? '')) continue;
      const isLow = model.textOf(rule) !== model.textOf(rule).toUpperCase(), own = valueFor(model, column.type), value = isLow ? own.toLowerCase() : own, clause = `${isLow ? 'default' : 'DEFAULT'} ${value}`, isBefore = dialect === 'oracle', at = isBefore ? rule.start : column.end, words = isBefore ? `${clause} ` : ` ${clause}`, from = at + words.indexOf(value);
      report(column, `The rows that are there already have nothing to put into ${name}, which takes no NULL. Without a default value it can be added only to an empty table.`, { fixes: [{ name: 'Add default value', edits: [insert(at, words)], select: [from, from + value.length] }] });
    }
  }
};
/** A value that a column of this type takes, to begin with. For Oracle a text without letters is NULL. */
function valueFor(model, type) {
  const { dialect } = model, family = type && model.typeFrom(type), none = dialect === 'oracle' ? "' '" : "''"; if (!family || family.isArray) return family ? "'{}'" : none; if (family.isNumeric) return '0';
  switch (family.family) {
    case 'interval': return model.isPostgres ? "'0'" : none; case 'boolean': return ['sqlserver', 'sqlite'].includes(dialect) ? '0' : 'FALSE'; case 'bit': return model.isPostgres ? "'0'" : '0'; case 'json': return "'{}'"; case 'binary': return dialect === 'sqlserver' ? '0x' : dialect !== 'oracle' ? "''" : family.name === 'BLOB' ? 'EMPTY_BLOB()' : "HEXTORAW('00')";
    case 'date': case 'datetime': case 'time': return dialect === 'sqlite' ? { date: "'1970-01-01'", time: "'00:00:00'", datetime: "'1970-01-01 00:00:00'" }[family.family] : family.family === 'datetime' || dialect === 'sqlserver' ? 'CURRENT_TIMESTAMP' : family.family === 'date' ? 'CURRENT_DATE' : 'CURRENT_TIME';
    case 'uuid': return { sqlserver: 'NEWID()', postgresql: 'gen_random_uuid()', cockroach: 'gen_random_uuid()', h2: 'RANDOM_UUID()' }[dialect] ?? none; default: return none;
  }
}

const SqlAutoIncrementDuplicateInspection = {
  dialects: ['mysql', 'mariadb', 'sqlserver'],
  check({ model, report }) {
    for (const table of model.all('create-table')) {
      let first; for (const column of table.columns ?? []) {
        const place = column.constraints.find(rule => rule.word === (model.isMysql ? 'AUTO_INCREMENT' : 'IDENTITY')) ?? (model.isMysql && column.type?.name === 'SERIAL' ? column : undefined); if (!place) continue;
        if (first) report(place, `${first} counts already, and a table can have only one column that does.`); else first = column.name.value;
      }
    }
  }
};

module.exports = { SqlAddNotNullColumnInspection, SqlAutoIncrementDuplicateInspection };
