'use strict';

// Only the extra metadata used by offline MySQL/MariaDB definitions. Apply
// the same restrictions when assembling a catalog and on both sides of disk.
const { numericExpression } = require('./schema-generated-column');

function storage(text) {
  if (typeof text !== 'string' || text.length > 512) return;
  const seen = new Set(), result = [];
  for (const option of text.trim().split(/\s+/u).filter(Boolean)) {
    const match = /^(`?)(row_format|key_block_size|transactional)\1=(\w+)$/iu.exec(option);
    if (!match) return;
    const key = match[2].toLowerCase(), value = match[3].toUpperCase();
    if (seen.has(key)) return;
    if (key === 'row_format' && !['DYNAMIC', 'COMPACT', 'REDUNDANT', 'COMPRESSED'].includes(value)) return;
    if (key === 'key_block_size' && !['1', '2', '4', '8', '16'].includes(value)) return;
    if (key === 'transactional' && !['0', '1'].includes(value)) return;
    seen.add(key);
    result.push(`${key}=${value}`);
  }
  return result.join(' ');
}

// Takes a new object only. Never save free-form storage locations, string
// expressions or function calls. Keep the server's parentheses for display.
function filterDefinition(table) {
  if (!table) return;
  if (table.options !== undefined) {
    const options = storage(table.options);
    if (options === undefined) { table.incompleteDefinition = true; delete table.options; }
    else table.options = options;
  }
  if (table.type !== 'SYSTEM VERSIONED' && table.type !== 'SEQUENCE') delete table.type;
  if (table.incompleteDefinition !== true) delete table.incompleteDefinition;
  const columns = table.columns ?? [];
  for (const [index, column] of columns.entries()) {
    const expression = column.generationExpression;
    if (expression === undefined) continue;
    try {
      if (index > 1017 || typeof expression !== 'string' || expression.length > 1024 || /--|[\\\x00-\x1f]/u.test(expression) ||
          !/^(VIRTUAL|STORED|PERSISTENT) GENERATED$/iu.test(column.extra)) throw Error('Unsupported generated column.');
      numericExpression(expression, columns.slice(0, index));
    } catch {
      delete column.generationExpression;
      table.incompleteDefinition = true;
    }
  }
  return table;
}

module.exports = { filterDefinition };
