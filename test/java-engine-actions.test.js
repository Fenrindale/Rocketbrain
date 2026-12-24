'use strict';

// What the Java engine is asked for Alt+Enter and which of its answers are used (src/java/engine-actions.js).

const assert = require('node:assert/strict');
const test = require('node:test');
const { answerConfiguration, askedContext, offeredActions } = require('../src/java/engine-actions');

const uri = text => ({ toString: () => text.replace('d:', 'd%3A') });

test('the engine learns the indentation of the file, so that its code has no tabs', async () => {
  const stored = { tabSize: 8, indentSize: 'tabSize', insertSpaces: true }, editors = [], vscode = { Uri: { parse: uri }, window: { visibleTextEditors: editors }, workspace: { getConfiguration: (section, scope) => ({ get: name => section === 'editor' && scope.languageId === 'java' ? stored[name] : undefined }) } };
  const ask = (file, given = [null, null, 'kept', null]) => answerConfiguration(vscode, { items: [{ scopeUri: file, section: 'java.format.insertSpaces' }, { scopeUri: file, section: 'java.format.tabSize' }, { section: 'java.other' }, { section: 'java.format.enabled' }] }, 'token', async () => given);
  assert.deepEqual(await ask('file:///d:/A.java'), [true, 8, 'kept', null]); stored.indentSize = 2; assert.deepEqual((await ask()).slice(0, 2), [true, 2]);
  editors.push({ document: { uri: uri('file:///d:/A.java') }, options: { insertSpaces: true, tabSize: 4, indentSize: 3 } }, { document: { uri: uri('file:///d:/B.java') }, options: { insertSpaces: false, tabSize: 4, indentSize: 3 } });
  assert.deepEqual([(await ask('file:///d:/A.java')).slice(0, 2), (await ask('file:///d:/B.java')).slice(0, 2), (await ask('file:///d:/C.java')).slice(0, 2)], [[true, 3], [false, 4], [true, 2]]);
  assert.deepEqual(await ask('file:///d:/A.java', [false, 7, 1, 1]), [false, 7, 1, 1], 'a setting of the user stays'); assert.equal(await ask('x', undefined) === undefined, false); const failed = Error('no'); assert.equal(await answerConfiguration(vscode, { items: [] }, 'token', async () => failed), failed);
});

test('the engine is asked for the fixes of one problem without its neighbours', () => {
  const at = (from, to, code) => ({ code, range: { start: { line: 4, character: from }, end: { line: 4, character: to } } }), call = at(8, 12, 'call'), bracket = at(12, 13, 'bracket'), quiet = at(12, 13, 'quiet'), context = { diagnostics: [call, bracket], only: 'quickfix', triggerKind: 1 };
  const asked = (range, inspections, given = context) => askedContext(inspections, {}, given, range).diagnostics.map(item => item.code), { range } = bracket;
  assert.deepEqual([asked(call.range), asked(range)], [['call'], ['bracket']]); assert.deepEqual(askedContext(undefined, {}, context, range), { diagnostics: [bracket], only: 'quickfix', triggerKind: 1 });
  // The caret, a selection and another line are the range of none of them: everything at the place counts, as for Alt+Enter.
  for (const other of [at(12, 12), at(8, 13), at(9, 12), { range: { start: { line: 3, character: 12 }, end: { line: 3, character: 13 } } }]) assert.equal(askedContext(undefined, {}, context, other.range), context);
  // Two problems with one range go together, and one of the live inspections leaves nothing to ask for, not the fixes of its neighbour.
  const three = { ...context, diagnostics: [call, bracket, quiet] }, inspections = { stands: (_document, item) => item.code === 'quiet' };
  assert.deepEqual([asked(range, undefined, three), asked(range, inspections, three), asked(range, inspections, { ...context, diagnostics: [call, quiet] }), asked(at(12, 12).range, inspections, three)], [['bracket', 'quiet'], ['bracket'], [], ['call', 'bracket']]);
});

test('problems that the live inspections found are not asked twice, and Javadoc comes from the engine only for a field', () => {
  const inspections = { stands: (_document, item) => item.code === '1' }, context = { diagnostics: [{ code: '1' }, { code: '2' }], only: 'only', triggerKind: 1 };
  assert.deepEqual(askedContext(inspections, {}, context), { diagnostics: [{ code: '2' }], only: 'only', triggerKind: 1 }); assert.equal(askedContext(undefined, {}, context), context); const other = { diagnostics: [{ code: '2' }] }; assert.equal(askedContext(inspections, {}, other), other);
  const text = 'class A {\n    private int size = 3;\n    void go() {\n        size++;\n    }\n}\n', document = { getText: () => text, offsetAt: at => at }, titles = (word, ...list) => offeredActions(document, { start: text.indexOf(word) }, list.map(title => ({ title })))?.map(action => action.title);
  assert.deepEqual(titles('size =', 'Add Javadoc comment', 'Other'), ['Add Javadoc comment', 'Other']); assert.deepEqual(titles('go()', "Add Javadoc for 'go'", 'Other'), ['Other']); assert.deepEqual(titles('size++', 'Add Javadoc comment', 'Add Javadoc'), ['Add Javadoc']); assert.equal(offeredActions(document, {}, undefined), undefined);
  // Of two actions with one name the editor keeps the first, so the engine's goes here.
  const kinds = [['Assign parameter to field \'size\'', 'quickassist'], ["Change type of 'size' to 'long'", 'quickassist'], ["Change type of 'size' to 'long'", 'quickfix'], ['Other', 'quickassist']].map(([title, value]) => ({ title, kind: { value } })); assert.deepEqual(offeredActions(document, { start: 0 }, kinds), kinds.slice(2));
});
