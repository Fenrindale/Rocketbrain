'use strict';

const { performance } = require('node:perf_hooks');
const { isEvaluateField } = require('../db/evaluate-field');
const { isDialectQuiet } = require('../db/sql-dialects-vscode');
const { dialectOf } = require('../db/syntax');
const { fixEdits, waysIn, waysOf } = require('./inspection-run');
const { OWN_LEVELS, inspectionsOf } = require('./inspections-vscode');
const { optionValues } = require('./options');
const { shownInspections } = require('./profile');
const { INSPECTIONS, inspectSteps } = require('./sql');
const { applied } = require('./sql/report');
const { statementAround, suppressEdit } = require('./sql/suppress');

// The SQL inspections of the open consoles and SQL files (docs/desktop-04960-*.md). src/db/sql-vscode.js tells for each text which dialect it has and what is known of its
// data source; the marks, the fixes of Alt+Enter and the rows of an inspection beneath them come from here. The popup asks for those with the same command as for Java
// (java-live.js), which finds the way here through liveOf.

const ACT = 'rocketbrain.java.inspections.live', RUN = 'rocketbrain.sql.inspections.run', SOURCE = 'Rocketbrain SQL', CACHED = 'Rocketbrain SQL (cached metadata)';
const DIALECT = 'SqlDialectInspection', MOST_TEXT = 1024 * 1024, MOST_PROBLEMS = 1000, PASSES = 8, PATIENCE = 2500;
// The dialects whose results were compared with those of the original, by the names they have here and in .idea/sqldialects.xml. Relatives such as Redshift, and all others, are left to
// the older checks (src/db/sql-dialect-checks.js).
const COMPARED = new Set(['mysql', 'mariadb', 'sqlite', 'postgresql', 'postgres', 'oracle', 'sqlserver', 'mssql', 'tsql', 'h2']);
// What the inspections tell because of the catalog. Where that is only a kept copy of the schema, it is a hint.
const BY_CATALOG = new Set(['SqlResolveInspection', 'SqlAmbiguousColumnInspection', 'SqlInsertValuesInspection', 'SqlInsertNullIntoNotNullInspection', 'SqlInsertIntoGeneratedColumnInspection']);
const LEVELS = { error: 'ERROR', warning: 'WARNING', weak: 'WEAK WARNING', offered: 'INFORMATION' };
// The data source of a text is there, but nobody has read it yet: no name is missing then.
const UNREAD = Object.freeze({ tables: [], views: [], routines: [], complete: false });

const isRead = (dialect, text) => COMPARED.has(String(dialect ?? '').toLowerCase()) && text.length <= MOST_TEXT;
const catalogs = new WeakMap();
/**
 * The catalog of a data source as the inspections take it. They ask for the current schema by the name schema, which the catalogs of most engines keep in database.
 * more: tables that somebody else has, of which nothing but the name is known. isPart: there are other data sources with more. The answer stays the same object as long as the catalog
 * does, for what is read from it is kept by it.
 */
function catalogFor(catalog, dialect, more = [], isPart = false) {
  if (!catalog) return catalog; let made = catalogs.get(catalog); if (!made) catalogs.set(catalog, made = new Map()); const key = `${dialect}\n${isPart}\n${more.join('\n')}`;
  if (!made.has(key)) {
    const own = dialectOf(dialect), schema = catalog.schema ?? (['mysql', 'mariadb', 'sqlite', 'sqlserver'].includes(own) ? undefined : catalog.database);
    // With very many tables only the columns of some are read, and still all the names are there.
    const complete = isPart ? false : catalog.coverage?.tables === 'loaded' && catalog.coverage.columns === 'partial' ? true : catalog.complete;
    made.set(key, { ...catalog, ...schema ? { schema } : {}, ...complete === undefined ? {} : { complete }, ...more.length ? { tables: [...catalog.tables ?? [], ...more.map(name => ({ name }))] } : {} });
  }
  return made.get(key);
}

/** The state of an inspection where a file is, with the options that hold there: those of the first of its scopes the file is in, if that has any, or those of everywhere else. */
function stateFor(id, tool, order, scopes) {
  const at = name => { const index = order.indexOf(name); return index < 0 ? order.length : index; };
  const own = tool.scopes.length ? [...tool.scopes].sort((a, b) => at(a.name) - at(b.name) || (a.name < b.name ? -1 : 1)).find(scope => scopes.includes(scope.name)) : undefined;
  return { on: own ? own.on : tool.on && (!tool.scopes.length || tool.rest), level: (own ?? tool).level, options: optionValues(id, own?.kept?.length ? { ...tool, kept: own.kept, more: own.more } : tool) };
}
/** The SQL inspections of a profile as inspectSql takes them: { id: { on, level, options } }. */
function toolsFor({ tools, order = [] }, scopes = []) { return Object.fromEntries(Object.keys(INSPECTIONS).filter(id => tools[id]).map(id => [id, stateFor(id, tools[id], order, scopes)])); }
/** Two rounds of edits as one, for one step of Undo. text: what the first round makes, which the places of the second belong to. Both are in the order of the text. */
function joinEdits(first, text, second) {
  const all = second.map(([from, to, words]) => ({ from, to, words })), joined = []; let moved = 0;
  for (const [start, end, words] of first) { const from = start + moved, grown = words.length - (end - start); all.push({ from, to: from + words.length, grown }); moved += grown; }
  all.sort((a, b) => a.from - b.from || a.to - b.to); moved = 0;
  for (let at = 0; at < all.length;) {
    const { from } = all[at]; let { to } = all[at], read = from, words = '', grown = 0;
    // Those that touch each other get one edit.
    for (; at < all.length && all[at].from <= to; at++) { const item = all[at]; to = Math.max(to, item.to); if (item.words === undefined) grown += item.grown; else { words += text.slice(read, item.from) + item.words; read = item.to; } }
    joined.push([from - moved, to - moved - grown, words + text.slice(read, to)]); moved += grown;
  }
  return joined;
}
/** A problem with the severity it is shown with. */
const levelOf = (problem, tool) => tool.level === 'INFORMATION' ? tool.level : LEVELS[problem.shown] ?? tool.level;

/**
 * inspections: what registerInspections answers. analyze(document): somebody asks about a text now, so look is to be called for it. knowsTable(document, name): a data source without
 * a catalog has this table. prepareRename(document, position): throws where nothing can be renamed. lacksDialect(document): nobody said which dialect it has, so it is not read. delay:
 * how long a text rests before it is inspected; slice: how long the host is kept from the keys at once.
 */
function createSqlLive(vscode, { inspections = inspectionsOf(vscode), analyze = () => {}, knowsTable = () => false, prepareRename, isConsole = () => false, lacksDialect = () => false, log = () => {}, delay = 300, slice = 12 } = {}) {
  const states = new Map(), subscriptions = [], collection = vscode.languages.createDiagnosticCollection('rocketbrain-sql-inspections'); subscriptions.push(collection);
  const rows = new Map(shownInspections('java').map(row => [row.id, row])), execute = (...args) => vscode.commands.executeCommand(...args), address = document => document.uri.toString();
  let disposed = false, round = 0, begun = 0;

  /**
   * What a text is to be inspected with: { dialect, catalog, isCached, ansiQuotes, readOnly }. isUnread: it has a data source, but its catalog did not come yet; isPart: other data
   * sources may have more names. Tells whether the inspections look at it: then the older checks say nothing of what they find.
   */
  function look(document, given) {
    const key = address(document), text = given && document.getText(); if (disposed || !given || document.isClosed || !isRead(given.dialect, text)) { forget(document); return false; }
    let state = states.get(key); const isSame = state && ['dialect', 'catalog', 'isCached', 'isUnread', 'isPart', 'readOnly'].every(name => state.given[name] === given[name]) && Boolean(state.given.ansiQuotes) === Boolean(given.ansiQuotes);
    if (isSame && state.version === document.version && state.round === round) return true; const isTyped = state && state.version !== document.version;
    if (!state) states.set(key, state = { turn: 0, known: [] }); if (!isSame) state.known = []; Object.assign(state, { document, given, version: document.version, round }); wait(state, isTyped ? rest() : 0); return true;
  }
  // A host that stood still finds the time over before it hears of the keys that waited meanwhile: they are let in first.
  /** Editor > Code Editing > Autoreparse delay (desktop/workbench/rocketbrainEditorSettings.ts). */
  function rest() { const chosen = vscode.workspace.getConfiguration?.('rocketbrain.editor')?.get?.('autoreparseDelay'); return typeof chosen === 'number' && chosen >= 0 ? chosen : delay; }
  function wait(state, time) { stop(state); const turn = ++state.turn; state.timer = setTimeout(() => setImmediate(() => { if (state.turn === turn) start(state); }), time); state.timer.unref?.(); }
  function stop(state) { clearTimeout(state.timer); state.timer = undefined; state.turn++; state.running = undefined; }
  function start(state) {
    clearTimeout(state.timer); state.timer = undefined; const turn = ++state.turn; state.running = run(state, () => !disposed && state.turn === turn).catch(error => { state.broken = state.version; log(`SQL inspections: ${error.stack ?? error}`); }).finally(() => { if (state.turn === turn) state.running = undefined; }); return state.running;
  }
  // One piece of one text at a time, however many consoles are open: what is on the screen or asked for comes first, then what began first. Between two pieces the host hears of the keys.
  const line = []; let isComing = false;
  const isWanted = state => state.isAsked || (vscode.window.visibleTextEditors ?? []).some(({ document }) => document === state.document);
  function next() {
    isComing = true; setImmediate(() => {
      isComing = false; const own = line.find(({ state }) => isWanted(state)) ?? line.reduce((first, item) => item.began < first.began ? item : first); line.splice(line.indexOf(own), 1); if (line.length) next(); own.go();
    });
  }
  const turnOf = (state, began) => new Promise(go => { line.push({ state, began, go }); if (!isComing) next(); });
  async function toolsOf(document) {
    const at = inspections.active(); return toolsFor(at, Object.keys(INSPECTIONS).some(id => at.tools[id]?.scopes.length) ? (await inspections.filesInScopes([address(document)], at.tools))[address(document)] ?? [] : []);
  }
  async function run(state, isNow) {
    const { document, given, version, round: own } = state, text = document.getText(), tools = await toolsOf(document); if (!isNow()) return;
    const problems = await read(state, text, tools, isNow); if (!problems) return;
    state.told = { version, round: own, given, text, problems }; show(state);
  }
  /** The problems of a text, each with the severity it is shown with. Undefined when they are no longer wanted. */
  async function read(state, text, tools, isNow) {
    const { document, given } = state, began = ++begun; let problems = [];
    for (;;) {
      const steps = inspectSteps(text, { ...given, catalog: given.isUnread ? UNREAD : catalogFor(given.catalog ?? (state.known.length ? { tables: [] } : undefined), given.dialect, state.known, given.isPart), tools, log });
      // In pieces: the first key that came between two of them ends it.
      for (;;) { await turnOf(state, began); if (!isNow()) return undefined; const until = performance.now() + slice; let step; do step = steps.next(); while (!step.done && performance.now() < until); if (step.done) { problems = step.value; break; } }
      // A table that only another data source has (a DDL file) is no missing one, and its columns cannot be told: once more, with its name.
      const more = [...new Set(problems.filter(item => item.id === 'SqlResolveInspection' && item.shown === 'unknown').map(item => text.slice(item.start, item.end)))].filter(name => !state.known.includes(name) && knowsTable(document, name)); if (!more.length) break; state.known.push(...more);
    }
    return problems.map(item => ({ ...item, level: levelOf(item, tools[item.id]) }));
  }
  /** What another profile finds in a text, for Inspect Code: nothing of it is shown in the editor. scopes: the names of those the file is in. */
  async function inspect(document, at, scopes = [], signal) {
    analyze(document); const { version } = document, text = document.getText(), tool = at.tools[DIALECT];
    if (lacksDialect(document)) return !tool || isDialectQuiet(document) ? [] : [{ id: DIALECT, start: 0, end: text.length, message: 'SQL dialect is not configured.', fixes: [], level: stateFor(DIALECT, tool, at.order ?? [], scopes).level }];
    const state = states.get(address(document)); return state && read({ document, given: state.given, known: [] }, text, toolsFor(at, scopes), () => !disposed && !signal?.aborted && document.version === version);
  }
  function show({ document, told }) { if (!document.isClosed) collection.set(document.uri, told.problems.filter(item => item.level !== 'INFORMATION').slice(0, MOST_PROBLEMS).map(item => diagnosticOf(document, item, told.given))); }
  function diagnosticOf(document, item, { isCached }) {
    const isHint = isCached && BY_CATALOG.has(item.id), severity = isHint ? vscode.DiagnosticSeverity.Information : item.level === 'ERROR' ? vscode.DiagnosticSeverity.Error : item.level === 'WARNING' ? vscode.DiagnosticSeverity.Warning : vscode.DiagnosticSeverity.Information;
    const made = new vscode.Diagnostic(new vscode.Range(document.positionAt(item.start), document.positionAt(item.end)), item.message, severity); made.source = isHint ? CACHED : SOURCE; made.code = Object.hasOwn(OWN_LEVELS, item.shown ?? '') ? `${item.id}:${item.shown}` : item.id;
    if (item.shown === 'unused') made.tags = [vscode.DiagnosticTag?.Unnecessary ?? 1]; return made;
  }
  function forget(document) { const key = address(document), state = states.get(key); if (!state) return; stop(state); states.delete(key); collection.delete(document.uri); }
  /** What was found in exactly this text, waiting for it a moment. */
  async function stateNow(document, most = PATIENCE) {
    analyze(document); const state = states.get(address(document)); if (!state) return undefined; const isKnown = () => state.told?.version === document.version && state.told.round === round && state.told.given === state.given; if (isKnown() && !state.running) return state.told;
    const until = performance.now() + most; state.isAsked = true; while (!isKnown() && states.get(address(document)) === state && state.broken !== document.version && performance.now() < until) { if (!state.running) start(state); let timer; await Promise.race([state.running, new Promise(resolve => { timer = setTimeout(resolve, Math.max(0, until - performance.now())); })]); clearTimeout(timer); if (disposed) return undefined; }
    state.isAsked = false; return isKnown() ? state.told : undefined;
  }

  const editOf = (document, edits) => { const edit = new vscode.WorkspaceEdit(); for (const [start, end, text] of edits) edit.replace(document.uri, new vscode.Range(document.positionAt(start), document.positionAt(end)), text); return edit; };
  const isOwnFile = document => document.uri.scheme === 'file' && document.languageId === 'sql' && !isConsole(document) && Boolean(vscode.workspace.getWorkspaceFolder?.(document.uri));
  // Each says whether it can be done at a place, and does it. A fix that leads nowhere is not offered.
  const ways = {
    rename: { can(document, { start }) { try { return Boolean(prepareRename?.(document, document.positionAt(start))); } catch { return false; } },
      async run({ uri, data }) { const editor = await vscode.window.showTextDocument(await documentAt(uri)), at = editor.document.positionAt(data.start); editor.selection = new vscode.Selection(at, at); await execute('rocketbrain.refactoring.rename'); } },
    chooseSchema: { can: (document, data, { dialect }) => isConsole(document) && dialectOf(dialect) !== 'sqlite',
      async run({ uri }) {
        const { uri: resource } = await documentAt(uri), observed = await execute('rocketbrain.consoleToolbar.schemaState', resource); if (!observed?.available?.length) return; const names = [observed.introspected, ...observed.available.filter(name => name !== observed.introspected)].filter(Boolean);
        const chosen = await execute('rocketbrain.desktop.newListPopup', { title: 'Choose schema', width: 251, caret: true, rows: names.map(name => ({ id: name, label: name, icon: 'database' })) }); if (names.includes(chosen) && chosen !== observed.database) await execute('rocketbrain.consoleToolbar.setSchema', { resource, observed, schema: chosen });
      } },
    refreshSchema: { can: document => isConsole(document), run: async ({ uri }) => execute('rocketbrain.db.tree.refreshNamed', { uri: String((await documentAt(uri)).uri) }) },
    // The Create and Modify window of these engines; of the others nobody writes the statements yet.
    addObject: { can: (document, _data, { dialect, readOnly }) => isConsole(document) && !readOnly && ['mysql', 'mariadb', 'sqlite', 'postgresql'].includes(dialectOf(dialect)), run: async ({ uri, data }) => execute('rocketbrain.db.tree.newNamed', { ...data, uri: String((await documentAt(uri)).uri) }) },
    openSettings: { can: () => inspections.mode() === 'database', run: ({ data }) => execute('rocketbrain.desktop.settingsDialog', { page: data.page }) },
    attachDataSource: { can: document => inspections.mode() === 'database' && isOwnFile(document), run: async ({ uri }) => execute('rocketbrain.db.files.attachDataSource', { resourceUri: (await documentAt(uri)).uri }) },
    setOption: { can: () => true, run: ({ data }) => inspections.setOption(data.inspection, data.option, data.value) },
    // A word of the new text is chosen, so that it can be typed over.
    select: { can: () => true, async run({ uri, data }) { const editor = await vscode.window.showTextDocument(await documentAt(uri)); editor.selection = new vscode.Selection(editor.document.positionAt(data.from), editor.document.positionAt(data.to)); } }
  };
  const documentAt = uri => vscode.workspace.openTextDocument(typeof uri === 'string' ? vscode.Uri.parse(uri) : uri), command = (action, title, uri, data) => ({ command: RUN, title, arguments: [{ action, uri, data }] });
  subscriptions.push(vscode.commands.registerCommand(RUN, async request => {
    try { if (Object.hasOwn(ways, request?.action)) await ways[request.action].run(request); } catch (error) { log(`SQL inspections: ${error.message}`); void vscode.window.showErrorMessage(error.message); }
  }));

  // The shorter problem first, as the originals ask what is nearest to the caret.
  const problemsAt = (told, start, end) => told.problems.filter(item => item.start <= end && item.end >= start).sort((a, b) => a.end - a.start - (b.end - b.start) || a.start - b.start);
  const provider = { async provideCodeActions(document, range, asked, token) {
    const kind = vscode.CodeActionKind.QuickFix; if (asked?.only && !asked.only.contains(kind) && !kind.contains(asked.only)) return []; if (!states.has(address(document))) return [];
    const told = asked?.triggerKind === vscode.CodeActionTriggerKind?.Invoke ? await stateNow(document) : states.get(address(document)).told; if (!told || told.version !== document.version || token?.isCancellationRequested) return [];
    // The field of the Evaluate window is in no tab, so only what changes its text is offered there.
    const fixes = [], rest = [], done = new Set(), isField = isEvaluateField(document);
    for (const item of problemsAt(told, document.offsetAt(range.start), document.offsetAt(range.end))) {
      const diagnostics = [diagnosticOf(document, item, told.given)], action = title => { const made = new vscode.CodeAction(title, kind); made.diagnostics = diagnostics; return made; }, own = item.fixes.filter(fix => fix.edits || !isField && ways[fix.action]?.can(document, fix.data, told.given));
      for (const fix of own) { const made = action(fix.name); if (fix.edits) { made.edit = editOf(document, fix.edits); if (fix.select && !isField) made.command = command('select', fix.name, address(document), { from: fix.select[0], to: fix.select[1] }); } else made.command = command(fix.action, fix.name, address(document), fix.data); fixes.push(made); }
      if (!own.length && item.level !== 'INFORMATION' && !done.has(item.id)) { const made = action(`Inspection '${rows.get(item.id).name}' options`); made.command = { command: ACT, title: made.title, arguments: [{ do: 'nothing' }] }; rest.push(made); } done.add(item.id);
    }
    return [...fixes, ...rest];
  } };
  if (vscode.languages.registerCodeActionsProvider) subscriptions.push(vscode.languages.registerCodeActionsProvider({ language: 'sql' }, provider, { providedCodeActionKinds: [vscode.CodeActionKind.QuickFix] }));

  // A file without a dialect is only told so, and that in a banner (sql-dialects-vscode.js): nothing else is read in it.
  const isDialect = ({ id }) => id === DIALECT, nameOf = id => String(id).split(':')[0], itemAt = (told, { id, start }) => { const near = problemsAt(told, start, start).filter(item => item.id === nameOf(id)); return near.find(item => item.start === start) ?? near[0]; };
  // The first fix of a problem is the one for all of a file, as with Java. What is only offered is no problem, and often the way back: CASE for a COALESCE that the fix has just written.
  const withFix = (told, id) => told.problems.filter(item => item.id === nameOf(id) && item.shown !== 'offered').map(item => ({ ...item, ...waysIn(waysOf({ more: item.fixes.map(fix => ({ fix: fix.name, edits: fix.isAlone ? undefined : fix.edits })) })) })).filter(item => item.edits);
  const readOf = ({ given }) => ({ dialect: given.dialect, ansiQuotes: given.ansiQuotes });
  const acts = {
    /** The rows of the submenu that depend on the problem, in the order of the original. */
    async about({ uri, id, line, column }) {
      if (isDialect({ id })) return { start: 0, all: false, places: [['file', 'Suppress for file']] };
      const document = await documentAt(uri), told = await stateNow(document), start = document.offsetAt(new vscode.Position(line, column)), item = told && itemAt(told, { id, start }); if (!item) return undefined;
      return { start: item.start, all: withFix(told, id).length > 0, places: [['file', 'Suppress for file'], ...statementAround(told.text, readOf(told), item.start, item.end) ? [['statement', 'Suppress for statement']] : []] };
    },
    async fixAll({ uri, id }) {
      // A fix can leave room for the next one. All that comes of it is one edit, so that one Undo takes it back.
      const document = await documentAt(uri), told = await stateNow(document, 20_000), isNow = () => !disposed && document.version === told.version; if (!told || !isNow()) return; const state = { document, given: told.given, known: [...states.get(address(document))?.known ?? []], isAsked: true }, tools = await toolsOf(document);
      let { text } = told, found = withFix(told, id), all = [];
      for (let pass = 0; pass < PASSES; pass++) {
        const { edits } = fixEdits({ text }, found), before = { text, found }; if (!edits.length) break; all = joinEdits(all, text, edits); text = applied(text, edits); found = withFix({ problems: await read(state, text, tools, isNow) ?? [] }, id);
        // A fix that does not help, SET IDENTITY_INSERT for a table variable, is not made again and again.
        if (found.length >= before.found.length && text.length >= before.text.length) break;
      }
      if (all.length && isNow()) await vscode.workspace.applyEdit(editOf(document, all));
    },
    async suppress({ uri, id, start, where }) {
      const document = await documentAt(uri); if (isDialect({ id })) { await vscode.workspace.applyEdit(editOf(document, [suppressEdit(document.getText(), {}, { id }, 'file')])); return; }
      const told = await stateNow(document, 20_000), item = told && itemAt(told, { id, start }), edit = item && suppressEdit(told.text, readOf(told), item, where); if (edit && told.version === document.version) await vscode.workspace.applyEdit(editOf(document, [edit]));
    }
  };
  const again = () => { round++; for (const state of [...states.values()]) if (state.document.isClosed) forget(state.document); else { state.round = round; wait(state, 0); } };
  for (const subscription of [inspections.onDidChange?.(again), vscode.workspace.onDidCloseTextDocument?.(forget)]) if (subscription) subscriptions.push(subscription);
  const api = { look, forget, stateNow, inspect, provider, acts, again, has: uri => states.has(uri) || (vscode.workspace.textDocuments ?? []).some(document => document.languageId === 'sql' && address(document) === uri), dispose() { disposed = true; for (const state of states.values()) stop(state); states.clear(); for (const item of subscriptions) item.dispose(); } };
  const unlisted = inspections.addLive?.(api); if (unlisted) subscriptions.push(unlisted); return api;
}

module.exports = { COMPARED, MOST_TEXT, RUN, catalogFor, createSqlLive, isRead, joinEdits, levelOf, toolsFor };
