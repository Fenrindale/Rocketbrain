'use strict';

// Settings › Editor › Inspections: the profiles of the project (.idea/inspectionProfiles, the files IntelliJ IDEA and DataGrip use) and of
// the IDE, and what they do. The page is desktop/workbench/rocketbrainInspections.ts; it also takes the problems of a switched-off
// inspection out of the editor and the Problems window and gives the others their severity, with the table sent from here. An inspection
// the Java engine only runs on request is switched on through a preferences file of the engine.

const crypto = require('node:crypto');
const { CHECKS, SILENT_OPTIONS, OPTION_DETAILS, problemTable } = require('./checks');
const { emptyBlocks } = require('./java-empty-blocks');
const SHOWN_OPTIONS = require('./options');
const profiles = require('./profile');

const COMMANDS = Object.freeze({
  state: 'rocketbrain.inspections.state', save: 'rocketbrain.inspections.save', scopes: 'rocketbrain.inspections.scopes',
  exportProfile: 'rocketbrain.inspections.export', importProfile: 'rocketbrain.inspections.import',
});
const USE_COMMAND = 'rocketbrain.desktop.inspections.use';
// Settings › Intentions: the workbench leaves out of Alt+Enter what is turned off there.
const INTENTIONS_COMMAND = 'rocketbrain.desktop.intentions.start';
const IDE_PROFILE_KEY = 'rocketbrain.inspections.ideProfile';
// The scopes every project has, with their names in src/file-colors.js and, where the original shows one, their pattern.
const SCOPES = Object.freeze([['Project Files', 'project-files'], ['Scratches and Consoles', 'scratches'], ['Production', 'production'], ['Tests', 'tests'],
  ['Markdown', 'markdown', 'file:*.md'], ['Open Files', 'open-files'], ['All Changed Files', 'changed']]);
const BUILT_IN = new Set(SCOPES.filter(([, , pattern]) => !pattern).map(([name]) => name));
const OPTION_PREFIX = 'org.eclipse.jdt.core.compiler.problem.';

// The options that really change what a check does, with the value they have when a profile does not name them.
const OPTIONS = Object.freeze(Object.fromEntries(Object.entries(SHOWN_OPTIONS).map(([id, list]) => [id, Object.fromEntries(list.filter(([, , name]) => name).map(([, value, name]) => [name, value]))])
  .filter(([, values]) => Object.keys(values).length)));
const OPTION_ELEMENT = /^<option\s+name="([^"]*)"\s+value="([^"]*)"\s*\/>$/u;
function optionValues(id, tool) {
  const values = { ...OPTIONS[id] };
  for (const source of tool?.kept || []) {
    const [, name, value] = OPTION_ELEMENT.exec(source) || [];
    if (name !== undefined && Object.hasOwn(values, name)) values[name] = value === 'true';
  }
  return values;
}
// Writes the options the page changed into the elements the profile keeps; one that has its usual value and is not in the file stays out.
function withOptions(id, kept, values) {
  const next = [...kept];
  for (const [name, usual] of Object.entries(OPTIONS[id] || {})) {
    const value = values?.[name];
    if (typeof value !== 'boolean') continue;
    const at = next.findIndex(source => OPTION_ELEMENT.exec(source)?.[1] === name), source = `<option name="${name}" value="${value}" />`;
    if (at >= 0) next[at] = source; else if (value !== usual) next.push(source);
  }
  return next;
}

/** The options that are ticked, as the Java inspector is asked about them: "IdOfTheInspection.nameOfTheOption". */
const chosenOptions = tools => Object.keys(OPTIONS).filter(id => tools[id]).flatMap(id => Object.entries(optionValues(id, tools[id])).filter(([, value]) => value).map(([name]) => `${id}.${name}`));

const shownIn = tool => tool.on || tool.scopes.some(scope => scope.on);
// Whether a problem of the inspection can appear anywhere with this profile.
const reports = tool => tool.on && (tool.scopes.length ? tool.rest && tool.level !== 'INFORMATION' || tool.scopes.some(scope => scope.on && scope.level !== 'INFORMATION')
  : tool.level !== 'INFORMATION');

// The options of the Java engine for a profile: what an inspection needs is a warning, what none needs is off.
function engineOptions(active) {
  const result = {};
  for (const option of SILENT_OPTIONS) result[option] = 'ignore';
  for (const [id, check] of Object.entries(CHECKS)) {
    for (const option of Object.keys(check.java || {})) {
      const tool = active.tools[id], wanted = Boolean(tool && reports(tool));
      if (wanted) { result[option] = 'warning'; Object.assign(result, OPTION_DETAILS[option]); } else result[option] ??= 'ignore';
    }
  }
  const option = (id, name) => optionValues(id, active.tools[id])[name];
  result.deprecationInDeprecatedCode = option('Deprecation', 'IGNORE_INSIDE_DEPRECATED') ? 'disabled' : 'enabled';
  result.deprecationWhenOverridingDeprecatedMethod = option('Deprecation', 'IGNORE_ABSTRACT_DEPRECATED_OVERRIDES') ? 'disabled' : 'enabled';
  result.missingEnumCaseDespiteDefault = option('EnumSwitchStatementWhichMissesCases', 'ignoreSwitchStatementsWithDefault') ? 'disabled' : 'enabled';
  result.unavoidableGenericTypeProblems = option('RawUseOfParameterizedType', 'ignoreUncompilable') ? 'disabled' : 'enabled';
  if (result.invalidJavadoc === 'warning') result.invalidJavadocTagsNotVisibleRef = option('JavadocReference', 'REPORT_INACCESSIBLE') ? 'enabled' : 'disabled';
  return Object.fromEntries(Object.entries(result).sort(([left], [right]) => left < right ? -1 : 1).map(([name, value]) => [OPTION_PREFIX + name, value]));
}

function registerInspections(context, vscode, { getMode = () => 'intellij', projectFolder = () => vscode.workspace.workspaceFolders?.[0]?.uri,
  report = () => {} } = {}) {
  const subscriptions = [], changed = new vscode.EventEmitter(), files = vscode.workspace.fs, join = vscode.Uri.joinPath;
  subscriptions.push(changed);
  const collection = vscode.languages.createDiagnosticCollection('rocketbrain-inspections');
  subscriptions.push(collection);
  const ideFolder = join(context.globalStorageUri, 'inspections');
  const mode = () => getMode() === 'datagrip' ? 'database' : 'java';
  const problems = problemTable();
  const trusted = () => vscode.workspace.isTrusted !== false;
  const folder = () => { const root = trusted() ? projectFolder() : undefined; return root && join(root, '.idea', 'inspectionProfiles'); };
  // Until the files have been read every inspection is as the original delivers it, and the workbench is told nothing yet.
  let disposed = false, started = false, loaded = { ...emptyState(), ide: [{ profile: profiles.newProfile(profiles.IDE_DEFAULT) }] }, scopeSource, timer, writing = Promise.resolve();

  function emptyState() { return { project: [], ide: [], settings: { name: profiles.PROJECT_DEFAULT, project: true, kept: [] }, ideName: profiles.IDE_DEFAULT, revision: '', hasProject: false, names: { project: [], ide: [] } }; }
  const read = async uri => new TextDecoder().decode(await files.readFile(uri));
  async function readFolder(where, skip) {
    let entries = [];
    try { entries = await files.readDirectory(where); } catch { return { found: [], texts: [], names: [] }; }
    const found = [], texts = [];
    for (const [name] of entries.filter(([name, type]) => type !== vscode.FileType.Directory && /\.xml$/iu.test(name) && name !== skip).sort(([left], [right]) => left < right ? -1 : 1).slice(0, 100)) {
      const uri = join(where, name);
      try {
        const text = await read(uri);
        texts.push(name, text);
        const profile = profiles.readProfile(text);
        if (profile.name && !found.some(item => item.profile.name === profile.name)) found.push({ uri, profile });
      } catch (error) { report(`Inspection profile ${name}: ${error.message}`); }
    }
    return { found, texts, names: entries.map(([name]) => name) };
  }
  async function load() {
    const where = folder(), next = emptyState();
    const ide = await readFolder(ideFolder), project = where ? await readFolder(where, 'profiles_settings.xml') : { found: [], texts: [], names: [] };
    let settings = '';
    if (where) {
      next.hasProject = true;
      try { settings = await read(join(where, 'profiles_settings.xml')); next.settings = profiles.readProfilesSettings(settings); } catch { /* No such file: the project's own profile. */ }
    }
    next.ide = ide.found; next.project = project.found;
    next.names = { project: project.names, ide: ide.names };
    if (!next.ide.some(item => item.profile.name === profiles.IDE_DEFAULT)) next.ide.unshift({ profile: profiles.newProfile(profiles.IDE_DEFAULT) });
    if (where && !next.project.some(item => item.profile.name === profiles.PROJECT_DEFAULT)) next.project.unshift({ profile: profiles.newProfile(profiles.PROJECT_DEFAULT) });
    next.ideName = context.globalState?.get(IDE_PROFILE_KEY) || profiles.IDE_DEFAULT;
    next.revision = crypto.createHash('sha256').update(JSON.stringify([where?.toString(), project.texts, settings, ide.texts, next.ideName])).digest('hex');
    return next;
  }
  const current = state => {
    const own = state.hasProject && state.settings.project ? state.project.find(item => item.profile.name === state.settings.name) : undefined;
    return own ? { project: true, ...own } : { project: false, ...state.ide.find(item => item.profile.name === state.ideName) || state.ide[0] };
  };
  // The profile in use, with the state of every inspection that has a check.
  function active() {
    const { profile } = current(loaded), tools = {};
    for (const row of profiles.inspections(mode())) if (CHECKS[row.id]) tools[row.id] = profiles.toolState(profile, row);
    return { tools, order: profile.order };
  }
  const isOn = (id, at = active()) => Boolean(at.tools[id] && reports(at.tools[id]));

  // What the workbench needs to show the problems: the inspection of each number, and what the profile says about it.
  function table() {
    const at = active(), rows = {};
    for (const row of profiles.inspections(mode())) {
      const tool = at.tools[row.id];
      if (!tool) continue;
      const place = item => ({ on: item.on, shown: profiles.SHOWN_AS[item.level] || 'warning', look: item.highlight || (item.level === row.level ? row.highlight : '') });
      // Without an order of its own, the profile goes through the project's scopes by name and then through the user's.
      const order = name => { const index = at.order.indexOf(name); return index >= 0 ? index : at.order.length + Number(!BUILT_IN.has(name)); };
      rows[row.id] = { ...place({ ...tool, on: tool.on && (!tool.scopes.length || tool.rest) }), name: row.name,
        ...tool.on && tool.scopes.length && { scopes: [...tool.scopes].sort((left, right) => order(left.name) - order(right.name) || (left.name < right.name ? -1 : 1)).map(scope => ({ name: scope.name, ...place(scope) })) } };
    }
    return { problems, rows, scoped: Object.values(rows).some(row => row.scopes) };
  }
  function announce() {
    if (disposed || !started) return;
    void Promise.resolve(vscode.commands.executeCommand(USE_COMMAND, table())).catch(() => {});
    changed.fire();
    for (const document of vscode.workspace.textDocuments || []) checkJava(document);
  }
  async function refresh() {
    const next = await load();
    if (disposed) return;
    const same = next.revision === loaded.revision;
    loaded = next;
    if (!same) announce();
  }
  // Files change in bursts when a branch is checked out.
  const later = () => { clearTimeout(timer); timer = setTimeout(() => { void refresh(); }, 200); };

  // Empty catch, finally and statement bodies of the open Java files.
  const pending = new Map(), taken = new Set();
  function checkJava(document) {
    if (document.languageId !== 'java' || !['file', 'untitled'].includes(document.uri.scheme)) return;
    const key = document.uri.toString();
    clearTimeout(pending.get(key));
    pending.set(key, setTimeout(() => {
      pending.delete(key);
      if (disposed || document.isClosed || taken.has(key)) return;
      const at = active(), wanted = { emptyCatch: 'CatchMayIgnoreException', emptyFinally: 'EmptyFinallyBlock', emptyIf: 'EmptyStatementBody' };
      if (mode() !== 'java' || !trusted() || !Object.values(wanted).some(id => isOn(id, at))) { collection.delete(document.uri); return; }
      const body = optionValues('EmptyStatementBody', at.tools.EmptyStatementBody);
      const messages = { emptyCatch: "Empty 'catch' block", emptyFinally: "Empty 'finally' block", emptyIf: 'Statement has an empty body' };
      collection.set(document.uri, emptyBlocks(document.getText(), { emptyBodies: body.m_reportEmptyBlocks, bodyComments: body.commentsAreContent,
        catchComments: optionValues('CatchMayIgnoreException', at.tools.CatchMayIgnoreException).m_ignoreCatchBlocksWithComments })
        .filter(item => isOn(wanted[item.rule], at)).slice(0, 500).map(item => {
          const diagnostic = new vscode.Diagnostic(new vscode.Range(document.positionAt(item.start), document.positionAt(item.end)), messages[item.rule], vscode.DiagnosticSeverity.Warning);
          diagnostic.source = 'Rocketbrain'; diagnostic.code = item.rule;
          return diagnostic;
        }));
    }, 250));
  }

  const forPage = (item, project) => ({ key: `${project ? 'project' : 'ide'}:${item.profile.name}`, name: item.profile.name, project, description: item.profile.description,
    order: item.profile.order, tools: Object.fromEntries(Object.entries(item.profile.tools).map(([id, tool]) => [id, { on: tool.on, level: tool.level, highlight: tool.highlight, rest: tool.rest,
      scopes: tool.scopes.map(({ name, on, level, highlight }) => ({ name, on, level, highlight })), ...OPTIONS[id] && { options: optionValues(id, tool) } }])) });
  const scopeNames = () => [...SCOPES.map(([name]) => name), ...(scopeSource?.named?.() || []).map(scope => scope.name)];
  async function state() {
    loaded = await load();
    const at = current(loaded);
    return { mode: mode(), revision: loaded.revision, hasProject: loaded.hasProject, current: `${at.project ? 'project' : 'ide'}:${at.profile.name}`,
      profiles: [...loaded.project.map(item => forPage(item, true)), ...loaded.ide.map(item => forPage(item, false))],
      rows: profiles.inspections(mode()), checks: Object.fromEntries(Object.entries(CHECKS).map(([id, check]) => [id, check.help])), options: SHOWN_OPTIONS,
      scopes: [...SCOPES.map(([name, , pattern]) => ({ name, pattern: pattern || name })), ...(scopeSource?.named?.() || []).map(scope => ({ name: scope.name, pattern: scope.pattern }))] };
  }

  const write = async (uri, text) => { await files.writeFile(uri, new TextEncoder().encode(text)); };
  async function saveNow(request) {
    const before = await load();
    if (request?.revision !== before.revision) throw Error('The inspection profiles were changed outside this window. Open the page again.');
    const list = Array.isArray(request.profiles) ? request.profiles : [], where = folder(), rows = new Map(profiles.inspections(mode()).map(row => [row.id, row]));
    if (!list.length || list.length > 200) throw Error('The inspection profiles cannot be saved.');
    const places = [['project', where, before.project], ['ide', ideFolder, before.ide]];
    const wanted = list.map(value => {
      const project = value?.project === true, known = (project ? before.project : before.ide).find(item => `${project ? 'project' : 'ide'}:${item.profile.name}` === value.key);
      if (project && !where) throw Error('Open a trusted project to keep an inspection profile in it.');
      const profile = profiles.checkedProfile(value, known?.profile);
      for (const [id, tool] of Object.entries(profile.tools)) tool.kept = withOptions(id, tool.kept, value.tools[id].options);
      // Only what differs from the defaults is written; a line that stood in the file stays.
      for (const id of Object.keys(profile.tools)) if (!known?.profile.tools[id] && rows.has(id) && profiles.sameAsDefault(rows.get(id), profile.tools[id])) delete profile.tools[id];
      return { project, known, profile };
    });
    const names = new Set();
    for (const { project, profile } of wanted) {
      const name = `${project}:${profile.name}`;
      if (names.has(name)) throw Error(`There are two inspection profiles named ${profile.name}.`);
      names.add(name);
    }
    const chosen = wanted.find(item => `${item.project ? 'project' : 'ide'}:${item.profile.name}` === request.current);
    if (!chosen) throw Error('The chosen inspection profile does not exist.');
    for (const [kind, target, old] of places) {
      if (!target) continue;
      const project = kind === 'project', mine = wanted.filter(item => item.project === project);
      // No file that stands there is written over, also not one that could not be read; names that differ in their case are one file.
      const nameOf = uri => uri.path.split('/').at(-1).toLowerCase(), used = new Set(before.names[kind].map(name => name.toLowerCase()));
      for (const item of mine) {
        const text = profiles.writeProfile(item.profile, { project });
        if (item.known && text === profiles.writeProfile(item.known.profile, { project })) continue;
        let uri = item.known?.profile.name === item.profile.name ? item.known.uri : undefined;
        if (!uri) {
          await files.createDirectory(target);
          const file = profiles.profileFileName(item.profile.name);
          for (let count = 0; !uri || used.has(nameOf(uri)) && !(item.known?.uri && nameOf(item.known.uri) === nameOf(uri)); count++) uri = join(target, count ? file.replace(/\.xml$/u, `_${count}.xml`) : file);
        }
        await write(uri, text);
        used.add(nameOf(uri));
        if (item.known?.uri && nameOf(item.known.uri) !== nameOf(uri)) await files.delete(item.known.uri);
      }
      for (const item of old) if (item.uri && !mine.some(row => row.known === item)) await files.delete(item.uri);
    }
    if (where) {
      const next = { name: chosen.project ? chosen.profile.name : before.settings.name, project: chosen.project, kept: before.settings.kept };
      if (next.name !== before.settings.name || next.project !== before.settings.project) {
        await files.createDirectory(where);
        await write(join(where, 'profiles_settings.xml'), profiles.writeProfilesSettings(next));
      }
    }
    if (!chosen.project) await context.globalState?.update(IDE_PROFILE_KEY, chosen.profile.name);
    loaded = await load();
    announce();
    return state();
  }
  const save = request => { const result = writing.then(() => saveNow(request)); writing = result.then(() => {}, () => {}); return result; };

  async function exportProfile(value) {
    const profile = profiles.checkedProfile(value, (value?.project ? loaded.project : loaded.ide).find(item => item.profile.name === value?.name)?.profile);
    const root = projectFolder();
    const uri = await vscode.window.showSaveDialog({ title: 'Export Inspection Profile', filters: { XML: ['xml'] },
      ...root && { defaultUri: join(root, profiles.profileFileName(profile.name)) } });
    if (!uri) return false;
    await write(uri, profiles.writeProfile(profile, { project: false }));
    return true;
  }
  async function importProfile() {
    const [uri] = await vscode.window.showOpenDialog({ title: 'Import Inspection Profile', canSelectMany: false, filters: { XML: ['xml'] }, defaultUri: projectFolder() }) || [];
    if (!uri) return undefined;
    const profile = profiles.readProfile(await read(uri));
    if (!profile.name) profile.name = uri.path.split('/').at(-1).replace(/\.xml$/iu, '');
    return forPage({ profile }, false);
  }

  // The names of the scopes each file is in; the workbench asks when the profile has scopes.
  async function scopesOf(uris, tools = active().tools) {
    if (!Array.isArray(uris) || uris.length > 500 || !scopeSource) return {};
    const named = scopeSource.named?.() || [], names = [...new Set(Object.values(tools).flatMap(tool => tool.scopes.map(scope => scope.name)))];
    const ids = names.map(name => [name, SCOPES.find(([own]) => own === name)?.[1] ?? named.find(scope => scope.name === name)?.id]).filter(([, id]) => id);
    const found = await scopeSource.members(ids.map(([, id]) => id), uris);
    return Object.fromEntries(uris.map((uri, index) => [uri, ids.filter(([, id]) => found[index]?.includes(id)).map(([name]) => name)]));
  }

  // The preferences file of the Java engine. Its name holds what is in it: the engine reads a file again when the address changes.
  // The folder of Code OSS for this has a scheme of its own, which the engine cannot open.
  async function engineSettingsUrl() {
    await ready;
    // With a file of its own the engine no longer asks for the indentation of the editor, which its fixes and generated code need.
    const java = vscode.workspace.getConfiguration?.('editor', { languageId: 'java' }), width = Number(java?.get('tabSize')) || 4, indent = Number(java?.get('indentSize')) || width;
    const style = { 'tabulation.char': java?.get('insertSpaces') === false ? 'tab' : 'space', 'tabulation.size': java?.get('insertSpaces') === false ? width : indent, 'indentation.size': indent,
      // The values of an array and of an annotation stand without spaces around them, as Editor > Code Style > Java > Spaces has it: new int[]{1, 2}.
      ...Object.fromEntries(['before_opening', 'after_opening', 'before_closing'].map(place => [`insert_space_${place}_brace_in_array_initializer`, 'do not insert'])) };
    const text = ['eclipse.preferences.version=1', ...Object.entries(engineOptions(active())).map(([name, value]) => `${name}=${value}`), ...Object.entries(style).map(([name, value]) => `org.eclipse.jdt.core.formatter.${name}=${value}`)].join('\n') + '\n';
    const where = join(ideFolder, 'engine'), uri = join(where, `${crypto.createHash('sha256').update(text).digest('hex').slice(0, 20)}.prefs`);
    try { await files.stat(uri); } catch { await files.createDirectory(where); await write(uri, text); }
    return vscode.Uri.file(uri.fsPath).toString();
  }

  for (const [id, run] of [[COMMANDS.state, state], [COMMANDS.save, save], [COMMANDS.scopes, scopesOf], [COMMANDS.exportProfile, exportProfile], [COMMANDS.importProfile, importProfile]]) {
    subscriptions.push(vscode.commands.registerCommand(id, run));
  }
  void Promise.resolve(vscode.commands.executeCommand(INTENTIONS_COMMAND)).catch(() => {});
  const root = projectFolder();
  if (root && vscode.workspace.createFileSystemWatcher) {
    const watcher = vscode.workspace.createFileSystemWatcher(new vscode.RelativePattern(root, '.idea/inspectionProfiles/*.xml'));
    subscriptions.push(watcher, watcher.onDidChange(later), watcher.onDidCreate(later), watcher.onDidDelete(later));
  }
  for (const subscription of [vscode.workspace.onDidOpenTextDocument?.(checkJava), vscode.workspace.onDidChangeTextDocument?.(event => checkJava(event.document)),
    vscode.workspace.onDidCloseTextDocument?.(document => collection.delete(document.uri)), vscode.workspace.onDidGrantWorkspaceTrust?.(later)]) {
    if (subscription) subscriptions.push(subscription);
  }
  const ready = load().then(next => { loaded = next; }, error => { report(`Inspection profiles: ${error.message}`); }).then(() => { started = true; announce(); });
  // Inspect Code… runs a profile over a scope: the profiles to choose from, one of them, and an inspection switched off from its results.
  const keyOf = (item, project) => `${project ? 'project' : 'ide'}:${item.profile.name}`;
  async function profileList() {
    await ready; const at = current(loaded);
    return { current: keyOf(at, at.project), list: [...loaded.project.map(item => ({ key: keyOf(item, true), name: item.profile.name, project: true })), ...loaded.ide.map(item => ({ key: keyOf(item, false), name: item.profile.name, project: false }))] };
  }
  const profileOf = key => (loaded.project.find(item => keyOf(item, true) === key) ?? loaded.ide.find(item => keyOf(item, false) === key) ?? current(loaded)).profile;
  async function change(id, changes) {
    const now = await state(), row = now.rows.find(item => item.id === id); if (!row) throw Error('There is no such inspection.');
    const list = now.profiles.map(item => item.key !== now.current ? item : { ...item, tools: { ...item.tools, [id]: { ...item.tools[id] ?? { on: row.on, level: row.level, highlight: row.highlight }, ...changes, scopes: [] } } });
    return save({ revision: now.revision, current: now.current, profiles: list });
  }
  const turnOff = id => change(id, { on: false, rest: false }), setLevel = (id, level) => change(id, { on: true, rest: true, level });
  const api = {
    mode, active, profileList, profileOf, turnOff, setLevel, filesInScopes: scopesOf,
    /** Whether the live inspections stand for this problem of the Java engine. */
    stands(document, diagnostic) { return taken.has(document.uri.toString()) && diagnostic.source === 'Java' && problems[`java:${diagnostic.code?.value ?? diagnostic.code}`] !== undefined; },
    // The live Java inspections look at a file themselves.
    takeOver(document, isTaken) { const key = document.uri.toString(); if (isTaken) { taken.add(key); collection.delete(document.uri); } else { taken.delete(key); checkJava(document); } },
    ready, isOn: id => isOn(id), reportsCode: (family, code) => { const id = problems[`${family}:${code}`]; return id !== undefined && isOn(id); }, onDidChange: changed.event, engineSettingsUrl, refresh, scopeNames,
    // The mode decides which inspections there are.
    refreshMode: announce,
    useScopes(source) {
      scopeSource = source;
      const subscription = source.onDidChange?.(() => { if (Object.values(active().tools).some(tool => tool.scopes.length)) announce(); });
      if (subscription) subscriptions.push(subscription);
      announce();
    },
    dispose() {
      disposed = true; clearTimeout(timer);
      for (const item of pending.values()) clearTimeout(item);
      for (const item of subscriptions) item.dispose();
    },
  };
  context.subscriptions.push(api);
  return api;
}

module.exports = { COMMANDS, INTENTIONS_COMMAND, USE_COMMAND, OPTIONS, chosenOptions, engineOptions, optionValues, registerInspections, shownIn };
