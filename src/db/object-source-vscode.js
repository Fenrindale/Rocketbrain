'use strict';

const { randomUUID } = require('node:crypto');
const { contextOf, listNames, loadSource } = require('./object-source');
const { inspectSequence, sequenceDetailsText } = require('./sequence-details');
const { searchDatabaseText, textHash } = require('./unified-search');
const { sourceTokens, sourceRange } = require('./sql-analysis');
const { ddlDefinitionLocation, ddlUsageTargetAt } = require('./sql-ddl-location');
const { renderDefinition, mysqlObjects, mysqlScript } = require('./managed-table-definition');
const { readMysqlTable } = require('./mysql-table-model');
const { mysqlName } = require('./mysql-ddl');
const { placeOf } = require('./table-ddl');
const { isApplicationSchema, limits: viewImpactLimits } = require('./view-impact');
const { registerViewImpact } = require('./view-impact-vscode');
const { registerCatalogUsages } = require('./catalog-usages-vscode');

const scheme = 'rocketbrain-object-source';

function displayPathPart(value) {
  const part = String(value ?? '').replace(/[\\/\u0000-\u001f\u007f]/g, '_');
  return part && part !== '.' && part !== '..' ? part : '_';
}

function managedTablePath(object, sourceLabel) {
  const label = displayPathPart(sourceLabel);
  const folder = { view: 'views', trigger: 'triggers', procedure: 'routines', function: 'routines' }[object.kind] ?? 'tables';
  return '/Database/' + label + '/' + displayPathPart(object.schema) + '/' + folder + '/' + displayPathPart(object.name);
}
const maxDocuments = 16;
const invalidated = '-- This database source is no longer available on the current connection. Open the object source again.';

function registerObjectSources(vscode, { database, captureFileUsages, savedSourceCount, desktop = false }) {
  const changed = new vscode.EventEmitter(), documents = new Map();
  let generation = 0, disposed = false;
  let inspectionTail = Promise.resolve();
  let inspections = 0;

  function check(frame) {
    if (disposed || !vscode.workspace.isTrusted) throw Error('Open a trusted workspace to read object source.');
    if (frame !== generation) throw Error('The metadata connection changed. Browse object source again.');
  }

  function inspect(action, frame = generation, assertActive = () => {}, reportStage = () => {}) {
    check(frame);
    assertActive();
    if (inspections >= maxDocuments) throw Error('Finish the pending object source inspections before requesting more.');
    inspections++;
    const request = inspectionTail.then(() => {
      check(frame);
      assertActive();
      reportStage('acquire-live-catalog');
      return database.withDatabaseAdmin(async lease => {
        let connection;
        const query = async (sql, values) => {
          check(frame);
          assertActive();
          if (!lease.guard()) throw Error('The metadata connection changed. Browse object source again.');
          const result = await lease.db._metadataQuery(sql, values);
          check(frame);
          assertActive();
          const current = lease.db._metadataSession.connection;
          if (!lease.guard() || !current || connection && current !== connection) {
            throw Error('The metadata connection changed. Browse object source again.');
          }
          connection = current;
          return result;
        };
        reportStage('confirm-live-catalog-context');
        const value = await action(query, await contextOf(query));
        return { value, epoch: lease.epoch };
      });
    });
    const finished = request.finally(() => { inspections--; });
    inspectionTail = finished.catch(() => {});
    return finished;
  }

  async function list(request, frame) {
    const { value } = await inspect(async (query, context) => ({ ...context, ...await listNames(query, context, request) }), frame);
    return value;
  }

  async function confirmObjectReference(object, assertCurrent) {
    if (!['procedure', 'function'].includes(object.kind)) return;
    const { value } = await inspect((query, context) => listNames(query, context,
      { schema: object.schema, kind: object.kind, prefix: object.name }), generation, assertCurrent);
    const matching = value.items.filter(item => item.name.toLowerCase() === object.name.toLowerCase());
    if (matching.length === 1) return { object: matching[0], observed: true };
  }

  function captureNavigationTarget(document) {
    const key = document?.uri.toString(), retained = documents.get(key), frame = generation;
    if (retained?.external && !retained.external.shown?.()) return;
    if (retained?.sourceAlive && !retained.sourceAlive()) return;
    const original = retained?.source.replaceAll('\r\n', '\n');
    const rawSource = retained?.rawSource;
    const matches = () => !document.isClosed && document.getText().replaceAll('\r\n', '\n') === original;
    if (retained?.presentation !== 'source' || !matches()) return;
    return { object: { ...retained.object }, assertCurrent() {
      if (retained.sourceAlive) {
        if (!retained.sourceAlive()) throw Error('The database profile changed. Open the object source again.');
        if (retained.external && !retained.external.shown()) throw Error('Database Explorer shows another data source. Open the object source again.');
      } else check(frame);
      if (documents.get(key) !== retained || retained.sourceAlive && !retained.sourceAlive() ||
          retained.rawSource !== rawSource || retained.source.replaceAll('\r\n', '\n') !== original || !matches()) {
        throw Error('The displayed database definition changed. Open Select In again.');
      }
    } };
  }

  function captureDeclarationReference(document, position) {
    if (!vscode.workspace.isTrusted) return;
    const captured = captureNavigationTarget(document);
    if (!captured) return;
    const retained = documents.get(document.uri.toString());
    const target = ddlUsageTargetAt({ ...retained, source: document.getText() }, document.offsetAt(position), retained.sqlMode);
    if (!target) return;
    const { observedObjectReference } = require('./sql-copy-reference');
    const text = observedObjectReference({ object: captured.object, observed: true,
      ...(target.column !== undefined && { member: { name: target.column } }) }, retained.dialect);
    if (text) return { text, assertCurrent: captured.assertCurrent };
  }

  function forget(key) {
    const previous = documents.get(key);
    if (!previous) return;
    previous.invalidated = true;
    documents.delete(key);
    changed.fire(previous.uri);
  }

  /** The oldest definition that no tab shows: those that were only looked up, as under a pointer that moves over names, go first. */
  function leastNeeded() {
    const shown = new Set((vscode.window.tabGroups?.all ?? []).flatMap(group => group.tabs).map(tab => tab.input?.uri?.toString()));
    return [...documents.keys()].find(key => !shown.has(key)) ?? documents.keys().next().value;
  }

  async function retainDocument(value, epoch, frame, exact, assertActive = () => {}, presentation = 'source', sqlMode, sourceAlive, sourceLabel, singleSourceTitle = false, managedOrigin) {
    check(frame);
    assertActive();
    const identity = JSON.stringify(value.object);
    const existing = [...documents.values()].find(item => item.epoch === epoch && item.identity === identity &&
      item.presentation === presentation && item.sourceLabel === sourceLabel &&
      item.singleSourceTitle === singleSourceTitle &&
      (!item.sourceAlive || item.sourceAlive()) && (!exact || item.source === value.source && item.rawSource === value.rawSource));
    if (existing && existing.source !== value.source) {
      existing.source = value.source;
      changed.fire(existing.uri);
    }
    const filename = [value.object.schema, value.object.name, value.object.kind].join('.').replace(/[\\/:]/g, '_');
    const uri = existing?.uri || vscode.Uri.from(sourceLabel && presentation === 'source'
      ? { scheme, path: managedTablePath(value.object, sourceLabel),
        query: 'rbDdlProfile=' + sourceLabel, fragment: randomUUID() + (singleSourceTitle ? '.plain' : '') }
      : { scheme, path: '/' + randomUUID() + '/' + filename + (presentation === 'source' ? '.sql' : '.txt') });
    const key = uri.toString();
    let retained = existing;
    if (!retained) {
      while (documents.size >= maxDocuments) forget(leastNeeded());
      retained = { object: { ...value.object }, identity, uri, epoch, presentation, sourceLabel, singleSourceTitle,
        source: value.source, rawSource: value.rawSource, dialect: value.dialect, settings: value.settings, sqlMode, sourceAlive, managedOrigin };
      documents.set(key, retained);
    } else {
      retained.dialect = value.dialect;
      retained.settings = value.settings;
      if (sqlMode) retained.sqlMode = sqlMode;
      if (sourceAlive) retained.sourceAlive = sourceAlive;
      if (managedOrigin) retained.managedOrigin = managedOrigin;
    }
    // Changing a virtual document's language closes the old TextDocument in VS Code.
    // Keep its content-provider record during that replacement and bind it to the returned URI.
    retained.opening = (retained.opening || 0) + 1;
    try {
      let document = await vscode.workspace.openTextDocument(uri);
      if (sourceLabel && presentation === 'source' && document.languageId !== 'sql') {
        document = await vscode.languages.setTextDocumentLanguage(document, 'sql');
      }
      check(frame);
      assertActive();
      if (documents.get(key) !== retained) throw Error('The database definition changed while opening it. Resolve it again.');
      const documentKey = document.uri.toString();
      if (documentKey !== key) {
        documents.delete(key);
        retained.uri = document.uri;
        documents.set(documentKey, retained);
      }
      retained.document = document;
      return document;
    } finally {
      retained.opening--;
    }
  }

  async function open(object, frame = generation, navigation) {
    const { value, epoch } = await inspect((query, context) => loadSource(query, context, object), frame);
    if (navigation?.hash && textHash(value.source) !== navigation.hash) throw Error('The database definition changed. Search again.');
    if (navigation?.settingsHash && textHash(JSON.stringify(value.settings)) !== navigation.settingsHash) {
      throw Error('The database definition settings changed. Search again.');
    }
    const anchor = navigation?.member ? memberLocation(value, navigation.member) : navigation?.span;
    const document = await retainDocument(value, epoch, frame, Boolean(navigation));
    if (anchor && document.getText().replace(/\r\n/g, '\n') !== value.source.replace(/\r\n/g, '\n')) {
      throw Error('The observed database source changed in the editor. Search again.');
    }
    const positions = anchor && sourceRange(value.source, anchor.start, anchor.end);
    const selection = positions ? new vscode.Range(positions.start.line, positions.start.character, positions.end.line, positions.end.character) : undefined;
    await vscode.window.showTextDocument(document, { preview: false, ...(selection && { selection }) });
    check(frame);
    return { ...value, documentUri: document.uri.toString() };
  }

  async function definition({ object, member, sqlMode }, assertActive = () => {}, reportStage = () => {}) {
    const frame = generation;
    const { value, epoch } = await inspect((query, context) => {
      reportStage('read-live-object-source');
      return loadSource(query, context, object);
    }, frame, assertActive, reportStage);
    reportStage('find-definition-anchor');
    const anchor = ddlDefinitionLocation(value, member, sqlMode);
    if (!anchor) return undefined;
    reportStage('open-read-only-source-editor');
    const document = await retainDocument(value, epoch, frame, true, assertActive, 'source', sqlMode);
    reportStage('confirm-exact-source-text');
    if (document.getText() !== value.source) throw Error('The database definition changed. Resolve it again.');
    return new vscode.Location(document.uri, new vscode.Range(document.positionAt(anchor.start), document.positionAt(anchor.end)));
  }

  async function loadManagedSource(query, context, object, sqlMode) {
    const value = await loadSource(query, context, object);
    if (object.kind === 'table') value.displayText = await renderDefinition(value, query);
    return value;
  }

  async function definitionForManagedConsole(document, { object, member, sqlMode }, assertCurrent = () => true) {
    if (!database.withManagedSqlObjectSource) return;
    const assertSelection = () => {
      if (!assertCurrent()) throw Error('The managed SQL document or resolve mode changed. Resolve the definition again.');
    };
    assertSelection();
    const { result: value, sourceKey, sourceLabel, sourceAlive } = await database.withManagedSqlObjectSource(document,
      async ({ query, assertActive }) => {
        assertSelection();
        const context = await contextOf(query);
        assertActive();
        assertSelection();
        return loadManagedSource(query, context, object, sqlMode);
      }, assertSelection);
    assertSelection();
    if (!sourceAlive()) return;
    const frame = generation;
    const active = () => {
      assertSelection();
      if (!sourceAlive()) throw Error('The managed database session changed. Resolve the definition again.');
    };
    const observedTable = object.kind === 'table' && typeof sourceLabel === 'string' && sourceLabel.length > 0;
    let singleSourceTitle = false;
    try { singleSourceTitle = observedTable && savedSourceCount?.() === 1; }
    catch { /* Keep the qualified title when the saved source count is unavailable. */ }
    const displayed = observedTable ? { ...value, rawSource: value.source, source: value.displayText } : value;
    const anchor = ddlDefinitionLocation(displayed, member, sqlMode);
    if (!anchor) return;
    const target = await retainDocument(displayed, sourceKey, frame, true, active, 'source', sqlMode, sourceAlive,
      observedTable ? sourceLabel : undefined, singleSourceTitle, document);
    active();
    if (target.getText() !== displayed.source) throw Error('The database definition changed. Resolve it again.');
    return new vscode.Location(target.uri, new vscode.Range(target.positionAt(anchor.start), target.positionAt(anchor.end)));
  }

  async function provideSourceReferences(document, position, _context, token) {
    const key = document.uri.toString();
    const retained = documents.get(key);
    if (retained?.presentation !== 'source' || retained.sourceAlive || retained.source !== document.getText()) return [];
    const target = ddlUsageTargetAt(retained, document.offsetAt(position), retained.sqlMode);
    if (!target) return [];
    const version = document.version;
    const frame = generation;
    const isCurrent = () => !disposed && frame === generation && vscode.workspace.isTrusted && !token?.isCancellationRequested &&
      !document.isClosed && version === document.version && documents.get(key) === retained && retained.source === document.getText();
    if (!isCurrent()) return [];
    const routine = target.kind === 'routine';
    async function confirmRoutine() {
      try {
        const assertActive = () => { if (!isCurrent()) throw Error('The retained routine source is no longer current.'); };
        const { value, epoch } = await inspect((query, context) => loadSource(query, context, retained.object), frame, assertActive);
        return isCurrent() && epoch === retained.epoch && value.source === retained.source && value.dialect === retained.dialect &&
          JSON.stringify(value.settings) === JSON.stringify(retained.settings);
      } catch {
        return false;
      }
    }
    if (routine && !await confirmRoutine()) {
      if (isCurrent()) vscode.window.setStatusBarMessage('Open the current routine definition before finding usages.', 10000);
      return [];
    }
    const captured = await captureFileUsages(target, token, routine ? { retainedRoutine: true } : undefined);
    if (!isCurrent()) return [];
    if (routine && !await confirmRoutine()) {
      if (isCurrent()) vscode.window.setStatusBarMessage('The routine definition changed during usage search. Open it again.', 10000);
      return [];
    }
    if (!captured.report.coverage.complete || captured.report.truncated) {
      vscode.window.setStatusBarMessage('SQL usages are partial. Check project SQL analysis coverage and selected source roots.', 10000);
    }
    return captured.report.references.map(ref => new vscode.Location(vscode.Uri.parse(ref.uri), new vscode.Range(ref.range.start, ref.range.end)));
  }
  async function columnOrigin(input, assertActive = () => {}) {
    const frame = generation;
    const { traceColumnOrigin, originExplanation } = require('./sql-column-origin');
    const { value, epoch } = await inspect((query, context) => traceColumnOrigin(query, context, input, assertActive), frame, assertActive);
    const { loaded, anchor, ...report } = value;
    const document = await retainDocument(loaded, epoch, frame, true, assertActive);
    if (document.getText() !== loaded.source) throw Error('The database definition changed. Resolve it again.');
    const range = new vscode.Range(document.positionAt(anchor.start), document.positionAt(anchor.end));
    return { ...report, quickExplanation: originExplanation(report), location: new vscode.Location(document.uri, range) };
  }

  async function refresh(uri = vscode.window.activeTextEditor?.document.uri) {
    const current = uri?.scheme === scheme && documents.get(uri.toString());
    if (!current) throw Error('Open the database object source before refreshing it.');
    if (current.external) {
      const { text, raw = text } = await current.external.read();
      if (documents.get(uri.toString()) !== current) throw Error('The definition was closed while it was read.');
      if (current.source !== text) { current.source = text; current.rawSource = raw; changed.fire(uri); }
      return { object: current.object, source: text, documentUri: uri.toString() };
    }
    if (current.sourceAlive) {
      const assertSource = () => {
        if (vscode.window.activeTextEditor?.document.uri.toString() !== uri.toString() ||
            documents.get(uri.toString()) !== current || !current.sourceAlive()) {
          throw Error('The managed database definition changed. Resolve it again from its SQL console.');
        }
      };
      assertSource();
      const { result, sourceKey, sourceLabel, sourceAlive } = await database.withManagedSqlObjectSource(
        current.managedOrigin, async ({ query, assertActive }) => {
          const context = await contextOf(query);
          assertActive();
          return loadManagedSource(query, context, current.object, current.sqlMode);
        }, assertSource, { allowInactive: true });
      assertSource();
      if (sourceKey !== current.epoch || current.sourceLabel && sourceLabel !== current.sourceLabel || !sourceAlive()) {
        throw Error('The database profile changed. Resolve the definition again from its SQL console.');
      }
      const source = current.sourceLabel ? result.displayText : result.source;
      if (current.sourceLabel) current.rawSource = result.source;
      current.sourceAlive = sourceAlive;
      current.dialect = result.dialect;
      current.settings = result.settings;
      if (current.source !== source) { current.source = source; changed.fire(uri); }
      return { ...result, documentUri: uri.toString() };
    }
    return current.presentation === 'sequence' ? openSequenceDetails(current.object) : open(current.object);
  }

  async function openManagedTableData(uri = vscode.window.activeTextEditor?.document.uri) {
    const current = uri?.scheme === scheme && documents.get(uri.toString());
    if (current?.external) return current.external.openData();
    if (!current?.sourceAlive || !current.managedOrigin || !current.sourceLabel ||
        current.object.kind !== 'table' ||
        vscode.window.activeTextEditor?.document.uri.toString() !== uri.toString()) {
      throw Error('Open a current managed table definition to view its data.');
    }
    // Opening the grid can replace a preview editor and close its virtual DDL
    // document. The accepted request belongs to this source and live console.
    // A refresh that changes the definition, eviction or session change still
    // cancels the pending read, even after the preview has closed.
    const { source, rawSource, sourceAlive } = current;
    const assertCurrent = () => !disposed && !current.invalidated && current.source === source &&
      current.rawSource === rawSource && sourceAlive();
    if (!assertCurrent()) throw Error('The table definition changed. Resolve it again from its SQL console.');
    return database.openManagedSqlObjectTableData({ origin: current.managedOrigin, object: current.object,
      sourceKey: current.epoch, sourceLabel: current.sourceLabel, assertCurrent });
  }

  /**
   * Opens the definition of a table or view of a source that is not read through the metadata connection.
   * `read` gives its { text, at, dialect }, `openData` opens its rows, and `alive` says whether the saved source is still the same.
   * `shown` says whether Database Explorer shows the source, so that the object can be selected there.
   */
  async function openSourceDefinition(given) {
    const { document, place } = await keepSourceDefinition(given);
    await vscode.window.showTextDocument(document, { preview: false, selection: new vscode.Range(place, place) });
    return { documentUri: document.uri.toString() };
  }
  /** Where such a definition stands, for a name of an editor. Nothing is opened. */
  async function locateSourceDefinition(given) {
    const { document, place } = await keepSourceDefinition(given);
    return new vscode.Location(document.uri, new vscode.Range(place, place));
  }
  async function keepSourceDefinition({ key, object, source, read, openData, alive, shown }) {
    const { text, raw = text, at = 0, kind = object.kind, name = object.name, dialect, settings = {} } = await read();
    let single = false;
    try { single = savedSourceCount?.() === 1; } catch { /* Keep the name of the source in the title. */ }
    const value = { object: { ...object, kind, name }, source: text, rawSource: raw, dialect, settings };
    const document = await retainDocument(value, 'external:' + key, generation, false, undefined, 'source', undefined, alive, source, single);
    const retained = documents.get(document.uri.toString());
    if (retained) retained.external = { read, openData, shown };
    return { document, place: document.positionAt(at) };
  }

  /**
   * Opens an object of the MySQL or MariaDB source that Database Explorer shows, with the caret on its name. `place` is { kind, name } of a
   * part of a table, whose name gets the caret; one without a name there leaves it at the start. `owner` is the table of a trigger.
   */
  async function openTableDefinition(object, place, owner) {
    const profile = database.activeConnectionProfile(), execute = (...command) => vscode.commands.executeCommand(...command);
    const shown = () => database.activeConnectionProfile()?.id === profile.id;
    const connect = async () => {
      if (!shown()) await execute('rocketbrain.connections.connect', profile.id);
      if (!shown()) throw Error('Connect ' + profile.name + ' in Database Explorer to read this table.');
    };
    const read = async () => {
      await connect();
      const { value } = await inspect(async (query, context) => { const loaded = await loadSource(query, context, object); return { ...loaded, text: await renderDefinition(loaded, query) }; });
      const { kind, name } = place ?? object, at = name === undefined ? 0 : placeOf(value.text, kind, mysqlName(name, value.dialect, 'IGNORE_SPACE')) || (place ? 0 : placeOf(value.text, kind, '`' + name.replaceAll('`', '``') + '`'));
      return { text: value.text, raw: value.source, at, dialect: value.dialect, settings: value.settings };
    };
    return openSourceDefinition({ key: 'mysql:' + profile.id, object, source: profile.name, read, alive: () => !disposed, shown,
      openData: async () => {
        await connect();
        if (['procedure', 'function'].includes(object.kind)) throw Error('A routine has no rows to show.');
        return database.openMysqlObjectData({ schema: object.schema, ...(owner ?? { name: object.name, kind: object.kind }) });
      } });
  }

  /**
   * What the windows about objects read. `look(action)` runs an action with a query and its context: over the connection of Database
   * Explorer, or over the one of a console (docs/desktop-04810-console-own-source.md).
   */
  const readersOf = look => ({
    /** Statements that make what a row of Database Explorer stands for, see mysqlScript. */
    script: (what, options) => look((query, context) => mysqlScript(what, query, object => loadSource(query, context, object), options)),
    /** The tables, views and routines of a schema, for Dump to DDL Data Source. */
    objects: schema => look(query => mysqlObjects(query, schema)),
    /** The statement that makes a view, as the server gives it. */
    viewSource: ({ schema, name }) => look(async (query, context) => ({ sql: (await loadSource(query, context, { schema, name, kind: 'view' })).source, dialect: context.dialect })),
    /** What the Create and Modify window needs of a schema and of the table it changes, see readMysqlTable. */
    tableModel: ({ schema, name }) => look(async (query, context) => ({ ...await readMysqlTable(query, object => loadSource(query, context, object), { schema, name, dialect: context.dialect }), dialect: context.dialect }))
  });
  const { script, tableModel, viewSource, objects: schemaObjects } = readersOf(async action => (await inspect(action)).value);
  const consoleReaders = read => { const look = action => read(async query => action(query, await contextOf(query))); return { ...readersOf(look), dialect: () => look((_, context) => context.dialect) }; };

  /** The text the database keeps for an object, for the Preview of Search Everywhere. */
  async function sourceText(object) {
    const { value } = await inspect((query, context) => loadSource(query, context, object));
    return value.source;
  }

  async function openSequenceDetails(object, frame = generation) {
    const { value, epoch } = await inspect((query, context) => inspectSequence(query, context, object), frame);
    const text = sequenceDetailsText(value);
    const document = await retainDocument({ ...value, source: text }, epoch, frame, false, undefined, 'sequence');
    await vscode.window.showTextDocument(document, { preview: false });
    check(frame);
    return { ...value, text, documentUri: document.uri.toString() };
  }

  function describeSequence(uri = vscode.window.activeTextEditor?.document.uri) {
    const current = uri?.scheme === scheme && documents.get(uri.toString());
    if (current?.object.kind !== 'sequence') throw Error('Open a native MariaDB sequence source before inspecting its details.');
    return openSequenceDetails(current.object);
  }

  async function choosePage(load, frame, title, initialChoices = []) {
    let after = '';
    for (;;) {
      const page = await load(after);
      const choices = [...initialChoices, ...page.items.map(item => ({ label: item.name, description: item.kind, item }))];
      if (page.next) choices.push({ label: 'Next page…', next: true });
      if (!choices.length) {
        await vscode.window.showInformationMessage('No matching objects are visible to the current account.');
        return;
      }
      const selected = await vscode.window.showQuickPick(choices, { title });
      check(frame);
      if (!selected || !selected.next) return { item: selected?.item, kinds: page.kinds, action: selected?.action };
      after = page.next;
    }
  }

  async function browse(item) {
    const frame = generation;
    if (item?.table?.name) {
      const schema = database.catalogSnapshot()?.database;
      if (desktop && item.table.kind === 'table' && database.activeConnectionProfile?.()) {
        return openTableDefinition({ schema, name: item.table.name, kind: 'table' }, item.column && { kind: 'column', name: item.column.name });
      }
      return open({ schema, name: item.table.name, kind: item.table.kind }, frame);
    }

    const schema = await choosePage(after => list({ kind: 'schema', after }, frame), frame, 'Choose a Database Schema');
    if (!schema?.item) return;
    const kind = await vscode.window.showQuickPick(schema.kinds, { title: 'Choose a Database Object Type' });
    check(frame);
    if (!kind) return;
    if (kind.kind === 'schema') return open(schema.item, frame);

    const prefix = await vscode.window.showInputBox({ title: 'Find ' + kind.label, prompt: 'Optional object name prefix' });
    check(frame);
    if (prefix === undefined) return;
    const target = await choosePage(after => list({ kind: kind.kind, schema: schema.item.name, prefix, after }, frame),
      frame, 'Choose a ' + kind.label + ' to View');
    if (target?.item) return open(target.item, frame);
  }

  const viewImpact = registerViewImpact(vscode, { inspect, check, currentFrame: () => generation });
  const catalogUsages = registerCatalogUsages(vscode, { inspect, check, currentFrame: () => generation, captureFileUsages,
    openRoutine: (hit, frame) => open(hit.object, frame, { hash: hit.sourceSha256, settingsHash: hit.settingsSha256, span: hit }) });
  async function chooseImpactRequest(request, frame) {
    if (request?.target) return request;
    async function schemaPage(after, excluded = []) {
      const page = await list({ kind: 'schema', after }, frame);
      return { ...page, items: page.items.filter(item => isApplicationSchema(item.name) && !excluded.includes(item.name)) };
    }
    let target;
    if (request?.table?.name) {
      target = { schema: database.catalogSnapshot()?.database, name: request.table.name, kind: request.table.kind };
    } else {
      const schema = await choosePage(schemaPage, frame, 'Choose the target schema');
      if (!schema?.item) return;
      const choice = await vscode.window.showQuickPick([
        { label: 'Table', kind: 'table' }, { label: 'View', kind: 'view' }
      ], { title: 'Choose the target relation kind' });
      check(frame);
      if (!choice) return;
      const relation = await choosePage(after => list({ kind: choice.kind, schema: schema.item.name, after }, frame),
        frame, 'Choose the target table or view');
      target = relation?.item;
    }
    if (!target) return;
    const schemas = [target.schema];
    while (schemas.length < viewImpactLimits.schemas) {
      const selected = await choosePage(after => schemaPage(after, schemas), frame,
        'Add a schema to inspect (' + schemas.join(', ') + ')',
        [{ label: 'Inspect selected schemas', action: 'inspect' }]);
      if (selected?.action === 'inspect') break;
      if (!selected?.item) return;
      schemas.push(selected.item.name);
    }
    return { target, schemas };
  }

  async function browseImpact(request) {
    const frame = generation;
    const selected = await chooseImpactRequest(request, frame);
    return selected && viewImpact.open(selected, frame);
  }

  async function browseCatalogUsages(request) {
    const frame = generation;
    if (request?.target) return catalogUsages.capture(request, frame);
    const selected = await chooseImpactRequest(request, frame);
    if (!selected) return;
    if (vscode.workspace.workspaceFolders?.some(folder => folder.uri.scheme === 'file')) {
      const choice = await vscode.window.showQuickPick(['Procedures and local SQL roots', 'Procedures only'], { title: 'Choose usage sources' });
      check(frame);
      if (!choice) return;
      selected.includeFiles = choice === 'Procedures and local SQL roots';
    }
    return catalogUsages.browse(selected, frame);
  }

  function command(id, action) {
    return vscode.commands.registerCommand(id, async argument => {
      try { return await action(argument); }
      catch (error) {
        if (!disposed && !(error instanceof vscode.CancellationError)) {
          await vscode.window.showErrorMessage('Rocketbrain object source: ' + error.message);
        }
      }
    });
  }

  const subscriptions = [changed,
    vscode.workspace.registerTextDocumentContentProvider(scheme, {
      onDidChange: changed.event,
      provideTextDocumentContent(uri) {
        const retained = documents.get(uri.toString());
        return vscode.workspace.isTrusted && (!retained?.sourceAlive || retained.sourceAlive())
          ? retained?.source ?? invalidated : invalidated;
      }
    }),
    vscode.workspace.onDidCloseTextDocument(document => {
      if (document.uri.scheme !== scheme) return;
      const key = document.uri.toString(), retained = documents.get(key);
      if (retained && !retained.opening && (!retained.document || retained.document === document)) documents.delete(key);
    }),
    ...(database.onDidChangeManagedSqlSource ? [database.onDidChangeManagedSqlSource(() => {
      for (const [key, value] of documents) if (value.sourceAlive && !value.sourceAlive()) forget(key);
    })] : []),
    vscode.workspace.onDidChangeTextDocument?.(() => {
      for (const [key, value] of documents) if (value.sourceAlive && !value.sourceAlive()) forget(key);
    }) ?? { dispose() {} },
    database.onDidChangeDatabase(({ epoch, mysql }) => {
      generation++;
      for (const [key, value] of documents) {
        if (value.sourceAlive ? !value.sourceAlive() : !mysql || value.epoch !== epoch) forget(key);
      }
      viewImpact.invalidate(epoch, mysql);
      catalogUsages.clear();
    }),
    ...(database.onDidChangeProfileSessions ? [database.onDidChangeProfileSessions(() => {
      for (const [key, value] of documents) if (value.sourceAlive && !value.sourceAlive()) forget(key);
    })] : []),
    command('rocketbrain.db.openObjectSource', browse),
    command('rocketbrain.db.inspectViewImpact', browseImpact),
    command('rocketbrain.db.findCatalogUsages', browseCatalogUsages),
    command('rocketbrain.db.refreshObjectSource', refresh),
    command('rocketbrain.db.openDdlTableData', openManagedTableData),
    command('rocketbrain.db.inspectSequence', describeSequence)
  ];
  if (captureFileUsages) {
    subscriptions.push(vscode.languages.registerReferenceProvider({ language: 'sql', scheme }, { provideReferences: provideSourceReferences }));
  }

  return {
    listSchemas: options => list({ ...options, kind: 'schema' }),
    listObjects: options => list(options),
    readSource(object, assertCurrent = () => {}) {
      return inspect((query, context) => loadSource(query, context, object), generation, assertCurrent)
        .then(({ value }) => value);
    },
    async completeRelations(request, assertCurrent, expected) {
      const { completionRelations } = require('./sql-second-completion');
      const { value } = await inspect((query, context) => {
        if (context.database !== expected.database || context.dialect !== expected.dialect) {
          throw Error('The metadata connection changed. Invoke SQL completion again.');
        }
        return completionRelations(query, context, request);
      }, generation, assertCurrent);
      return value;
    },
    open,
    openSourceDefinition, locateSourceDefinition,
    captureNavigationTarget,
    captureDeclarationReference,
    confirmObjectReference,
    viewImpact: { inspect: viewImpact.inspect, open: viewImpact.open },
    catalogUsages: { inspect: catalogUsages.capture, open: catalogUsages.open },
    definition,
    definitionForManagedConsole,
    openTableDefinition,
    script, tableModel, viewSource, schemaObjects, consoleReaders, sourceText,
    columnOrigin,
    openSequenceDetails,
    search(options, assertActive = () => {}) {
      return inspect((query, context) => searchDatabaseText(query, context, options, assertActive), generation, assertActive)
        .then(({ value }) => value);
    },
    openSearchResult(result) {
      if (result.type === 'database-ddl') {
        return open(result.object, generation, { hash: result.hash, span: { start: result.start, end: result.end } });
      }
      return open(result.object.owner ?? result.object, generation, result.object.owner ? { member: result.object } : undefined);
    },
    refresh,
    dispose() {
      if (disposed) return;
      disposed = true;
      documents.clear();
      viewImpact.dispose();
      catalogUsages.clear();
      for (const subscription of subscriptions) subscription.dispose();
    }
  };
}

function memberLocation(loaded, member) {
  if (member.kind === 'column') return ddlDefinitionLocation(loaded, member);
  try {
    const options = { dialect: loaded.dialect, sqlMode: String(loaded.settings?.sql_mode ?? '').split(',').filter(Boolean) };
    const tokens = sourceTokens(loaded.source, options);
    let depth = 0;
    for (const [index, token] of tokens.entries()) {
      const previous = tokens[index - 1];
      if (token.kind === 'symbol' && token.value === '(') depth++;
      if (token.kind === 'symbol' && token.value === ')') depth--;
      if (!['word', 'identifier'].includes(token.kind) || token.value !== member.name &&
          !(member.name === 'PRIMARY' && token.upper === 'PRIMARY')) continue;
      const located = member.kind === 'index' && depth === 1 && (['KEY', 'INDEX'].includes(previous?.upper) || token.upper === 'PRIMARY') ||
        member.kind === 'constraint' && depth === 1 && (previous?.upper === 'CONSTRAINT' || token.upper === 'PRIMARY' ||
          ['KEY', 'INDEX'].includes(previous?.upper));
      if (located) return { start: token.start, end: token.end };
    }
  } catch {}
  return undefined;
}

module.exports = { registerObjectSources, memberLocation };
