'use strict';

// The bar of a bookmark as the editor gets it: what src/bookmarks-vscode.js registers, in the form Code OSS gives the decoration of an
// extension (mainThreadEditors.ts, abstractCodeEditorService.ts). A bookmark has nothing in the gutter, only this bar on its whole line.

const fs = require('node:fs');
const path = require('node:path');
const { registerBookmarks } = require('../../src/bookmarks-vscode');
const { name, publisher } = require('../../package.json');

/** What an extension hands over is a plain object when it arrives in the window: the identifier of the extension and the colours of the theme too. */
const sent = value => JSON.parse(JSON.stringify(value));
const extension = `${publisher}.${name}`, key = 'TextEditorDecorationType9';

/** The options that the extension registers for its bookmarks. */
function bookmarkOptions() {
  let registered; const isKnown = Error('That is all there is to know.');
  const window = { createTextEditorDecorationType(options) { registered = options; throw isKnown; } };
  try { registerBookmarks({ EventEmitter: class {}, ThemeColor: class { constructor(id) { this.id = id; } }, OverviewRulerLane: { Left: 1 }, workspace: {}, window }, { workspaceState: { get: (_key, value) => value } }); } catch (error) { if (error !== isKnown) throw error; }
  return sent(registered);
}

function bookmarkBar(identifier = { value: extension, _lower: extension.toLowerCase() }) {
  const { isWholeLine = false, borderWidth, gutterIconPath, overviewRulerColor, overviewRulerLane } = bookmarkOptions();
  // The text says "[object Object]" for every extension, since the identifier has no text of its own. editorBar proves it.
  return { description: `exthost-api-${sent(identifier)}`, isWholeLine, className: borderWidth ? `ced-1-${key}-0` : undefined, glyphMarginClassName: gutterIconPath ? `ced-1-${key}-2` : undefined,
    overviewRuler: { color: overviewRulerColor, darkColor: overviewRulerColor, position: overviewRulerLane } };
}

/** The same bar made by the sources of Code OSS: the call that arrives from the extension host, and the service that keeps the kinds of decorations. */
async function editorBar(checkout, options = bookmarkOptions(), id = extension) {
  const esbuild = require('esbuild'); require('./suggest-list-page.js').smallPage();
  const vs = path.join(path.resolve(checkout), 'src', 'vs'), arriving = path.join(vs, 'workbench', 'api', 'browser', 'mainThreadEditors.ts'), source = fs.readFileSync(arriving, 'utf8');
  // Of what the call stands among only the identifier is needed; the other names it imports are there and do nothing.
  const names = new Map([...source.matchAll(/^import \{([^}]+)\} from '([^']+)';/gmu)].map(([, list, from]) => [from, list.split(',').map(one => one.trim().split(' ')[0])]));
  const around = { name: 'around', setup(build) {
    build.onResolve({ filter: /.*/ }, args => path.normalize(args.importer) === arriving && !/\/extensions\.js$/u.test(args.path) ? { path: args.path, namespace: 'loose' } : undefined);
    build.onLoad({ filter: /.*/, namespace: 'loose' }, args => ({ contents: `const loose = new Proxy(function () {}, { get: () => loose, apply: () => undefined }); export { ${names.get(args.path).map(one => `loose as ${one}`).join(', ')} };`, loader: 'js' }));
  } };
  const contents = `export { MainThreadTextEditors } from './workbench/api/browser/mainThreadEditors.js'; export { AbstractCodeEditorService } from './editor/browser/services/abstractCodeEditorService.js'; export { ExtensionIdentifier } from './platform/extensions/common/extensions.js';`;
  const { outputFiles: [{ text }] } = await esbuild.build({ stdin: { contents, resolveDir: vs, loader: 'ts' }, bundle: true, write: false, format: 'cjs', platform: 'node', logLevel: 'silent', plugins: [around],
    tsconfigRaw: { compilerOptions: { experimentalDecorators: true, useDefineForClassFields: false, target: 'ES2022' } } });
  const module = { exports: {} }; Function('module', 'exports', 'require', text)(module, module.exports, require);
  const { MainThreadTextEditors, AbstractCodeEditorService, ExtensionIdentifier } = module.exports;
  const sheet = { insertRule() {}, removeRulesContainingSelector() {}, ref() {}, unref() {} }, theme = { getColorTheme: () => ({ getColor: () => '#3574f0' }), onDidColorThemeChange: () => ({ dispose() {} }) };
  const service = new class extends AbstractCodeEditorService { _createGlobalStyleSheet() { return sheet; } getActiveCodeEditor() { return null; } }(theme);
  MainThreadTextEditors.prototype.$registerTextEditorDecorationType.call({ _instanceId: '1', _registeredDecorationTypes: {}, _codeEditorService: service }, sent(new ExtensionIdentifier(id)), key, sent(options));
  return service.resolveDecorationOptions(`1-${key}`, true);
}

module.exports = { bookmarkBar, bookmarkOptions, editorBar };
