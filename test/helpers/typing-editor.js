'use strict';

// An editor to type into out of the sources of Code OSS, with the smart keys of our build in it (desktop/workbench/rocketbrainSmartKeys.ts):
// the text model with its undo steps and its pairs of brackets, the view model with what it does at a typed sign by itself, and the brackets
// and quotes of Java and SQL as our extension sets them. Ours is only what an editor widget does between them, and the colors of a line.

const fs = require('node:fs');
const path = require('node:path');
const esbuild = require('esbuild');
const { typedPairs } = require('../../src/typed-pairs');

const workbench = path.join(__dirname, '..', '..', 'desktop', 'workbench'), never = () => ({ dispose() {} });
/** A service that knows nothing, but for what `own` says. */
const loose = (own = {}) => new Proxy(own, { get: (_, key) => key in own ? own[key] : typeof key !== 'string' || key === 'then' ? undefined : /^on[A-Z]/u.test(key) ? never : () => undefined });

/** The modules out of a checkout of Code OSS. changes: modules of desktop/ that change its sources for our build, such as many-edits.cjs. */
async function loadTyping(checkout, changes = []) {
  const vs = path.join(path.resolve(checkout), 'src', 'vs'), changed = new Map(changes.flatMap(({ files, patchSource }) => files.map(file => [path.join(path.resolve(checkout), file.sourcePath), text => patchSource(file, text)]))), code = { name: 'code-oss', setup(build) {
    // Two folders above a module of the workbench are the sources of Code OSS.
    build.onResolve({ filter: /^\.\.\/\.\.\// }, args => path.dirname(args.importer) === workbench ? { path: path.join(vs, args.path.slice(6)).replace(/\.js$/u, '.ts') } : undefined);
    build.onLoad({ filter: /\.ts$/ }, args => { const change = changed.get(path.normalize(args.path)); return change && { contents: change(fs.readFileSync(args.path, 'utf8')), loader: 'ts' }; });
  } };
  const own = name => JSON.stringify(path.join(workbench, `${name}.ts`));
  const contents = `export { connectSmartKeys } from ${own('rocketbrainSmartKeys')}; export { javaTokens } from ${own('rocketbrainSmartKeysJava')}; export { smartSqlTokens } from ${own('rocketbrainSmartKeysSql')};
    export { TextModel } from './editor/common/model/textModel.js'; export { ViewModel } from './editor/common/viewModel/viewModelImpl.js'; export { MonospaceLineBreaksComputerFactory } from './editor/common/viewModel/monospaceLineBreaksComputer.js';
    export { Selection } from './editor/common/core/selection.js'; export { EditSources } from './editor/common/textModelEditSource.js'; export { Emitter } from './base/common/event.js'; export { _util } from './platform/instantiation/common/instantiation.js';
    export { editorOptionsRegistry } from './editor/common/config/editorOptions.js'; export { FontInfo } from './editor/common/config/fontInfo.js'; export { LanguageConfigurationService } from './editor/common/languages/languageConfigurationRegistry.js';
    export { TokenizationRegistry, EncodedTokenizationResult } from './editor/common/languages.js'; export { MetadataConsts, StandardTokenType } from './editor/common/encodedTokenAttributes.js'; export { NullState } from './editor/common/languages/nullTokenize.js';`;
  const { outputFiles: [{ text }] } = await esbuild.build({ stdin: { contents, resolveDir: vs, loader: 'ts' }, bundle: true, write: false, format: 'cjs', platform: 'node', logLevel: 'silent', plugins: [code], tsconfigRaw: { compilerOptions: { experimentalDecorators: true, useDefineForClassFields: false, target: 'ES2022' } } });
  const module = { exports: {} }; Function('module', 'exports', 'require', text)(module, module.exports, require); const typing = module.exports;
  // Strings and comments are told from code in each line by itself.
  const { StandardTokenType: type, MetadataConsts: bits } = typing, kinds = { string: type.String, char: type.String, name: type.String, text: type.String, line: type.Comment, block: type.Comment, doc: type.Comment };
  for (const [language, tokensOf] of [['java', typing.javaTokens], ['sql', line => typing.smartSqlTokens(line, false)]]) typing.TokenizationRegistry.register(language, { getInitialState: () => typing.NullState, tokenizeEncoded(line, _, state) {
    const found = []; let at = 0; const add = (start, kind) => { found.push(start, (1 << bits.LANGUAGEID_OFFSET | kind << bits.TOKEN_TYPE_OFFSET | (kind === type.Other ? bits.BALANCED_BRACKETS_MASK : 0)) >>> 0); };
    for (const { kind, start, end } of tokensOf(line)) if (kinds[kind] !== undefined) { if (start > at || !found.length && start) add(at, type.Other); add(start, kinds[kind]); at = end; } if (at < line.length || !found.length) add(at, type.Other);
    return new typing.EncodedTokenizationResult(new Uint32Array(found), [], state);
  } });
  return typing;
}

/** An editor with the caret where the text has a "|". settings: those of the window by their whole names. */
function openTyping(typing, marked, { language = 'java', settings = {}, tabs = false } = {}) {
  const steps = [], ran = [], listen = () => { const emitter = new typing.Emitter(); return [emitter.event, value => emitter.fire(value)]; }, [onWillType, willType] = listen(), [onDidType, didType] = listen();
  const services = new Map(Object.entries({ languageService: loose({ isRegisteredLanguageId: () => true, languageIdCodec: { encodeLanguageId: () => 1, decodeLanguageId: () => language } }), configurationService: loose({ getValue: key => settings[key] }),
    undoRedoService: { getLastElement: () => steps.at(-1) ?? null, pushElement: step => steps.push(step), canUndo: () => steps.length > 0, undo: () => steps.pop()?.undo(), createSnapshot: () => null } }));
  const made = { createInstance: (Class, ...first) => new Class(...first, ...typing._util.getServiceDependencies(Class).sort((a, b) => a.index - b.index).map(({ id }) => services.get(String(id)) ?? loose())) }; services.set('instantiationService', made);
  const languages = made.createInstance(typing.LanguageConfigurationService); services.set('languageConfigurationService', languages);
  languages.register(language, { brackets: [['{', '}'], ['[', ']'], ['(', ')']], autoClosingPairs: typedPairs({ Comment: 'comment', String: 'string' })[language] });
  const at = marked.indexOf('|'), model = made.createInstance(typing.TextModel, marked.slice(0, at) + marked.slice(at + 1), language, { ...typing.TextModel.DEFAULT_CREATION_OPTIONS, detectIndentation: false, insertSpaces: !tabs }, null), start = model.getPositionAt(at);
  const fontInfo = new typing.FontInfo({ pixelRatio: 1, fontFamily: 'mono', fontWeight: 'normal', fontSize: 13, fontFeatureSettings: '', fontVariationSettings: '', lineHeight: 20, letterSpacing: 0, isMonospace: true, typicalHalfwidthCharacterWidth: 8, typicalFullwidthCharacterWidth: 16, canUseHalfwidthRightwardsArrow: true, spaceWidth: 8, middotWidth: 8, wsmiddotWidth: 8, maxDigitWidth: 8 }, true);
  const around = { memory: null, outerWidth: 1500, outerHeight: 900, fontInfo, extraEditorClassName: '', isDominatedByLongLines: false, viewLineCount: model.getLineCount(), lineNumbersDigitCount: 1, emptySelectionClipboard: true, pixelRatio: 1, tabFocusMode: false, inputMode: 'insert', accessibilitySupport: 0, glyphMarginDecorationLaneCount: 1, editContextSupported: true };
  // As the application sets them (desktop/extension-profile.cjs).
  const given = { autoClosingOvertype: 'always', autoClosingDelete: 'always' }, values = [], options = { get: id => values[id] }; for (const option of typing.editorOptionsRegistry) values[option.id] = option.compute(around, options, option.validate(given[option.name]));
  const breaks = typing.MonospaceLineBreaksComputerFactory.create(options), view = new typing.ViewModel(1, { options, onDidChangeFast: never, onDidChange: never, setModelLineCount() {}, setViewLineCount() {} }, model, breaks, breaks, never, languages, { onDidColorThemeChange: never, getColorTheme: () => ({ type: 'dark' }) }, { setVisibleLines() {} }, { batchChanges: run => run() });
  const editor = { getModel: () => model, getSelections: () => view.getSelections(), getSelection: () => view.getSelection(), getPosition: () => view.getPosition(), hasTextFocus: () => true, _getViewModel: () => view, onWillType, onDidType, onDidDispose: never, revealPosition() {}, pushUndoStop: () => { model.pushStackElement(); return true; },
    executeCommand(source, command) { view.executeCommand(command, source); }, executeCommands(source, commands) { view.executeCommands(commands, source); }, executeEdits(source, edits, end) { view.executeEdits(source, edits, Array.isArray(end) ? () => end : end ?? (() => null), typing.EditSources.unknown({ name: source })); return true; } };
  view.setHasFocus(true); view.setSelections('api', [new typing.Selection(start.lineNumber, start.column, start.lineNumber, start.column)]);
  typing.connectSmartKeys({ editors: { listCodeEditors: () => [editor], onCodeEditorAdd: never }, active: () => editor, setting: key => settings[key], context: () => 'sqlite', run: async command => { ran.push(command); }, on() {}, keep() {} });
  const shown = () => { const text = model.getValue(), caret = model.getOffsetAt(view.getPosition()); return `${text.slice(0, caret)}|${text.slice(caret)}`; };
  return { editor, model, ran, shown, /** Keys, one sign after the other. The colors of the lines are there by then, as they are when somebody types. */ type(signs) { for (const sign of signs) { model.tokenization.forceTokenization(model.getLineCount()); willType(sign); view.type(sign, 'keyboard'); didType(sign); } return shown(); }, /** Ctrl+Z. */ undo() { model.undo(); return shown(); } };
}

module.exports = { loadTyping, openTyping };
