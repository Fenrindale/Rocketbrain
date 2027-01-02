'use strict';

// The Run and Debug windows (desktop/workbench/rocketbrainDebug*.ts) on a page of their own. A small stand-in for the debugger of
// Code OSS holds the programs; `calls` keeps what leaves the windows.

const fs = require('node:fs');
const path = require('node:path');
const esbuild = require('esbuild');

const workbench = path.join(__dirname, '..', '..', 'desktop', 'workbench');
const contents = `export * from './rocketbrainDebugWindow'; export * from './rocketbrainDebugDialogs'; export * from './rocketbrainServicesWindow'; export * from './rocketbrainStackTrace'; export { passTreeFocus, showRecordedMenu } from './rocketbrainToolWindowLayouts'; export { showRecentTests, showTestExport } from './rocketbrainTestRunner'; export { tellAutoTests } from './rocketbrainAutoTests';
export { createDebugger } from ${JSON.stringify(path.join(__dirname, 'debug-window-debugger.js').replaceAll('\\', '/'))};`;
let bundle;
async function windowBundle() {
  bundle ??= (await esbuild.build({ stdin: { contents, resolveDir: workbench, loader: 'ts' }, bundle: true, write: false, format: 'iife', globalName: 'dbg', platform: 'browser', logLevel: 'silent' })).outputFiles[0].text;
  return bundle;
}

// A stand-in for the editor of an answer: lines with the marks and chips of the text, a link or a chip is pressed by a click.
function lineViewer({ box, label, write, act }) {
  const node = document.createElement(write ? 'textarea' : 'pre'); node.className = 'test-viewer'; node.setAttribute('aria-label', label); box.append(node); let shown;
  return {
    show(next, same) {
      shown = next; node.dataset.same = String(same); node.dataset.language = next.language; if (write) { node.value = next.text; return; } const lines = next.text.split('\n').map(line => { const row = document.createElement('div'); row.textContent = line; row.style.minHeight = '18px'; return row; });
      for (const { line, from, to, look, action } of next.marks) { const row = lines[line - 1], text = next.text.split('\n')[line - 1], part = document.createElement('span'); part.className = `rb-http-mark-${look}`; part.textContent = text.slice(from - 1, to - 1); if (action) part.onclick = () => act(action); row.replaceChildren(text.slice(0, from - 1), part, text.slice(to - 1)); }
      for (const { line, text, action } of next.chips) { const chip = document.createElement('span'); chip.className = 'rb-http-chip'; chip.textContent = ` ${text} `; chip.onclick = () => act(action); lines[line - 1].append(chip); }
      if (next.zone) { next.zone.node.style.height = `${next.zone.height}px`; lines[next.zone.line - 1].after(next.zone.node); node.replaceChildren(...lines.slice(0, next.zone.line), next.zone.node, ...lines.slice(next.zone.line)); } else node.replaceChildren(...lines);
    },
    wrap(on) { node.style.whiteSpace = on ? 'pre-wrap' : 'pre'; }, scroll(to) { node.scrollTop = to === 'start' ? 0 : node.scrollHeight; }, text: () => write ? node.value : shown.text, focus: () => node.focus(), layout() {}, dispose: () => node.remove(),
  };
}

// The page has a header, the body of a tool window and the chosen side in it. With `services`, what the run widget knows and what
// was kept, it has the Services window instead.
async function openDebugWindows(page, { css = '', state = null, width = 1303, height = 319, kind = 'debug', answers = {}, services, settings = {} } = {}) {
  const calls = [];
  await page.exposeFunction('outside', (...args) => { calls.push(args); });
  const colors = `:root{--vscode-disabledForeground:#6b6e75;--vscode-textLink-foreground:#6c95eb;--vscode-list-inactiveSelectionBackground:#393b40;--vscode-list-activeSelectionBackground:#2e436e;--vscode-list-activeSelectionForeground:#fff;--vscode-button-background:#3574f0;--vscode-button-foreground:#fff;--vscode-button-secondaryBackground:#2b2d30;--vscode-button-secondaryForeground:#d4d4d4;--vscode-menu-background:#2b2d30;--vscode-menu-foreground:#d4d4d4;--vscode-menu-separatorBackground:#43454a;--vscode-menu-border:#43454a;--vscode-menu-selectionBackground:#2e436e;--vscode-badge-background:#4e5157;--vscode-badge-foreground:#fff;--vscode-editorWidget-background:#2b2d30;--vscode-errorForeground:#f75464;--vscode-debugIcon-breakpointForeground:#db5c5c}`;
  const styles = ['webview-palette.css', '../../desktop/workbench/rocketbrainWorkbench.css'].map(name => fs.readFileSync(path.join(__dirname, name), 'utf8')).join('\n');
  await page.setViewportSize({ width, height });
  await page.setContent(`<!doctype html><style>${styles}${colors}\nbody{margin:0}.monaco-workbench{position:relative;width:100vw;height:100vh;font-family:"Segoe UI",sans-serif;font-size:13px;color:var(--vscode-foreground);background:var(--vscode-editor-background)}
.codicon{display:inline-block;width:16px;height:16px}.part{position:absolute;inset:0;display:flex;flex-direction:column}.part>.composite.title{display:flex;align-items:center;height:40px}.title-label{padding:0 12px;font-weight:600}.pane{flex:1;min-height:0;display:flex;flex-direction:column}.pane-body{flex:1;min-height:0;overflow:hidden}${css}</style>
<div class="monaco-workbench rb-workbench vs-dark"><div class="part"><div class="composite title"><div class="title-label">${services ? 'Services' : kind === 'run' ? 'Run' : kind === 'cover' ? 'Cover' : 'Debug'}</div><button class="rb-tool-header-options">⋮</button></div><div class="pane"><div class="pane-body"></div></div></div></div>`);
  await page.addScriptTag({ content: `${await windowBundle()}\nwindow.lineViewer = ${lineViewer};` });
  await page.evaluate(({ state, kind, answers, services, settings }) => {
    window.settings = settings; const root = document.querySelector('.monaco-workbench'), maker = dbg.createDebugger((...args) => window.outside(...args));
    let stored = state, wrap = false; const points = { any: false, caught: true, uncaught: true, types: [], filter: '' }, kept = { once: [], stay: [] };
    const host = { root, closeDialog: undefined, debug: maker.debug, menu(point, label, entries) { window.closeMenu?.(); window.closeMenu = dbg.showRecordedMenu(root, point, label, entries); },
      pickFile: async () => undefined, pickFolder: async () => undefined, expression: maker.expression, run: async (command, ...args) => { await window.outside(command, ...args); const own = window.answer?.(command, ...args); return own === undefined ? maker.command(command) : own; }, viewer: options => window.lineViewer(options), copy: text => window.outside('copy', text),
      history(text) { if (text) options.history = [text, ...options.history.filter(item => item !== text)]; return options.history; }, say: error => window.outside('say', String(error?.message ?? error)), read: () => stored, write: value => { stored = window.stored = value; },
      softWrap(value) { if (value !== undefined) wrap = value; return wrap; }, text: frame => maker.source(frame), inline: (frame, lines) => { window.inlineLines = lines.map(line => [line.line, ...line.values.map(value => `${value.name}: ${value.text}${value.changed ? ' *' : ''}`)]); },
      reveal: (frame, line) => window.outside('reveal', frame.name, line), evaluate: expression => dbg.showDebugEvaluate(host, expression), ask: title => dbg.showDebugAsk(host, title), inspect: (name, value, known) => dbg.showDebugInspect(host, name, value, known), viewText: text => dbg.showDebugText(host, text),
      async terminate(name) { if (answers.terminate) return answers.terminate; return (await dbg.showDebugTerminate(host, name))?.how; }, rerun: async (session, how) => window.outside('rerun', session.getLabel(), how), modify: session => window.outside('modify', session.getLabel()),
      link: link => window.outside('link', link.kind, link.type ?? link.file, link.line ?? 0), show: which => window.outside('show', which), changed() { window.changes = (window.changes ?? 0) + 1; window.made?.refresh(); },
      setting: key => window.settings[key], change(key, value) { window.settings[key] = JSON.parse(JSON.stringify(value)); void window.outside('change', key, window.settings[key]); queueMicrotask(() => windows.viewed()); }, filter: type => dbg.showDebugFilter(host, type), hide: which => window.outside('hide', which) };
    const options = dbg.readDebugOptions(stored), windows = dbg.createDebugWindows(host, options);
    if (services) {
      const button = document.querySelector('.rb-tool-header-options'), commands = {}, pane = document.querySelector('.pane'), bench = { root, get closeDialog() { return host.closeDialog; }, set closeDialog(value) { host.closeDialog = value; }, menu: host.menu, pickFile: host.pickFile, pickFolder: host.pickFolder, run: host.run, say: host.say,
        state: () => services.state, windows: () => windows, command(id, run) { commands[id] = run; return { dispose() {} }; }, pane: () => pane, show: async focus => { await window.outside('show', focus); made.update(button, true); }, read: () => services.kept ?? null, write(value) { services.kept = value; }, workspace: () => 'shop' };
      const made = dbg.connectServices(bench); Object.assign(host, { service: session => made.service({ id: session.configuration.rocketbrainConfiguration, type: session.configuration.rocketbrainRunWindow?.type, name: session.configuration.name }), picked: run => made.picked(run) });
      made.update(button, true); Object.assign(window, { host, maker, windows, options, services, made, commands, store: () => JSON.parse(services.kept ?? '{}').shop }); return;
    }
    const side = windows.side(kind); side.header(document.querySelector('.rb-tool-header-options'), true); side.attach(document.querySelector('.pane-body'));
    Object.assign(window, { host, maker, windows, side, options, pointState: points });
    const pointStore = { java: () => true, exceptions: () => points, keep: next => Object.assign(points, next), option(id, name, value) { const list = kept[name]; if (value !== undefined && value !== list.includes(id)) { if (value) list.push(id); else list.splice(list.indexOf(id), 1); } return list.includes(id); },
      locate: async point => ({ uri: maker.uri('/project/src/demo/Steps.java'), line: 16, asked: point }), preview(box, uri, line, look) { box.textContent = `${uri.path}:${line}`; window.previewLook = look; return () => box.replaceChildren(); }, kind: point => window.methodLines?.includes(point.lineNumber) ? 'method' : 'line' };
    window.breakpoints = first => dbg.showDebugBreakpoints(host, pointStore, first); window.pointPopup = (id, at, earlier) => dbg.showDebugPointPopup(host, pointStore, id, at, () => { window.returned = (window.returned ?? 0) + 1; }, earlier);
  }, { state, kind, answers, services, settings });
  return { calls };
}
// What ties the windows to the workbench (rocketbrainDebugConnect.ts), with services of Code OSS that do nothing.
const serviceNames = ['VSBuffer', 'IClipboardService', 'CodeEditorWidget', 'ICodeEditorService', 'ILanguageFeaturesService', 'IModelService', 'ITextModelService', 'IFileDialogService', 'IFileService', 'IInstantiationService', 'IOpenerService', 'IDebugService', 'Expression', 'IEditorService', 'IConfigurationService', 'ILanguageService', 'EditorExtensionsRegistry', 'IViewsService'];
const services = { name: 'code-oss', setup(build) {
  build.onResolve({ filter: /^\.\.\/(?:\.\.|contrib|services)\// }, ({ path: name }) => ({ path: name, namespace: 'code-oss' }));
  build.onLoad({ filter: /.*/, namespace: 'code-oss' }, () => ({ contents: `export const CommandsRegistry = { registerCommand(id, run) { (globalThis.rbCommands ??= {})[id] = run; return { dispose() {} }; }, getCommand: id => { const handler = globalThis.rbCommands?.[id]; return handler && { id, handler }; } }, MenuRegistry = { addCommand(row) { (globalThis.rbMenuCommands ??= []).push(row); return { dispose() {} }; } }, ContextKeyExpr = { has: key => key }, URI = { parse: text => ({ path: text, toString: () => text }) };${serviceNames.map(name => `export const ${name} = '${name}';`).join('')}` }));
} };
async function connectBundle() {
  return (await esbuild.build({ entryPoints: [path.join(workbench, 'rocketbrainDebugConnect.ts')], plugins: [services], bundle: true, write: false, format: 'iife', globalName: 'connecting', platform: 'browser', logLevel: 'silent' })).outputFiles[0].text;
}
module.exports = { openDebugWindows, connectBundle };
