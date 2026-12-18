'use strict';

// The status bar's JSON Schema widget, as IntelliJ IDEA 2026.3 shows it for a JSON file (docs/desktop-03400-json-schema-widget.md):
// the schema the file is checked against, and a popup above the widget that maps the file to a schema, leaves it without one
// or opens the mappings. A mapping is an entry of the project's json.schemas, which Code OSS's JSON support checks files with.
const itemId = 'jsonSchema';
const entryId = `rocketbrain-local.rocketbrain.${itemId}`;
const commandId = 'rocketbrain.desktop.jsonSchemaWidget';
const answerId = 'rocketbrain.desktop.jsonSchemaWidget.answer';
const languages = new Set(['json', 'jsonc']);
const folderVariable = '${workspaceFolder}/';
const mappingPages = { java: 'recorded:Languages & Frameworks > Schemas and DTDs > JSON Schema Mappings',
  database: 'recorded:database:Languages > Schemas and DTDs > JSON Schema Mappings' };

// Schemas IntelliJ IDEA lists under these names. Other schemas are named by the first file they are for.
const knownNames = [
  [/^https?:\/\/json-schema\.org\/draft-07\/schema#?$/u, 'JSON Schema 7'],
  [/(?:^|\/)tsconfig(?:\.schema\.json)?$/u, 'TSConfig'],
  [/(?:^|\/)jsconfig(?:\.schema\.json)?$/u, 'JSConfig'],
  [/(?:^|\/)babelrc$/u, 'Babelrc'],
  [/(?:^|\/)typings$/u, 'Typings'],
];

// A file as the patterns see it: forward slashes and a lower-case drive letter.
const slashed = file => file.replace(/\\/gu, '/').replace(/^([A-Z]):/u, (_, drive) => `${drive.toLowerCase()}:`);

// A fileMatch pattern as Code OSS's JSON support reads it: a leading slash is dropped and the pattern may stand after any folder.
function patternExpression(pattern) {
  const text = pattern.startsWith('/') ? pattern.slice(1) : pattern;
  let source = '', group = false;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (char === '*' && text[index + 1] === '*') {
      index += 1;
      if (text[index + 1] === '/') { index += 1; source += '(?:[^/]*/)*'; } else source += '.*';
    } else if (char === '*') source += '[^/]*';
    else if (char === '?') source += '[^/]';
    else if (char === '{') { group = true; source += '(?:'; }
    else if (char === '}' && group) { group = false; source += ')'; }
    else if (char === ',' && group) source += '|';
    else source += char.replace(/[.+^$()|[\]\\]/u, '\\$&');
  }
  return new RegExp(`(?:^|/)${source}$`, 'u');
}
// A file matches when one pattern takes it in and no pattern that starts with ! leaves it out.
function matchesPatterns(patterns, file, folders = []) {
  let taken = false;
  for (const raw of patterns) {
    if (typeof raw !== 'string' || !raw) continue;
    const leaveOut = raw.startsWith('!'), body = leaveOut ? raw.slice(1) : raw;
    const candidates = body.startsWith(folderVariable) ? folders.map(folder => `${slashed(folder)}/${body.slice(folderVariable.length)}`) : [body];
    if (!candidates.some(pattern => patternExpression(pattern).test(file))) continue;
    if (leaveOut) return false;
    taken = true;
  }
  return taken;
}

const listOf = value => (Array.isArray(value) ? value : [value]).filter(item => typeof item === 'string');
// An entry that only says the file has no schema, as "Ignore JSON schema for file" leaves it.
const isIgnore = entry => !entry.url && entry.schema && typeof entry.schema === 'object' && !Array.isArray(entry.schema) && !Object.keys(entry.schema).length;

// The schemas Rocketbrain brings: what its extensions give Code OSS's JSON support. Schemas of Code OSS's own settings files stay out.
function bundledSchemas(vscode) {
  const found = [], names = new Map();
  for (const extension of vscode.extensions?.all ?? []) {
    const list = extension.packageJSON?.contributes?.jsonValidation;
    if (!Array.isArray(list)) continue;
    for (const item of list) {
      if (!item || typeof item.url !== 'string' || item.url.startsWith('vscode://')) continue;
      const fileMatch = listOf(item.fileMatch).filter(pattern => !pattern.startsWith('%') && !pattern.startsWith('vscode://'));
      if (!fileMatch.length) continue;
      const url = /^\.\.?\//u.test(item.url) && extension.extensionUri ? vscode.Uri.joinPath(extension.extensionUri, item.url).toString() : item.url;
      // A schema keeps the name it got first, also where another entry gives it to other files.
      const known = knownNames.find(([pattern]) => pattern.test(item.url) || pattern.test(url));
      const name = names.get(url) ?? (known ? known[1] : fileMatch[0].replace(/^\/|^\*\*\//gu, ''));
      names.set(url, name);
      found.push({ url, fileMatch, name });
    }
  }
  return found;
}

function registerJsonSchemaWidget(vscode, { mode = () => 'java' } = {}) {
  const item = vscode.window.createStatusBarItem(itemId, vscode.StatusBarAlignment.Right, 100.06);
  item.name = 'JSON Schema';
  item.command = commandId;
  let bundled, asked;

  const schemas = () => (bundled ??= bundledSchemas(vscode));
  // The registered schemas by name, each with the addresses it has; web addresses come first, as they do not move with the application.
  const registered = () => {
    const names = new Map();
    for (const schema of schemas()) {
      const urls = names.get(schema.name) ?? [];
      if (!urls.includes(schema.url)) urls.push(schema.url);
      names.set(schema.name, urls);
    }
    for (const urls of names.values()) urls.sort((a, b) => Number(!/^https?:/u.test(a)) - Number(!/^https?:/u.test(b)));
    return new Map([...names].sort(([a], [b]) => a.localeCompare(b, 'en', { sensitivity: 'base' })));
  };
  const nameOf = url => schemas().find(schema => schema.url === url)?.name
    ?? knownNames.find(([pattern]) => pattern.test(url))?.[1] ?? url.split(/[/\\]/u).filter(Boolean).pop() ?? url;
  const folders = () => (vscode.workspace.workspaceFolders ?? []).map(folder => folder.uri.fsPath);
  const target = () => {
    const document = vscode.window.activeTextEditor?.document;
    return document?.uri?.scheme === 'file' && languages.has(document.languageId) ? document.uri : undefined;
  };
  const projectEntries = () => {
    const value = vscode.workspace.getConfiguration('json').inspect('schemas')?.workspaceValue;
    return Array.isArray(value) ? value.filter(entry => entry && typeof entry === 'object') : [];
  };
  // Code OSS's JSON support takes the mappings of the user, the project and its folders together.
  const allEntries = () => {
    const values = vscode.workspace.getConfiguration('json').inspect('schemas') ?? {};
    return [values.workspaceFolderValue, values.workspaceValue, values.globalValue].flatMap(value => (Array.isArray(value) ? value : []))
      .filter(entry => entry && typeof entry === 'object');
  };

  // What the file is checked against: a mapping of the project or of the user first, then a schema Rocketbrain brings.
  function stateOf(uri) {
    const file = slashed(uri.fsPath), within = folders();
    const mapped = allEntries().filter(entry => matchesPatterns(listOf(entry.fileMatch), file, within));
    if (mapped.some(isIgnore)) return { kind: 'ignored' };
    const named = mapped.find(entry => typeof entry.url === 'string');
    if (named) return { kind: 'mapped', name: nameOf(named.url) };
    if (mapped.length) return { kind: 'mapped', name: 'Schema' };
    const given = schemas().find(schema => matchesPatterns(schema.fileMatch, file));
    return given ? { kind: 'bundled', name: given.name } : { kind: 'none' };
  }

  function refresh() {
    const uri = target();
    if (!uri) { item.hide(); return; }
    const state = stateOf(uri);
    item.text = state.kind === 'mapped' ? state.name : state.kind === 'bundled' ? `JSON: ${state.name}` : 'No JSON schema';
    item.tooltip = state.kind === 'mapped' ? `JSON Schema: ${state.name}` : state.kind === 'bundled' ? `JSON Schema: ${state.name}(bundled)` : 'No JSON Schema defined';
    item.show();
  }

  // The pattern a mapping keeps for the file: its place in the project folder, or the whole path outside it.
  function patternFor(uri) {
    const file = slashed(uri.fsPath);
    for (const folder of folders().map(slashed)) {
      if (file.toLowerCase().startsWith(`${folder.toLowerCase()}/`)) return folderVariable + file.slice(folder.length + 1);
    }
    return file;
  }
  // The project's mappings without the patterns that name this file alone; a mapping left without files goes. Patterns
  // with wildcards stay, as they are for other files too.
  function without(entries, uri) {
    const file = slashed(uri.fsPath), within = folders();
    return entries.flatMap(entry => {
      const fileMatch = listOf(entry.fileMatch);
      const kept = fileMatch.filter(pattern => pattern.startsWith('!') || /[*?{]/u.test(pattern.replace(folderVariable, '')) || !matchesPatterns([pattern], file, within));
      if (kept.length === fileMatch.length) return [entry];
      return kept.some(pattern => !pattern.startsWith('!')) ? [{ ...entry, fileMatch: kept }] : [];
    });
  }
  const save = entries => vscode.workspace.getConfiguration('json').update('schemas', entries.length ? entries : undefined, vscode.ConfigurationTarget.Workspace);

  async function choose(id, uri) {
    const state = stateOf(uri), pattern = patternFor(uri), entries = without(projectEntries(), uri);
    if (id === 'ignore') {
      if (state.kind === 'bundled') return false;
      await save([...entries, { fileMatch: [pattern], schema: {} }]);
    } else if (id === 'stop') await save(entries);
    else if (id === 'mappings') {
      await vscode.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: mode() === 'database' ? mappingPages.database : mappingPages.java });
      return true;
    } else if (id.startsWith('schema:')) {
      const urls = registered().get(id.slice('schema:'.length));
      if (!urls) return false;
      // One address is enough: the first of the name.
      const url = urls[0], existing = entries.find(entry => entry.url === url);
      await save(existing ? entries.map(entry => entry === existing ? { ...entry, fileMatch: [...listOf(entry.fileMatch), pattern] } : entry)
        : [...entries, { fileMatch: [pattern], url }]);
    } else return false;
    refresh();
    return true;
  }

  async function open() {
    const uri = target();
    if (!uri) return false;
    const state = stateOf(uri);
    asked = uri;
    const rows = [
      state.kind === 'ignored' ? { id: 'stop', title: 'Stop Ignoring JSON Schema for file' }
        : { id: 'ignore', title: 'Ignore JSON schema for file', ...state.kind === 'bundled' && { disabled: true } },
      { id: 'mappings', title: state.kind === 'mapped' || state.kind === 'ignored' ? 'Edit Schema Mappings…' : 'New Schema Mapping…' },
      '-', { caption: 'Registered schemas' },
      ...[...registered().keys()].map(name => ({ id: `schema:${name}`, title: name })),
    ];
    await vscode.commands.executeCommand('rocketbrain.desktop.statusWidget.menu', { entry: entryId, label: 'JSON Schema', answer: answerId, rows });
    return true;
  }

  const subscriptions = [item,
    vscode.commands.registerCommand(commandId, open),
    vscode.commands.registerCommand(answerId, id => (asked && typeof id === 'string' ? choose(id, asked) : false)),
    vscode.window.onDidChangeActiveTextEditor(refresh),
    vscode.workspace.onDidOpenTextDocument(document => { if (document === vscode.window.activeTextEditor?.document) refresh(); }),
    vscode.workspace.onDidChangeConfiguration(event => { if (event.affectsConfiguration('json.schemas')) refresh(); }),
    vscode.extensions?.onDidChange?.(() => { bundled = undefined; refresh(); }) ?? { dispose() {} }];
  refresh();
  return {
    refresh, open, choose, stateOf, registered,
    dispose() { for (const subscription of subscriptions) subscription.dispose(); },
  };
}

module.exports = { answerId, commandId, entryId, matchesPatterns, registerJsonSchemaWidget };
