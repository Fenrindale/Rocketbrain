'use strict';

/** The rows below a row of Database Explorer in the order of the tree, with every schema and folder open. */
async function rowsBelow(tree, node) {
  const rows = [];
  for (const row of await tree.getChildren(node)) {
    rows.push(row);
    if (['source-schema', 'source-folder'].includes(row.kind)) rows.push(...await rowsBelow(tree, row));
  }
  return rows;
}

module.exports = { rowsBelow };
