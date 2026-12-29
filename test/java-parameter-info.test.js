'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { files } = require('../desktop/java-parameter-info.cjs');
const { patchSource, patchText } = require('../desktop/command-completion-list.cjs');
const { loadEditorSources, smallPage } = require('./helpers/suggest-list-page');

test('Parameter Info is part of the source build and guards the original widget', () => {
  const text = name => fs.readFileSync(path.join(__dirname, '..', name), 'utf8');
  assert.match(text('desktop/patch-workbench.cjs'), /\[\.\.\.commandListFiles, \.\.\.javaParameterInfo\]\.map/);
  assert.match(text('desktop/workbench/rocketbrainWorkbench.css'), /\.rb-parameter-row \.parameter\.active \{[^}]*font-weight: 700;/);
  for (const file of files) {
    assert.ok(text('scripts/source-patch-manifest.cjs').includes(`'${file.sourcePath}'`));
    assert.throws(() => patchSource(file, 'changed'), /Unexpected original/);
    const anchors = file.edits.map(([before]) => before);
    assert.throws(() => patchText(file, anchors.slice(1).join('\n')), /missing or repeated/);
    assert.throws(() => patchText(file, anchors.concat(anchors[0]).join('\n')), /missing or repeated/);
  }
});

const checkout = process.env.ROCKETBRAIN_CODEOSS_SOURCE;
const signature = (...names) => ({ label: `find(${names.join(', ')}) : int`, parameters: names.map(label => ({ label })) });
const signatures = [signature('int ch'), signature('int ch', 'int start'), signature('String key'), signature('String key', 'int start')];
const help = (activeParameter, activeSignature = 0) => ({ signatures, activeParameter, activeSignature });

test('Parameter Info in the pinned editor', { skip: !checkout && 'Set ROCKETBRAIN_CODEOSS_SOURCE' }, async t => {
  smallPage();
  Object.defineProperty(HTMLElement.prototype, 'innerText', { set(value) { this.textContent = value; } });
  HTMLElement.prototype.getElementsByClassName = function (name) { return this.querySelectorAll(`.${name}`); };
  const { ParameterHintsWidget, ParameterHintsModel, Kind, ContentWidgetPositionPreference: P, Emitter } = await loadEditorSources(checkout, `
    export { ParameterHintsWidget } from '../../parameterHints/browser/parameterHintsWidget.js';
    export { ParameterHintsModel } from '../../parameterHints/browser/parameterHintsModel.js';
    export { SignatureHelpTriggerKind as Kind } from '../../../common/languages.js';
    export { ContentWidgetPositionPreference } from '../../../browser/editorBrowser.js';
    export { Emitter } from '../../../../base/common/event.js';
    export { setUnexpectedErrorHandler } from '../../../../base/common/errors.js';`, files);
  const node = document.createElement('div'), never = new Emitter().event;
  let language = 'java', mode = 'java';
  node.closest = selector => selector === `.monaco-workbench.rb-workbench[data-rocketbrain-mode="${mode}"]` ? node : null;
  const editor = {
    getModel: () => ({ getLanguageId: () => language }), getDomNode: () => node,
    addContentWidget: w => node.append(w.getDomNode()), layoutContentWidget() {},
    getOption: () => ({ fontSize: 13, fontFamily: 'mono', lineHeight: 20 }), getLayoutInfo: () => ({ height: 800 }),
    getPosition: () => ({ lineNumber: 3, column: 20 }), onDidChangeConfiguration: never, onDidLayoutChange: never, onDidChangeCursorSelection: never
  };
  const context = { createKey: () => ({ set() {}, reset() {} }) };
  const widget = new ParameterHintsWidget(editor, {}, context, {});
  t.after(() => widget.dispose());
  widget.show();
  const root = widget.getDomNode(), rows = () => root.querySelectorAll('.rb-parameter-row');
  const active = () => rows().map(row => row.querySelector('.active')?.textContent);
  await t.test('only automatic opening waits for the Java setting, including a retrigger before opening', () => {
    const model = new ParameterHintsModel({ ...editor, getOption: () => ({ enabled: true }),
      onDidBlurEditorWidget: never, onDidChangeModel: never, onDidChangeModelLanguage: never,
      onDidChangeModelContent: never, onDidType: never
    }, { has: () => true, onDidChange: never, ordered: () => [{ signatureHelpTriggerCharacters: ['('] }] });
    const waits = [];
    model.throttledDelayer.trigger = async (_, delay) => { waits.push(delay); };
    try {
      model.onDidType('(');
      node.setAttribute('data-rocketbrainParameterDelay', '325');
      model.onDidType('(');
      model.trigger({ triggerKind: Kind.ContentChange });
      model.trigger({ triggerKind: Kind.Invoke }, 0);
      node.setAttribute('data-rocketbrainParameterDelay', '0');
      model.onDidType('(');
      node.setAttribute('data-rocketbrainParameterDelay', '-1');
      model.onDidType('(');
      language = 'sql'; model.onDidType('(');
      language = 'java'; mode = 'database'; model.onDidType('(');
      mode = 'java';
      assert.deepEqual(waits, [1000, 325, 325, 0, 0, 1000, undefined, undefined]);
    } finally { model.dispose(); }
  });
  await t.test('the caret moves between parameters in all four rows without duplicating the rows', () => {
    widget.render(help(0));
    assert.deepEqual(widget.getPosition().preference, [P.BELOW, P.ABOVE]);
    assert.deepEqual(rows().map(row => row.textContent), ['int ch', 'int ch, int start', 'String key', 'String key, int start']);
    assert.deepEqual(active(), ['int ch', 'int ch', 'String key', 'String key']);
    widget.render(help(1, 3));
    assert.deepEqual(active(), [undefined, 'int start', undefined, 'int start']);
  });
  await t.test('offsets, generics, duplicate names, varargs and per-signature indices', () => {
    const label = 'find(Map<A, B> map, int n)', end = label.indexOf(', int');
    widget.render({ ...help(2), signatures: [
      { label, parameters: [{ label: [5, end] }, { label: 'int n' }], activeParameter: 0, documentation: { value: 'unused' } },
      { ...signature('int', 'int'), activeParameter: 1 }, signature('String... words'), signature(),
      { label, parameters: [{ label: [3, 1000] }] }, signature('<img>', 'int b', 'long c')
    ] });
    assert.deepEqual(active(), ['Map<A, B> map', 'int', 'String... words', undefined, undefined, 'long c']);
    assert.equal(rows()[1].firstChild.textContent, 'int, ');
    assert.equal(rows()[3].textContent, '()');
    assert.equal(rows()[4].textContent, label);
    assert.equal(rows()[5].textContent, '<img>, int b, long c');
    assert.equal(root.querySelector('img'), null);
    assert.equal(root.querySelector('.docs').textContent, '');
  });
  await t.test('changing overload scrolls only far enough to show the selected row', () => {
    widget.render(help(0));
    const body = root.querySelector('.body'), row = rows()[3], moved = [];
    body.style.height = '90px';
    widget.domNodes.scrollbar.setScrollPosition = ({ scrollTop }) => moved.push(scrollTop);
    for (const top of [5, 65, -30]) {
      row.getBoundingClientRect = () => ({ top, height: 35 });
      widget.revealJavaSignature(row);
    }
    assert.deepEqual(moved, [10, -30]);
    body.style.height = '';
  });
  await t.test('other languages and Database mode retain the original label and documentation', () => {
    for ([language, mode] of [['sql', 'java'], ['java', 'database']]) {
      widget.render({ ...help(1, 1), signatures: [signature(), { ...signatures[1], documentation: 'Details' }] });
      assert.deepEqual(widget.getPosition().preference, [P.ABOVE, P.BELOW]);
      assert.equal(root.classList.contains('rb-java-parameters'), false);
      assert.equal(root.querySelector('.code').textContent, signatures[1].label);
      assert.equal(root.querySelector('.docs').textContent, 'Details');
      assert.equal(root.querySelector('.overloads').textContent, '2/2');
    }
    widget.hide();
    assert.equal(widget.getPosition(), null);
  });
});
