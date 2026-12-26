'use strict';

// The live templates of the editor: finds those that fit at a place, fills them and keeps their values up to date while the
// variables are written (desktop/workbench/rocketbrainLiveTemplates.ts draws and edits them). Without the desktop workbench a
// template is written as a snippet.

const os = require('node:os');
const path = require('node:path');
const { EXPAND, catalogOf } = require('./catalog');
const { BUILTINS, keyOf } = require('./builtins');
const { contextTrees, familyOf, fitsPlace, placeAt } = require('./contexts');
const { Expansion, piecesOf, shortened } = require('./expansion');
const { functionLabels, missingFunctions } = require('./functions');
const { importEdits, importsOf, source } = require('../java/class-members');

const MOST = 2 * 1024 * 1024;
const LANGUAGES = ['java', 'sql', 'rocketbrain-sqlite', 'duckdb-sql', 'rocketbrain-jdbc', 'json', 'jsonc', 'markdown', 'xml', 'html', 'css', 'scss', 'less', 'properties', 'ini', 'yaml', 'dockercompose', 'shellscript', 'javascript', 'javascriptreact', 'typescript', 'typescriptreact', 'groovy', 'kotlin', 'http', 'plaintext'];
const surrounds = template => piecesOf(template.text).some(piece => piece.name === 'SELECTION');

function registerLiveTemplates(vscode, { isDesktop = false, releaseOf = () => 25, dialectOf = () => undefined, now = () => new Date() } = {}) {
  const drops = [], running = new Map(); let count = 0, known;
  const settings = section => vscode.workspace.getConfiguration(section);
  const javaSettings = () => vscode.workspace.getConfiguration('rocketbrain.java', null);
  const catalogWith = setting => catalogOf(setting, { liveTemplates: javaSettings().get('liveTemplates', []), liveTemplatesDisabled: javaSettings().get('liveTemplatesDisabled', []) });
  const catalog = () => known ??= catalogWith(settings('rocketbrain').get('liveTemplates', {}));
  const keyFor = template => template.expandWith === 'default' ? catalog().expandWith : template.expandWith;

  // ----- Which templates fit
  /** The place of an open file. start to end: what the template will replace. */
  function placeOf(document, start, end = start) {
    const text = document.getText(); if (text.length > MOST || start < 0 || end > text.length || start > end) return undefined;
    const rest = text.slice(0, start) + text.slice(end), isJava = familyOf(document.languageId) === 'java';
    return { document, start, end, text, rest, ...placeAt({ languageId: document.languageId, name: path.posix.basename(document.uri.path ?? ''), text: rest, offset: start, release: isJava ? releaseOf(document) : undefined, dialect: dialectOf(document) }) };
  }
  const fitting = place => place ? catalog().templates.filter(item => item.isOn && fitsPlace(item, place.contexts)) : [];
  /** The letters before a place that some abbreviation begins with: "else-i", else "i". */
  function typedBefore(text, offset, names) {
    const line = text.slice(text.lastIndexOf('\n', offset - 1) + 1, offset), word = /[\p{L}\p{N}_$]+$/u.exec(line)?.[0] ?? '', long = /[\p{L}\p{N}_$]+(?:-[\p{L}\p{N}_$]*)+$/u.exec(line)?.[0];
    return [long, word].find(typed => typed && names.some(name => name.toLowerCase().startsWith(typed.toLowerCase()))) ?? '';
  }
  const namesOn = () => catalog().templates.filter(item => item.isOn).map(item => item.abbreviation);
  /** The abbreviation that ends at a place, the longest one that is there. */
  function abbreviationAt(text, offset, names) {
    const line = text.slice(text.lastIndexOf('\n', offset - 1) + 1, offset);
    return names.filter(name => line.endsWith(name) && !(/^[\p{L}\p{N}_]/u.test(name) && /[\p{L}\p{N}_$]$/u.test(line.slice(0, line.length - name.length)))).sort((a, b) => b.length - a.length)[0];
  }

  // ----- Writing one
  const editorOf = document => vscode.window.activeTextEditor?.document === document ? vscode.window.activeTextEditor : vscode.window.visibleTextEditors?.find(editor => editor.document === document);
  async function made(template, place, { selection = '', isSnippet = false } = {}) {
    const { document, start, text, family, scope } = place, options = editorOf(document)?.options ?? {}, size = Number(options.indentSize) || Number(options.tabSize) || 4, line = text.lastIndexOf('\n', start - 1) + 1;
    // The editor sets the lines of a snippet in by itself.
    const layout = isSnippet ? { unit: '\t' } : { indent: /^[ \t]*/u.exec(text.slice(line, start))[0], unit: options.insertSpaces === false ? '\t' : ' '.repeat(size), eol: document.eol === 2 ? '\r\n' : '\n' };
    const uses = JSON.stringify([template.variables]), folder = vscode.workspace.getWorkspaceFolder?.(document.uri), file = document.uri.fsPath ?? document.uri.path ?? '';
    const env = { scope, language: family, selection, now: now(), line: document.positionAt(start).line + 1, user: os.userInfo().username, clipboard: uses.includes('clipboard(') ? await vscode.env?.clipboard?.readText() : undefined,
      file: { name: path.basename(file), path: file, relative: folder ? path.relative(folder.uri.fsPath, file) : path.basename(file) } };
    let short;
    if (family === 'java') { const code = source(place.rest), names = { imports: importsOf(code), types: code.parts.filter(node => node.type === 'type' && node.name).map(node => place.rest.slice(...node.name)), packageName: code.package ?? '' }; short = value => shortened(value, names, template); }
    return new Expansion(template, env, layout, short);
  }
  /** The imports an expansion needs, as changes of the file as it was. */
  const importsFor = (place, expansion) => {
    if (!expansion.imports.size) return []; const { start, end } = place;
    return importEdits(source(place.rest), [...expansion.imports.values()]).map(edit => ({ start: edit.start > start ? edit.start + end - start : edit.start, end: edit.end > start ? edit.end + end - start : edit.end, text: edit.text }));
  };
  const stateOf = expansion => ({ values: { ...expansion.values }, stops: expansion.stops, rows: Object.fromEntries(Object.entries(expansion.rows).filter(([, rows]) => rows?.length).map(([name, rows]) => [name, rows.map(({ text, detail }) => ({ text, ...detail ? { detail } : {} }))])), completes: expansion.variables.filter(item => expansion.completes[item.name]).map(item => item.name) });
  /** What the workbench needs to write a template and to follow its variables. */
  async function begun(template, place, more) {
    const expansion = await made(template, place, more), id = ++count, edits = importsFor(place, expansion);
    running.set(id, { expansion, template, document: place.document, imports: new Set(expansion.imports.keys()) }); while (running.size > 20) running.delete(running.keys().next().value);
    return { id, uri: place.document.uri.toString(), start: place.start, end: place.end, pieces: expansion.pieces, ...stateOf(expansion), edits };
  }

  /** Java code with the names of its file's imports written in full, so that the template brings the import along. */
  function withFullNames(text, from, to) {
    const code = source(text), names = new Map(importsOf(code).filter(item => item.simple !== '*').map(item => [item.simple, item.name])); let result = '', at = from;
    code.tokens.forEach((token, index) => { if (token.start < from || token.end > to || !names.has(token.value) || code.tokens[index - 1]?.value === '.') return; result += text.slice(at, token.start) + names.get(token.value); at = token.end; });
    return result + text.slice(at, to);
  }

  const documentOf = request => vscode.workspace.textDocuments.find(document => document.uri.toString() === request?.uri && !document.isClosed);
  const commands = {
    /** Fills the template of an abbreviation that ends at offset, or the one with the given key. Nothing when none fits. */
    async expand(request) {
      const document = documentOf(request), offset = request?.offset; if (!document || !Number.isSafeInteger(offset)) return undefined;
      const { templates } = catalog(), text = document.getText(), [from, to] = Array.isArray(request.selection) ? request.selection : [];
      if (request.key && from !== undefined) { const place = placeOf(document, from, to), template = templates.find(item => keyOf(item) === request.key); return template && place ? begun(template, place, { selection: text.slice(from, to) }) : undefined; }
      const names = request.key ? templates.filter(item => keyOf(item) === request.key).map(item => item.abbreviation) : templates.filter(item => item.isOn && (!request.with || keyFor(item) === request.with)).map(item => item.abbreviation);
      const name = request.key && Number.isSafeInteger(request.typed) ? text.slice(offset - request.typed, offset) : abbreviationAt(text, offset, names); if (name === undefined) return undefined;
      const place = placeOf(document, offset - name.length, offset), fits = fitting(place).filter(item => request.key ? keyOf(item) === request.key : item.abbreviation === name && (!request.with || keyFor(item) === request.with));
      if (!fits.length) return undefined;
      if (fits.length > 1) return { choices: fits.map(item => ({ key: keyOf(item), abbreviation: item.abbreviation, description: item.description, group: item.group })) };
      return begun(fits[0], place);
    },
    /** The values of a running template after one was written. */
    change(request) {
      const run = running.get(request?.id); if (!run || !request.values || typeof request.values !== 'object') return undefined;
      const { expansion, document } = run, values = Object.fromEntries(Object.entries(request.values).filter(([name, value]) => expansion.variables.some(item => item.name === name) && typeof value === 'string')), before = new Set(expansion.imports.keys());
      expansion.write(values, (request.edited ?? Object.keys(values)).filter(name => name in values));
      const fresh = [...expansion.imports].filter(([key]) => !before.has(key) && !run.imports.has(key)); for (const [key] of fresh) run.imports.add(key);
      return { id: request.id, ...stateOf(expansion), edits: fresh.length && !document.isClosed ? importEdits(source(document.getText()), fresh.map(([, item]) => item)).map(({ start, end, text }) => ({ start, end, text })) : [] };
    },
    /** A template has ended. Answers how its code is laid out in the style of the file. The line of the caret keeps its blanks. */
    async finish(request) {
      const run = running.get(request?.id); if (!run) return []; running.delete(request.id); const { template, document } = run, family = familyOf(document.languageId);
      if (!request.format || !template.reformat || document.isClosed || !['java', 'sql'].includes(family) || !Number.isSafeInteger(request.start) || !Number.isSafeInteger(request.end)) return [];
      // The engine of Java takes its time, which one line is not worth.
      if (family === 'java' && !document.getText().slice(request.start, request.end).includes('\n')) return [];
      const range = new vscode.Range(document.positionAt(request.start), document.positionAt(request.end)), caret = document.positionAt(request.caret ?? request.end).line, options = editorOf(document)?.options ?? {}, version = document.version;
      const edits = await vscode.commands.executeCommand('vscode.executeFormatRangeProvider', document.uri, range, { tabSize: Number(family === 'sql' && options.indentSize || options.tabSize) || 4, insertSpaces: options.insertSpaces !== false });
      if (!Array.isArray(edits) || document.version !== version) return [];
      return edits.filter(edit => edit.range.start.isAfterOrEqual(range.start) && edit.range.end.isBeforeOrEqual(range.end) && !(document.lineAt(caret).isEmptyOrWhitespace && edit.range.start.line <= caret && edit.range.end.line >= caret))
        .map(edit => ({ start: document.offsetAt(edit.range.start), end: document.offsetAt(edit.range.end), text: edit.newText }))
        // The blank before the caret waits for what is typed there: where |;
        .filter(({ start, end, text }) => text || !(start < request.caret && end >= request.caret));
    },
    /** The templates that fit at a place: for the list of Insert Live Template, or those that go around code. */
    list(request) {
      const document = documentOf(request), offset = request?.offset; if (!document || !Number.isSafeInteger(offset)) return undefined;
      const text = document.getText(), [from, to] = Array.isArray(request.selection) ? request.selection : [offset, offset], row = item => ({ key: keyOf(item), abbreviation: item.abbreviation, description: item.description });
      if (request.surround) return { rows: fitting(placeOf(document, from, to)).filter(surrounds).map(row) };
      const typed = from === to ? typedBefore(text, offset, namesOn()) : '', place = placeOf(document, from - typed.length, to);
      return { typed: typed.length, rows: fitting(place).map(row).sort((a, b) => a.abbreviation.toLowerCase() < b.abbreviation.toLowerCase() ? -1 : 1) };
    },
    /** Everything the settings show: the templates with the changes of a setting that isn't written yet, and what can be chosen. */
    describe(request) {
      const { templates, groups, expandWith, hasOlder } = request?.setting === undefined ? catalog() : catalogWith(request.setting);
      return { templates, groups, expandWith, hasOlder, builtins: BUILTINS.map(item => ({ ...item, of: keyOf(item) })), contexts: contextTrees, functions: functionLabels.map(label => ({ label, off: missingFunctions.has(label) })), expand: EXPAND };
    },
    /** What a new template made of the selection begins with. */
    seed(request) {
      const document = documentOf(request); if (!document) return undefined;
      const text = document.getText(), [from, to] = Array.isArray(request.selection) ? request.selection : [request.offset, request.offset], place = placeOf(document, from, to), chosen = (place?.family === 'java' ? withFullNames(text, from, to) : text.slice(from, to)).replace(/\r\n?/gu, '\n'), lines = chosen.split('\n');
      const rest = lines.slice(1).filter(line => line.trim()), deep = rest.reduce((least, line) => Math.min(least, /^[ \t]*/u.exec(line)[0].length), Infinity);
      const contexts = [...place?.contexts ?? []].filter(id => !['java', 'sql', 'java.other', 'java.io'].includes(id) && !id.includes(':')), isSql = place?.contexts.has('sql'), ofEngine = isSql ? [...place.contexts].filter(id => id.includes(':')) : [];
      // A console of a known engine gives a template of that engine, as in the original.
      return { text: lines.map((line, index) => index && Number.isFinite(deep) ? line.slice(deep) : index ? line : line.trimStart()).join('\n').replaceAll('$', '$$$$'), contexts: ofEngine.length ? ofEngine : isSql ? ['sql', ...contexts] : contexts.length ? contexts : [...place?.contexts ?? []].filter(id => id !== 'java') };
    },
  };
  const register = (id, run) => drops.push(vscode.commands.registerCommand(id, run));
  for (const [name, run] of Object.entries(commands)) register(`rocketbrain.liveTemplates.${name}`, run);

  // ----- Offered while one types
  function provide(document, position) {
    const offset = document.offsetAt(position), text = document.getText(), typed = text.length > MOST || /[\p{L}\p{N}_$]/u.test(text[offset] ?? '') ? '' : typedBefore(text, offset, namesOn()); if (!typed) return undefined;
    // The first letter is written as in the name: "i" does not offer the template I, which would stand before the keyword if.
    const names = catalog().templates.filter(item => item.isOn && item.abbreviation.toLowerCase().startsWith(typed.toLowerCase()) && (!isDesktop || item.abbreviation[0] === typed[0]));
    const place = placeOf(document, offset - typed.length, offset); if (!place) return undefined;
    return names.filter(item => fitsPlace(item, place.contexts)).map(template => ({ template, place, start: offset - typed.length, end: offset }));
  }
  async function items(document, position) {
    const found = provide(document, position); if (!found?.length) return undefined;
    return Promise.all(found.map(async ({ template, place, start, end }) => {
      const item = new vscode.CompletionItem(template.abbreviation, vscode.CompletionItemKind.Snippet);
      item.detail = template.description; item.range = new vscode.Range(document.positionAt(start), document.positionAt(end));
      if (isDesktop) { item.insertText = template.abbreviation; item.command = { command: 'rocketbrain.desktop.liveTemplates.expand', title: 'Live template', arguments: [{ key: keyOf(template), typed: template.abbreviation.length }] }; }
      else { const expansion = await made(template, place, { isSnippet: true }); item.insertText = new vscode.SnippetString(expansion.snippet()); item.additionalTextEdits = importsFor(place, expansion).map(edit => vscode.TextEdit.replace(new vscode.Range(document.positionAt(edit.start), document.positionAt(edit.end)), edit.text)); }
      return item;
    }));
  }
  const provider = { provideCompletionItems: async (document, position) => { try { return await items(document, position); } catch { return undefined; } } };
  for (const language of LANGUAGES) drops.push(vscode.languages.registerCompletionItemProvider({ language }, provider));

  // ----- Keys of the desktop: which abbreviations there are
  const announce = () => {
    if (!isDesktop) return; const names = { tab: [], space: [], enter: [] };
    for (const item of catalog().templates) if (item.isOn && names[keyFor(item)] && !names[keyFor(item)].includes(item.abbreviation)) names[keyFor(item)].push(item.abbreviation);
    Promise.resolve(vscode.commands.executeCommand('rocketbrain.desktop.liveTemplates.names', names)).catch(() => undefined);
  };
  drops.push(vscode.workspace.onDidChangeConfiguration(event => { if (['rocketbrain.liveTemplates', 'rocketbrain.java.liveTemplates', 'rocketbrain.java.liveTemplatesDisabled'].some(key => event.affectsConfiguration(key))) { known = undefined; announce(); } }));
  announce();

  /** Without the desktop workbench: a list to choose from, written as a snippet. */
  async function insertTemplate({ prefix } = {}) {
    const editor = vscode.window.activeTextEditor; if (!editor) throw Error('Open a file before inserting a live template.');
    const { document, selection } = editor, start = document.offsetAt(selection.start), end = document.offsetAt(selection.end), place = placeOf(document, start, end), list = fitting(place), { version } = document;
    const template = prefix ? list.find(item => item.abbreviation === prefix) : (await vscode.window.showQuickPick(list.map(item => ({ label: item.abbreviation, description: item.description, item })), { title: 'Live Templates' }))?.item;
    if (!template) return false;
    if (editor !== vscode.window.activeTextEditor || document.version !== version) throw Error('The editor changed while the template was chosen.');
    const expansion = await made(template, place, { selection: document.getText().slice(start, end), isSnippet: true });
    return editor.insertSnippet(new vscode.SnippetString(expansion.snippet()), selection, { undoStopBefore: true, undoStopAfter: true });
  }
  const told = async run => { try { return await run(); } catch (error) { await vscode.window.showErrorMessage(error.message); return false; } }, desktop = name => vscode.commands.executeCommand(`rocketbrain.desktop.liveTemplates.${name}`);
  register('rocketbrain.liveTemplates.insert', options => told(() => isDesktop && !options?.prefix ? desktop('insert') : insertTemplate(options)));
  if (isDesktop) for (const [id, name] of [['surround', 'surround'], ['save', 'save'], ['next', 'next'], ['previous', 'previous']]) register(`rocketbrain.liveTemplates.${id}`, () => told(() => desktop(name)));
  return { provide, items, insertTemplate, commands, catalog, dispose() { for (const drop of drops.splice(0)) drop.dispose(); running.clear(); } };
}

module.exports = { registerLiveTemplates };
