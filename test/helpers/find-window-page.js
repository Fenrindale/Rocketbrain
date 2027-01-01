'use strict';

// Find in Files and the Find tool window (desktop/workbench/rocketbrainFind*.ts) on a page of their own. Small stand-ins for the
// search, the models and the editors of Code OSS work on files the test gives; `calls` keeps what leaves the windows.

const fs = require('node:fs');
const path = require('node:path');
const esbuild = require('esbuild');

const workbench = path.join(__dirname, '..', '..', 'desktop', 'workbench');
const names = ['IBulkEditService', 'ICodeEditorService', 'IModelService', 'ITextModelService', 'IConfigurationService', 'IFileDialogService', 'IFileService', 'IInstantiationService', 'IWorkspaceContextService', 'IEditorService', 'ISearchService'];
const contents = `${names.map(name => `export const ${name} = '${name}';`).join('\n')}
export const SIDE_GROUP = -2;
export const CommandsRegistry = { registerCommand(id, run) { (globalThis.rbCommands ??= {})[id] = run; return { dispose() { delete globalThis.rbCommands[id]; } }; } };
export class CancellationTokenSource { token = { isCancellationRequested: false }; cancel() { this.token.isCancellationRequested = true; } dispose() {} }
export class URI {
  constructor(path) { this.scheme = 'file'; this.path = path; }
  get fsPath() { return /^\\/[a-z]:/i.test(this.path) ? this.path.slice(1).replaceAll('/', '\\\\') : this.path; }
  // Like Code OSS, the text of a URI has the drive letter in lower case and its path keeps the letter it was made with.
  toString() { return 'file://' + encodeURI(this.path.replace(/^\\/[A-Z]:/, drive => drive.toLowerCase())); }
  static file(value) { const path = value.replaceAll('\\\\', '/'); return new URI(path.startsWith('/') ? path : '/' + path); }
  static parse(value) { const other = /^(?!file:)([a-z-]+):([^?]*)(\\?.*)?$/.exec(value); if (!other) return new URI(decodeURI(value.slice(7))); const made = new URI(decodeURI(other[2])); made.scheme = other[1]; made.toString = () => value; return made; }
  static joinPath(base, ...parts) { const out = base.path.split('/'); for (const part of parts.join('/').split('/')) if (part === '..') out.pop(); else if (part && part !== '.') out.push(part); return new URI(out.join('/') || '/'); }
}
export const VSBuffer = { fromString: text => ({ toString: () => text }) };
export class ResourceTextEdit { constructor(resource, edit, version) { Object.assign(this, { resource, textEdit: edit, version }); } }
export class ReplacePattern {
  constructor(replace, info) { this.replace = replace; this.regex = globalThis.rbRegex(info, ''); this.regular = info.isRegExp; }
  getReplaceString(text) { const found = this.regex.exec(text); return !found || found[0].length !== text.length ? null : this.regular ? text.replace(this.regex, this.replace) : this.replace; }
}
export class CodeEditorWidget {}
export const IEditorProgressService = 'IEditorProgressService', emptyProgressRunner = { total() {}, worked() {}, done() {} };
export class ServiceCollection { constructor(...entries) { this.own = new Map(entries); } }`;
const services = { name: 'code-oss', setup(build) {
  build.onResolve({ filter: /^\.\.\/(?:\.\.|contrib|services)\// }, () => ({ path: 'all', namespace: 'code-oss' }));
  build.onLoad({ filter: /.*/, namespace: 'code-oss' }, () => ({ contents, loader: 'js' }));
} };
const entry = "export * from './rocketbrainFindConnect'; export * from './rocketbrainFindWindow'; export * from './rocketbrainUsagesPopup'; export * from './rocketbrainDependencyWindow'; export * from './rocketbrainDependencyConnect'; export * from './rocketbrainInspectionRuns'; export * from './rocketbrainInspectionResults'; export * from './rocketbrainInspectionConnect'; export * from './rocketbrainCodeTools'; export * from './rocketbrainProjectWizard'; export * from './rocketbrainFullTextSearch'; export { updateProblemsHeader } from './rocketbrainFilesHeader'; export { showRecordedMenu } from './rocketbrainToolWindowLayouts'; export { URI } from '../../base/common/uri.js';";
let bundle;
async function findBundle(options = {}) {
  const made = async more => (await esbuild.build({ stdin: { contents: entry, resolveDir: workbench, loader: 'ts' }, plugins: [services], bundle: true, write: false, logLevel: 'silent', ...more })).outputFiles[0].text;
  if (options.format) return made(options);
  return bundle ??= await made({ format: 'iife', globalName: 'finding', platform: 'browser' });
}

const colors = { foreground: '#dfe1e5', 'menu-background': '#2b2d30', 'panel-border': '#313438', 'list-activeSelectionBackground': '#2e436e', 'list-activeSelectionForeground': '#dfe1e5', 'list-inactiveSelectionBackground': '#393b40', 'list-hoverBackground': '#26282b',
  descriptionForeground: '#868a91', disabledForeground: '#5a5d63', 'editor-background': '#191a1c', 'sideBar-background': '#26282b', 'button-background': '#3574f0', 'button-foreground': '#fff', 'button-secondaryBackground': '#26282b', 'button-secondaryForeground': '#dfe1e5',
  'input-background': '#26282b', 'input-foreground': '#dfe1e5', 'input-border': '#43454a', focusBorder: '#3574f0', 'toolbar-hoverBackground': '#393b40', 'toolbar-activeBackground': '#43454a', 'textLink-foreground': '#6c95eb', 'editor-findMatchHighlightBackground': '#ba9752', 'editor-findMatchBackground': '#2d543f' };

// What runs on the page.
function setUp({ files, told, mode, state, answers, project, folder }) {
  const { URI } = finding, root = document.querySelector('.monaco-workbench'), texts = new Map(Object.entries(files).map(([name, text]) => [`${project}/${name}`, { text, version: 1 }]));
  Object.assign(window, { texts, held: [], mode, stored: state, searches: [], settings: { 'rocketbrain.workbench.findPreviewMaxResults': 100 }, selection: undefined });
  window.rbRegex = (info, flags = 'g') => new RegExp((text => info.isWordMatch ? `\\b(?:${text})\\b` : text)(info.isRegExp ? info.pattern : info.pattern.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&')), `${flags}m${info.isCaseSensitive ? '' : 'i'}`);
  const regular = pattern => pattern.split(/(\*\*\/|\*\*|\*|\[.\])/).map(part => part === '**/' ? '(?:.*/)?' : part === '**' ? '.*' : part === '*' ? '[^/]*' : /^\[.\]$/.test(part) ? `\\${part[1]}` : part.replace(/[\\^$.+?()[\]{}|]/g, '\\$&')).join('');
  const glob = (patterns, name) => Object.keys(patterns).some(pattern => new RegExp(`^${regular(pattern)}$`, 'i').test(name));
  // A pattern that leaves out a folder leaves out what is in it.
  const left = (patterns, name) => name.split('/').some((_, at, parts) => glob(patterns, parts.slice(0, at + 1).join('/')));
  const position = (text, at) => { const before = text.slice(0, at).split('\n'); return [before.length - 1, before.at(-1).length]; };
  const model = uri => {
    const own = texts.get(uri.path); if (!own) return null;
    return { uri, getValue: () => own.text, getVersionId: () => own.version, getValueInRange({ startLineNumber, startColumn, endLineNumber, endColumn }) {
      const lines = own.text.split('\n').slice(startLineNumber - 1, endLineNumber); lines[lines.length - 1] = lines.at(-1).slice(0, endColumn - 1); lines[0] = lines[0].slice(startColumn - 1); return lines.join('\n');
    } };
  };
  const search = async (query, _token, progress) => {
    searches.push(JSON.parse(JSON.stringify(query))); const results = []; let count = 0;
    for (const [path, { text }] of texts) {
      const folder = query.folderQueries.find(item => path.startsWith(URI.parse(item.folder.toString()).path.replace(/\/$/, '') + '/')); if (!folder) continue;
      const name = path.slice(folder.folder.path.length + 1);
      // As in Code OSS the pattern of a folder is not looked at for a file that is open in an editor.
      if (folder.includePattern && !window.opened?.includes(path) && !glob(folder.includePattern, name) || query.includePattern && !glob(query.includePattern, name) || query.excludePattern && left(query.excludePattern, name)) continue;
      const matches = [], lines = text.split('\n');
      for (const found of text.matchAll(rbRegex(query.contentPattern))) {
        if (!found[0] || count++ >= query.maxResults) continue;
        const [line, column] = position(text, found.index), [endLine, endColumn] = position(text, found.index + found[0].length);
        matches.push({ previewText: lines.slice(line, endLine + 1).join('\n') + '\n', rangeLocations: [{ source: { startLineNumber: line, startColumn: column, endLineNumber: endLine, endColumn }, preview: { startLineNumber: 0, startColumn: column, endLineNumber: endLine - line, endColumn } }] });
      }
      if (matches.length) { const item = { resource: new URI(path), results: matches }; results.push(item); progress?.(item); }
    }
    return { results, limitHit: count > query.maxResults };
  };
  const apply = async (edits, options) => {
    window.outside('bulk', edits.length, options.label);
    for (const { resource, textEdit: { range, text } } of [...edits].sort((a, b) => b.textEdit.range.startLineNumber - a.textEdit.range.startLineNumber || b.textEdit.range.startColumn - a.textEdit.range.startColumn)) {
      const own = texts.get(resource.path), lines = own.text.split('\n'), middle = lines[range.startLineNumber - 1].slice(0, range.startColumn - 1) + text + lines[range.endLineNumber - 1].slice(range.endColumn - 1);
      own.text = [...lines.slice(0, range.startLineNumber - 1), middle, ...lines.slice(range.endLineNumber)].join('\n'); own.version++;
    }
    return { isApplied: true };
  };
  // The editor of the preview: the lines of the file with their marks.
  const createInstance = (_, box) => {
    const node = document.createElement('div'); node.style.cssText = 'position:absolute;inset:0;overflow:auto;white-space:pre;font:13px/22px Consolas,monospace'; box.append(node); let shown;
    const draw = marks => node.replaceChildren(...(shown ? shown.getValue().split('\n') : []).map((text, at) => {
      const line = document.createElement('div'); let from = 0; line.append(`${String(at + 1).padStart(4)}   `);
      for (const { range, options } of marks.filter(item => item.range.startLineNumber === at + 1).sort((a, b) => a.range.startColumn - b.range.startColumn)) {
        const mark = document.createElement('span'); mark.className = options.className; mark.textContent = text.slice(range.startColumn - 1, range.endColumn - 1); line.append(text.slice(from, range.startColumn - 1), mark); from = range.endColumn - 1;
      }
      line.append(text.slice(from)); return line;
    }));
    // What is hidden between the places of an inspection, and what stands there instead.
    const zones = new Map(), areas = { getModel: () => shown && { getLineCount: () => shown.getValue().split('\n').length }, setHiddenAreas(list) { [...node.children].forEach((line, at) => { line.hidden = list.some(area => area.startLineNumber <= at + 1 && at + 1 <= area.endLineNumber); }); },
      changeViewZones(run) { run({ addZone(zone) { const id = String(zones.size); zones.set(id, zone); zone.domNode.style.height = `${zone.heightInPx}px`; node.children[zone.afterLineNumber - 1].append(zone.domNode); return id; }, removeZone(id) { zones.get(id)?.domNode.remove(); } }); } };
    return { ...areas, setModel(next) { shown = next; draw([]); }, createDecorationsCollection(list) { draw(list); return { clear() { draw([]); } }; }, setPosition() {}, revealRangeInCenter() {}, addContentWidget(widget) { const { position } = widget.getPosition(), line = node.children[position.lineNumber - 1], at = line.getBoundingClientRect(), box_ = node.getBoundingClientRect(), one = widget.getDomNode(); Object.assign(one.style, { position: 'absolute', top: `${at.bottom - box_.top + node.scrollTop}px`, left: `${50 + 7 * position.column}px` }); node.append(one); }, removeContentWidget(widget) { widget.getDomNode().remove(); }, dispose() { node.remove(); } };
  };
  // As in Code OSS, the services of the window lack one that an editor needs for its intentions; `editors` counts the previews and what is left of them.
  window.editors = { made: 0, held: 0 }; const makes = { createInstance() { throw Error('[createInstance] CodeActionController depends on UNKNOWN service editorProgressService.'); },
    createChild: ({ own }) => { window.editors.held++; return { createInstance: (...args) => { if (typeof own.get('IEditorProgressService')?.showWhile !== 'function') makes.createInstance(); window.editors.made++; return createInstance(...args); }, dispose() { window.editors.held--; } }; } };
  const missing = () => { throw Error('No such file'); };
  const services = {
    ISearchService: { textSearch: search }, IBulkEditService: { apply }, IInstantiationService: makes, IModelService: { getModel: model },
    IConfigurationService: { getValue: key => typeof key === 'string' ? settings[key] : { files: { exclude: { '**/.git': true } }, search: { exclude: {}, useIgnoreFiles: true } } },
    IWorkspaceContextService: { getWorkspace: () => ({ folders: project ? [{ uri: new URI(folder ?? project), name: project.split('/').at(-1) }] : [] }) },
    // `told`: what an extension gives for addresses that are no files. Such a text is there while a reference holds it.
    ITextModelService: { createModelReference: async uri => { const text = told[uri.path]; if (uri.scheme !== 'file' && text !== undefined) { held.push(uri.path); return { object: { textEditorModel: { uri, getValue: () => text, getVersionId: () => 1 } }, dispose() { held.splice(held.indexOf(uri.path), 1); } }; } return { object: { textEditorModel: model(uri) ?? missing() }, dispose() {} }; } },
    IFileService: { hasProvider: uri => uri.scheme === 'file', stat: async uri => [...texts.keys()].some(path => path.startsWith(uri.path.replace(/\/$/, '') + '/')) ? { isDirectory: true } : missing(), readFile: async uri => ({ value: (texts.get(uri.path) ?? missing()).text }), writeFile: async (uri, value) => window.outside('write', uri.path, value.toString()) },
    IEditorService: { openEditor: (input, group) => window.outside('open', input.resource.path, input.options.selection.startLineNumber, input.options.selection.startColumn, input.options.preserveFocus, group ?? null) },
    ICodeEditorService: { getFocusedCodeEditor: () => null, getActiveCodeEditor: () => window.selection ? { getSelection: () => ({ isEmpty: () => false }), getModel: () => ({ getValueInRange: () => window.selection }) } : null },
    IFileDialogService: { showOpenDialog: async () => answers.folder ? [URI.file(answers.folder)] : undefined, showSaveDialog: async options => options.defaultUri, defaultFilePath: async () => new URI('/home') },
  };
  const accessor = { get: id => services[id] }, dialogs = { closeDialog: undefined }, button = document.querySelector('.rb-tool-header-options');
  window.run = async (command, ...args) => {
    if (window.rbCommands[command]) return window.rbCommands[command](accessor, ...args);
    await window.outside('run', command, ...args); const answer = answers[command]; if (answer?.wait) { await new Promise(resolve => setTimeout(resolve, answer.wait)); return answer.value; }
    return answer?.byId ? answer.byId[args[0].files ? `${args[0].id}?` : args[0].id] : answer;
  };
  window.find = finding.connectFind({ root, dialogs, run: window.run, mode: () => window.mode, button: () => document.querySelector('.test-find-button') ?? undefined, pane: () => document.querySelector('.pane'), changed: () => window.find?.update(button, true), hide: () => window.outside('hide'), read: () => window.stored, write: (_, value) => { window.stored = value; },
    menu(point, label, entries) { window.closeMenu?.(); window.closeMenu = finding.showRecordedMenu(root, point, label, entries); }, prompt: (severity, message) => window.outside('prompt', severity, message) });
  window.dialogs = dialogs; window.find.update(button, true); document.querySelector('.monaco-list').focus();
}

// files: path in the project and its text. told: path and text of what is no file. answers: what the commands of the extension give.
async function openFind(page, { files, told = {}, mode = 'java', state = null, answers = {}, project = '/work/ps-tests', folder, width = 1303, height = 900 }) {
  const calls = []; await page.exposeFunction('outside', (...args) => { calls.push(args); }); await page.setViewportSize({ width, height });
  const css = ['webview-palette.css', '../../desktop/workbench/rocketbrainWorkbench.css'].map(name => fs.readFileSync(path.join(__dirname, name), 'utf8')).join('\n');
  await page.setContent(`<!doctype html><style>${css}:root{--monaco-monospace-font:Consolas,monospace;${Object.entries(colors).map(([name, value]) => `--vscode-${name}:${value}`).join(';')}}body{margin:0}.codicon{display:inline-block;width:16px;height:16px}.codicon[class*='codicon-']{font:normal normal normal 16px/1 codicon}
.monaco-workbench{position:relative;width:100vw;height:100vh;background:#191a1c;color:#dfe1e5;font:13px "Segoe UI",sans-serif}.part{position:absolute;inset:auto 0 0;height:319px;display:flex;flex-direction:column}.part>.composite.title{display:flex;align-items:center;height:40px}.title-label{padding:0 12px;font-weight:600}.pane{flex:1;min-height:0;display:flex}.pane-body{flex:1;position:relative}.monaco-list{height:400px}</style>
<div class="monaco-workbench rb-workbench vs-dark"><div class="monaco-list" tabindex="0"></div><div class="part"><div class="composite title"><div class="title-label">Find</div><button class="rb-tool-header-options">⋮</button></div><div class="pane"><div class="pane-body"></div></div></div></div>`);
  await page.addScriptTag({ content: await findBundle() });
  await page.evaluate(setUp, { files, told, mode, state, answers, project, folder });
  return { calls, run: (command, ...args) => page.evaluate(([name, words]) => window.run(`rocketbrain.desktop.${name}`, ...words), [command, args]) };
}

module.exports = { findBundle, openFind };
