'use strict';

// A page with real editors of the pinned Code OSS, patched as the build patches them, and the parts of rocketbrainEditorSettings.ts and
// rocketbrainCaretStops.ts in them. The keys lead to the commands that Code OSS gives them on Windows.

const fs = require('node:fs');
const path = require('node:path');
const { files } = require('../../desktop/editor-settings.cjs');
const { files: contextKeyFiles } = require('../../desktop/editor-context-keys.cjs');
const { patchSource } = require('../../desktop/detected-indent.cjs');
const { editorScript, editorStyles } = require('./code-oss-editor');

const checkout = process.env.ROCKETBRAIN_CODEOSS_SOURCE;
const workbench = path.join(__dirname, '..', '..', 'desktop', 'workbench');
/** The modules of ours stand in src/vs/workbench/browser of the build. */
const ownModules = { name: 'rocketbrain', setup(build) {
  build.onResolve({ filter: /(?:^|\/)rocketbrain\w+\.js$/ }, args => ({ path: path.join(workbench, path.basename(args.path).replace(/\.js$/u, '.ts')), namespace: 'rocketbrain' }));
  build.onLoad({ filter: /.*/, namespace: 'rocketbrain' }, args => ({ contents: fs.readFileSync(args.path, 'utf8'), loader: 'ts', resolveDir: path.join(path.resolve(checkout), 'src', 'vs', 'workbench', 'browser') }));
} };
const MORE = `
import './editor/browser/coreCommands.js';
import './editor/contrib/wordOperations/browser/wordOperations.js';
import './editor/contrib/smartSelect/browser/smartSelect.js';
import './platform/configuration/common/configurationRegistry.js';
import { registerEditorContribution, EditorExtensionsRegistry } from './editor/browser/editorExtensions.js';
import { DiffEditorWidget } from './editor/browser/widget/diffEditor/diffEditorWidget.js';
import { IDiffProviderFactoryService } from './editor/browser/widget/diffEditor/diffProviderFactoryService.js';
import { EditorZoom } from './editor/common/config/editorZoom.js';
import { EncodedTokenizationResult } from './editor/common/languages.js';
import { IClipboardService } from './platform/clipboard/common/clipboardService.js';
import { IContextMenuService } from './platform/contextview/browser/contextView.js';
import { IHoverService } from './platform/hover/browser/hover.js';
import { IAccessibilitySignalService } from './platform/accessibilitySignal/browser/accessibilitySignalService.js';
import { Extensions } from './platform/configuration/common/configurationRegistry.js';
import { IEditorProgressService } from './platform/progress/common/progress.js';
import { Registry } from './platform/registry/common/platform.js';
import { ITelemetryService } from './platform/telemetry/common/telemetry.js';
import './workbench/contrib/codeEditor/browser/toggleWordWrap.js';
import { EditorSettingsPart } from './workbench/browser/rocketbrainEditorSettings.js';
import { connectSmartKeys } from './workbench/browser/rocketbrainSmartKeys.js';
import { IEditorGroupsService } from './workbench/services/editor/common/editorGroupsService.js';
import { IEditorService } from './workbench/services/editor/common/editorService.js';
export { EditorZoom };
/** The smart keys in the editors that are open, and what they ask the extension. answer: what it says. */
export const smartKeys = (asked, answer, commands = {}) => connectSmartKeys({ editors: { listCodeEditors: () => editorsHere, onCodeEditorAdd: () => ({ dispose() {} }) }, active: () => editorsHere.find(item => item.hasWidgetFocus()), setting: valueOf, context: () => 'sqlite', run: async (...args) => { asked.push(args); return answer?.(...args); }, on: (id, _, run) => { commands[id] = run; }, keep() {} });
const known = Registry.as(Extensions.Configuration).getConfigurationProperties(), listeners = { configuration: [], close: [], command: [] }, hear = name => listener => { listeners[name].push(listener); return { dispose() {} }; };
const usual = { 'editor.fontSize': 13, 'editor.wordWrap': 'off' }, set = {}, byLanguage = { markdown: { 'editor.wordWrap': 'on' } };
const valueOf = (key, at) => set[key] ?? byLanguage[at?.overrideIdentifier]?.[key] ?? usual[key] ?? known[key]?.default;
Object.assign(configuration, { getValue: valueOf, inspect: key => ({ userValue: set[key] }), onDidChangeConfiguration: hear('configuration') });
/** Another value of a setting, while the editors are open. Without a value it is the default again. */
export const change = (key, value) => { if (value === undefined) delete set[key]; else set[key] = value; for (const listener of listeners.configuration) listener({ affectsConfiguration: other => other === key }); };
export const defaults = () => Object.fromEntries(Object.entries(known).filter(([key]) => key.startsWith('rocketbrain.')).map(([key, node]) => [key, node.default]));
const editorsHere = [], transient = new Map(), hearing = [];
services.set(ICodeEditorService, loose({ listCodeEditors: () => editorsHere, listDiffEditors: () => diffs, getFocusedCodeEditor: () => editorsHere.find(item => item.hasWidgetFocus()) ?? null,
  setTransientModelProperty: (model, key, value) => { transient.set(model.uri + key, value); for (const listener of hearing) listener(model); }, getTransientModelProperty: (model, key) => transient.get(model.uri + key), onDidChangeTransientModelProperty: listener => { hearing.push(listener); return { dispose() {} }; } }));
services.set(ITelemetryService, loose());
let hearCommand = () => undefined;
services.set(ICommandService, loose({ onDidExecuteCommand: hear('command'), executeCommand: async (...asked) => hearCommand(asked) }));
/** Tells of each command an editor runs in the window. */
export const commands = listener => { hearCommand = listener; };
services.set(IEditorService, loose({ onDidCloseEditor: hear('close') }));
services.set(IEditorGroupsService, loose({ getGroup: id => ({ element: document.getElementById(id) }) }));
const diffs = [];
/** The tab of a file is closed in a group. */
export const closeTab = (groupId, model) => { for (const listener of listeners.close) listener({ groupId, editor: { resource: model.uri } }); };
export const command = commandId => { for (const listener of listeners.command) listener({ commandId }); };
const contributions = () => EditorExtensionsRegistry.getEditorContributions().filter(item => [EditorSettingsPart.ID, 'editor.contrib.toggleWordWrapController', 'editor.contrib.smartSelectController'].includes(item.id));
export const openEditor = (id, model, options = {}, isSimpleWidget = false) => {
  const node = document.getElementById(id), editor = instantiation.createInstance(CodeEditorWidget, node, { automaticLayout: false, minimap: { enabled: false }, scrollBeyondLastLine: false, smoothScrolling: false, fontFamily: 'monospace', fontSize: 13, lineHeight: 20,
    glyphMargin: false, folding: false, editContext: false, cursorSurroundingLines: 1, stickyScroll: { enabled: false }, bracketPairColorization: { enabled: true }, ...options }, { contributions: contributions(), isSimpleWidget });
  editorsHere.push(editor); editor.layout({ width: node.clientWidth, height: node.clientHeight }); editor.setModel(model); return editor;
};
for (const id of [IClipboardService, IContextMenuService, IHoverService, IAccessibilitySignalService]) services.set(id, loose()); services.set(IEditorProgressService, loose({ show: () => ({ total() {}, worked() {}, done() {} }) }));
services.set(IDiffProviderFactoryService, loose({ createDiffProvider: () => ({ onDidChange: () => ({ dispose() {} }), computeDiff: async () => ({ identical: false, quitEarly: false, changes: [], moves: [] }) }) }));
/** Two texts beside each other, as in a comparison: its two editors. */
export const openDiff = (id, original, modified, options = {}) => {
  const node = document.getElementById(id), own = { contributions: contributions() }, diff = instantiation.createInstance(DiffEditorWidget, node, { automaticLayout: false, renderOverviewRuler: false, minimap: { enabled: false }, scrollBeyondLastLine: false, fontFamily: 'monospace', fontSize: 13, lineHeight: 20, folding: false, editContext: false, stickyScroll: { enabled: false }, hideUnchangedRegions: { enabled: false }, renderGutterMenu: false, ...options }, { originalEditor: own, modifiedEditor: own });
  diffs.push(diff); diff.layout({ width: node.clientWidth, height: node.clientHeight }); diff.setModel({ original, modified }); editorsHere.push(diff.getOriginalEditor(), diff.getModifiedEditor()); return [diff.getOriginalEditor(), diff.getModifiedEditor()];
};
/** Comments and strings as the grammars of the languages tell them. */
const pieces = { java: /(\\/\\/.*|\\/\\*.*?\\*\\/)|("(?:\\\\.|[^"\\\\])*"|'(?:\\\\.|[^'\\\\])*')/gu, sql: /(--.*)|('(?:''|[^'])*')/gu, json: /(\\/\\/.*)|("(?:\\\\.|[^"\\\\])*")/gu, xml: /(<!--.*?-->)|("[^"]*")/gu };
export const prepare = () => { for (const [id, rule] of Object.entries(pieces)) {
  languages.registerLanguage({ id }); const number = languages.languageIdCodec.encodeLanguageId(id), state = { clone: () => state, equals: other => other === state };
  services.get(ILanguageConfigurationService).register(id, { brackets: [['{', '}'], ['[', ']'], ['(', ')']] });
  TokenizationRegistry.register(id, { getInitialState: () => state, tokenizeEncoded: line => { const tokens = []; let at = 0; const add = (from, type) => tokens.push(from, number | type << 8 | (type ? 0 : 1024));
    for (const found of line.matchAll(rule)) { if (found.index > at) add(at, 0); add(found.index, found[1] === undefined ? 2 : 1); at = found.index + found[0].length; } if (at < line.length || !tokens.length) add(at, 0); return new EncodedTokenizationResult(new Uint32Array(tokens), [], state); } });
} for (const id of ['markdown', 'plaintext']) languages.registerLanguage({ id }); };
const keys = { ArrowLeft: 'cursorLeft', ArrowRight: 'cursorRight', ArrowUp: 'cursorUp', ArrowDown: 'cursorDown', Home: 'cursorHome', End: 'cursorEnd', Backspace: 'deleteLeft', Delete: 'deleteRight',
  'Ctrl+ArrowLeft': 'cursorWordLeft', 'Ctrl+ArrowRight': 'cursorWordEndRight', 'Ctrl+Shift+ArrowLeft': 'cursorWordLeftSelect', 'Ctrl+Shift+ArrowRight': 'cursorWordEndRightSelect', 'Ctrl+Backspace': 'deleteWordLeft', 'Ctrl+Delete': 'deleteWordRight', 'Ctrl+w': 'editor.action.smartSelect.expand', 'Ctrl+Shift+w': 'editor.action.smartSelect.shrink', 'Ctrl+z': 'undo', 'Alt+z': 'editor.action.toggleWordWrap' };
window.addEventListener('keydown', event => {
  const id = keys[(event.ctrlKey ? 'Ctrl+' : '') + (event.altKey ? 'Alt+' : '') + (event.shiftKey ? 'Shift+' : '') + event.key], editor = editorsHere.find(item => item.hasTextFocus()); if (!id || !editor) return;
  event.preventDefault(); event.stopPropagation(); if (id === 'undo') void editor.getModel().undo(); else editor.trigger('keyboard', id, {});
}, true);
`;
const BOX = (group, left) => `<div id="${group}" class="editor-group-container" style="position:absolute;left:${left}px;top:20px;width:480px;height:400px"><div id="${group}-box" style="position:absolute;inset:0"></div></div>`;
let script;
/** The page, and what a test asks of it. `text` marks the caret with "|". */
async function openPage(browser, options = {}) {
  const patches = Object.fromEntries([...files, ...contextKeyFiles].map(file => [file.sourcePath, source => patchSource(file, source)]));
  script ??= editorScript({ more: MORE, patches, plugins: [ownModules], own: /^(?:editor|platform|nls|amdX|workbench\/contrib\/codeEditor\/browser\/toggleWordWrap|workbench\/services\/editor\/common\/editor(?:Groups)?Service)/u });
  const page = await browser.newPage({ viewport: { width: 1040, height: 460 } }), errors = []; page.on('pageerror', error => errors.push(error.stack));
  await page.setContent(`<!DOCTYPE html><div class="monaco-workbench rb-workbench vs-dark" style="position:absolute;inset:0;background:#191a1c">${BOX('left', 20)}${BOX('right', 530)}</div>`);
  await page.addStyleTag({ content: `${editorStyles}\n.monaco-editor .cdr, .monaco-editor .cmdr { position: absolute; height: 100%; } .monaco-editor .cmdr { left: 0; width: 100%; } .monaco-editor .view-overlays > div { position: absolute; width: 100%; }\n${fs.readFileSync(path.join(workbench, 'rocketbrainWorkbench.css'), 'utf8')}` });
  await page.addScriptTag({ content: await script }); await page.evaluate(() => { code.prepare(); window.editors = {}; window.models = {}; });
  const settle = () => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const made = {
    page, errors, settle,
    async open(name, marked, language = 'plaintext', { group = 'left', isSimple = false, ...editorOptions } = {}) {
      const at = marked.indexOf('|'), text = marked.replace('|', '');
      await page.evaluate(([file, text, language, at, group, isSimple, options]) => {
        const model = window.models[file] ??= code.textModel(text, language, 'file:///work/' + encodeURIComponent(file)); const editor = window.editors[group] ??= code.openEditor(group + '-box', null, options, isSimple);
        editor.setModel(model); if (at >= 0) editor.setPosition(model.getPositionAt(at)); editor.focus();
      }, [name, text, language, at, group, isSimple, { ...options, ...editorOptions }]); await settle();
    },
    async press(...pressed) { for (const key of pressed) await page.keyboard.press(key); await settle(); },
    async change(key, value) { await page.evaluate(([name, next]) => code.change(name, next ?? undefined), [key, value]); await settle(); },
    /** The text with "|" at the caret and "[" where the selection began. */
    text: (group = 'left') => page.evaluate(id => { const editor = window.editors[id], model = editor.getModel(), text = model.getValue(), marks = editor.getSelections().flatMap(item => { const caret = model.getOffsetAt(item.getPosition()), from = model.getOffsetAt({ lineNumber: item.selectionStartLineNumber, column: item.selectionStartColumn }); return caret === from ? [[caret, '|']] : [[caret, '|'], [from, '[']]; }).sort((a, b) => b[0] - a[0]); return marks.reduce((now, [at, sign]) => now.slice(0, at) + sign + now.slice(at), text); }, group),
    of: (work, value, group = 'left') => page.evaluate(([source, value, id]) => Function('editor', 'value', `return (${source})(editor, value)`)(window.editors[id], value), [String(work), value, group]),
  };
  return made;
}
module.exports = { openPage };
