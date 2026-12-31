'use strict';

const { objectMigration, submitSqliteObject, readSqliteObject } = require('./sqlite-object-migration');

/** What a tab reads and submits of a view or a trigger of a SQLite file, see definition-editor-vscode.js. */
function sqliteObjectSource(live, id, revision, file, name, options) {
  return {
    read: async () => ({ ...await readSqliteObject(file, name, options), dialect: 'sqlite' }),
    migration: {
      id, plan: objectMigration,
      submit(base, draft, preview, guard, signal) {
        const item = live.find(id);
        if (item?.engine !== 'sqlite' || item.revision !== revision || item.route().file !== file) throw Error('The SQLite source or editor changed. Open the object again.');
        return submitSqliteObject(file, (statements, how) => live.run(item, statements, how), base, draft, preview, guard, signal);
      }
    }
  };
}

module.exports = { sqliteObjectSource };
