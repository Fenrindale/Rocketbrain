'use strict';

/** The type of a column as its driver names it, with the length or the precision of the types that have one. */
function typeText(column) {
  const name = column.typeName || '';
  if (!column.precision || /[()]/u.test(name) || !/char|binary|numeric|decimal|number/iu.test(name) || column.precision > 100000) return name;
  return column.scale > 0 && /numeric|decimal|number/iu.test(name) ? `${name}(${column.precision}, ${column.scale})` : `${name}(${column.precision})`;
}

module.exports = { typeText };
