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
const { HEADER, placeOf } = require('./table-ddl');
const { keptTableDdl, LAST_READ } = require('./kept-table-ddl');
const { wordsOf } = require('./live-row');
const { rowAction, sourceIdOfRow } = require('./row-action');
const { isApplicationSchema, limits: viewImpactLimits } = require('./view-impact');
const { registerViewImpact } = require('./view-impact-vscode');
const { registerCatalogUsages } = require('./catalog-usages-vscode');
const { sourcesOf } = require('./front-source');
const { scheme: editScheme, dialects: editDialects, registerDefinitionEditors } = require('./definition-editor-vscode');
const { mysqlBase, mysqlEditing } = require('./definition-editing');

const scheme = 'rocketbrain-object-source';

function displayPathPart(value) {
  const part = String(value ?? '').replace(/[\\/\u0000-\u001f\u007f]/g, '_');
  return part && part !== '.' && part !== '..' ? part : '_';
}

function managedTablePath(object, sourceLabel) {
  const label = displayPathPart(sourceLabel);
  const folder = { view: 'views', trigger: 'triggers', procedure: 'routines', function: 'routines', sequence: 'sequences', type: 'types', synonym: 'synonyms', constant: 'constants', package: 'packages', rule: 'rules', user: 'users' }[object.kind] ?? 'tables';
  return '/Database/' + label + '/' + displayPathPart(object.schema) + '/' + folder + '/' + displayPathPart(object.name);
}
const maxDocuments = 16, maxDrafts = 256;
const invalidated = '-- This database source is no longer available on the current connection. Open the object source again.';

/**
 * The texts of the objects of the MySQL and MariaDB data sources, read over the connection of their source. Who asks names it with
 * { sourceId }. Without one the source in front is meant; an id nobody knows, also undefined, is an error and never that one.
 * Only the definition of a table is there without a connection, out of what was read last.
 */
function registerObjectSources(vscode, { database, captureFileUsages, savedSourceCount, desktop = false }) {
  const changed = new vscode.EventEmitter(), documents = new Map();
  const sources = sourcesOf(database, id => vscode.commands.executeCommand('rocketbrain.connections.connect', id));
  // For each source: a number that changes with its connection, the line its questions wait in, and how many do.
  const lanes = new Map();
  let disposed = false;

  function laneOf(id) {
    let lane = lanes.get(id);
    if (!lane) lanes.set(id, lane = { generation: 0, tail: Promise.resolve(), pending: 0 });
    return lane;
  }
  /** The part of a request that names its source, if it does. */
  const named = request => Object.hasOwn(Object(request), 'sourceId') ? { sourceId: request.sourceId } : {};
  function sourceOf(options) {
    if (Object.hasOwn(Object(options), 'sourceId')) return sources.record(options.sourceId).id;
    const front = sources.front();
    if (!front) throw Error('Connect to MySQL or MariaDB in a trusted workspace first.');
    return front.id;
  }
  /** What the answers of one source are held to: they belong together while its connection is the same. */
  const frameOf = sourceId => ({ sourceId, generation: laneOf(sourceId).generation });
  const isCurrent = frame => !disposed && vscode.workspace.isTrusted && laneOf(frame.sourceId).generation === frame.generation;

  function checkOpen() {
    if (disposed || !vscode.workspace.isTrusted) throw Error('Open a trusted workspace to read object source.');
  }
  function check(frame) {
    checkOpen();
    if (!isCurrent(frame)) throw Error('The metadata connection changed. Browse object source again.');
  }
  /** Begins a row of questions to one source, which is connected first. */
  async function begin(options) {
    checkOpen();
    const id = sourceOf(options);
    await sources.connect(id, { front: false });
    return frameOf(id);
  }

  /**
   * Runs action(query, context) over the connection of a source: that of `frame` where the question belongs to earlier ones, or else the
   * one `options` names, which is connected first. With `quiet` nobody is asked for a password, and no other source loses its connection.
   * Each source answers one question at a time, and none waits for those of another.
   */
  async function inspect(action, { frame, assertActive = () => {}, reportStage = () => {}, quiet = false, ...options } = {}) {
    checkOpen();
    const sourceId = frame?.sourceId ?? sourceOf(options), lane = laneOf(sourceId);
    // The connection there is now, for a question that came without a frame.
    let at = frame ?? (sources.record(sourceId).db ? frameOf(sourceId) : undefined);
    if (at) check(at);
    assertActive();
    if (lane.pending >= maxDocuments) throw Error('Finish the pending object source inspections before requesting more.');
    lane.pending++;
    const request = lane.tail.then(async () => {
      if (at) check(at); else checkOpen();
      assertActive();
      reportStage('acquire-live-catalog');
      if (!frame) {
        await sources.connect(sourceId, { quiet, front: false });
        at = frameOf(sourceId);
      }
      return sources.lend(sourceId, async ({ db, record, guard }) => {
        let connection;
        const query = async (sql, values) => {
          check(at);
          assertActive();
          if (!guard()) throw Error('The metadata connection changed. Browse object source again.');
          const result = await db._metadataQuery(sql, values);
          check(at);
          assertActive();
          const current = db._metadataSession.connection;
          if (!guard() || !current || connection && current !== connection) {
            throw Error('The metadata connection changed. Browse object source again.');
          }
          connection = current;
          return result;
        };
        reportStage('confirm-live-catalog-context');
        const value = await action(query, await contextOf(query));
        return { value, epoch: record.epoch, frame: at };
      }, { quiet });
    });
    const finished = request.finally(() => { lane.pending--; });
    lane.tail = finished.catch(() => {});
    return finished;
  }

  async function list({ sourceId: _own, ...request }, options) {
    const { value } = await inspect(async (query, context) => ({ ...context, ...await listNames(query, context, request) }), options);
    return value;
  }

  async function confirmObjectReference(object, assertCurrent, options) {
    if (!['procedure', 'function'].includes(object.kind)) return;
    const { value } = await inspect((query, context) => listNames(query, context,
      { schema: object.schema, kind: object.kind, prefix: object.name }), { ...options, assertActive: assertCurrent, quiet: true });
    const matching = value.items.filter(item => item.name.toLowerCase() === object.name.toLowerCase());
    if (matching.length === 1) return { object: matching[0], observed: true };
  }

  function captureNavigationTarget(document) {
    const key = document?.uri.toString(), retained = documents.get(key), frame = retained && !retained.sourceAlive ? frameOf(retained.sourceId) : undefined;
    if (retained?.external && !retained.external.shown?.()) return;
    if (retained?.sourceAlive && !retained.sourceAlive()) return;
    const original = retained?.source.replaceAll('\r\n', '\n');
    const rawSource = retained?.rawSource;
    const matches = () => !document.isClosed && document.getText().replaceAll('\r\n', '\n') === original;
    if (retained?.presentation !== 'source' || !matches()) return;
    return { object: { ...retained.object }, ...retained.sourceId !== undefined && { sourceId: retained.sourceId }, assertCurrent() {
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
    documents.delete(key); editDialects.delete(key);
    if (previous.base) editable.update();
    else changed.fire(previous.uri);
  }

  /** A draft of Rename that no tab has shown yet. It does not count among the open definitions. */
  const isAside = record => record.staged === true && record.document?.isClosed !== false;
  /** The oldest definition that no tab shows: those that were only looked up, as under a pointer that moves over names, go first. */
  function leastNeeded() {
    const shown = new Set((vscode.window.tabGroups?.all ?? []).flatMap(group => group.tabs).map(tab => tab.input?.uri?.toString()));
    const available = [...documents.keys()].filter(key => !documents.get(key).busy && !editable?.dirty(documents.get(key)));
    const unseen = available.find(key => !shown.has(key));
    if (unseen) return unseen;
    if (!available.length) throw Error('Submit or roll back a database object before opening more definitions.');
    return available.find(key => !documents.get(key).base) ?? available[0];
  }

  /** `frame`: that of the connection the text was read over. One with a `sourceAlive` of its own has none. */
  async function retainDocument(value, epoch, frame, exact, assertActive = () => {}, presentation = 'source', sqlMode, sourceAlive, sourceLabel, singleSourceTitle = false, managedOrigin, sourceId = frame?.sourceId) {
    const checkFrame = () => sourceAlive ? checkOpen() : check(frame);
    checkFrame();
    assertActive();
    const identity = JSON.stringify(value.object);
    const existing = [...documents.values()].find(item => item.epoch === epoch && item.identity === identity &&
      item.presentation === presentation && item.sourceLabel === sourceLabel &&
      (value.base || item.singleSourceTitle === singleSourceTitle) && Boolean(item.base) === Boolean(value.base) &&
      (!item.sourceAlive || item.sourceAlive()) && (!exact || item.source === value.source && item.rawSource === value.rawSource));
    if (existing && !existing.base && existing.source !== value.source) {
      existing.source = value.source;
      changed.fire(existing.uri);
    }
    const filename = [value.object.schema, value.object.name, value.object.kind].join('.').replace(/[\\/:]/g, '_');
    const uri = existing?.uri || vscode.Uri.from(sourceLabel && presentation === 'source'
      ? { scheme: value.base ? editScheme : scheme, path: managedTablePath(value.object, sourceLabel),
        query: 'rbDdlProfile=' + sourceLabel, fragment: randomUUID() + (singleSourceTitle ? '.plain' : '') }
      : { scheme, path: '/' + randomUUID() + '/' + filename + (presentation === 'source' ? '.sql' : '.txt') });
    const key = uri.toString();
    let retained = existing;
    if (!retained) {
      while ([...documents.values()].filter(record => !isAside(record)).length >= maxDocuments) forget(leastNeeded());
      retained = { object: { ...value.object }, identity, uri, epoch, presentation, sourceLabel, singleSourceTitle,
        source: value.source, rawSource: value.rawSource, dialect: value.dialect, settings: value.settings, sqlMode, sourceAlive, managedOrigin, sourceId };
      if (value.base) { Object.assign(retained, { base: value.base, saved: value.source, ctime: Date.now(), mtime: Date.now() }); editDialects.set(key, value.dialect); }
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
      checkFrame();
      assertActive();
      if (documents.get(key) !== retained) throw Error('The database definition changed while opening it. Resolve it again.');
      const documentKey = document.uri.toString();
      if (documentKey !== key) {
        documents.delete(key);
        retained.uri = document.uri;
        documents.set(documentKey, retained);
      }
      retained.document = document;
      if (retained.base) editable.update();
      return document;
    } finally {
      retained.opening--;
    }
  }

  async function open(object, options, navigation) {
    const { value, epoch, frame } = await inspect((query, context) => loadSource(query, context, object), options);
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

  async function definition({ object, member, sqlMode, ...request }, assertActive = () => {}, reportStage = () => {}) {
    const { value, epoch, frame } = await inspect((query, context) => {
      reportStage('read-live-object-source');
      return loadSource(query, context, object);
    }, { ...named(request), assertActive, reportStage, quiet: true });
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
    const target = await retainDocument(displayed, sourceKey, undefined, true, active, 'source', sqlMode, sourceAlive,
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
    const frame = frameOf(retained.sourceId);
    const isShown = () => isCurrent(frame) && !token?.isCancellationRequested &&
      !document.isClosed && version === document.version && documents.get(key) === retained && retained.source === document.getText();
    if (!isShown()) return [];
    const routine = target.kind === 'routine';
    async function confirmRoutine() {
      try {
        const assertActive = () => { if (!isShown()) throw Error('The retained routine source is no longer current.'); };
        const { value, epoch } = await inspect((query, context) => loadSource(query, context, retained.object), { frame, assertActive });
        return isShown() && epoch === retained.epoch && value.source === retained.source && value.dialect === retained.dialect &&
          JSON.stringify(value.settings) === JSON.stringify(retained.settings);
      } catch {
        return false;
      }
    }
    if (routine && !await confirmRoutine()) {
      if (isShown()) vscode.window.setStatusBarMessage('Open the current routine definition before finding usages.', 10000);
      return [];
    }
    const captured = await captureFileUsages(target, token, routine ? { retainedRoutine: true } : undefined);
    if (!isShown()) return [];
    if (routine && !await confirmRoutine()) {
      if (isShown()) vscode.window.setStatusBarMessage('The routine definition changed during usage search. Open it again.', 10000);
      return [];
    }
    if (!captured.report.coverage.complete || captured.report.truncated) {
      vscode.window.setStatusBarMessage('SQL usages are partial. Check project SQL analysis coverage and selected source roots.', 10000);
    }
    return captured.report.references.map(ref => new vscode.Location(vscode.Uri.parse(ref.uri), new vscode.Range(ref.range.start, ref.range.end)));
  }
  async function columnOrigin(input, assertActive = () => {}) {
    const { traceColumnOrigin, originExplanation } = require('./sql-column-origin');
    const { value, epoch, frame } = await inspect((query, context) => traceColumnOrigin(query, context, input, assertActive), { ...named(input), assertActive, quiet: true });
    const { loaded, anchor, ...report } = value;
    const document = await retainDocument(loaded, epoch, frame, true, assertActive);
    if (document.getText() !== loaded.source) throw Error('The database definition changed. Resolve it again.');
    const range = new vscode.Range(document.positionAt(anchor.start), document.positionAt(anchor.end));
    return { ...report, quickExplanation: originExplanation(report), location: new vscode.Location(document.uri, range) };
  }

  async function refresh(uri = vscode.window.activeTextEditor?.document.uri) {
    if (uri?.scheme === editScheme) return editable?.refresh(uri);
    const current = uri?.scheme === scheme && documents.get(uri.toString());
    if (!current) throw Error('Open the database object source before refreshing it.');
    if (current.external) {
      const { text, raw = text } = await current.external.read({ isRefresh: true });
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
    const own = { sourceId: current.sourceId };
    return current.presentation === 'sequence' ? openSequenceDetails(current.object, own) : open(current.object, own);
  }

  async function openManagedTableData(uri = vscode.window.activeTextEditor?.document.uri) {
    const current = uri && documents.get(uri.toString());
    if (current?.base && (!vscode.workspace.isTrusted || !current.sourceAlive())) throw Error('Open this definition again.');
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
   * `read` gives its { text, at, dialect }, and for Refresh it gets { isRefresh: true }. `openData` opens its rows, and `alive` says whether the saved source is still the same.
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
  async function keepSourceDefinition({ key, object, source, sourceId, read, openData, alive, shown, migration }) {
    const { text, raw = text, at = 0, kind = object.kind, name = object.name, dialect, settings = {}, base } = await read();
    if (alive && !alive()) throw Error('The database profile changed. Open the object source again.');
    let single = false;
    try { single = savedSourceCount?.() === 1; } catch { /* Keep the name of the source in the title. */ }
    const value = { object: { ...object, kind, name }, source: text, rawSource: raw, dialect, settings,
      ...editable && migration && base && alive && { base } };
    const document = await retainDocument(value, 'external:' + key, undefined, false, undefined, 'source', undefined, alive, source, single, undefined, sourceId);
    const retained = documents.get(document.uri.toString());
    if (retained) Object.assign(retained, { epoch: 'external:' + key, external: { read, openData, shown, migration } });
    return { document, place: document.positionAt(at) };
  }

  /** What was read of a definition that can be changed, if its tab is open or holds a draft. */
  function recordOf({ key, object, source }) {
    const identity = JSON.stringify(object);
    return [...documents.values()].find(item => item.base && item.epoch === 'external:' + key && item.identity === identity && item.sourceLabel === source && item.sourceAlive?.());
  }
  /** The address of a definition { key, object, source } with changes that were not submitted. */
  function draftOf(given) { const record = recordOf(given); return record && editable?.dirty(record) ? record.uri : undefined; }
  /**
   * Leaves changes in the tab of a definition as if somebody had written them there. `given` is what openSourceDefinition takes, `now` what it reads: { text, raw, base, dialect, settings }, and `draft` the
   * changed text. Nothing is opened.
   */
  function keepDraft(given, { text, raw = text, base, dialect, settings = {}, draft }) {
    checkOpen();
    const { key, object, source, sourceId, read, openData, alive, shown, migration } = given; let record = recordOf(given);
    if (!editable || !migration || !base || !alive?.()) throw Error('This definition cannot be changed here.');
    if (!record) {
      if ([...documents.values()].filter(isAside).length >= maxDrafts) throw Error('Submit or roll back the changed definitions first.');
      let single = false; try { single = savedSourceCount?.() === 1; } catch { /* Keep the name of the source in the title. */ }
      const uri = vscode.Uri.from({ scheme: editScheme, path: managedTablePath(object, source), query: 'rbDdlProfile=' + source, fragment: randomUUID() + (single ? '.plain' : '') });
      record = { object: { ...object }, identity: JSON.stringify(object), uri, epoch: 'external:' + key, presentation: 'source', sourceLabel: source, singleSourceTitle: single, source: text, rawSource: raw, dialect, settings, sourceAlive: alive, sourceId,
        base, saved: text, ctime: Date.now(), mtime: Date.now(), staged: true };
      documents.set(uri.toString(), record); editDialects.set(uri.toString(), dialect);
    }
    record.external = { read, openData, shown, migration };
    editable.stage(record, base, draft);
  }

  /** The error of an object that is gone, with its name and that of its source. */
  const inWords = (error, source, object) => error.code === 'ROCKETBRAIN_OBJECT_SOURCE_UNAVAILABLE' && source !== undefined
    ? Object.assign(Error(`${source}: ${wordsOf(object)} is no longer visible to the current account. Refresh Database Explorer.`), { code: error.code }) : error;
  /** The definition of a table of a source without a connection, as it was read last. Undefined for a connected source, and where the server has to be asked: for other objects, and for a table that was not read whole. */
  async function lastRead(sourceId, { schema, name, kind }) {
    if (kind !== 'table' || sources.record(sourceId).db) return undefined;
    const catalog = await sources.load(sourceId, schema), kept = keptTableDdl(catalog, name);
    return kept && { source: kept.statement, text: kept.text.replace(HEADER, HEADER + LAST_READ), dialect: catalog.dialect, settings: {} };
  }
  /** Whether the definition of an object can be shown without a new connection: the source has one, or what was read of a table is kept. */
  const canShow = async (sourceId, object) => { const { db, profile } = sources.record(sourceId); return Boolean(profile) && Boolean(db || await lastRead(sourceId, object)); };
  /** What runs statements in a schema of a saved MySQL or MariaDB source, see mysqlSource of tree-objects-vscode.js. Without it, and where nothing may be written, a definition is only shown. */
  let changesIn;
  const attachChanges = sourceOf => { changesIn = sourceOf; };
  function editorOf(sourceId, { schema, kind }) {
    if (!editable || !changesIn || !['view', 'trigger', 'procedure', 'function'].includes(kind)) return undefined;
    const source = changesIn(sourceId, schema); return source.isReadOnly ? undefined : source;
  }
  /**
   * Opens an object of a saved MySQL or MariaDB source, that in front when `options` names none, with the caret on its name. `place` is
   * { kind, name } of a part of a table, whose name gets the caret; one without a name there leaves it at the start. `owner` is the table of a trigger.
   * A table of a source without a connection is shown as it was read last, and Refresh asks the server. Everything else connects the source.
   */
  async function openTableDefinition(object, place, owner, options) {
    checkOpen();
    const { id: sourceId, profile } = sources.record(sourceOf(options));
    return profile ? openSourceDefinition(tableDefinition(object, place, owner, { sourceId })) : open(object, { sourceId });
  }
  /** The same as openSourceDefinition takes it. Nothing is read or opened. */
  function tableDefinition(object, place, owner, { sourceId: wanted }) {
    const { id: sourceId, profile } = sources.record(wanted), shown = () => sources.front()?.id === sourceId;
    // An object that was given another name in its tab is opened again under that name.
    const editing = editorOf(sourceId, object), { label } = editing?.names ?? {};
    const ask = async (wanted = object) => {
      try { await sources.connect(sourceId, { front: false }); }
      catch (error) { throw error.code === 'ROCKETBRAIN_CANCELLED' ? Error('Connect ' + profile.name + ' in Database Explorer to read this table.') : error; }
      try { return (await inspect(async (query, context) => { const loaded = await loadSource(query, context, wanted), text = await renderDefinition(loaded, query); return { ...loaded, text, ...editing && { base: await mysqlBase(query, loaded, text, label) } }; }, { sourceId })).value; }
      catch (error) { throw inWords(error, profile.name, wanted); }
    };
    const read = async ({ isRefresh = false } = {}) => {
      const value = !isRefresh && await lastRead(sourceId, object) || await ask();
      const { kind, name } = place ?? object, at = name === undefined ? 0 : placeOf(value.text, kind, mysqlName(name, value.dialect, 'IGNORE_SPACE')) || (place ? 0 : placeOf(value.text, kind, '`' + name.replaceAll('`', '``') + '`'));
      return { text: value.text, raw: value.source, at, dialect: value.dialect, settings: value.settings, base: value.base };
    };
    const migration = editing && { ...mysqlEditing({ id: sourceId, source: () => editorOf(sourceId, object) ?? editing, read: name => ask({ ...object, name }), toConsole: text => editing.toConsole(text) }),
      open: saved => openTableDefinition({ ...object, name: saved.name }, undefined, owner, { sourceId }) };
    return { key: 'mysql:' + sourceId, object, source: profile.name, sourceId, read, alive: () => !disposed, shown, migration,
      openData: async () => {
        if (['procedure', 'function'].includes(object.kind)) throw Error('A routine has no rows to show.');
        // The tab connects the source, and says what goes wrong.
        return database.openMysqlObjectData({ schema: object.schema, ...(owner ?? { name: object.name, kind: object.kind }) }, undefined, { sourceId });
      } };
  }

  /**
   * What the windows about objects read. `look(action)` runs an action with a query and its context: over the connection of a data source
   * in Database Explorer, or over the one of a console (docs/desktop-04810-console-own-source.md). `source` is the name of a data source, for errors.
   */
  const readersOf = (look, source) => {
    const load = async (query, context, object) => { try { return await loadSource(query, context, object); } catch (error) { throw inWords(error, source, object); } };
    return {
      /** Statements that make what a row of Database Explorer stands for, see mysqlScript. */
      script: (what, options) => look((query, context) => mysqlScript(what, query, object => load(query, context, object), options)),
      /** The tables, views and routines of a schema, for Dump to DDL Data Source. */
      objects: schema => look(query => mysqlObjects(query, schema)),
      /** The statement that makes a view, as the server gives it. */
      viewSource: ({ schema, name }) => look(async (query, context) => ({ sql: (await load(query, context, { schema, name, kind: 'view' })).source, dialect: context.dialect })),
      /** What the Create and Modify window needs of a schema and of the table it changes, see readMysqlTable. */
      tableModel: ({ schema, name }) => look(async (query, context) => ({ ...await readMysqlTable(query, object => load(query, context, object), { schema, name, dialect: context.dialect }), dialect: context.dialect }))
    };
  };
  const { script, tableModel, viewSource, objects: schemaObjects } = readersOf(async action => (await inspect(action)).value);
  /** The same for the source of an id. One without a connection is connected with the first question. */
  const sourceReaders = id => {
    const { id: sourceId, profile } = sources.record(id), look = async action => (await inspect(action, { sourceId })).value;
    return { ...readersOf(look, profile?.name), dialect: () => look((_, context) => context.dialect) };
  };
  const consoleReaders = read => { const look = action => read(async query => action(query, await contextOf(query))); return { ...readersOf(look), dialect: () => look((_, context) => context.dialect) }; };

  /** The text the database keeps for an object, for the Preview of Search Everywhere. */
  async function sourceText(object, options) {
    const { value } = await inspect((query, context) => loadSource(query, context, object), { ...options, quiet: true });
    return value.source;
  }

  async function openSequenceDetails(object, options) {
    const { value, epoch, frame } = await inspect((query, context) => inspectSequence(query, context, object), options);
    const text = sequenceDetailsText(value);
    const document = await retainDocument({ ...value, source: text }, epoch, frame, false, undefined, 'sequence');
    await vscode.window.showTextDocument(document, { preview: false });
    check(frame);
    return { ...value, text, documentUri: document.uri.toString() };
  }

  function describeSequence(uri = vscode.window.activeTextEditor?.document.uri) {
    const current = uri?.scheme === scheme && documents.get(uri.toString());
    if (current?.object.kind !== 'sequence') throw Error('Open a native MariaDB sequence source before inspecting its details.');
    return openSequenceDetails(current.object, { sourceId: current.sourceId });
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

  /** The source a row of Database Explorer belongs to. One that names none is of the source in front. */
  function sourceOfRow(row) {
    if (Object.hasOwn(Object(row), 'sourceId') || row?.catalogProfileId !== undefined) return { sourceId: sourceIdOfRow(sources, row) };
    const front = sources.front();
    if (row?.catalogConnection !== undefined && row.catalogConnection !== front?.tableLayoutConnection) throw Error('The metadata connection changed. Browse object source again.');
    return {};
  }
  /** The schema of a row, and for one that names none the default schema of its source. */
  function schemaOf(row, { sourceId }) {
    if (row.schemaName !== undefined) return row.schemaName;
    return sourceId === undefined ? database.catalogSnapshot()?.database : sources.record(sourceId).database ?? sources.record(sourceId).profile?.database;
  }

  async function browse(item) {
    if (item?.table?.name) {
      const own = sourceOfRow(item), schema = schemaOf(item, own);
      if (desktop && item.table.kind === 'table' && sources.record(sourceOf(own)).profile) {
        return openTableDefinition({ schema, name: item.table.name, kind: 'table' }, item.column && { kind: 'column', name: item.column.name }, undefined, own);
      }
      return open({ schema, name: item.table.name, kind: item.table.kind }, own);
    }

    const frame = await begin();
    const schema = await choosePage(after => list({ kind: 'schema', after }, { frame }), frame, 'Choose a Database Schema');
    if (!schema?.item) return;
    const kind = await vscode.window.showQuickPick(schema.kinds, { title: 'Choose a Database Object Type' });
    check(frame);
    if (!kind) return;
    if (kind.kind === 'schema') return open(schema.item, { frame });

    const prefix = await vscode.window.showInputBox({ title: 'Find ' + kind.label, prompt: 'Optional object name prefix' });
    check(frame);
    if (prefix === undefined) return;
    const target = await choosePage(after => list({ kind: kind.kind, schema: schema.item.name, prefix, after }, { frame }),
      frame, 'Choose a ' + kind.label + ' to View');
    if (target?.item) return open(target.item, { frame });
  }

  const inFrame = { inspect: (action, frame, assertActive) => inspect(action, { frame, assertActive }), check, isCurrent, currentFrame: () => frameOf(sourceOf()) };
  const viewImpact = registerViewImpact(vscode, inFrame);
  const catalogUsages = registerCatalogUsages(vscode, { ...inFrame, captureFileUsages,
    openRoutine: (hit, frame) => open(hit.object, { frame }, { hash: hit.sourceSha256, settingsHash: hit.settingsSha256, span: hit }) });
  async function chooseImpactRequest(request, frame) {
    if (request?.target) return request;
    async function schemaPage(after, excluded = []) {
      const page = await list({ kind: 'schema', after }, { frame });
      return { ...page, items: page.items.filter(item => isApplicationSchema(item.name) && !excluded.includes(item.name)) };
    }
    let target;
    if (request?.table?.name) {
      target = { schema: schemaOf(request, sourceOfRow(request)), name: request.table.name, kind: request.table.kind };
    } else {
      const schema = await choosePage(schemaPage, frame, 'Choose the target schema');
      if (!schema?.item) return;
      const choice = await vscode.window.showQuickPick([
        { label: 'Table', kind: 'table' }, { label: 'View', kind: 'view' }
      ], { title: 'Choose the target relation kind' });
      check(frame);
      if (!choice) return;
      const relation = await choosePage(after => list({ kind: choice.kind, schema: schema.item.name, after }, { frame }),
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
    const frame = await begin(sourceOfRow(request));
    const selected = await chooseImpactRequest(request, frame);
    return selected && viewImpact.open(selected, frame);
  }

  async function browseCatalogUsages(request) {
    const frame = await begin(sourceOfRow(request));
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
      const before = database.toldFailures?.()?.mark();
      try { return await action(argument); }
      catch (error) {
        if (!disposed && !(error instanceof vscode.CancellationError) && !database.toldFailures?.()?.isTold(error, before)) {
          await vscode.window.showErrorMessage('Rocketbrain object source: ' + error.message);
        }
      }
    });
  }

  const rowCommand = (id, action) => command(id, rowAction(database, id, action));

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
      if (document.uri.scheme !== scheme && document.uri.scheme !== editScheme) return;
      const key = document.uri.toString(), retained = documents.get(key);
      if (retained?.base && (retained.busy || editable.dirty(retained))) return;
      if (retained && !retained.opening && (!retained.document || retained.document === document)) { documents.delete(key); editDialects.delete(key); }
    }),
    ...(database.onDidChangeManagedSqlSource ? [database.onDidChangeManagedSqlSource(() => {
      for (const [key, value] of documents) if (value.sourceAlive && !value.sourceAlive()) forget(key);
    })] : []),
    vscode.workspace.onDidChangeTextDocument?.(() => {
      for (const [key, value] of documents) if (value.sourceAlive && !value.sourceAlive()) forget(key);
    }) ?? { dispose() {} },
    sources.onDidChange(({ sourceId, kind }) => {
      if (kind !== 'connected' && kind !== 'disconnected') return;
      // Without an id it is any of them.
      const isOwn = id => sourceId === undefined || id === sourceId, epochOf = id => sources.has(id) ? sources.record(id).epoch : undefined;
      for (const [id, lane] of lanes) if (isOwn(id)) lane.generation++;
      for (const [key, value] of documents) {
        if (value.sourceAlive ? !value.sourceAlive() : isOwn(value.sourceId) && value.epoch !== epochOf(value.sourceId)) forget(key);
      }
      viewImpact.invalidate();
      catalogUsages.invalidate();
    }),
    ...(database.onDidChangeProfileSessions ? [database.onDidChangeProfileSessions(() => {
      for (const [key, value] of documents) if (value.sourceAlive && !value.sourceAlive()) forget(key);
    })] : []),
    rowCommand('rocketbrain.db.openObjectSource', browse),
    rowCommand('rocketbrain.db.inspectViewImpact', browseImpact),
    rowCommand('rocketbrain.db.findCatalogUsages', browseCatalogUsages),
    command('rocketbrain.db.refreshObjectSource', refresh),
    command('rocketbrain.db.openDdlTableData', openManagedTableData),
    command('rocketbrain.db.inspectSequence', describeSequence)
  ];
  const editable = desktop && vscode.workspace.registerFileSystemProvider && vscode.window.onDidChangeActiveTextEditor &&
    vscode.workspace.onDidChangeTextDocument ? registerDefinitionEditors(vscode, documents, command, subscriptions, forget) : undefined;
  if (captureFileUsages) {
    subscriptions.push(vscode.languages.registerReferenceProvider({ language: 'sql', scheme }, { provideReferences: provideSourceReferences }));
  }

  return {
    listSchemas: request => list({ ...request, kind: 'schema' }, { ...named(request), quiet: true }),
    listObjects: request => list(request, { ...named(request), quiet: true }),
    readSource(object, assertCurrent = () => {}, options) {
      return inspect((query, context) => loadSource(query, context, object), { ...options, assertActive: assertCurrent })
        .then(({ value }) => value);
    },
    async completeRelations(request, assertCurrent, expected, options) {
      const { completionRelations } = require('./sql-second-completion');
      const { value } = await inspect((query, context) => {
        if (context.database !== expected.database || context.dialect !== expected.dialect) {
          throw Error('The metadata connection changed. Invoke SQL completion again.');
        }
        return completionRelations(query, context, request);
      }, { ...options, assertActive: assertCurrent, quiet: true });
      return value;
    },
    open,
    openSourceDefinition, locateSourceDefinition, canShow, attachChanges, tableDefinition, draftOf, keepDraft,
    /** Whether any definition has changes that were not submitted. */
    hasDrafts: () => [...documents.values()].some(record => editable?.dirty(record)),
    captureNavigationTarget,
    captureDeclarationReference,
    confirmObjectReference,
    viewImpact: { inspect: viewImpact.inspect, open: viewImpact.open },
    catalogUsages: { inspect: catalogUsages.capture, open: catalogUsages.open },
    definition,
    definitionForManagedConsole,
    openTableDefinition,
    script, tableModel, viewSource, schemaObjects, sourceReaders, consoleReaders, sourceText,
    columnOrigin,
    openSequenceDetails,
    search(request, assertActive = () => {}) {
      const { sourceId: _own, ...options } = request;
      return inspect((query, context) => searchDatabaseText(query, context, options, assertActive), { ...named(request), assertActive, quiet: true })
        .then(({ value }) => value);
    },
    openSearchResult(result, options) {
      if (result.type === 'database-ddl') {
        return open(result.object, options, { hash: result.hash, span: { start: result.start, end: result.end } });
      }
      return open(result.object.owner ?? result.object, options, result.object.owner ? { member: result.object } : undefined);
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
