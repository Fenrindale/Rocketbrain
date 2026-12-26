'use strict';

// Data sources with the real modules, over an editor, a secret storage and servers that are stand-ins.

const { randomUUID } = require('node:crypto');
const path = require('node:path');
const { createH2DialogAdapter } = require('../../src/db/h2-dialog-adapter');
const { registerJdbc } = require('../../src/db/jdbc-vscode');

const jar = path.resolve('approved.jar'), none = { dispose() {} };
/** A state of the editor: of a window, of the application or of a project. */
function memory() {
  const values = new Map();
  return { values, state: { get: (key, fallback) => values.has(key) ? structuredClone(values.get(key)) : fallback, async update(key, value) { values.set(key, structuredClone(value)); } } };
}
const secretsOf = kept => ({ async get(key) { return kept.get(key); }, async store(key, value) { kept.set(key, value); }, async delete(key) { kept.delete(key); } });
/** The passwords in a secret storage. One that belongs to a place stands beside its mark. */
const passwordsIn = kept => [...kept.values()].map(value => { try { return JSON.parse(value)[1]; } catch { return value; } });
const inspected = driverClass => async (file, _class, _signal, libraries = []) => ({ jar: file, driverClass, sha256: 'a'.repeat(64), size: 1000, classpathFingerprint: 'b'.repeat(64),
  libraries: libraries.map(library => ({ jar: library, sha256: 'a'.repeat(64), size: 1000 })) });
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
/** A window without MySQL sources. */
const noManager = { list: () => [], async test() {}, async save() {}, async remove() {} };

/** H2 sources. `sent` tells the server, the user and the password of each connect. */
function h2Sources({ profiles = memory(), notes = memory(), kept = new Map(), sent = [], sessionId = 'run-1' } = {}) {
  const adapter = createH2DialogAdapter({ state: profiles.state, isTrusted: () => true, getJavaHome: () => path.resolve('jdk'), inspect: inspected('org.h2.Driver'),
    approve: async () => true, approveSource: async () => true, passwords: { state: notes.state, sessionId, secrets: secretsOf(kept) },
    async run({ credential }) { sent.push([credential.url.split('/')[2], credential.user, credential.password]);
      return { connection: { product: 'H2', version: '2.2.224', catalog: 'BOOKS', schema: 'PUBLIC' }, objects: [], truncated: false }; } });
  /** Connects the way Database Explorer does without a password in hand. */
  const connect = id => { const { revision } = adapter.list().find(row => row.id === id); return adapter.openSaved({ id, revision }).then(() => 'connected', error => error.passwordNeeded ? 'asks' : error.message); };
  return { adapter, connect, kept, sent, profiles, notes };
}
const h2Source = (more = {}) => ({ id: randomUUID(), name: 'Books', user: 'sa', jar, connectionType: 'remote', host: 'db.example.org', port: 9092, database: 'books', ...more });

const driverVersion = (id, driverClass) => ({ id, name: 'Driver', jar, driverClass, sha256: 'b'.repeat(64), size: 1024, libraries: [] });
const jdbcKey = 'rocketbrain.jdbc.profiles.v1';
const postgresSource = (more = {}) => { const id = randomUUID(); return { id, name: 'Shop', user: 'reader', selectedVersion: id, versions: [driverVersion(id, 'org.postgresql.Driver')],
  postgresql: { host: '127.0.0.1', port: 5432, database: 'shop', schema: 'public', tls: 'loopback' }, ...more }; };
/** registerJdbc over the approved drivers `profiles`. `type` is what the user types into each question, `run` answers for the Java process. */
function jdbcSources({ profiles, type = [], run }) {
  const { values, state } = memory(), kept = new Map(), commands = new Map(), said = [], asked = [];
  values.set(jdbcKey, { version: 2, profiles });
  const api = registerJdbc({ env: { sessionId: 'run' }, workspace: { isTrusted: true, getConfiguration: () => ({ get: () => null }), registerTextDocumentContentProvider: () => none },
    commands: { registerCommand(name, work) { commands.set(name, work); return none; }, executeCommand: async () => undefined },
    window: { async showWarningMessage() { return 'Approve Exact JARs'; }, async showErrorMessage(text) { said.push(text); }, showInformationMessage: async () => {},
      async showInputBox(options) { asked.push(options.title); return type.shift(); }, withProgress: (_options, work) => work({}, { isCancellationRequested: false, onCancellationRequested: () => none }) },
    ProgressLocation: {}, TreeItemCollapsibleState: {}, ThemeIcon: class {}, TreeItem: class {} },
  { workspaceState: state, secrets: secretsOf(kept), subscriptions: [] }, { attachJdbcSource() {}, refreshDatabaseExplorer() {} }, { getJavaHome: () => path.resolve('jdk'), sources: { find: () => undefined, run } });
  return { api, adapter: api.dialogAdapter, kept, said, asked, values, run: (name, ...args) => commands.get(name)(...args) };
}
const postgresCatalog = { connection: { product: 'PostgreSQL', catalog: 'shop', schema: 'public', version: '18' }, objects: [] };

module.exports = { driverVersion, h2Source, h2Sources, inspected, jar, jdbcKey, jdbcSources, memory, noManager, passwordsIn, postgresCatalog, postgresSource, secretsOf, wait };
