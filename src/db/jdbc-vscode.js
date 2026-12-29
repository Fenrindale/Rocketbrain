'use strict';

const { randomUUID, createHash } = require('node:crypto');
const path = require('node:path');
const { createJdbcProfiles } = require('./jdbc-profiles');
const { createPostgreSqlPasswordStore } = require('./postgresql-password-store');
const { maxLibraries } = require('./jdbc');
const { postgresqlRoute, postgresJdbcEndpointUrl } = require('./postgresql-jdbc');
const { renderPostgreSqlPlan, renderPostgreSqlPlanReview } = require('./postgresql-plan');
const { shown } = require('./postgresql-names');
const { openPostgreSqlGrid } = require('./postgresql-grid-vscode');
const { observedJdbcObject, observedPostgreSqlObject, openPostgreSqlObjectData } = require('./postgresql-object-data');
const { createCustomDriverDialogAdapter } = require('./custom-driver-dialog-adapter');
const { createCustomJdbcSourceAdapter } = require('./custom-jdbc-source-adapter');
const { createJdbcConnectionDiagnostics } = require('./jdbc-connection-diagnostics');
const { createJdbcDriverLogCapture, supportedJdbcLogProvider } = require('./jdbc-driver-log-capture');
const { createJdbcLogSettingsState } = require('./jdbc-log-settings-state');
const { safeJdbcError, tellingError } = require('./jdbc-safe-error');
const { connectionValidationError } = require('./connection-test-diagnostics');
const { connectionProtection } = require('./connection-protection');
const { loginRefused } = require('./login-refused');
const { thisComputer } = require('./server-host');
const { connectWithPassword } = require('./source-password-prompt');
const { withSourcePasswords } = require('./source-passwords');
const { passwordNotes } = require('./password-notes');
const { createConnectionAttempts } = require('./connection-attempts');
const { createTreeRows } = require('./source-tree');
const { dialectOf } = require('./live/jdbc-source');
const { driverDetail, schemasOf, schemaRows, unread } = require('./engine-tree');
const { defaults: viewDefaults } = require('./explorer-view-options');

const language = 'rocketbrain-jdbc';
const scheme = 'rocketbrain-jdbc-output';
const dialogError = message => connectionValidationError('ROCKETBRAIN_DIALOG', message);
// What an error with one of these codes says is written here, and tells what to do.
const ownSentence = /^ROCKETBRAIN_(?:DIALOG|POSTGRES_GRID|JDBC_(?:OBJECT|(?:PLAN|GRID)_[A-Z]+))$/u;
const staleConsoleError = () => Object.assign(Error('The JDBC data source changed.'),
  { code: 'ROCKETBRAIN_JDBC_CONSOLE_STALE' });
function expirePreviousPasswordOnOpen(api, passwordStore) {
  const open = api.open.bind(api);
  api.open = async (...args) => {
    const previousId = api.active()?.id;
    const catalog = await open(...args);
    if (previousId) passwordStore.expireSession(previousId);
    return catalog;
  };
}
function registerJdbc(vscode, context, database, { profileState = context.workspaceState,
  getJavaHome = () => vscode.workspace.getConfiguration('rocketbrain.java').get('javaHome'), sources } = {}) {
  const api = createJdbcProfiles({ state: profileState, isTrusted: () => vscode.workspace.isTrusted,
    getJavaHome, ...(sources && { read: sources.run, isShared: credential => Boolean(sources.find?.(credential)) }) });
  // The connection does one thing at a time and refuses a second one. Rows that are opened together therefore read their tables one after the
  // other, unless the process of the consoles reads them. A new connection does not wait until a lock lets them end: it stops them.
  let last = Promise.resolve();
  const reading = new Set(), cancelled = () => Object.assign(Error('JDBC operation cancelled.'), { code: 'ROCKETBRAIN_JDBC_CANCELLED' });
  /** Does this work when its turn comes. Whoever cancels it before does not wait for the others. */
  const inLine = async (work, signal) => {
    const turn = last.then(() => { if (signal?.aborted) throw cancelled(); return work(); });
    last = turn.catch(() => {});
    if (!signal) return turn;
    let leave;
    const left = new Promise((_resolve, reject) => { leave = () => reject(cancelled()); signal.addEventListener('abort', leave, { once: true }); if (signal.aborted) leave(); });
    try { return await Promise.race([turn, left]); } finally { signal.removeEventListener('abort', leave); }
  };
  // What the windows do waits as well: a source can be tested, saved and removed while another one is being connected.
  for (const name of ['prepare', 'prepareVersion', 'testPrepared', 'testSaved', 'save', 'saveVersion', 'selectVersion', 'removeVersion', 'updatePostgreSql', 'updateGeneric', 'replaceGeneric', 'remove', 'removeGeneric']) {
    const work = api[name].bind(api);
    api[name] = (...args) => inLine(() => work(...args), args.at(-1)?.signal);
  }
  const passwordStore = createPostgreSqlPasswordStore(profileState, context.secrets,
    { sessionId: vscode.env?.sessionId });
  const removeProfile = api.remove.bind(api);
  api.remove = (id, ...args) => { api.stopConnecting(id); return passwordStore.remove(id, () => removeProfile(id, ...args)); };
  const closeProfile = api.close.bind(api);
  api.close = () => { const id = api.active()?.id; closeProfile(); if (id) passwordStore.expireSession(id); };
  expirePreviousPasswordOnOpen(api, passwordStore);
  // The connects that run or wait for their turn: Disconnect on the row of their data source ends them.
  const openNow = api.open, attempts = createConnectionAttempts('the data source');
  api.open = (id, input, options) => {
    for (const stop of reading) stop.abort();
    return attempts.run(id, left => {
      const signal = options?.signal ? AbortSignal.any([options.signal, left]) : left;
      return inLine(() => openNow(id, input, { ...options, signal }), signal);
    });
  };
  api.stopConnecting = attempts.stop;
  /** Reads what is in a table for its row. `current()` says whether the row still belongs to the open connection. */
  async function readRow(index, current, token) {
    const stop = new AbortController(), work = async () => current() ? api.describe(index, { signal: stop.signal }) : undefined;
    const cancellation = token?.onCancellationRequested?.(() => stop.abort());
    reading.add(stop);
    try { return await (current() && api.describesAside() ? work() : inLine(work, token && stop.signal)); }
    catch (error) {
      if (token?.isCancellationRequested) return undefined;
      if (!stop.signal.aborted) throw error;
      // The row goes with its connection, once the other one is open.
      await last;
      if (current()) throw Error('This table was not read, because another data source was being connected. Open the row again.');
      return undefined;
    } finally { reading.delete(stop); cancellation?.dispose(); }
  }
  api.describeObserved = (target, token) => {
    const { connectionId } = observedJdbcObject(api, target);
    return readRow(target.objectIndex, () => !token?.isCancellationRequested && connectionId === api.connectionId(), token);
  };
  context.subscriptions.push({ dispose: () => passwordStore.close() });
  let kept;
  api.attachOutlines = outlines => { kept = outlines; };
  function refreshSources() {
    kept?.remember();
    database?.refreshDatabaseExplorer();
  }
  const sourceAdapter = withSourcePasswords(createCustomJdbcSourceAdapter({ state: profileState,
    isTrusted: () => vscode.workspace.isTrusted, driverApi: api,
    changed: refreshSources }),
    { engine: 'custom-jdbc', label: 'JDBC', isTrusted: () => vscode.workspace.isTrusted, passwords: { state: passwordNotes(context, profileState), secrets: context.secrets, sessionId: vscode.env?.sessionId } });
  api.dialogSourceAdapter = sourceAdapter;
  const connectionDiagnostics = createJdbcConnectionDiagnostics();
  const driverLogCapture = createJdbcDriverLogCapture();
  const persistedLogSettings = createJdbcLogSettingsState(profileState);
  const restoredLogSettings = new Map();
  const output = new Map();
  const planPreviews = new Map();
  const command = (name, fn) => context.subscriptions.push(vscode.commands.registerCommand('rocketbrain.jdbc.' + name, async (...args) => {
    try { return await fn(...args); }
    catch (cause) {
      if (cause?.code !== 'ROCKETBRAIN_JDBC_CANCELLED')
        void vscode.window.showErrorMessage('Rocketbrain JDBC: ' + (ownSentence.test(cause?.code) ? cause.message : safeJdbcError(cause)));
    } finally {
      void vscode.commands.executeCommand('setContext', 'rocketbrain.jdbcConnected', Boolean(api.active()));
      void vscode.commands.executeCommand('setContext', 'rocketbrain.postgreSqlPlans', api.supportsPostgreSqlPlans());
      void vscode.commands.executeCommand('setContext', 'rocketbrain.postgreSqlMeasurements', api.supportsPostgreSqlMeasurements());
      void vscode.commands.executeCommand('setContext', 'rocketbrain.postgreSqlGrid', api.supportsPostgreSqlGrid());
      refreshSources();
    }
  }));
  context.subscriptions.push(api, sourceAdapter, vscode.workspace.registerTextDocumentContentProvider(scheme, {
    provideTextDocumentContent(uri) { return output.get(uri.path.split('/')[1]) || 'This JDBC result has expired.'; }
  }));
  context.subscriptions.push({ dispose: () => { connectionDiagnostics.clear(); driverLogCapture.clear(); } });
  function logIdentity(source, profile) {
    const row = source ? api.list().find(item => item.id === source.profile.driverId) : profile;
    if (!row) throw dialogError('The approved JDBC driver changed. Reopen diagnostics.');
    const key = source ? 'source:' + source.id : 'driver:' + row.id;
    const scope = createHash('sha256').update(JSON.stringify(source ?
      [source.revision, source.profile.driverId, source.profile.driverVersionId,
        source.profile.driverFingerprint, row.selectedVersion, row.classpathFingerprint] :
      [row.id, row.selectedVersion, row.classpathFingerprint])).digest('hex');
    const provider = supportedJdbcLogProvider(row.driverClass);
    const supported = Boolean(provider && (!source || source.driverStatus === 'ready') &&
      (provider !== 'mariadb' || !row.libraries?.length) &&
      (provider !== 'mysql' || !source || !/(?:[?;&])logger=/iu.test(source.profile.jdbcUrl)));
    return { key, scope, driverClass: row.driverClass, provider, supported };
  }

  function restoreLogSettings(identity) {
    const { key, scope, supported } = identity;
    const revision = scope + ':' + supported;
    if (restoredLogSettings.get(key) === revision) return;
    restoredLogSettings.set(key, revision);
    // Asking for the current scope clears any in-memory settings from an older
    // source revision before a saved choice can be restored.
    driverLogCapture.level(key, scope);
    connectionDiagnostics.isEnabled(key, scope);
    const settings = persistedLogSettings.get(key, scope);
    if (!settings) return;
    if (supported && settings.level) driverLogCapture.configure(key, scope, settings.level);
    if (settings.captureSummary) connectionDiagnostics.setEnabled(key, true, scope);
  }

  async function showDocument(title, text, options = { preview: true }) {
    const id = randomUUID();
    while (output.size >= 8) output.delete(output.keys().next().value);
    output.set(id, text);
    const uri = vscode.Uri.from({ scheme, path: '/' + id + '/' + title });
    const document = await vscode.workspace.openTextDocument(uri);
    await vscode.window.showTextDocument(document, options);
    return document;
  }

  async function show(title, value, text) {
    await showDocument(title, text ?? JSON.stringify(value, null, 2));
    return value;
  }

  function jdbcSql() {
    const editor = vscode.window.activeTextEditor;
    if (editor?.document.languageId !== language) throw Error('Open a JDBC query editor first.');
    return editor.selection.isEmpty ? editor.document.getText() : editor.document.getText(editor.selection);
  }
  // A line end of the file may have two signs. A name with a line break has one.
  const planSql = () => jdbcSql().replaceAll('\r\n', '\n');

  function chooseCapture(title, captures) {
    return vscode.window.showQuickPick(captures.map(item => ({ id: item.id, label: item.table,
      description: (item.measured ? 'Measured' : 'Estimated') + ' · ' + item.capturedAt, detail: item.canonicalSql })), { title });
  }

  function progress(title, action) {
    return vscode.window.withProgress({ title, location: vscode.ProgressLocation.Notification, cancellable: true }, async (_, cancellation) => {
      const controller = new AbortController(), stop = cancellation.onCancellationRequested(() => controller.abort());
      if (cancellation.isCancellationRequested) controller.abort();
      try { return await action(controller.signal); }
      finally { stop.dispose(); }
    });
  }

  async function driverDraft(title, postgres) {
    const [jar] = await vscode.window.showOpenDialog({ title: 'Select an Installed JDBC Driver JAR', filters: { JDBC: ['jar'] } }) || [];
    if (jar?.scheme !== 'file' || jar.authority) return;
    const name = await vscode.window.showInputBox({ title });
    if (name === undefined) return;
    const driverClass = postgres ? 'org.postgresql.Driver' : await vscode.window.showInputBox({ title: 'Fully Qualified JDBC Driver Class',
      placeHolder: 'org.mariadb.jdbc.Driver' });
    if (driverClass === undefined) return;
    const kind = await vscode.window.showQuickPick(['No additional JARs', 'Select additional libraries'], { title: 'Optional JDBC Libraries' });
    if (!kind) return;
    let libraries = [];
    if (kind === 'Select additional libraries') {
      const files = await vscode.window.showOpenDialog({ title: 'Select up to ' + maxLibraries + ' Local Library JARs',
        canSelectMany: true, filters: { JAR: ['jar'] } });
      if (!files?.length || files.some(item => item.scheme !== 'file' || item.authority)) return;
      libraries = files.map(item => item.fsPath);
    }
    return { name, jar: jar.fsPath, driverClass, libraries };
  }

  async function choosePostgreSqlRoute() {
    const host = await vscode.window.showInputBox({ title: 'PostgreSQL Host', value: 'localhost' });
    if (host === undefined) return;
    const port = await vscode.window.showInputBox({ title: 'PostgreSQL Port', value: '5432' });
    if (port === undefined) return;
    const database = await vscode.window.showInputBox({ title: 'PostgreSQL Database', value: 'postgres' });
    if (database === undefined) return;
    const schema = await vscode.window.showInputBox({ title: 'PostgreSQL Schema', value: 'public' });
    if (schema === undefined) return;
    const loopback = 'Loopback TCP without TLS';
    const verify = 'Verify TLS certificate and hostname';
    const choice = await vscode.window.showQuickPick(thisComputer(host.trim()) ? [verify, loopback] : [verify],
      { title: 'PostgreSQL Transport' });
    if (!choice) return;
    let ca;
    if (choice === verify) {
      const [file] = await vscode.window.showOpenDialog({ title: 'Select PostgreSQL Root CA Certificate', filters: { PEM: ['pem', 'crt'] } }) || [];
      if (file?.scheme !== 'file' || file.authority) return;
      ca = file.fsPath;
    }
    return postgresqlRoute({ host: host.trim(), port: Number(port), database: database.trim(), schema,
      tls: choice === loopback ? 'loopback' : 'verify-full', ca });
  }

  async function approve(plan) {
    const action = 'Approve Exact JARs';
    const protection = plan.postgresql && connectionProtection('postgresql', { ...plan.postgresql, postgresqlTls: plan.postgresql.tls });
    const identity = [plan, ...plan.libraries].map((item, index) =>
      (index ? 'Library ' + index : 'Driver') + ' · ' + item.jar + '\nSHA-256 ' + item.sha256);
    return await vscode.window.showWarningMessage('Allow these JDBC artifacts to execute under your account?',
      { modal: true, detail: [plan.driverClass, 'Classpath SHA-256 ' + plan.classpathFingerprint,
        ...identity, ...(protection && protection.level !== 'checked' ? [protection.text] : []), ...(plan.postgresqlGridEditing ? ['Reviewed PostgreSQL cell edits enabled for ' +
          shown(plan.postgresql.database) + '.' + shown(plan.postgresql.schema) + ' at ' + plan.postgresql.host + ':' + plan.postgresql.port] : []),
        'Use artifacts you trust. The JVM uses your account permissions and the credentials you supply.'].join('\n\n') }, action) === action;
  }

  async function manageVersions(profile) {
    const picked = await vscode.window.showQuickPick([{ label: 'Add Driver Version', add: true }, ...profile.versions.map(item => ({
      item, label: item.name, description: (item.id === profile.selectedVersion ? 'Selected · ' : '') + item.libraries.length + ' libraries · ' + item.classpathFingerprint.slice(0, 12),
      detail: item.jar
    }))], { title: profile.name + ' · Driver Versions' });
    if (!picked) return;
    if (picked.add) {
      const draft = await driverDraft('Driver Version Name', Boolean(profile.postgresql));
      if (!draft) return;
      const plan = await progress('Reviewing JDBC Version and Libraries', signal => api.prepareVersion(profile.id, draft, { signal }));
      if (await approve(plan)) return api.saveVersion(plan.id, true);
      return;
    }
    if (picked.item.id === profile.selectedVersion) return;
    const action = await vscode.window.showQuickPick(['Select version', 'Remove version approval'], { title: picked.label });
    if (action === 'Select version') return api.selectVersion(profile.id, picked.item.id);
    if (action === 'Remove version approval' && await vscode.window.showWarningMessage('Remove approval for ' + picked.label + '?',
      { modal: true }, 'Remove Version') === 'Remove Version') return api.removeVersion(profile.id, picked.item.id);
  }

  // The user of a PostgreSQL source stands in its settings. The list of the approved drivers lets connect as somebody else.
  async function openProfile(profile, askUser = false) {
    const url = profile.postgresql ? '' : await vscode.window.showInputBox({ title: 'JDBC Connection URL', password: true });
    if (url === undefined) return;
    const user = !askUser && profile.postgresql && profile.user ? profile.user : await vscode.window.showInputBox({ title: 'JDBC User Name', value: profile.user || '' });
    if (user === undefined) return;
    const keeps = Boolean(profile.postgresql) && user === profile.user;
    const identity = logIdentity(null, profile);
    restoreLogSettings(identity);
    const connect = async given => {
      const password = given ?? (keeps ? await passwordStore.read(profile.id) : undefined);
      if (password === undefined) throw Object.assign(dialogError('Enter the PostgreSQL password to connect.'), { passwordNeeded: true });
      const log = identity.supported ? driverLogCapture.begin(identity.key, identity.scope, identity.driverClass) : {};
      try {
        const opened = await connectionDiagnostics.capture(identity.key, () =>
          progress('Opening JDBC Connection', signal => api.open(profile.id, { url, user, password },
            { signal, ...log })), identity.scope);
        // Nothing stays connected behind an error.
        if (keeps) await passwordStore.rememberForConnection(profile.id, password).catch(error => { if (api.active()?.id === profile.id) api.close(); throw error; });
        return opened;
      } catch (error) {
        if (keeps && given === undefined && loginRefused(error)) passwordStore.refuse(profile.id);
        throw error;
      }
    };
    const catalog = await connectWithPassword({ vscode, label: 'JDBC', connect, row: { profile: { name: profile.name, user },
      hasAvailablePassword: keeps && passwordStore.availablePassword(profile.id), passwordPolicy: keeps ? passwordStore.policy(profile.id) : 'never' } });
    if (!catalog) return;
    // Whoever waits for the connection, such as a console that runs a statement, does not wait until this notice is closed.
    void vscode.window.showInformationMessage('Opened ' + profile.name + ' · ' + catalog.connection.product + '.');
    return catalog;
  }

  const explorer = {
    getChildren(parent) {
      if (!vscode.workspace.isTrusted) return [];
      if (!parent) {
       const approved = api.list().filter(profile => profile.postgresql).map(profile => {
        const active = api.active()?.id === profile.id;
        const node = new vscode.TreeItem(profile.name, active
          ? vscode.TreeItemCollapsibleState.Collapsed : vscode.TreeItemCollapsibleState.None);
        node.id = 'jdbc-profile:' + profile.id;
        node.kind = 'jdbc-profile';
        node.profileId = profile.id;
        node.profileRevision = JSON.stringify([profile.name, profile.user || '',
          profile.postgresql, profile.selectedVersion]);
        node.contextValue = active ? 'rocketbrain.jdbcProfileActive' : 'rocketbrain.jdbcProfile';
        node.iconPath = new vscode.ThemeIcon('database');
        if (active) { node.description = '1'; node.children = () => connectedRows(node, profile.postgresql ? 'postgresql' : dialectOf(profile.urlTemplate)); }
        else node.command = { command: 'rocketbrain.jdbc.openProfile', title: 'Connect', arguments: [profile.id] };
        if (!active && kept) node.children = () => kept.children(node, treeRows);
        return node;
       });
       const custom = sourceAdapter.list().map(row => {
         const active = sourceAdapter.active()?.id === row.id;
         const node = new vscode.TreeItem(row.profile.name, active
           ? vscode.TreeItemCollapsibleState.Collapsed : vscode.TreeItemCollapsibleState.None);
         node.id = 'jdbc-source:' + row.id;
         node.kind = 'jdbc-profile';
         node.profileId = row.profile.driverId;
         node.sourceId = row.id;
         node.sourceRevision = row.revision;
         node.contextValue = active ? 'rocketbrain.jdbcProfileActive' : 'rocketbrain.jdbcProfile';
         node.iconPath = new vscode.ThemeIcon('database');
         if (row.driverStatus !== 'ready') node.tooltip = 'JDBC driver ' + row.driverStatus;
         if (active) { node.description = '1'; node.children = () => connectedRows(node, dialectOf(row.profile.jdbcUrl)); }
          else node.command = { command: 'rocketbrain.jdbc.openSource',
            title: 'Connect', arguments: [{ sourceId: row.id }] };
          if (!active && kept) node.children = () => kept.children(node, treeRows);
         return node;
       });
       return approved.concat(custom);
      }
      return parent.children?.() ?? [];
    }
  };
  const treeRows = createTreeRows(vscode, () => database?.explorerViewOptions?.read() ?? viewDefaults);
  let catalogSeen;
  /** The rows below a connected source: the catalog its connection read. */
  function connectedRows(parent, dialect) {
    const here = () => parent.profileId === api.active()?.id && (!parent.sourceId || sourceAdapter.active()?.id === parent.sourceId);
    if (!here()) return [];
    const catalog = api.catalog(), connectionId = api.connectionId();
    if (catalogSeen?.connectionId !== connectionId) catalogSeen = { connectionId, at: new Date().toISOString() };
    const plans = api.supportsPostgreSqlPlans();
    // A row reads its table by its number in the list of this connection. Another connection of the same source numbers its objects anew.
    const current = () => here() && api.connectionId() === connectionId;
    return schemaRows(treeRows, parent, { loadedAt: catalogSeen.at, truncated: catalog.truncated, dialect, schemas: schemasOf(catalog.objects, catalog.connection, (object, index) => {
      const contextValue = !plans ? undefined : ['TABLE', 'BASE TABLE'].includes(object.kind) ? 'rocketbrain.jdbcObjectTable' : ['VIEW', 'MATERIALIZED VIEW'].includes(object.kind) ? 'rocketbrain.jdbcObjectView' : undefined;
      const objectTarget = { profileId: parent.profileId, sourceId: parent.sourceId, connectionId, objectIndex: index, object: { ...object } };
      const details = async () => {
        const detail = await readRow(index, current).catch(error => { throw tellingError(error); });
        if (!detail || !current()) return unread();
        const result = driverDetail(detail, dialectOf(api.consoleRoute().credential.url));
        kept?.detail(parent.sourceId ?? parent.profileId, objectTarget, result);
        return result;
      };
      // A double-click opens a row of a PostgreSQL profile by its context value (src/db/explorer-selection-vscode.js). A command would open it once more.
      return { row: { kind: 'jdbc-object', objectIndex: index, object: { ...object }, objectTarget, isCurrent: current, contextValue,
        ...(!contextValue && { command: { command: 'rocketbrain.jdbc.openObjectData', title: 'Open Data', arguments: [objectTarget] } }) }, details };
    }, catalog) });
  }
  database?.attachJdbcSource(explorer);

  command('addDriver', async kindHint => {
    api.list();
    const kind = kindHint === 'PostgreSQL' ? 'PostgreSQL' :
      await vscode.window.showQuickPick(['PostgreSQL', 'Other JDBC driver'], { title: 'Database Driver Kind' });
    if (!kind) return;
    const draft = await driverDraft('JDBC Profile Name', kind === 'PostgreSQL');
    if (!draft) return;
    if (kind === 'PostgreSQL') {
      draft.postgresql = await choosePostgreSqlRoute();
      if (!draft.postgresql) return;
      const mode = await vscode.window.showQuickPick(['Read-only queries and estimates', 'Allow reviewed PostgreSQL cell edits'],
        { title: 'Approve PostgreSQL Profile Capabilities' });
      if (!mode) return;
      draft.postgresqlGridEditing = mode === 'Allow reviewed PostgreSQL cell edits';
    }
    const plan = await progress('Reviewing JDBC Driver JARs', signal => api.prepare(draft, { signal }));
    if (await approve(plan)) return api.save(plan.id, true);
  });
  api.dialogDriverAdapter = createCustomDriverDialogAdapter(api, { approve });
  /** To whom a password goes, and under which protection. The database and the schema of a server do not matter. */
  const targetOf = ({ user, route }) => JSON.stringify([user, route.host, route.port, route.tls, route.ca ?? null]);
  const lately = new Map();
  /**
   * Whether these JARs may run for a source. They were approved when it was saved, or for a draft of it within the last five minutes. Another
   * server or another protection is asked for again, because the question tells how the connection is protected.
   */
  async function approveFor(draft, plan) {
    const saved = api.dialogAdapter.list().find(row => row.id === draft.id), target = targetOf(draft);
    if (saved && api.list().find(item => item.id === draft.id).classpathFingerprint === plan.classpathFingerprint &&
        saved.profile.postgresqlGridEditing === draft.postgresqlGridEditing && targetOf(api.dialogAdapter.normalize(saved.profile)) === target) return true;
    const key = draft.id && JSON.stringify([draft.id, plan.classpathFingerprint, draft.postgresqlGridEditing, target]);
    for (const [known, until] of lately) if (until <= Date.now()) lately.delete(known);
    if (lately.has(key)) return true;
    if (!await approve(plan)) return false;
    if (key) lately.set(key, Date.now() + 5 * 60 * 1000);
    return true;
  }
  api.dialogAdapter = {
    storesPasswords: passwordStore.available,
    /** Whether what was typed as the password of one of these two may also go to the other. */
    sameTarget(left, right) { return targetOf(this.normalize(left)) === targetOf(this.normalize(right)); },
    list() {
      return api.list().filter(item => item.postgresql).map(item => ({
        id: item.id,
        profile: {
          id: item.id, name: item.name, host: item.postgresql.host, port: item.postgresql.port,
          user: item.user || '', database: item.postgresql.database, schema: item.postgresql.schema,
          postgresqlTls: item.postgresql.tls, ca: item.postgresql.ca || '', jar: item.jar,
          connectionType: item.postgresql.connectionType || 'default',
          jdbcUrl: item.postgresql.jdbcUrl || postgresJdbcEndpointUrl(item.postgresql),
          postgresqlGridEditing: item.postgresqlGridEditing === true
        },
        revision: JSON.stringify([item.name, item.user || '', item.postgresql, item.selectedVersion]),
        hasSavedPassword: passwordStore.has(item.id),
        hasAvailablePassword: passwordStore.availablePassword(item.id),
        passwordPolicy: passwordStore.policy(item.id), engine: 'postgresql'
      }));
    },
    normalize(profile) {
      if (typeof profile?.name !== 'string' || !profile.name.trim() || profile.name.length > 80 ||
          typeof profile.user !== 'string' || !profile.user.trim() || profile.user.length > 128 ||
          typeof profile.jar !== 'string' || !path.isAbsolute(profile.jar) ||
          !/\.jar$/i.test(profile.jar) || profile.jar.length > 4096) {
        throw dialogError('Enter a PostgreSQL profile name, user, and absolute local driver JAR path.');
      }
      const connectionType = profile.connectionType || 'default';
      return {
        id: profile.id, name: profile.name.trim(), user: profile.user.trim(), jar: profile.jar,
        route: postgresqlRoute({ host: profile.host, port: profile.port, database: profile.database,
          schema: profile.schema, tls: profile.postgresqlTls, ca: profile.ca || undefined,
          connectionType, ...(connectionType === 'url-only' && { jdbcUrl: profile.jdbcUrl }) }),
        postgresqlGridEditing: profile.postgresqlGridEditing === true
      };
    },
    async test({ profile, password }) {
      const draft = this.normalize(profile);
      const previous = this.list().find(row => row.id === draft.id);
      const kept = password === undefined && previous && targetOf(draft) === targetOf(this.normalize(previous.profile));
      if (kept) password = await passwordStore.stored(draft.id);
      if (typeof password !== 'string') throw dialogError('Enter a PostgreSQL password for this test.');
      const existing = api.list().find(item => item.id === draft.id);
      const plan = await api.prepare({ name: draft.name, user: draft.user, jar: draft.jar,
        driverClass: 'org.postgresql.Driver', libraries: existing?.libraries.map(item => item.jar) || [], postgresql: draft.route,
        postgresqlGridEditing: draft.postgresqlGridEditing });
      if (!await approveFor(draft, plan)) throw dialogError('The PostgreSQL driver approval was cancelled.');
      const catalog = await api.testPrepared(plan.id, { user: draft.user, password }, true);
      if (kept) passwordStore.accept(draft.id);
      return { database: catalog.connection.catalog || draft.route.database,
        serverVersion: catalog.connection.version };
    },
    async save({ profile, expectedRevision, password, rememberPassword = false, passwordPolicy, verify = false }) {
      const draft = this.normalize(profile);
      const policy = passwordPolicy === undefined ? (rememberPassword ? 'forever' : 'never') : passwordPolicy;
      if (!['never', 'forSession', 'untilRestart', 'forever'].includes(policy) ||
          rememberPassword !== (policy === 'forever'))
        throw dialogError('Choose a supported PostgreSQL password storage period.');
      const existing = this.list().find(row => row.id === draft.id);
      if (existing && (existing.revision !== expectedRevision || existing.profile.jar !== draft.jar ||
          existing.profile.postgresqlGridEditing !== draft.postgresqlGridEditing))
        throw dialogError('The PostgreSQL driver approval or profile changed. Reopen the data source.');
      if (!existing && expectedRevision !== undefined && expectedRevision !== null)
        throw dialogError('The PostgreSQL source changed. Reopen it.');
      if (policy === 'forever' && !passwordStore.available)
        throw dialogError('PostgreSQL password storage is unavailable. Choose Never.');
      const sameTarget = existing && targetOf(draft) === targetOf(this.normalize(existing.profile));
      const credential = typeof password === 'string' ? password :
        sameTarget ? await passwordStore.stored(draft.id) : undefined;
      const checks = verify && policy === 'forever' && typeof password === 'string';
      let saved;
      if (existing) {
        // A connect with the old settings would be waited for, and would then keep its password for the new ones.
        api.stopConnecting(draft.id);
        if (checks) await this.test({ profile, password: credential });
        saved = await passwordStore.withPolicyChange(draft.id, policy, credential,
          () => api.updatePostgreSql(draft.id, { name: draft.name, user: draft.user,
            postgresql: draft.route, expectedRevision }));
      } else {
        const plan = await api.prepare({ name: draft.name, user: draft.user, jar: draft.jar,
          driverClass: 'org.postgresql.Driver', libraries: [], postgresql: draft.route,
          postgresqlGridEditing: draft.postgresqlGridEditing });
        if (!await approveFor(draft, plan)) throw dialogError('The PostgreSQL driver approval was cancelled.');
        // The JARs that were just approved are the ones that are kept: the check asks no second time.
        if (checks) await api.testPrepared(plan.id, { user: draft.user, password: credential }, true);
        saved = await passwordStore.withPolicyChange(plan.id, policy, credential,
          () => api.save(plan.id, true));
      }
      refreshSources();
      return this.list().find(row => row.id === saved.id);
    },
    async duplicate({ id, revision, profile }) {
      const row = this.list().find(item => item.id === id && item.revision === revision);
      if (!row) throw dialogError('The PostgreSQL data source changed. Reopen it.');
      const passwordPolicy = passwordStore.policy(id), same = targetOf(this.normalize(row.profile)) === targetOf(this.normalize(profile));
      return this.save({ profile, password: same ? await passwordStore.stored(id) : undefined, passwordPolicy, rememberPassword: passwordPolicy === 'forever' });
    },
    async openSaved({ id, revision, password }) {
      const row = this.list().find(item => item.id === id && item.revision === revision);
      if (!row) throw dialogError('The PostgreSQL data source changed. Reopen it.');
      const credential = typeof password === 'string' ? password : await passwordStore.read(id);
      if (typeof credential !== 'string') throw Object.assign(dialogError('Enter the PostgreSQL password to connect.'), { passwordNeeded: true });
      let catalog;
      try { catalog = await api.open(id, { url: '', user: row.profile.user, password: credential }); }
      catch (error) { if (loginRefused(error) && await passwordStore.stored(id) === credential) passwordStore.refuse(id); throw error; }
      if (!this.list().some(item => item.id === id && item.revision === revision)) {
        if (api.active()?.id === id) api.close();
        throw dialogError('The PostgreSQL data source changed while connecting. Reopen it.');
      }
      try { await passwordStore.rememberForConnection(id, credential); }
      catch (error) { if (api.active()?.id === id) api.close(); throw error; }
      refreshSources();
      return catalog;
    },
    stopConnecting: id => api.stopConnecting(id),
    async remove({ id, expectedRevision }) {
      const existing = this.list().find(row => row.id === id);
      if (!existing || existing.revision !== expectedRevision) throw dialogError('The PostgreSQL source changed. Reopen it.');
      await api.remove(id);
      refreshSources();
      return { removed: true };
    }
  };
  command('dialogPickDriverJar', async () => {
    const [picked] = await vscode.window.showOpenDialog({ title: 'Select PostgreSQL JDBC driver JAR',
      canSelectFiles: true, canSelectFolders: false, canSelectMany: false, filters: { JAR: ['jar'] } }) || [];
    return picked?.scheme === 'file' && !picked.authority ? picked.fsPath : undefined;
  });
  command('dialogPickCustomDriverJars', async () => {
    const picked = await vscode.window.showOpenDialog({ title: 'Select JDBC driver and library JARs',
      canSelectFiles: true, canSelectFolders: false, canSelectMany: true, filters: { JAR: ['jar'] } });
    if (!picked?.length) return;
    if (picked.length > maxLibraries + 1 || picked.some(item => item.scheme !== 'file' || item.authority ||
      !/\.jar$/iu.test(item.fsPath || ''))) throw dialogError('Select at most seven local JAR files.');
    return picked.map(item => item.fsPath);
  });
  command('profiles', async () => {
    const items = api.list();
    if (!items.length) throw Error('Add and approve a JDBC driver first.');
    const picked = await vscode.window.showQuickPick(items.map(item => ({ item, label: item.name,
      description: item.versions.find(entry => entry.id === item.selectedVersion).name + ' · ' + item.driverClass })), { title: 'Approved JDBC Profiles' });
    if (!picked) return;
    const choice = await vscode.window.showQuickPick(['Open connection', 'Manage driver versions', 'Remove approval'], { title: picked.label });
    if (choice === 'Manage driver versions') return manageVersions(picked.item);
    if (choice === 'Remove approval') {
      if (await vscode.window.showWarningMessage('Remove JDBC approval for ' + picked.label + '?', { modal: true }, 'Remove Approval') === 'Remove Approval') {
        await api.remove(picked.item.id);
      }
      return;
    }
    if (choice !== 'Open connection') return;
    return openProfile(picked.item, true);
  });
  command('openProfile', target => {
    const id = typeof target === 'string' ? target : target?.profileId;
    const profile = api.list().find(item => item.id === id);
    if (!profile) throw Error('Choose a current approved JDBC profile.');
    if (target?.revision !== undefined && !api.dialogAdapter.list().some(item=>
      item.id===id&&item.revision===target.revision)) throw staleConsoleError();
    return openProfile(profile);
  });
  command('openSource', async target => {
    const id = typeof target === 'string' ? target : target?.sourceId;
    const row = sourceAdapter.list().find(item => item.id === id);
    if (!row) throw dialogError('Choose a saved custom JDBC data source.');
    if (target?.revision !== undefined && row.revision!==target.revision)
      throw staleConsoleError();
    const identity = logIdentity(row, null);
    restoreLogSettings(identity);
    const catalog = await connectWithPassword({ vscode, label: 'JDBC', row, connect: password => {
      const log = identity.supported ? driverLogCapture.begin(identity.key, identity.scope, identity.driverClass) : {};
      return connectionDiagnostics.capture(identity.key, () =>
        progress('Opening JDBC Data Source', signal => sourceAdapter.open({ id, password, signal, ...log })),
      identity.scope);
    } });
    if (!catalog) return;
    void vscode.window.showInformationMessage('Opened ' + row.profile.name + ' · ' + catalog.connection.product + '.');
    return catalog;
  });
  command('showLogSettings', async target => {
    const focused = target && typeof target === 'object' ? target : database?.selectedDatabaseExplorerItem?.();
    const source = focused?.sourceId && sourceAdapter.list().find(row => row.id === focused.sourceId);
    const profile = !source && /^rocketbrain\.jdbcProfile(?:Active)?$/u.test(focused?.contextValue || '') &&
      focused?.profileId && api.list().find(row => row.id === focused.profileId);
    if (!source && !profile) {
      if (!/^rocketbrain\.(?:connection|oracle|h2|hsqldb|derby|cockroach|sqlServer|sqlite|duckdb)Profile(?:Active)?$/u
        .test(focused?.contextValue || '')) {
        throw dialogError('Choose a saved data source in Database Explorer.');
      }
      await vscode.commands.executeCommand('rocketbrain.desktop.promptForm', {
        title: 'JDBC Log Settings',
        description: 'JDBC driver logging is unavailable for this data source in Rocketbrain. No driver log is created.',
        fields: [
          { name: 'enabled', label: 'Enabled (unavailable)', type: 'checkbox', disabled: true },
          { name: 'level', label: 'Driver log Level', type: 'text', disabled: true },
          { name: 'extraPath', label: 'Driver log extra path', type: 'text', disabled: true },
          { name: 'customConfiguration', label: 'Custom configuration', type: 'text', disabled: true }
        ],
        actions: [{ id: 'cancel', label: 'Close', primary: true }]
      });
      return { driverLogging: false, captureSummary: false };
    }
    const identity = logIdentity(source, profile);
    const { key, scope, supported } = identity;
    restoreLogSettings(identity);
    const current = () => {
      const fresh = source ? sourceAdapter.list().find(row => row.id === source.id) :
        api.list().find(row => row.id === profile.id);
      return Boolean(fresh && logIdentity(source ? fresh : null, source ? null : fresh).scope === scope &&
        (source || fresh.name === profile.name && fresh.user === profile.user &&
          fresh.urlTemplate === profile.urlTemplate &&
          JSON.stringify(fresh.postgresql) === JSON.stringify(profile.postgresql)));
    };
    const result = await vscode.commands.executeCommand('rocketbrain.desktop.promptForm', {
      title: 'JDBC Log Settings',
      description: supported ?
        'Enable this driver’s JUL event metadata for the next connection attempt. Level and provider are captured in memory; raw messages, file output and custom configuration are unavailable.' :
        'This driver has no supported JUL capture in Rocketbrain. No driver log file is created. A limited connection attempt summary can be captured in memory.',
      fields: [
        { name: 'enabled', label: 'Enabled (driver event metadata only)', type: 'checkbox',
          value: supported && Boolean(driverLogCapture.level(key, scope)), disabled: !supported },
        { name: 'level', label: 'Driver log Level', type: 'select',
          value: driverLogCapture.level(key, scope) || 'INFO', disabled: !supported,
          options: ['INFO', 'FINE', 'FINEST'].map(value => ({ label: value, value })) },
        { name: 'extraPath', label: 'Driver log extra path', type: 'text', value: '', disabled: true },
        { name: 'customConfiguration', label: 'Custom configuration', type: 'text', value: '', disabled: true },
        { name: 'captureSummary', label: 'Capture connection attempt summary in memory', type: 'checkbox',
          value: connectionDiagnostics.isEnabled(key, scope) }
      ],
      actions: [{ id: 'cancel', label: 'Cancel' }, { id: 'view', label: 'View Last Attempt' },
        { id: 'ok', label: 'OK', primary: true }]
    });
    if (!result || result.action === 'cancel') return;
    const assertCurrent = () => {
      if (!current()) throw Object.assign(Error('The JDBC data source changed. Open its diagnostics again.'),
        { code: 'ROCKETBRAIN_JDBC_DIAGNOSTICS_STALE' });
    };
    assertCurrent();
    if (result.action === 'view') {
      const last = connectionDiagnostics.last(key, scope);
      const lines = ['Connection attempt summary (not a JDBC driver log)',
        'Stored in memory only; no driver messages or credentials are captured.', ''];
      if (last) lines.push('Outcome: ' + last.outcome, 'Category: ' + last.category,
        'Completed: ' + last.capturedAt, 'Duration: ' + last.durationMs + ' ms');
      else lines.push('No connection attempt has been captured for this source.');
      const driverLog = driverLogCapture.last(key, scope);
      lines.push('', 'JDBC driver event metadata (raw messages omitted)');
      if (driverLog) {
        lines.push('Provider: ' + driverLog.provider, 'Configured level: ' + driverLog.configuredLevel,
          'Records: ' + driverLog.events.length + (driverLog.truncated ? ' (limited to 128)' : ''));
        for (const event of driverLog.events) lines.push(event.at + ' ' + event.level);
      } else lines.push('No driver events captured for this source.');
      await showDocument('jdbc-connection-attempt.txt', lines.join('\n'));
      return last;
    }
    if (result.action !== 'ok') return;
    if (result.values?.extraPath || result.values?.customConfiguration)
      throw dialogError('Driver log paths and custom JUL configuration are not supported.');
    if (result.values?.enabled && !supported) throw dialogError('This driver logger is unavailable.');
    const selectedLevel = result.values?.enabled === true ? result.values.level : '';
    const captureSummary = result.values?.captureSummary === true;
    await persistedLogSettings.save(key, scope, selectedLevel, captureSummary, assertCurrent);
    driverLogCapture.configure(key, scope, selectedLevel);
    connectionDiagnostics.setEnabled(key, captureSummary, scope);
    const level = driverLogCapture.level(key, scope);
    return { driverLogging: Boolean(level), ...(level && { level }),
      captureSummary: connectionDiagnostics.isEnabled(key, scope) };
  });
  command('newQuery', async () => {
    const opened = sourceAdapter.active() || api.active();
    if (!opened) throw Error('Open a saved JDBC connection first.');
    return vscode.commands.executeCommand('rocketbrain.db.files.newConsole', { profileId: opened.id });
  });
  command('run', async () => {
    const sql = jdbcSql();
    const editor = vscode.window.activeTextEditor;
    const source = sourceAdapter.active() || api.active();
    const connectionId = api.connectionId();
    const started = performance.now();
    const result = await progress('Running JDBC Query', signal => api.query(sql, { signal }));
    if (!source || api.connectionId() !== connectionId)
      throw Error('The JDBC connection changed. Run the query again.');
    if (database?.publishJdbcResult) {
      await database.publishJdbcResult({ sql, source: source.name,
        report: { ...result, durationMs: performance.now() - started }, editor });
    } else {
      await show('query-results.json', result);
    }
    return result;
  });
  command('estimatePostgreSqlPlan', async () => {
    const sql = planSql();
    const result = await progress('Estimating PostgreSQL Plan', signal => api.estimatePostgreSqlPlan(sql, { signal }));
    return show('postgresql-estimated-plan.txt', result, renderPostgreSqlPlan(result));
  });
  command('reviewPostgreSqlMeasurement', async () => {
    const sql = planSql(), source = vscode.window.activeTextEditor.document, version = source.version;
    const review = await progress('Reviewing PostgreSQL Measurement', signal => api.reviewPostgreSqlMeasurement(sql, { signal }));
    try {
      if (source.isClosed || source.version !== version) throw Error('The JDBC SQL changed. Review the exact current selection again.');
      const text = renderPostgreSqlPlanReview(review);
      const document = await showDocument('postgresql-measurement-review.txt', text,
        { preview: false, viewColumn: vscode.ViewColumn.Beside });
      while (planPreviews.size >= 4) {
        const key = planPreviews.keys().next().value;
        api.discardPostgreSqlMeasurement(planPreviews.get(key).review.id);
        planPreviews.delete(key);
      }
      planPreviews.set(document.uri.toString(), { review, source, version, text });
      return { ...review, reviewUri: document.uri.toString() };
    } catch (error) { api.discardPostgreSqlMeasurement(review.id); throw error; }
  });
  command('measurePostgreSqlPlan', async () => {
    const document = vscode.window.activeTextEditor?.document;
    const key = document?.uri.toString(), preview = planPreviews.get(key);
    const fresh = () => preview && planPreviews.get(key) === preview && preview.review.expiresAt > Date.now() &&
      !preview.source.isClosed && preview.source.version === preview.version && document.getText() === preview.text;
    if (!fresh()) throw Error('Open a current PostgreSQL measurement review for the unchanged JDBC SQL editor.');
    const { estimate, id } = preview.review;
    const choice = await vscode.window.showWarningMessage('Run the reviewed SELECT on PostgreSQL to measure execution and buffers?',
      { modal: true, detail: 'Target ' + [estimate.database, estimate.schema, estimate.table].map(shown).join('.') +
        '. PostgreSQL holds a short, read-only measurement lock and releases it on rollback.' }, 'Measure Reviewed SELECT');
    if (choice !== 'Measure Reviewed SELECT') return;
    if (!fresh()) throw Error('The approved SQL or review changed during confirmation. Review it again.');
    planPreviews.delete(key);
    const result = await progress('Measuring PostgreSQL Plan', signal => api.measurePostgreSqlPlan(id, true, { signal }));
    return show('postgresql-measured-plan.txt', result, renderPostgreSqlPlan(result));
  });
  command('openPostgreSqlPlanJson', async () => {
    const captures = api.postgreSqlPlanCaptures();
    if (!captures.length) throw Error('Capture a PostgreSQL plan first.');
    const selected = await chooseCapture('Open Original PostgreSQL Plan JSON', captures);
    if (!selected) return;
    const result = api.postgreSqlPlanCapture(selected.id);
    return show(result.measured ? 'postgresql-measured-plan.json' : 'postgresql-estimated-plan.json', result, result.raw);
  });
  command('comparePostgreSqlPlans', async () => {
    const captures = api.postgreSqlPlanCaptures();
    if (captures.length < 2) throw Error('Capture two PostgreSQL plans from this connection first.');
    const left = await chooseCapture('Choose Baseline PostgreSQL Plan', captures);
    if (!left) return;
    const right = await chooseCapture('Choose Candidate PostgreSQL Plan', captures.filter(item => item.id !== left.id));
    if (!right) return;
    return show('postgresql-plan-comparison.json', api.comparePostgreSqlPlans(left.id, right.id));
  });
  let tableOpener;
  /** Opens tables with a connection of their own: `open(object)`. */
  api.attachTableOpener = open => { tableOpener = open; };
  command('openPostgreSqlGrid', table => openPostgreSqlGrid({ vscode, api, progress, table }));
  command('openObjectData', target => tableOpener ? tableOpener(observedJdbcObject(api, target).object) : openPostgreSqlObjectData({ api, target, progress,
    ...(database?.openJdbcTableData && { openTable: value => database.openJdbcTableData(value) }),
    publish: database?.publishJdbcResult ? value => database.publishJdbcResult(value) :
      value => show('query-results.json', value.report) }));
  command('openObjectGrid', target => {
    const { object } = observedPostgreSqlObject(api, target);
    if (!['TABLE', 'BASE TABLE'].includes(object.kind)) throw Error('Choose a PostgreSQL table for cell editing.');
    return openPostgreSqlGrid({ vscode, api, progress, table: object.name });
  });
  command('browse', async () => {
    const catalog = api.catalog();
    const rows = catalog.objects.map((item, index) => ({ index, label: [item.catalog, item.schema, item.name].filter(Boolean).join('.'), description: item.kind }));
    const selected = await vscode.window.showQuickPick(rows, { title: 'Browse JDBC Tables and Views',
      placeHolder: catalog.truncated ? 'First 5,000 objects from the driver' : undefined });
    if (!selected) return;
    return show('table-columns.json', await progress('Inspecting JDBC Columns', signal => api.describe(selected.index, { signal })));
  });
  command('close', () => { api.stopConnecting(); sourceAdapter.stopConnecting(); api.close(); output.clear(); planPreviews.clear(); });
  return api;
}

module.exports = { registerJdbc, expirePreviousPasswordOnOpen };
