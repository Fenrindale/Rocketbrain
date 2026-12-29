'use strict';

// An editor for the folds of opening (desktop/workbench/rocketbrainCodeFolds.ts) out of the sources of Code OSS: its text model with the
// decorations and the undo steps, its view model with the hidden lines and the scroll position, its folding, its commands for lines and
// comments, and the real extension side of the folds. Ours is only what an editor widget and the command service do between them.

const fs = require('node:fs');
const path = require('node:path');
const esbuild = require('esbuild');
const { smallPage } = require('./suggest-list-page.js');
const { registerDefaultFolds } = require('../../src/java/default-folds-vscode');
const foldEdges = require('../../desktop/fold-edges.cjs');

const workbench = path.join(__dirname, '..', '..', 'desktop', 'workbench'), lineHeight = 20;
const never = () => ({ dispose() {} });
/** A service that knows nothing, but for what `own` says. */
const loose = (own = {}) => new Proxy(own, { get: (_, key) => key in own ? own[key] : typeof key !== 'string' || key === 'then' ? undefined : /^on[A-Z]/u.test(key) ? never : () => undefined });

/** The modules out of a checkout of Code OSS; isPatched: with the edges of the folds as our build has them. */
async function loadFolds(checkout, isPatched = true) {
  smallPage();
  const vs = path.join(path.resolve(checkout), 'src', 'vs'), patched = new Map(foldEdges.files.map(file => [path.join(path.resolve(checkout), file.sourcePath), file])), code = { name: 'code-oss', setup(build) {
    // Two folders above a module of the workbench are the sources of Code OSS.
    build.onResolve({ filter: /^\.\.\/\.\.\// }, args => path.dirname(args.importer) === workbench ? { path: path.join(vs, args.path.slice(6)).replace(/\.js$/u, '.ts') } : undefined);
    build.onResolve({ filter: /\.css$/ }, args => ({ path: args.path, namespace: 'empty' }));
    build.onResolve({ filter: /^\.\/codeEditorContributions\.js$/ }, args => ({ path: args.path, namespace: 'empty' }));
    build.onLoad({ filter: /.*/, namespace: 'empty' }, () => ({ contents: '', loader: 'js' }));
    build.onLoad({ filter: /(?:folding|foldingDecorations|foldingModel|viewModelLines|viewModelImpl)\.ts$/ }, args => { const file = isPatched && patched.get(path.normalize(args.path)), text = fs.readFileSync(args.path, 'utf8'); return { contents: file ? foldEdges.patchSource(file, text) : text, loader: 'ts' }; });
  } };
  const own = path.join(workbench, 'rocketbrainCodeFolds.ts').replaceAll('\\', '/');
  const contents = `export { FoldingController } from './editor/contrib/folding/browser/folding.js'; export * as folds from '${own}'; export { TextModel } from './editor/common/model/textModel.js'; export { ViewModel } from './editor/common/viewModel/viewModelImpl.js';
    export { OutgoingViewModelEventKind } from './editor/common/viewModelEventDispatcher.js'; export { MonospaceLineBreaksComputerFactory } from './editor/common/viewModel/monospaceLineBreaksComputer.js'; export { Range } from './editor/common/core/range.js'; export { Selection } from './editor/common/core/selection.js';
    export { editorOptionsRegistry, EditorOption } from './editor/common/config/editorOptions.js'; export { FontInfo } from './editor/common/config/fontInfo.js'; export { ScrollType } from './editor/common/editorCommon.js'; export { EditSources } from './editor/common/textModelEditSource.js';
    export { EditorExtensionsRegistry } from './editor/browser/editorExtensions.js'; import './editor/contrib/comment/browser/comment.js'; import './editor/contrib/linesOperations/browser/linesOperations.js';
    export { LanguageConfigurationService } from './editor/common/languages/languageConfigurationRegistry.js'; export { LanguageFeatureRegistry } from './editor/common/languageFeatureRegistry.js'; export { _util } from './platform/instantiation/common/instantiation.js'; export { Emitter } from './base/common/event.js';`;
  const { outputFiles: [{ text }] } = await esbuild.build({ stdin: { contents, resolveDir: vs, loader: 'ts' }, bundle: true, write: false, format: 'cjs', platform: 'node', logLevel: 'silent', plugins: [code],
    tsconfigRaw: { compilerOptions: { experimentalDecorators: true, useDefineForClassFields: false, target: 'ES2022' } } });
  const module = { exports: {} };
  Function('module', 'exports', 'require', text)(module, module.exports, require);
  return module.exports;
}

let files = 0;
/**
 * A tab with a file. caret: line and column, revealed in the middle of the window as Go to Declaration does; rows: how many lines the
 * window shows; settings: those of the window by their whole names; providers: who names ranges; delay: how long the folding waits behind
 * an edit before it asks them anew, 200 ms and more in the app; isMain: false for an editor inside a comparison.
 */
async function openFolds(code, text, { caret = [1, 1], rows = 40, settings = {}, options: own = {}, providers = [], language = 'java', delay = 0, isMain = true, moduleFolder } = {}) {
  const listen = () => { const emitter = new code.Emitter(); return [emitter.event, value => emitter.fire(value)]; }, steps = [], undone = [];
  const [onWillExecuteCommand, will] = listen(), [onDidExecuteCommand, did] = listen(), [onDidChangeConfiguration, changedSettings] = listen(), registered = new Map();
  const file = moduleFolder && path.join(moduleFolder, 'src', `Tab${++files}.java`);
  if (file) fs.writeFileSync(file, text, { flag: 'wx' });
  const uri = file ? require('node:url').pathToFileURL(file).href : `file:///depot/Tab${++files}.txt`, features = new Proxy({}, { get: (known, key) => known[key] ??= new code.LanguageFeatureRegistry() });
  const vscode = { commands: { registerCommand: (id, run) => { registered.set(id, run); return { dispose() {} }; } }, window: { visibleTextEditors: [] },
    workspace: { isTrusted: !!file, getWorkspaceFolder: () => ({ uri: { scheme: 'file', fsPath: moduleFolder } }),
      get textDocuments() { return [{ uri: { scheme: 'file', fsPath: file, toString: () => uri }, languageId: language, version: model.getVersionId(), lineCount: model.getLineCount(), getText: () => model.getValue() }]; },
      getConfiguration: section => ({ get: key => settings[section ? `${section}.${key}` : key] }) } };
  registerDefaultFolds({ subscriptions: [] }, vscode);
  const context = { createKey: (_, value) => ({ set(next) { value = next; }, reset() {}, get: () => value }), getContextKeyValue: () => undefined, onDidChangeContext: never, bufferChangeEvents: run => run() }, theme = { onDidColorThemeChange: never, getColorTheme: () => ({ type: 'dark' }) };
  const actions = new Map([...code.EditorExtensionsRegistry.getEditorActions()].map(action => [action.id, action]));
  const commands = { onWillExecuteCommand, onDidExecuteCommand, async executeCommand(id, ...args) { if (!registered.has(id)) throw new Error(`command '${id}' not found`); return registered.get(id)(...args); } };
  const undoRedo = { getLastElement: () => steps.at(-1) ?? null, pushElement(step) { steps.push(step); undone.splice(0); }, canUndo: () => steps.length > 0, createSnapshot: () => null, undo() { const step = steps.pop(); if (step) { step.undo(); undone.push(step); } }, redo() { const step = undone.pop(); if (step) { step.redo(); steps.push(step); } } };
  const services = new Map(Object.entries({ contextKeyService: context, themeService: theme, ILanguageFeaturesService: features, commandService: commands, undoRedoService: undoRedo,
    configurationService: { getValue: key => settings[key], onDidChangeConfiguration }, languageService: loose({ isRegisteredLanguageId: () => true, languageIdCodec: { encodeLanguageId: () => 1, decodeLanguageId: () => language } }),
    ILanguageFeatureDebounceService: { for: () => ({ get: () => delay, update: () => delay, default: () => delay }) } }));
  const accessor = { get: id => services.get(String(id)) ?? loose() };
  const made = { createInstance: (Class, ...first) => new Class(...first, ...code._util.getServiceDependencies(Class).sort((a, b) => a.index - b.index).map(({ id }) => accessor.get(id))), invokeFunction: (run, ...args) => run(accessor, ...args) };
  services.set('instantiationService', made);
  const languages = made.createInstance(code.LanguageConfigurationService); services.set('languageConfigurationService', languages);
  languages.register(language, { comments: { lineComment: '//', blockComment: ['/*', '*/'] }, brackets: [['{', '}'], ['(', ')']] });
  const model = made.createInstance(code.TextModel, text, language, { ...code.TextModel.DEFAULT_CREATION_OPTIONS, detectIndentation: false }, { toString: () => uri, scheme: 'file', path: uri });
  for (const provider of providers) features.foldingRangeProvider.register('*', provider);
  const fontInfo = new code.FontInfo({ pixelRatio: 1, fontFamily: 'mono', fontWeight: 'normal', fontSize: 13, fontFeatureSettings: '', fontVariationSettings: '', lineHeight, letterSpacing: 0, isMonospace: true, typicalHalfwidthCharacterWidth: 8, typicalFullwidthCharacterWidth: 16, canUseHalfwidthRightwardsArrow: true, spaceWidth: 8, middotWidth: 8, wsmiddotWidth: 8, maxDigitWidth: 8 }, true);
  const around = { memory: null, outerWidth: 1500, outerHeight: rows * lineHeight, fontInfo, extraEditorClassName: '', isDominatedByLongLines: false, viewLineCount: model.getLineCount(), lineNumbersDigitCount: 1, emptySelectionClipboard: true, pixelRatio: 1, tabFocusMode: false, inputMode: 'insert', accessibilitySupport: 0, glyphMarginDecorationLaneCount: 1, editContextSupported: true };
  const values = [], options = { get: id => values[id] }, given = { foldingImportsByDefault: settings['editor.foldingImportsByDefault'] ?? true, smoothScrolling: false, ...own };
  for (const option of code.editorOptionsRegistry) values[option.id] = option.compute(around, options, option.validate(given[option.name]));
  const breaks = code.MonospaceLineBreaksComputerFactory.create(options);
  const view = new code.ViewModel(1, { options, onDidChangeFast: never, onDidChange: never, setModelLineCount() {}, setViewLineCount() {} }, model, breaks, breaks, never, languages, theme, { setVisibleLines() {} }, { batchChanges: run => run() });
  const [onDidChangeCursorPosition, moved] = listen(), [onDidChangeModelContent, changed] = listen(), [onDidChangeHiddenAreas, hid] = listen(), [onDidScrollChange, scrolled] = listen(), [onMouseDown, pressed] = listen(), [onMouseUp, released] = listen(), kinds = code.OutgoingViewModelEventKind;
  view.onEvent(event => {
    if (event.kind === kinds.ModelContentChanged) changed(event.event);
    if (event.kind === kinds.HiddenAreasChanged) hid();
    if (event.kind === kinds.ScrollChanged) scrolled(event);
    if (event.kind === kinds.CursorStateChanged) moved({ position: event.selections[0].getPosition(), secondaryPositions: event.selections.slice(1).map(selection => selection.getPosition()), reason: event.reason, source: event.source });
  });
  const parts = new Map(), layout = view.viewLayout, viewLine = line => view.coordinatesConverter.convertModelPositionToViewPosition(model.validatePosition({ lineNumber: line, column: 1 })).lineNumber;
  const editor = { getModel: () => model, hasModel: () => true, getOptions: () => options, getOption: id => values[id], getContribution: id => parts.get(id) ?? null, hasTextFocus: () => true, _getViewModel: () => view, getEditorType: () => 'x',
    getPosition: () => view.getPosition(), getSelection: () => view.getSelection(), getSelections: () => view.getSelections(), setSelection(selection) { editor.setSelections([selection]); },
    setSelections(selections, source = 'api') { view.setSelections(source, selections.map(at => 'selectionStartLineNumber' in at ? at : { selectionStartLineNumber: at.startLineNumber, selectionStartColumn: at.startColumn, positionLineNumber: at.endLineNumber, positionColumn: at.endColumn })); },
    setHiddenAreas(ranges, source) { view.setHiddenAreas(ranges.map(range => code.Range.lift(range)), source); }, changeDecorations: run => model.changeDecorations(run, 1), removeDecorations: ids => model.deltaDecorations(ids, [], 1), getDecorationsInRange: range => model.getDecorationsInRange(range, 1),
    createDecorationsCollection() { let ids = []; return { set(marks) { ids = model.deltaDecorations(ids, marks, 1); }, clear() { ids = model.deltaDecorations(ids, [], 1); }, getRanges: () => ids.map(id => model.getDecorationRange(id)).filter(Boolean) }; },
    getVisibleRanges: () => view.getVisibleRanges(), getScrollTop: () => layout.getCurrentScrollTop(), getContentHeight: () => layout.getContentHeight(), hasPendingScrollAnimation: () => layout.hasPendingScrollAnimation(),
    setScrollTop(top, how = code.ScrollType.Immediate) { layout.setScrollPosition({ scrollTop: top }, how); }, getTopForLineNumber: line => layout.getVerticalOffsetForLineNumber(viewLine(line)), getTopForPosition: line => layout.getVerticalOffsetForLineNumber(viewLine(line)),
    pushUndoStop() { model.pushStackElement(); return true; }, executeCommand(source, command) { view.executeCommand(command, source); }, executeCommands(source, list) { view.executeCommands(list, source); }, executeEdits(source, edits, end) { view.executeEdits(source, edits, Array.isArray(end) ? () => end : end ?? (() => null), code.EditSources.unknown({ name: source })); return true; },
    revealPositionInCenterIfOutsideViewport() {}, revealAllCursors() {}, revealRange() {}, getContainerDomNode: () => ({ closest: wanted => wanted === '.editor-group-container' || !isMain && wanted.includes('.monaco-diff-editor') ? {} : null }), invokeWithinContext: run => run(accessor),
    onDidChangeModel: never, onDidChangeConfiguration: never, onDidChangeModelTokens: never, onDidChangeModelDecorations: run => model.onDidChangeDecorations(run), onDidChangeModelLanguageConfiguration: never, onDidChangeCursorPosition, onDidChangeModelContent, onDidChangeHiddenAreas, onDidScrollChange, onMouseDown, onMouseUp };
  // With the focus Undo puts the selection back that a command was given.
  view.setHasFocus(true);
  const place = (line, column, toLine = line, toColumn = column) => new code.Selection(line, column, toLine, toColumn);
  editor.setSelections([place(...caret)]);
  if (caret[0] > rows / 2) editor.setScrollTop((caret[0] - 1 - Math.floor(rows / 2)) * lineHeight);
  const folding = made.createInstance(code.FoldingController, editor); parts.set(code.FoldingController.ID, folding);
  const ours = code.EditorExtensionsRegistry.getEditorContributions().find(({ id }) => id === 'editor.contrib.rocketbrainCodeFolds'), part = made.createInstance(ours.ctor, editor), settle = (time = 80) => new Promise(done => setTimeout(done, time));
  const page = {
    code, editor, model, view, part, folding, place, settle, settings,
    /** Puts the caret or a selection somewhere, as a press of the mouse or a key does. */
    async select(selections, source = 'mouse') { editor.setSelections(selections, source); await settle(); },
    carets: () => view.getSelections().map(selection => [selection.selectionStartLineNumber, selection.selectionStartColumn, selection.positionLineNumber, selection.positionColumn].join(':')).join(' '),
    /** A command as the command service runs it. */
    async run(id) {
      will({ commandId: id, args: [] });
      if (id === 'undo') undoRedo.undo(); else if (id === 'redo') undoRedo.redo();
      else if (id === 'editor.foldAll' || id === 'editor.unfoldAll') await actions.get(id).runEditorCommand(accessor, editor);
      else if (page.commands[id]) await page.commands[id](); else await actions.get(id).run(accessor, editor, {});
      did({ commandId: id, args: [] });
      await settle();
    },
    commands: {}, will: id => will({ commandId: id, args: [] }), did: id => did({ commandId: id, args: [] }),
    /** The file has changed on disk: the lines between the first and the last one that differ are replaced as one piece. */
    async reload(lines) {
      const old = model.getValue().split('\n'); let first = 0, last = 0;
      while (first < Math.min(old.length, lines.length) && old[first] === lines[first]) first++;
      while (last < Math.min(old.length, lines.length) - first && old[old.length - 1 - last] === lines[lines.length - 1 - last]) last++;
      if (!last) throw new Error('the last line has to stay');
      model.pushEditOperations([], [{ range: new code.Range(first + 1, 1, old.length - last + 1, 1), text: lines.slice(first, lines.length - last).map(line => `${line}\n`).join('') }], () => []);
    },
    async type(piece) { view.type(piece, 'keyboard'); await settle(); },
    async toggle(line) { const regions = await folding.getFoldingModel(); regions.toggleCollapseState([regions.getRegionAtLine(line)]); await settle(); },
    async set(key, value) { settings[key] = value; changedSettings({ change: { keys: [key], overrides: [] }, affectsConfiguration: asked => asked === key || key.startsWith(`${asked}.`) }); await settle(); },
    press(line, column, button) { pressed({ event: { leftButton: true, middleButton: false }, target: { type: 6, position: { lineNumber: line, column }, range: new code.Range(line, column, line, column), detail: { mightBeForeignElement: false, injectedText: button } } }); released({}); },
    /** A click beside the text, on a mark of a line: offset is how far behind the left edge of the mark. */
    async pressBeside(line, className, offset) { const event = { event: { leftButton: true, middleButton: false }, target: { type: 4, position: { lineNumber: line, column: 1 }, range: new code.Range(line, 1, line, 1), element: { className: `cldr ${className}`, offsetLeft: 40 }, detail: { offsetX: 40 + offset } } }; pressed(event); await settle(); released(event); await settle(); },
    regions: async () => { const { regions } = await folding.getFoldingModel(); return Array.from({ length: regions.length }, (_, at) => `${regions.isCollapsed(at) ? '+' : '-'}${regions.getStartLineNumber(at)}-${regions.getEndLineNumber(at)}`).join(' '); },
    /** What the window draws: the lines it shows with their numbers; the hidden text left out, the boxes in brackets, "..." where the plain placeholder stands. */
    screen(from = 1, to = model.getLineCount()) {
      // The boxes that stand for the lines of a fold are named by the rule that takes the "..." away.
      const shown = [], instead = /:has\(\.([\w-]+)\) \.inline-folded/u.exec(code.folds.codeFoldStyles('', '').join('\n'))[1];
      for (let line = 1; line <= view.getLineCount(); line++) {
        const at = view.coordinatesConverter.convertViewPositionToModelPosition({ lineNumber: line, column: 1 }).lineNumber;
        if (at < from || at > to) continue;
        const { content, inlineDecorations } = view.getViewLineRenderingData(line); let drawn = '', isBox = false, hasBox = false;
        for (let column = 1; column <= content.length; column++) {
          const names = inlineDecorations.filter(({ range }) => range.startColumn <= column && range.endColumn > column).map(mark => mark.inlineClassName).join(' ');
          const box = names.includes(code.folds.codeFoldBoxClass); hasBox ||= names.split(' ').includes(instead);
          if (box !== isBox) { drawn += box ? '[' : ']'; isBox = box; }
          if (box || !names.includes(code.folds.codeFoldGoneClass)) drawn += content[column - 1];
        }
        drawn += isBox ? ']' : '';
        if (!hasBox && view.getHiddenAreas().some(area => area.startLineNumber === at + 1)) drawn += '...';
        shown.push(`${at} ${drawn}`);
      }
      return shown;
    },
    /** The first and the last line of the window. */
    window: () => { const ranges = view.getVisibleRanges(); return [ranges[0].startLineNumber, ranges.at(-1).endLineNumber]; }, row: line => (editor.getTopForLineNumber(line) - editor.getScrollTop()) / lineHeight,
    close() { part.dispose(); folding.dispose(); view.dispose(); model.dispose(); }
  };
  await settle(150);
  return page;
}

module.exports = { loadFolds, openFolds };
