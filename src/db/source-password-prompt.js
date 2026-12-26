'use strict';

const { loginRefused } = require('./login-refused');
const { engineSentenceOf } = require('./jdbc-safe-error');

const howLong = { never: 'It is not saved.', forSession: 'It is kept until you disconnect.', untilRestart: 'It is kept until the program is closed.', forever: 'It is saved in the secret storage of the editor.' };

/** Why it is asked again, with what the server said: another password does not help against everything. */
function refusal(error) {
  const said = (engineSentenceOf(error) ?? engineSentenceOf(error.connectionDiagnostic))?.replace(/\s+/gu, ' ').slice(0, 300).toWellFormed();
  return `The server did not take this user name and password${said ? ': ' + said : ''}${/[.!?]$/u.test(said ?? '') ? '' : '.'} `;
}

/**
 * Opens a saved data source. It asks for the password only where none is kept, and again as long as the server refuses it. `connect(password)`
 * opens; with undefined it takes the kept password. Undefined where the user cancels.
 */
async function connectWithPassword({ vscode, label, row, connect }) {
  if (row.profile.authMode === 'no-auth') return connect('');
  let refused = '';
  if (row.hasAvailablePassword) {
    try { return await connect(undefined); }
    catch (error) { if (!error?.passwordNeeded && !loginRefused(error)) throw error; if (!error.passwordNeeded) refused = refusal(error); }
  }
  for (;;) {
    const password = await vscode.window.showInputBox({ title: `${label} Password · ${row.profile.name}`, password: true, ignoreFocusOut: true,
      prompt: `${refused}Enter the password${row.profile.user ? ' of ' + row.profile.user : ''}, or leave it empty. ${howLong[row.passwordPolicy] ?? howLong.never}` });
    if (password === undefined) return undefined;
    try { return await connect(password); }
    catch (error) { if (!loginRefused(error)) throw error; refused = refusal(error); }
  }
}

/** The saved source of an adapter that a row of Database Explorer means, opened. */
async function openSavedSource({ vscode, adapter, label, target }) {
  const row = adapter.list().find(item => item.id === target?.profileId && item.revision === (target.revision || target.profileRevision));
  if (!row) throw Error(`The ${label} data source changed. Reopen Database Explorer.`);
  return connectWithPassword({ vscode, label, row, connect: password => adapter.openSaved({ id: row.id, revision: row.revision, password }) });
}

module.exports = { openSavedSource, connectWithPassword };
