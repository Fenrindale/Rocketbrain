'use strict';

/**
 * Whether nothing can be changed from the console or SQL file a document is, as the inspections of statements that change something ask it. `profileOf`: the saved profile of a
 * data source, undefined for one that has none. A console that has no session yet gets one in the mode its data source has.
 */
const readOnlyConsoles = (database, profileOf) => document => {
  const session = database.sqlActionContext(document)?.session;
  if (session) return session.readOnly === true;
  const id = database.isProfileSql(document) ? database.consoleSourceId(document) : undefined;
  return id !== undefined && profileOf(id)?.writeProtection?.connectionReadOnly === true;
};

module.exports = { readOnlyConsoles };
