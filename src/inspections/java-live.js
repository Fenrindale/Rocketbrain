'use strict';

const path = require('node:path');
const { createSourceScopes, key, unique } = require('../java/source-scope');
const { bundledEngine } = require('../java/bundled-engine');
const { changed, smallChange } = require('../java/introduce');
const { problemTable } = require('./checks');
const { engineOptions, optionValues } = require('./inspections-vscode');
const { InspectedFile, fixEdits, stateIn, suppressEdit, suppressPlaces, suppressStatement } = require('./inspection-run');
const { LiveInspector, Superseded } = require('./java-inspector');
const { inspections: catalog } = require('./profile');
const { showTypeInfo, typeInfoOffset } = require('../type-info');

// The inspections of the Java files that are shown (docs/desktop-03340-live-inspections.md): the inspector reads a file again whenever its
// text rests, and its problems take the place of the warnings of the Java engine, whose errors stay. Alt+Enter gets the fixes from here,
// and the submenu of an inspection (desktop/workbench/rocketbrainIntentionPopup.ts) asks here what it can do. What else can be done at the
// caret (docs/desktop-03350-intentions.md) comes from the inspector as well.

const TYPE = 'rocketbrain.java.typeInfo', OFFERS = 'rocketbrain.java.placeOffers', ACT = 'rocketbrain.java.inspections.live', TAKE = 'rocketbrain.desktop.inspections.live', SAFE_DELETE = 'rocketbrain.java.safeDelete', INTRODUCE = 'rocketbrain.java.extractVariable', CLEANUP = 'rocketbrain.java.codeCleanup';
const NAMING = /\.(?:xml|ya?ml|properties|factories|imports)$/iu, PASSES = 8, MOST_PROBLEMS = 1000, MOST_TEXTS = 2000, MOST_FILE = 1024 * 1024, PATIENCE = 2500;
const DELETED = new Set(['method', 'constructor', 'field', 'constant', 'class', 'interface', 'enum', 'record', 'annotation']);

/** The checks the inspector makes for a profile: what is switched on somewhere, also when only its fix is wanted. */
function checksOf({ tools }) {
  const wanted = Object.entries(tools).filter(([, tool]) => tool.on || tool.scopes.some(scope => scope.on)), checks = wanted.map(([id]) => id), option = (id, name) => tools[id] && optionValues(id, tools[id])[name];
  const on = Object.fromEntries(wanted.map(([id, tool]) => [id, { ...tool, on: true, level: 'WARNING', rest: true, scopes: [] }]));
  if (on.CatchMayIgnoreException && option('CatchMayIgnoreException', 'm_ignoreCatchBlocksWithComments')) checks.push('CatchMayIgnoreException.comments');
  if (on.EmptyStatementBody && option('EmptyStatementBody', 'm_reportEmptyBlocks')) checks.push('EmptyStatementBody.blocks');
  if (on.EmptyStatementBody && option('EmptyStatementBody', 'commentsAreContent')) checks.push('EmptyStatementBody.comments');
  return { checks, options: engineOptions({ tools: on }) };
}

/** engine: () => { javaHome, serverPath }; inspections: what registerInspections answers. */
function registerLiveInspections(context, vscode, { java, inspections, output, engine = bundledEngine, delay = 300, create = options => new LiveInspector(options) }) {
  const subscriptions = [], rows = new Map(catalog('java').map(row => [row.id, row])), found = new Map(), timers = new Map(), running = new Map(), taken = new Set();
  const names = Object.entries(problemTable()).filter(([code]) => code.startsWith('java:')).map(([code, id]) => [code.slice(5), id]);
  const execute = (...args) => vscode.commands.executeCommand(...args), note = error => output?.appendLine?.(`Live inspections: ${error.message}`);
  const sources = createSourceScopes(vscode, { java, note }), collection = vscode.languages.createDiagnosticCollection('rocketbrain-java-inspections'); subscriptions.push(collection);
  let disposed = false, inspector, project, failures = 0;

  const address = document => document.uri.toString(), isWanted = document => document.languageId === 'java' && document.uri.scheme === 'file' && !document.isClosed && inspections.mode() === 'java' && vscode.workspace.isTrusted !== false;
  const shown = () => [...new Set((vscode.window.visibleTextEditors ?? []).map(editor => editor.document).filter(isWanted))];
  const live = () => inspector ??= create({ engine: engine(), storage: path.join(context.globalStorageUri.fsPath, 'java-inspector'), onReady: () => { for (const document of shown()) later(document, 0); } });

  // The modules as the inspector takes them, with the texts that may name classes. They are read again when the build changed.
  async function readProject() {
    const modules = (await sources.readModules()).filter(item => item.sources.length), list = modules.map(module => {
      const near = new Set([module]); for (const item of near) for (const { module: other } of item.uses) near.add(other);
      return { module, level: Number(/\d+$/u.exec(String(module.level ?? ''))?.[0]) || 21, system: module.system, classpath: module.classpath, roots: unique(module.sources.map(root => root.path)),
        sources: unique([...near].flatMap(item => item.sources.filter(root => item === module || !root.test).map(root => root.path))) };
    });
    return { modules, list, texts: (await sources.allFiles(modules)).filter(file => NAMING.test(file)).slice(0, MOST_TEXTS) };
  }
  const projectNow = () => project ??= readProject().catch(error => { project = undefined; throw error; });

  function take(document, isTaken) {
    const name = address(document); if (taken.has(name) === isTaken) return; if (isTaken) taken.add(name); else { taken.delete(name); collection.delete(document.uri); }
    inspections.takeOver?.(document, isTaken); void Promise.resolve(execute(TAKE, name, isTaken)).catch(() => {});
  }
  function forget(document) { const name = address(document); clearTimeout(timers.get(name)); timers.delete(name); found.delete(name); take(document, false); collection.delete(document.uri); }

  // What the inspector answered: the problems of one part take the place of those of the same part.
  function accept(state, answer, part) {
    const numbers = new Map(), place = number => {
      const about = number && answer.owners.get(number); if (!about) return undefined; if (numbers.has(number)) return numbers.get(number);
      const up = place(about.up), own = state.file.owners.push({ ...about, up }) - 1; numbers.set(number, own); return own;
    };
    state.file.problems = state.file.problems.filter(item => item.part !== part);
    for (const item of answer.files.get(0) ?? []) { if (!rows.has(item.id) || item.level) continue; state.file.problems.push({ ...item, part, owner: place(item.owner) }); }
    state.file.problems.sort((a, b) => a.start - b.start || a.end - b.end);
  }
  function show(document, state) {
    const at = inspections.active(), list = [];
    for (const item of state.file.problems) {
      const tool = at.tools[item.id], { on, level } = stateIn(tool, at.order ?? [], state.scopes); item.isOn = Boolean(tool) && on; item.level = level; if (!item.isOn || level === 'INFORMATION') continue;
      list.push(diagnosticOf(document, item));
    }
    collection.set(document.uri, list.slice(0, MOST_PROBLEMS));
  }
  function diagnosticOf(document, item) {
    const severity = item.level === 'ERROR' ? vscode.DiagnosticSeverity.Error : item.level === 'WARNING' ? vscode.DiagnosticSeverity.Warning : vscode.DiagnosticSeverity.Information;
    const diagnostic = new vscode.Diagnostic(new vscode.Range(document.positionAt(item.start), document.positionAt(item.end)), item.message, severity); diagnostic.source = 'Rocketbrain'; diagnostic.code = item.id; return diagnostic;
  }

  /** Inspects the text of a document as it is now. Answers its state, or nothing when there is none. */
  function inspect(document) {
    const name = address(document), before = running.get(name); if (before?.version === document.version) return before.done;
    clearTimeout(timers.get(name)); timers.delete(name);
    const turn = { version: document.version }; running.set(name, turn);
    turn.done = (async () => {
      const text = document.getText(); if (text.length > MOST_FILE) { forget(document); return undefined; }
      const all = await projectNow(), module = sources.moduleOf(all.modules, document.uri.fsPath), own = sources.rootOf(all.modules, document.uri.fsPath), first = own && all.list.find(item => item.module === module);
      if (!first || /(?:^|[\\/])(?:module|package)-info\.java$/iu.test(document.uri.fsPath)) { forget(document); return undefined; }
      const at = inspections.active(), { checks, options } = checksOf(at), scopes = Object.values(at.tools).some(tool => tool.scopes.length) ? (await inspections.filesInScopes([name], at.tools))[name] ?? [] : [];
      const isNow = () => !disposed && !document.isClosed && document.version === turn.version && running.get(name) === turn, next = { version: turn.version, scopes, file: new InspectedFile(document.uri.fsPath, text) };
      // What the rest of the project says stays until it is asked again.
      const old = found.get(name); if (old) { old.file.follow(text); next.file.owners = old.file.owners; next.file.problems = old.file.problems.filter(item => item.part === 2); }
      const took = (answer, part) => { if (!isNow()) return; accept(next, answer, part); found.set(name, next); take(document, true); show(document, next); };
      const answer = await live().inspect({ path: document.uri.fsPath, text, checks, names, options, modules: [first, ...all.list.filter(item => item !== first)], texts: at.tools.unused?.on ? all.texts : [] }, part => { if (!part.isBroken) took(part, 1); });
      if (!isNow()) return undefined; failures = 0;
      // A text with a syntax error keeps what was found before, until it can be read again.
      if (answer.isBroken) return undefined; if (!answer.isLater) took(answer, 2); return next;
    })().catch(error => {
      if (error instanceof Superseded || disposed) return undefined;
      note(error); if (running.get(name) === turn) forget(document); if (++failures >= 5) inspector = { inspect: () => Promise.reject(new Superseded()), dispose() {} }; return undefined;
    }).finally(() => { if (running.get(name) === turn) running.delete(name); });
    return turn.done;
  }
  function later(document, time = delay) { if (!isWanted(document)) return; const name = address(document); clearTimeout(timers.get(name)); timers.set(name, setTimeout(() => { timers.delete(name); if (!disposed && isWanted(document)) void inspect(document); }, time)); }
  const again = () => { for (const document of [...taken].map(name => (vscode.workspace.textDocuments ?? []).find(item => address(item) === name)).filter(Boolean)) if (!isWanted(document)) forget(document); for (const document of shown()) later(document, 0); };
  /** The state of exactly this text, waiting for it a moment. */
  async function stateNow(document, wait = PATIENCE) {
    const name = address(document); if (!isWanted(document)) return undefined; const now = found.get(name); if (now?.version === document.version && !timers.has(name)) return now; let timer;
    const answer = await Promise.race([inspect(document), new Promise(resolve => { timer = setTimeout(resolve, wait); })]); clearTimeout(timer); return answer ?? (found.get(name)?.version === document.version ? found.get(name) : undefined);
  }

  const editOf = (document, edits) => { const edit = new vscode.WorkspaceEdit(); for (const [start, end, text] of edits) edit.replace(document.uri, new vscode.Range(document.positionAt(start), document.positionAt(end)), text); return edit; };
  /** What Safe Delete is called for an unused declaration: it looks for usages and asks before it deletes. */
  function deleted(state, item) {
    if (item.id === 'unused' && item.parameter !== undefined) return state.file.text.slice(item.start, item.end);
    const owner = state.file.owners[item.owner]; if (item.id !== 'unused' || !owner || !DELETED.has(owner.kind) || owner.start !== item.start) return undefined; const above = []; for (let up = state.file.owners[owner.up]; up; up = state.file.owners[up.up]) above.unshift(up.label);
    const pack = /^\s*package\s+([\w.]+)\s*;/mu.exec(state.file.text)?.[1]; return !suppressPlaces(state.file, item).member ?  [...pack ? [pack] : [], ...above, owner.label].join('.') : owner.label;
  }
  const problemsAt = (state, start, end) => state.file.problems.filter(item => item.isOn && !item.isTouched && item.start <= end && item.end >= start).sort((a, b) => a.end - a.start - (b.end - b.start) || a.start - b.start);
  const provider = { async provideCodeActions(document, range, asked, token) {
    const kind = vscode.CodeActionKind.QuickFix; if (asked.only && !asked.only.contains(kind) && !kind.contains(asked.only)) return [];
    const isAsked = asked.triggerKind === vscode.CodeActionTriggerKind?.Invoke, state = isAsked ? await stateNow(document) : found.get(address(document)); if (!state || state.version !== document.version || token?.isCancellationRequested) return [];
    const fixes = [], rest = [], done = new Set();
    for (const item of problemsAt(state, document.offsetAt(range.start), document.offsetAt(range.end))) {
      const row = rows.get(item.id), diagnostics = [diagnosticOf(document, item)], action = title => { const made = new vscode.CodeAction(title, kind); made.diagnostics = diagnostics; return made; };
      const name = item.edits ? undefined : deleted(state, item);
      if (item.edits) { const made = action(item.fix); made.edit = editOf(document, fixEdits(state.file, [item]).edits); fixes.push({ made, row }); }
      else if (name) { const made = action(`Safe delete '${name}'`); made.command = { command: ACT, title: made.title, arguments: [{ do: 'delete', uri: address(document), start: item.start }] }; fixes.push({ made, row }); }
      else if (!done.has(item.id)) { const made = action(`Inspection '${row.name}' options`); made.command = { command: ACT, title: made.title, arguments: [{ do: 'nothing' }] }; rest.push(made); }
      done.add(item.id);
    }
    const actions = fixes.map(item => item.made);
    if (fixes.some(({ row }) => row.cleanup)) { const made = new vscode.CodeAction('Cleanup code', kind); made.diagnostics = fixes.find(({ row }) => row.cleanup).made.diagnostics; made.command = { command: CLEANUP, title: made.title }; actions.push(made); }
    return [...actions, ...rest];
  } };
  subscriptions.push(vscode.languages.registerCodeActionsProvider({ language: 'java', scheme: 'file' }, provider, { providedCodeActionKinds: [vscode.CodeActionKind.QuickFix] }));

  /** The module of a file first, then the others. A file outside the modules is read by itself. */
  async function modulesFor(document) {
    const all = await projectNow().catch(() => ({ modules: [], list: [] })), module = sources.moduleOf(all.modules, document.uri.fsPath), first = all.list.find(item => item.module === module);
    return first ? [first, ...all.list.filter(item => item !== first)] : [{ level: 21, sources: [], classpath: [], roots: [] }];
  }
  /** What ACT is asked for to carry out an offer. Undefined for one that is only an edit. */
  function requestOf(document, { edits, copied, ways, value }) {
    const uri = address(document), { version } = document, shown = list => list.map(([start, end, text]) => { const from = document.positionAt(start), to = document.positionAt(end); return { range: { startLineNumber: from.line + 1, startColumn: from.character + 1, endLineNumber: to.line + 1, endColumn: to.character + 1 }, text }; });
    if (ways) return { do: 'choose', uri, version, now: ways.findIndex(way => way.isNow), ways: ways.map(way => ({ name: way.name, edits: shown(way.edits) })) };
    if (value) return { do: 'introduce', uri, version, start: value[0], end: value[1], preview: shown(edits) }; return copied === undefined ? undefined : { do: 'copy', text: copied };
  }
  // What can be done at the caret besides repairing a problem. It is looked up only when somebody asks, not whenever the caret moves.
  const intentions = { async provideCodeActions(document, range, asked, token) {
    const kind = vscode.CodeActionKind.RefactorRewrite; if (asked.triggerKind !== vscode.CodeActionTriggerKind?.Invoke || asked.only && !asked.only.contains(kind) || !isWanted(document)) return []; const text = document.getText(); if (text.length > MOST_FILE) return [];
    const editor = vscode.window.activeTextEditor, at = editor?.document === document && range.contains(editor.selection.active) ? editor.selection.active : range.start, { version } = document;
    const offers = await Promise.resolve().then(async () => live().offers?.({ path: document.uri.fsPath, text, modules: await modulesFor(document) }, document.offsetAt(at)) ?? []).catch(error => { note(error); return []; }); if (token?.isCancellationRequested || document.version !== version) return [];
    return offers.map(offer => { const made = new vscode.CodeAction(offer.title, kind), request = requestOf(document, offer); if (request) made.command = { command: ACT, title: offer.title, arguments: [request] }; else made.edit = editOf(document, offer.edits); return made; });
  } };
  subscriptions.push(vscode.languages.registerCodeActionsProvider({ language: 'java', scheme: 'file' }, intentions, { providedCodeActionKinds: [vscode.CodeActionKind.RefactorRewrite] }));

  /** Type Info (Ctrl+Shift+P) at the caret. A source of a library is read with the first module. */
  async function typeInfo() {
    const editor = vscode.window.activeTextEditor, document = editor?.document; if (document?.languageId !== 'java' || vscode.workspace.isTrusted === false) return undefined;
    const { version } = document, text = document.getText(); if (text.length > MOST_FILE) return undefined;
    const modules = document.uri.scheme === 'file' ? await modulesFor(document) : (await projectNow().catch(() => ({ list: [] }))).list.slice(0, 1);
    const list = await live().types?.({ path: document.uri.fsPath, text, modules: modules.length ? modules : [{ level: 21, sources: [], classpath: [], roots: [] }] }, typeInfoOffset(editor)) ?? [];
    if (disposed || document.isClosed || document.version !== version || vscode.window.activeTextEditor !== editor) return undefined;
    return showTypeInfo(vscode, editor, list, 'No expression found');
  }
  /** The expressions around a place of a text that need not be the one of the document, with their types: for the postfix templates. */
  subscriptions.push(vscode.commands.registerCommand('rocketbrain.java.expressionTypes', async (uri, text, at) => {
    const document = vscode.workspace.textDocuments.find(item => item.uri.toString() === uri?.toString()); if (disposed || !document || vscode.workspace.isTrusted === false || typeof text !== 'string' || text.length > MOST_FILE) return undefined;
    const modules = await modulesFor(document); return modules.length ? live().types?.({ path: document.uri.fsPath, text, modules }, at) : undefined;
  }));
  /**
   * What Alt+Enter has for a place of a text that need not be the one of the document, for command completion: the repairs of the problems
   * between from and to, as they were found last, then the intentions at a place. isCall: whether that call has no value is told as well.
   * Answers { offers: [{ title, isProblem?, edits?, removed?, copied?, ways?, value? }], isVoid }.
   */
  subscriptions.push(vscode.commands.registerCommand(OFFERS, async (uri, text, { at, from, to, isCall }) => {
    const document = vscode.workspace.textDocuments.find(item => item.uri.toString() === uri?.toString()); if (disposed || !document || !isWanted(document) || typeof text !== 'string' || text.length > MOST_FILE) return undefined;
    const repairs = [], old = found.get(address(document))?.file;
    if (old) {
      const file = new InspectedFile(old.path, old.text); file.owners = old.owners.map(owner => ({ ...owner })); file.problems = old.problems.map(item => ({ ...item })); file.follow(text);
      for (const item of problemsAt({ file }, from, to)) { const name = item.edits ? undefined : deleted({ file }, item), more = { isProblem: item.level !== 'INFORMATION' }; if (item.edits) repairs.push({ title: item.fix, ...more, edits: fixEdits(file, [item]).edits }); else if (name) repairs.push({ title: `Safe delete '${name}'`, ...more, removed: item.start }); }
    }
    const source = { path: document.uri.fsPath, text, modules: await modulesFor(document) }, intents = await Promise.resolve(live().offers?.(source, at)).catch(error => { note(error); return []; }) ?? [], types = isCall ? await Promise.resolve(live().types?.(source, at)).catch(() => []) ?? [] : [];
    return { offers: [...repairs, ...intents], isVoid: types.some(item => item.end === at && item.type === 'void') };
  }));
  subscriptions.push(vscode.commands.registerCommand(TYPE, async () => { try { return await typeInfo(); } catch (error) { note(error); void vscode.window.showErrorMessage(error.message); return undefined; } }));

  const documentAt = async uri => vscode.workspace.openTextDocument(vscode.Uri.parse(uri));
  /** The places a problem can be kept quiet at, in the order of the original's submenu. */
  function places(state, item) {
    const { member, type } = suppressPlaces(state.file, item), isImport = /^\s*import\b/u.test(state.file.text.slice(state.file.text.lastIndexOf('\n', item.start - 1) + 1, item.end)); if (isImport) return [];
    const statement = item.statement && (!member || item.statement.start > member.start);
    return [...statement ? [['statement', 'Suppress for statement'], ...item.statement.declares ? [['comment', 'Suppress for statement with comment']] : []] : [], ...item.parameter !== undefined ? [['parameter', 'Suppress for parameter']] : [], ...member ? [['member', `Suppress for ${member.kind === 'constructor' ? 'method' : member.kind === 'constant' ? 'field' : member.kind}`]] : [],
      ...type ? [['class', 'Suppress for class'], ['all', 'Suppress all inspections for class']] : []];
  }
  const itemAt = (state, { id, start }) => problemsAt(state, start, start).find(item => item.id === id);
  const acts = {
    nothing: () => undefined,
    copy: ({ text }) => vscode.env.clipboard.writeText(text),
    // The ways stand in a list at the caret, and the text shows the one that is looked at.
    async choose({ uri, version, now, ways }) {
      const document = await documentAt(uri); if (document.version !== version) return; const index = await execute('rocketbrain.desktop.refactoring.choose', { title: 'Change Modifier', plain: true, uri, now, rows: ways.map(way => ({ label: way.name, edits: way.edits })) });
      const chosen = ways[index]; if (!chosen?.edits.length) return; const edit = new vscode.WorkspaceEdit();
      for (const { range, text } of chosen.edits) edit.replace(document.uri, new vscode.Range(range.startLineNumber - 1, range.startColumn - 1, range.endLineNumber - 1, range.endColumn - 1), text); await vscode.workspace.applyEdit(edit);
    },
    // One that command completion listed. Its places are those of the text as it is now.
    async take({ uri, offer }) {
      const document = await documentAt(uri), request = offer.removed === undefined ? requestOf(document, offer) : { do: 'delete', uri, start: offer.removed }; if (request) return acts[request.do](request);
      return vscode.workspace.applyEdit(editOf(document, smallChange(document.getText(), changed(document.getText(), offer.edits.map(([start, end, text]) => ({ start, end, text })))).edits.map(edit => [edit.start, edit.end, edit.text])));
    },
    // The name is written in the text, like with Ctrl+Alt+V.
    async introduce({ uri, version, start, end }) {
      const document = await documentAt(uri); if (document.version !== version) return; const editor = await vscode.window.showTextDocument(document); editor.selection = new vscode.Selection(document.positionAt(start), document.positionAt(end)); await execute(INTRODUCE);
    },
    // The rows of the submenu that depend on the problem.
    async about({ uri, id, line, column }) {
      const document = await documentAt(uri), state = await stateNow(document); if (!state) return undefined; const start = document.offsetAt(new vscode.Position(line, column)), item = itemAt(state, { id, start }); if (!item) return undefined;
      return { start: item.start, all: id !== 'UNUSED_IMPORT' && state.file.problems.some(other => other.id === id && other.isOn && other.edits), places: places(state, item) };
    },
    async fixAll({ uri, id }) {
      const document = await documentAt(uri);
      for (let pass = 0; pass < PASSES; pass++) {
        const state = await stateNow(document, 20_000), { edits } = state ? fixEdits(state.file, state.file.problems.filter(item => item.id === id && item.isOn)) : { edits: [] };
        if (!edits.length || state.version !== document.version || !await vscode.workspace.applyEdit(editOf(document, edits))) return;
      }
    },
    async suppress({ uri, id, start, where }) {
      const document = await documentAt(uri), state = await stateNow(document, 20_000), item = state && itemAt(state, { id, start }); if (!item) return; const { member, type } = suppressPlaces(state.file, item);
      const edit = where === 'parameter' ? (at => [at, at, `@SuppressWarnings(${JSON.stringify(id)}) `])(item.parameter) : where === 'statement' || where === 'comment' ? item.statement && suppressStatement(state.file, item.statement, id, where === 'comment') : suppressEdit(state.file, where === 'member' ? member : type, where === 'all' ? 'ALL' : id);
      if (edit && state.version === document.version) await vscode.workspace.applyEdit(editOf(document, [edit]));
    },
    async delete({ uri, start }) {
      const document = await documentAt(uri), editor = await vscode.window.showTextDocument(document), at = document.positionAt(start); editor.selection = new vscode.Selection(at, at); await execute(SAFE_DELETE);
    },
    // These two are for the problems of every language.
    disable: ({ id }) => inspections.turnOff(id),
    quiet: ({ id }) => inspections.setLevel(id, 'INFORMATION'),
  };
  subscriptions.push(vscode.commands.registerCommand(ACT, async request => {
    try { return await acts[Object.hasOwn(acts, request?.do) ? request.do : 'nothing'](request); } catch (error) { note(error); void vscode.window.showErrorMessage(error.message); return undefined; }
  }));

  let built; const rebuilt = () => { clearTimeout(built); built = setTimeout(() => { project = undefined; again(); }, 1000); };
  for (const subscription of [vscode.window.onDidChangeVisibleTextEditors?.(() => { for (const document of shown()) if (found.get(address(document))?.version !== document.version) later(document, 0); }),
    vscode.workspace.onDidChangeTextDocument?.(({ document, contentChanges }) => { if (!contentChanges || contentChanges.length) { if (taken.has(address(document)) || shown().includes(document)) later(document); } }),
    vscode.workspace.onDidCloseTextDocument?.(document => { if (document.languageId === 'java') forget(document); }),
    // Another file that was saved may use what is shown.
    vscode.workspace.onDidSaveTextDocument?.(document => { if (document.languageId === 'java') for (const other of shown()) if (other !== document) later(other); }),
    vscode.workspace.onDidChangeWorkspaceFolders?.(rebuilt), vscode.workspace.onDidGrantWorkspaceTrust?.(rebuilt), inspections.onDidChange?.(again), java.workbench?.onDidChange?.(rebuilt)]) if (subscription) subscriptions.push(subscription);
  void Promise.resolve(inspections.ready).then(again, () => {});

  const api = { inspect: stateNow, provider, intentions, act: request => acts[request.do](request), isTaken: document => taken.has(address(document)),
    dispose() { disposed = true; clearTimeout(built); for (const timer of timers.values()) clearTimeout(timer); inspector?.dispose(); for (const item of subscriptions) item.dispose(); } };
  context.subscriptions.push(api); return api;
}

module.exports = { ACT, OFFERS, TAKE, checksOf, registerLiveInspections };
