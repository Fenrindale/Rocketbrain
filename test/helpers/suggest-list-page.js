'use strict';

// The suggestion list of Code OSS, its own sources with or without our patch (desktop/command-completion-list.cjs), on as much of a page as
// it needs: elements in a tree, classes, attributes, events and frames. Nothing is laid out; an element is as large as its style says, and
// only the numbers and the code beside them are as wide as both. For what a chosen row does to the text there is an editor as well, with
// the text model, the view model and the suggest controller of the same sources.

const fs = require('node:fs');
const path = require('node:path');
const esbuild = require('esbuild');
const { files, patchSource } = require('../../desktop/command-completion-list.cjs');

/** Makes the globals of a page. Answers what runs everything that waits for the next frame. */
function smallPage() {
  const frames = []; let document;
  class Target {
    constructor() { this.listeners = []; } addEventListener(type, run) { this.listeners.push([type, run]); } removeEventListener(type, run) { this.listeners = this.listeners.filter(([kind, own]) => kind !== type || own !== run); }
    dispatchEvent(event) { event.target ??= this; for (let at = this; at; at = at.parentNode ?? null) for (const [type, run] of [...at.listeners ?? []]) if (type === event.type) typeof run === 'function' ? run.call(at, event) : run.handleEvent(event); return true; }
  }
  class Node extends Target {
    constructor(name) { super(); this.nodeName = name; this.childNodes = []; this.parentNode = null; }
    get ownerDocument() { return document; } get parentElement() { return this.parentNode instanceof HTMLElement ? this.parentNode : null; } get firstChild() { return this.childNodes[0] ?? null; } get children() { return this.childNodes.filter(node => node instanceof HTMLElement); }
    getRootNode() { return document; } contains(node) { for (let at = node; at; at = at.parentNode) if (at === this) return true; return false; }
    insertBefore(node, before) { node.remove(); this.childNodes.splice(before ? this.childNodes.indexOf(before) : this.childNodes.length, 0, node); node.parentNode = this; return node; } appendChild(node) { return this.insertBefore(node, null); } append(...nodes) { for (const node of nodes) this.appendChild(node instanceof Node ? node : new Text(node)); }
    remove() { if (this.parentNode) this.parentNode.childNodes.splice(this.parentNode.childNodes.indexOf(this), 1); this.parentNode = null; } removeChild(node) { node.remove(); return node; } replaceChildren(...nodes) { for (const node of [...this.childNodes]) node.remove(); this.append(...nodes); }
    get textContent() { return this.childNodes.map(node => node.textContent).join(''); } set textContent(value) { this.replaceChildren(...value ? [value] : []); }
  }
  class Text extends Node { constructor(value) { super('#text'); this.data = String(value); } get textContent() { return this.data; } }
  class HTMLElement extends Node {
    constructor(name) {
      super(name.toUpperCase()); this.tagName = this.nodeName; this.nodeType = this.ELEMENT_NODE = 1; this.attributes = new Map(); this.style = Object.defineProperties({}, { setProperty: { value(key, value) { this[key] = value; } }, removeProperty: { value(key) { delete this[key]; } } });
      this.dataset = new Proxy({}, { get: (_, key) => this.getAttribute(`data-${String(key)}`) ?? undefined }); const all = () => this.className.split(/\s+/u).filter(Boolean), write = names => { this.className = [...new Set(names)].join(' '); };
      this.classList = { add: (...names) => write([...all(), ...names]), remove: (...names) => write(all().filter(name => !names.includes(name))), contains: name => all().includes(name), toggle: (name, isOn = !all().includes(name)) => { write(isOn ? [...all(), name] : all().filter(own => own !== name)); return isOn; } };
    }
    get className() { return this.getAttribute('class') ?? ''; } set className(value) { this.setAttribute('class', value); } set id(value) { this.setAttribute('id', value); } getAttribute(name) { return this.attributes.get(name) ?? null; } setAttribute(name, value) { this.attributes.set(name, String(value)); } removeAttribute(name) { this.attributes.delete(name); } hasAttribute(name) { return this.attributes.has(name); }
    matches(wanted) { if (wanted.includes(',')) return wanted.split(',').some(one => this.matches(one.trim())); const [, tag, rest] = /^([\w-]*)(.*)$/u.exec(wanted); return (!tag || tag.toUpperCase() === this.tagName) && [...rest.matchAll(/\.([\w-]+)|\[([\w-]+)\]/gu)].every(([, name, attribute]) => name ? this.classList.contains(name) : this.hasAttribute(attribute)); }
    querySelectorAll(wanted) { return this.children.flatMap(child => [...child.matches(wanted) ? [child] : [], ...child.querySelectorAll(wanted)]); } querySelector(wanted) { return this.querySelectorAll(wanted)[0] ?? null; }
    get offsetHeight() { return parseFloat(this.style.height) || 0; } get offsetWidth() { return parseFloat(this.style.width) || (this.classList.contains('rocketbrain-command-code') ? this.children.reduce((sum, child) => sum + child.offsetWidth, 0) : 0); } get clientHeight() { return this.offsetHeight || this.children.reduce((sum, child) => sum + child.clientHeight, 0); } get clientWidth() { return this.offsetWidth; } get scrollHeight() { return this.clientHeight; } get scrollWidth() { return this.offsetWidth; }
    getBoundingClientRect() { return { top: 0, left: 0, width: this.offsetWidth, height: this.offsetHeight }; } focus() { document.activeElement = this; } blur() {}
  }
  document = Object.assign(new Node('#document'), { nodeType: 9, createElement: name => new HTMLElement(name), createTextNode: value => new Text(value), hasFocus: () => true, defaultView: globalThis }); document.head = new HTMLElement('head'); document.body = new HTMLElement('body'); document.append(document.head, document.body); Object.assign(document.body.style, { width: '1600px', height: '1000px' });
  const page = new Target(), given = { document, window: globalThis, HTMLElement, Node, location: { href: 'https://page.test/' }, customElements: { define() {}, get() {} }, addEventListener: page.addEventListener.bind(page), removeEventListener: page.removeEventListener.bind(page), innerWidth: 1600, innerHeight: 1000, scrollX: 0, scrollY: 0, devicePixelRatio: 1, matchMedia: () => ({ matches: false, addEventListener() {} }), requestAnimationFrame: run => frames.push(run), cancelAnimationFrame() {},
    getComputedStyle: element => ({ ...element.style, getPropertyValue: name => element.style[name] ?? '' }) };
  for (const [name, value] of Object.entries(given)) Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
  return () => { for (const run of frames.splice(0)) run(0); };
}

const folder = 'src/vs/editor/contrib/suggest/browser/';
// What the list has around it: the embedded editor, the icons and the buttons below it.
const stubs = { 'embeddedCodeEditorWidget.js': 'export class EmbeddedCodeEditorWidget {}', 'symbolIcons.js': '', 'codiconStyles.js': '', 'suggestWidgetStatus.js': 'export class SuggestWidgetStatus { constructor(node) { this.element = document.createElement("div"); node.append(this.element); } show() {} hide() {} }' };

/** What went wrong inside a frame or an event, where nobody waits for it. */
const errors = [];

const workbench = path.join(__dirname, '..', '..', 'desktop', 'workbench');
/** Bundle editor modules from the pinned checkout without modifying it. */
async function loadEditorSources(checkout, contents, patches) {
  const root = path.resolve(checkout), patched = new Map(patches.map(file => [path.join(root, file.sourcePath), file])), code = {
    name: 'code-oss', setup(build) {
      // The keys of the completion popup are a module of the workbench: two folders above it are the sources of Code OSS.
      build.onResolve({ filter: /^\.\.\/\.\.\// }, args => path.dirname(args.importer) === workbench ? { path: path.join(root, 'src/vs', args.path.slice(6)).replace(/\.js$/u, '.ts') } : undefined);
      build.onResolve({ filter: /^\./ }, args => { const name = path.posix.basename(args.path); return name in stubs || name.endsWith('.css') ? { path: name, namespace: 'stub' } : { path: path.resolve(args.resolveDir, args.path).replace(/\.js$/u, file => fs.existsSync(path.resolve(args.resolveDir, args.path)) ? file : '.ts') }; });
      build.onLoad({ filter: /.*/, namespace: 'stub' }, args => ({ contents: stubs[args.path] ?? '', loader: 'js' }));
      build.onLoad({ filter: /[\\/](suggest|parameterHints)[\\/]browser[\\/].*\.ts$/ }, args => { const file = patched.get(path.normalize(args.path)), text = fs.readFileSync(args.path, 'utf8'); return { contents: file ? patchSource(file, text) : text, loader: 'ts' }; });
    }
  };
  const { outputFiles: [{ text }] } = await esbuild.build({ stdin: { contents, resolveDir: path.join(root, folder), loader: 'ts' }, bundle: true, write: false, format: 'cjs', platform: 'node', logLevel: 'silent', plugins: [code], tsconfigRaw: { compilerOptions: { experimentalDecorators: true, useDefineForClassFields: false, target: 'ES2022' } } });
  const module = { exports: {} }; Function('module', 'exports', 'require', text)(module, module.exports, require); module.exports.setUnexpectedErrorHandler(error => errors.push(error)); return module.exports;
}

/** The modules of the list out of a checkout of Code OSS. */
async function loadList(checkout, isPatched) {
  const contents = `export { CompletionModel } from './completionModel.js'; export { CompletionItem } from './suggest.js'; export { SuggestWidget } from './suggestWidget.js'; export { WordDistance } from './wordDistance.js'; export { EditorOption } from '../../../common/config/editorOptions.js'; export { CommitCharacterController } from './suggestCommitCharacters.js'; export { Emitter } from '../../../../base/common/event.js'; export { setUnexpectedErrorHandler } from '../../../../base/common/errors.js'; export { MarkdownString } from '../../../../base/common/htmlContent.js';
    export { SuggestController } from './suggestController.js'; export { SnippetController2 } from '../../snippet/browser/snippetController2.js'; export { TextModel } from '../../../common/model/textModel.js'; export { ViewModel } from '../../../common/viewModel/viewModelImpl.js'; export { MonospaceLineBreaksComputerFactory } from '../../../common/viewModel/monospaceLineBreaksComputer.js'; export { OutgoingViewModelEventKind } from '../../../common/viewModelEventDispatcher.js'; export { EditSources, TextModelEditSource } from '../../../common/textModelEditSource.js'; export { Selection } from '../../../common/core/selection.js'; export { DeleteOperations } from '../../../common/cursor/cursorDeleteOperations.js';
    export { editorOptionsRegistry } from '../../../common/config/editorOptions.js'; export { FontInfo } from '../../../common/config/fontInfo.js'; export { LanguageConfigurationService } from '../../../common/languages/languageConfigurationRegistry.js'; export { LanguageFeatureRegistry } from '../../../common/languageFeatureRegistry.js'; export { _util } from '../../../../platform/instantiation/common/instantiation.js'; export { observableValue } from '../../../../base/common/observable.js'; export { UndoRedoService } from '../../../../platform/undoRedo/common/undoRedoService.js'; export { setInlineCompletionsControllerGetter } from '../../inlineCompletions/browser/controller/common.js'; export { connectCompletionKeys } from ${JSON.stringify(path.join(workbench, 'rocketbrainCompletionKeys.ts'))};`;
  return loadEditorSources(checkout, contents, isPatched ? files : []);
}

/** One editor with a list. isWanted: the user has the window beside the list open for every row; size: the size the user gave the list. */
function openList(list, frame, { isWanted = false, size, options: own = {} } = {}) {
  const O = list.EditorOption, fontInfo = { lineHeight: 24, fontSize: 13, typicalHalfwidthCharacterWidth: 7.8, getMassagedFontFamily: () => 'mono' }, suggest = { showStatusBar: true, showIcons: true, showInlineDetails: true, filterGraceful: true, ...own }, options = { [O.suggest]: suggest, [O.fontInfo]: fontInfo, [O.acceptSuggestionOnCommitCharacter]: true };
  const listen = () => { const emitter = new list.Emitter(); return [emitter.event, value => emitter.fire(value)]; }, [onWillType, willType] = listen(), never = listen()[0], node = document.createElement('div'); document.body.append(node); node.style.width = '1500px';
  let line = '', column = 1; const windows = new Set(), log = [], writes = [], chosen = [], kept = new Map([...isWanted ? [['expandSuggestionDocs', true]] : [], ...size ? [['suggestWidget.size/x/false', JSON.stringify(size)]] : []]);
  const editor = { getEditorType: () => 'x', getOption: id => options[id], getOptions: () => ({ get: id => options[id] }), getPosition: () => ({ lineNumber: 1, column }), hasModel: () => true, getModel: () => ({ getLineContent: () => line }), getDomNode: () => node, getScrolledVisiblePosition: () => ({ top: 100, left: 50, height: 24 }), getLayoutInfo: () => ({ width: 1500 }), onDidChangeCursorSelection: never, onDidChangeConfiguration: never, onMouseDown: never, onWillType, focus() {}, setAriaOptions() {}, applyFontInfo(element) { element.style.width = '35px'; },
    addContentWidget: widget => node.append(widget.getDomNode()), layoutContentWidget() {}, addOverlayWidget: widget => { windows.add(widget); node.append(widget.getDomNode()); log.push('open'); }, removeOverlayWidget: widget => { windows.delete(widget); widget.getDomNode().remove(); log.push('close'); }, layoutOverlayWidget() {} };
  const storage = { get: key => kept.get(key), getBoolean: (key, _, other) => kept.get(key) ?? other, store: (key, value) => { writes.push([key, value]); kept.set(key, value); } }, context = { createKey: (_, value) => ({ set() {}, reset() {}, get: () => value }) }, theme = { getColorTheme: () => ({ type: 'dark' }), getFileIconTheme: () => ({}) };
  // Markdown with paragraphs and blocks of Java, a line 24 high and a sign 8 wide. Words go on in the next line at the end of the window.
  // The code gets its colors and the font of the editor a moment later.
  const markdown = { count: 0, render({ value }, { asyncRenderCallback }) { this.count++; const element = document.createElement('div'); for (const [, code, text] of value.matchAll(/```java\S*\n([\s\S]*?)\n```|([^`]+)/gu)) { const part = document.createElement('div'), lines = (code ?? text).split('\n'); part.textContent = code ?? text; part.style.height = `${lines.length * 24}px`; if (!code) Object.defineProperty(part.style, 'height', { get: () => { let at = part; while (at && !at.classList.contains('suggest-details')) at = at.parentElement; return `${Math.ceil(text.length * 8 / (at?.offsetWidth || 330)) * 24}px`; } }); if (code) { const width = Math.max(...lines.map(own => own.length)); part.setAttribute('data-code', '1'); part.style.width = `${width * 5}px`; setTimeout(() => { part.style.width = `${width * 8}px`; asyncRenderCallback(); }, 1); } element.append(part); } return { element, dispose() {} }; } };
  const made = { createInstance: (Class, ...first) => new Class(...first, ...Class.length === 3 && first.length === 1 ? [theme, markdown] : first.length === 1 ? [{}, {}, theme] : []) }, widget = new list.SuggestWidget(editor, storage, context, theme, made); widget.onDidSelect(({ item }) => chosen.push(item.textLabel)); let isShown = false;
  const page = {
    widget, editor, writes, log, chosen, markdown, willType, write(text) { line = text; column = text.length + 1; },
    /** Rows whose text begins at a column, or at the caret. isAsked: who gave the row wants to be asked again at the next letter. */
    items: rows => rows.map(({ label, sort = typeof label === 'string' ? label : label.label, filter, from = column, kind = 0, docs, signs, resolve, isAsked = false }) => new list.CompletionItem({ lineNumber: 1, column }, { label, sortText: sort, filterText: filter, kind, insertText: '', commitCharacters: signs, documentation: docs && { value: docs }, range: { startLineNumber: 1, endLineNumber: 1, startColumn: from, endColumn: column } }, { suggestions: [], incomplete: isAsked }, resolve ? { resolveCompletionItem: resolve } : {})),
    model: (items, snippets = 'inline') => new list.CompletionModel(items, column, { leadingLineContent: line, characterCountDelta: 0 }, list.WordDistance.None, suggest, snippets),
    async show(model, isUnfocused = false) { if (!isShown) widget.showTriggered(true, 50); isShown = true; widget.showSuggestions(model, 0, false, true, isUnfocused); await page.rest(); }, hide() { isShown = false; widget.hideWidget(); },
    /** Until nothing waits for an answer or a frame. */
    async rest() { for (let round = 0; round < 4; round++) { await new Promise(done => setTimeout(done, 1)); frame(); } if (errors.length) throw errors.splice(0)[0]; },
    rows: () => widget.element.domNode.querySelectorAll('.monaco-list-row').sort((a, b) => a.dataset.index - b.dataset.index), chosenRow: () => widget.getFocusedItem()?.item.textLabel, beside: () => [...windows][0]?.getDomNode().querySelector('.docs').textContent, window: () => [...windows][0]?.getDomNode()
  };
  return page;
}

/** A service that knows nothing: its events never come and its questions have no answer, but for what `own` says. */
const never = () => ({ dispose() {} }), loose = (own = {}) => new Proxy(own, { get: (_, key) => key in own ? own[key] : typeof key !== 'string' || key === 'then' ? undefined : /^on[A-Z]/u.test(key) ? never : () => undefined });

/**
 * One editor for the suggest controller of Code OSS: its own text model, view model, snippets, list and controller around a text, the caret
 * where the text has a "|". Ours is only what an editor widget does between them: it hands the keys to the view model and its events on.
 * Quotes and braces are closed as in Java. The steps of undo are those of Code OSS as well, and `steps` has the ones that are left. providers: who is asked for rows. The test holds the
 * clock: tick lets that much time pass for the list and for who is asked, and nothing here waits for a real one. settings: those of the
 * window, by their whole names. language: what the text is written in. editorOptions: options of the editor by their names, where they are
 * not as Code OSS has them. inline: who writes grey text behind the caret.
 */
function openEditor(list, frame, marked, providers, tick, { settings = {}, language = 'java', editorOptions = {}, inline = [] } = {}) {
  const undoing = new list.UndoRedoService(loose(), loose()), ran = [], parts = new Map(), listen = () => { const emitter = new list.Emitter(); return [emitter.event, value => emitter.fire(value)]; }, features = new Proxy({}, { get: (own, key) => own[key] ??= new list.LanguageFeatureRegistry() });
  const context = { createKey: (_, value) => ({ set(next) { value = next; }, reset() { value = undefined; }, get: () => value }), getContextKeyValue: () => undefined, onDidChangeContext: never, bufferChangeEvents: run => run() }, theme = { onDidColorThemeChange: never, getColorTheme: () => ({ type: 'dark' }), getFileIconTheme: () => ({}) };
  // The services by the names their users ask for them.
  const services = new Map(Object.entries({ contextKeyService: context, themeService: theme, ILanguageFeaturesService: features, configurationService: loose({ getValue: key => settings[key] }), languageService: loose({ isRegisteredLanguageId: () => true, languageIdCodec: { encodeLanguageId: () => 1, decodeLanguageId: () => 'java' } }),
    undoRedoService: undoing, storageService: { get: () => undefined, getBoolean: (_, __, other) => other },
    ISuggestMemories: { memorize() {}, select: () => 0 }, commandService: { executeCommand: async (...call) => { ran.push(call); } }, environmentService: { isBuilt: true } }));
  const made = { createInstance: (Class, ...first) => new Class(...first, ...list._util.getServiceDependencies(Class).sort((a, b) => a.index - b.index).map(({ id }) => services.get(String(id)) ?? loose())) }; services.set('instantiationService', made);
  const languages = made.createInstance(list.LanguageConfigurationService); services.set('languageConfigurationService', languages); languages.register('java', { brackets: [['{', '}'], ['(', ')']], autoClosingPairs: [{ open: '{', close: '}' }, { open: '(', close: ')' }, { open: "'", close: "'", notIn: ['string', 'comment'] }] });
  const at = marked.indexOf('|'), model = made.createInstance(list.TextModel, marked.slice(0, at) + marked.slice(at + 1), language, list.TextModel.DEFAULT_CREATION_OPTIONS, null), start = model.getPositionAt(at);
  // Every option of the editor as it is without settings, for a font of which each sign is 8 wide.
  const fontInfo = new list.FontInfo({ pixelRatio: 1, fontFamily: 'mono', fontWeight: 'normal', fontSize: 13, fontFeatureSettings: '', fontVariationSettings: '', lineHeight: 24, letterSpacing: 0, isMonospace: true, typicalHalfwidthCharacterWidth: 8, typicalFullwidthCharacterWidth: 16, canUseHalfwidthRightwardsArrow: true, spaceWidth: 8, middotWidth: 8, wsmiddotWidth: 8, maxDigitWidth: 8 }, true);
  const around = { memory: null, outerWidth: 1500, outerHeight: 900, fontInfo, extraEditorClassName: '', isDominatedByLongLines: false, viewLineCount: model.getLineCount(), lineNumbersDigitCount: 1, emptySelectionClipboard: true, pixelRatio: 1, tabFocusMode: false, inputMode: 'insert', accessibilitySupport: 0, glyphMarginDecorationLaneCount: 1, editContextSupported: true };
  const values = [], options = { get: id => values[id] }; for (const option of list.editorOptionsRegistry) values[option.id] = option.compute(around, options, option.validate(editorOptions[option.name]));
  const breaks = list.MonospaceLineBreaksComputerFactory.create(options), view = new list.ViewModel(1, { options, onDidChangeFast: never, onDidChange: never, setModelLineCount() {}, setViewLineCount() {} }, model, breaks, breaks, never, languages, theme, { setVisibleLines() {} }, { batchChanges: run => run() });
  const [onDidChangeCursorSelection, selected] = listen(), [onDidChangeCursorPosition, moved] = listen(), [onDidChangeModelContent, changed] = listen(), [onWillType, willType] = listen(), [onDidType, didType] = listen(), kinds = list.OutgoingViewModelEventKind;
  view.onEvent(event => {
    if (event.kind === kinds.ModelContentChanged) changed(event.event); if (event.kind !== kinds.CursorStateChanged) return; const { selections: [selection, ...secondarySelections], modelVersionId, oldSelections, oldModelVersionId, source, reason } = event;
    moved({ position: selection.getPosition(), secondaryPositions: secondarySelections.map(other => other.getPosition()), reason, source }); selected({ selection, secondarySelections, modelVersionId, oldSelections, oldModelVersionId, source, reason });
  });
  const node = document.createElement('div'); document.body.append(node); node.style.width = '1500px'; const sourceOf = source => source instanceof list.TextModelEditSource ? [source.metadata.source, source] : [source, list.EditSources.unknown({ name: source })];
  const editor = { getModel: () => model, hasModel: () => true, getPosition: () => view.getPosition(), getSelection: () => view.getSelection(), getSelections: () => view.getSelections(), getOption: id => values[id], getOptions: () => options, getDomNode: () => node, getContribution: id => parts.get(id) ?? null, hasWidgetFocus: () => true, focus() {},
    onDidChangeModel: never, onDidChangeModelLanguage: never, onDidChangeConfiguration: never, onDidDispose: never, onDidCompositionStart: never, onDidCompositionEnd: never, onDidBlurEditorWidget: never, onMouseDown: never, onDidChangeCursorSelection, onDidChangeCursorPosition, onDidChangeModelContent, onWillType, onDidType,
    pushUndoStop: () => { model.pushStackElement(); return true; }, executeEdits(source, edits, end) { view.executeEdits(sourceOf(source)[0], edits, !end ? () => null : Array.isArray(end) ? () => end : end, sourceOf(source)[1]); return true; }, trigger(source, handler, { text }) { if (handler !== 'type') throw Error(`The test editor does not know ${handler}`); willType(text); view.type(text, source); didType(text); },
    changeDecorations: run => model.changeDecorations(run), removeDecorations: ids => { model.deltaDecorations(ids, []); }, invokeWithinContext: run => run({ get: id => services.get(String(id)) ?? loose() }), revealRange() {}, revealPosition() {}, getScrollTop: () => 0, getContentHeight: () => 0,
    getEditorType: () => 'x', getScrolledVisiblePosition: () => ({ top: 100, left: 50, height: 24 }), setAriaOptions() {}, addContentWidget: widget => node.append(widget.getDomNode()), layoutContentWidget() {}, addOverlayWidget: widget => node.append(widget.getDomNode()), removeOverlayWidget: widget => widget.getDomNode().remove(), layoutOverlayWidget() {} };
  // With the focus Undo puts the caret back where it was, as in an editor that is typed in.
  view.setHasFocus(true); view.setSelections('api', [new list.Selection(start.lineNumber, start.column, start.lineNumber, start.column)]); parts.set(list.SnippetController2.ID, made.createInstance(list.SnippetController2, editor)); const controller = made.createInstance(list.SuggestController, editor); parts.set(list.SuggestController.ID, controller); for (const provider of providers) features.completionProvider.register('*', provider); for (const provider of inline) features.inlineCompletionsProvider.register('*', provider);
  const page = {
    controller, editor, model, ran, get steps() { return undoing.getElements(model.uri).past; },
    /** Keys, one sign after the other. */
    type(signs) { for (const text of signs) editor.trigger('keyboard', 'type', { text }); },
    /** The Backspace key, which takes a quote that the editor closed along with the one before it. */
    backspace() {
      const [isStep, commands] = list.DeleteOperations.deleteLeft(view.getPrevEditOperationType(), view.cursorConfig, model, view.getSelections(), view.getCursorAutoClosedCharacters());
      if (isStep) editor.pushUndoStop(); view.executeCommands(commands, 'deleteLeft'); view.setPrevEditOperationType(2);
    },
    /** The Left key so many times, or the Right key where the number is negative. */
    left(count = 1) { const { lineNumber, column } = view.getPosition(); view.setSelections('keyboard', [new list.Selection(lineNumber, column - count, lineNumber, column - count)], 3); },
    /** The line of the caret with the caret in it, and the whole text. */
    line: () => { const { lineNumber, column } = view.getPosition(), now = model.getLineContent(lineNumber); return `${now.slice(0, column - 1)}|${now.slice(column - 1)}`; }, text: () => model.getValue(),
    rows: () => controller.widget.value.element.domNode.querySelectorAll('.monaco-list-row').sort((a, b) => a.dataset.index - b.dataset.index).map(row => row.querySelectorAll('.left')[0].textContent),
    /** What the list shows: nothing (hidden), that it waits, that there is nothing, or its rows (open). */
    state: () => ['hidden', 'loading', 'empty', 'open', 'frozen', 'details'][controller.widget.value._state],
    /** Ctrl+Space and Escape. */
    ask() { controller.triggerSuggest(); }, escape() { controller.cancelSuggestWidget(); },
    /** Enter or Tab on the chosen row, and Undo. */
    accept(isTab = false) { controller.acceptSelectedSuggestion(true, false, isTab); }, undo() { model.undo(); },
    /** Until nothing goes on that waits for no clock. */
    async rest() { for (let round = 0; round < 4; round++) { await new Promise(done => setImmediate(done)); frame(); } if (errors.length) throw errors.splice(0)[0]; },
    /** Lets time pass, in steps shorter than any wait in it: so much of it, or until something holds. The limit only ends a test in which that never comes. */
    async pass(time) { for (await page.rest(); time > 0; time -= 5) { tick(5); await page.rest(); } },
    async until(holds) { for (let time = 0; !holds(); time += 5) { if (time > 20000) throw Error(`This never came: ${holds}`); tick(5); await page.rest(); } }
  };
  return page;
}

/**
 * The time of a test: setTimeout and Date stand still until tick lets some of it pass, and what is due then runs in its order. With the
 * timers of node:test one that is set without a time never comes and can hold up the others, and Code OSS sets such ones.
 */
function heldClock() {
  let now = Date.now(), count = 0; const timers = new Map(), { setTimeout: set, clearTimeout: clear, Date: RealDate } = globalThis;
  globalThis.setTimeout = (run, wait = 0, ...args) => { timers.set(++count, { at: now + Math.max(0, Number(wait) || 0), run, args }); return count; }; globalThis.clearTimeout = key => { timers.delete(key); };
  globalThis.Date = class extends RealDate { constructor(...args) { if (args.length) super(...args); else super(now); } static now() { return now; } };
  return {
    tick(time) { for (const end = now + time; ; ) { const due = [...timers].filter(([, { at }]) => at <= end).sort(([one, a], [other, b]) => a.at - b.at || one - other)[0]; if (!due) { now = end; return; } const [key, { at, run, args }] = due; timers.delete(key); now = Math.max(now, at); run(...args); } },
    release() { Object.assign(globalThis, { setTimeout: set, clearTimeout: clear, Date: RealDate }); }
  };
}

module.exports = { heldClock, loadEditorSources, loadList, openEditor, openList, smallPage };
