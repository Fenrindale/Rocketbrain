'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { createIntroduce } = require('../src/java/introduce-vscode');
const { changed } = require('../src/java/introduce');
const { duplicateEdits } = require('../src/java/method-duplicates');
const { createRefactoringTools } = require('../src/java/refactoring-flows');
const { offsetAt, pointAt } = require('../src/java/usage-target');
const { loadInplace } = require('./helpers/inplace-editor');
const { heldClock, loadList, smallPage } = require('./helpers/suggest-list-page');
const { twoSides } = require('./helpers/two-sided-editor');

const sample = (eol = '\n') => {
  const fragment = 'x * 3 + 7';
  const file = (one, two, three, generated = '') => [
    'class Lamp {',
    '    String example = "x * 3 + 7";',
    `    int one(int x) { return ${one}; }`,
    `    int two(int x) { return ${two}; }${generated}`,
    `    int three(int y) { return ${three}; }`,
    '    int four(int x) { return x * 3 + 7; }',
    '}', ''
  ].join(eol);
  const before = file('x /*keep*/ * 3 + 7', fragment, 'y*3+7');
  const result = (name, yes = []) => file(yes.includes(0) ? `${name}(x)` : 'x /*keep*/ * 3 + 7', `${name}(x)`, yes.includes(1) ? `${name}(y)` : 'y*3+7',
    `${eol}${eol}    private static int ${name}(int x) { return x * 3 + 7; }`);
  const after = result('extracted', [0, 1]), start = before.indexOf(fragment, before.indexOf('int two'));
  return { before, after, result, start, end: start + fragment.length };
};

const make = ({ before, after, start, end }, state = {}) => {
  const near = after.indexOf('extracted(', after.indexOf(' two('));
  const introduce = createIntroduce({
    engine: async () => null,
    textAfter: async () => ({ after, name: 'extracted', near, plan: { files: [] } })
  });
  return introduce.make('method', { uri: 'file:///Lamp.java', text: before }, [start, end], state);
};

test('only the selected call and declaration participate in naming, including when the selection is in the middle', async () => {
  for (const eol of ['\n', '\r\n']) {
    const data = sample(eol), made = await make(data, { name: 'amount' });
    assert.equal(made.after, data.result('amount'));
    assert.equal(changed(data.before, made.edits), made.after);
    assert.deepEqual(made.names.map(place => made.after.slice(...place)), ['amount', 'amount']);
    assert.equal(made.names[made.used][0], made.after.indexOf('amount(x)'));
    for (const name of ['n', 'calculateAmount']) {
      const pending = duplicateEdits(made, name);
      assert.equal(pending.after, data.result(name));
      assert.deepEqual(pending.edits.map(({ start, end }) => pending.after.slice(start, end)), ['x /*keep*/ * 3 + 7', 'y*3+7']);
      for (const yes of [[], [0], [1], [0, 1]]) assert.equal(changed(pending.after, pending.edits.filter((_, i) => yes.includes(i))), data.result(name, yes));
    }
    const shifted = duplicateEdits(made, 'amount', { after: '  ' + made.after, placeOf: at => at + 2 });
    assert.equal(changed(shifted.after, shifted.edits), '  ' + data.result('amount', [0, 1]));
    assert.equal(duplicateEdits(made, 'amount', { after: made.after.replace('y*3+7', 'y*3+8'), placeOf: at => at }), undefined);
  }
});

test('duplicate statements retain their arguments and only their own semicolons, including reordered parameters', async () => {
  for (const [fragment, replacement, type] of [
    ['a++; b += a; System.out.println(b);', 'extracted(a, b);', 'void'],
    ['return a * b;', 'return extracted(a, b);', 'int'],
    ['int k = a * b; k++;', 'int k = extracted(a, b);', 'int'],
    ['a * b', 'extracted(a, b)', 'int']
  ]) {
    const body = fragment.startsWith('int k') ? `${fragment} return k;` : fragment.endsWith(';') ? fragment : `return ${fragment};`;
    const before = `class A {\n    ${type} one(int a, int b) { ${body} }\n    ${type} two(int a, int b) { ${body} }\n}\n`;
    const start = before.lastIndexOf(fragment), added = `\n    private ${type} extracted(int a, int b) { ${body} }\n`;
    const after = before.replaceAll(fragment, replacement).replace('\n}\n', added + '}\n');
    const made = await make({ before, after, start, end: start + fragment.length }, { name: 'join', parameters: first => first.reverse() });
    const { after: named, edits } = duplicateEdits(made, 'calc');
    assert.ok(named.includes(`one(int a, int b) { ${body} }`), named);
    assert.deepEqual(edits.map(edit => edit.text), [replacement.replace('extracted(a, b)', 'calc(b, a)')]);
    assert.equal(changed(named, edits), after.replaceAll('extracted(a, b)', 'calc(b, a)').replace('extracted(int a, int b)', 'calc(int b, int a)'));
  }
});

test('JDT can remove enclosing parentheses at some or all of the extracted expressions', async () => {
  const body = 'return (x * 2) + ((x * 2)) + x * 2 + f(x * 2);';
  const file = (body, method = '') => `class A {\n    int two(int x) { ${body} }${method}\n}\n`;
  const decl = '\n    private int extracted(int x) { return x * 2; }';
  const before = file(body), call = 'extracted(x)', after = file(`return ${call} + ${call} + ${call} + f(${call});`, decl);
  for (const selection of ['x * 2', '(x * 2)', '((x * 2))']) {
    const start = before.indexOf(selection, before.indexOf('(('));
    const made = await make({ before, after, start, end: start + selection.length }, { name: 'twice' });
    assert.equal(made.after, file(body.replace('((x * 2))', 'twice(x)'), decl).replace('int extracted', 'int twice'));
    const pending = duplicateEdits(made, 'doubleIt');
    assert.deepEqual(pending.edits.map(edit => pending.after.slice(edit.start, edit.end)), ['(x * 2)', 'x * 2', 'x * 2']);
    assert.equal(changed(pending.after, pending.edits), after.replaceAll('extracted', 'doubleIt'));
  }
});

test('qualifiers of generated calls stay with their arguments, and existing calls on another object stay intact', async () => {
  const file = (one, two, method = '') => `class A {
    int one(int x, int y) { return ${one}; }
    int two(int x, int y) { return ${two}; }${method}
    int three(B b) { return b.extracted(1, 2); }
}\n`;
  const before = file('x - y', 'x - y'), start = before.lastIndexOf('x - y');
  const after = file('this.extracted(x, y)', 'extracted(x, y)', '\n    private int extracted(int x, int y) { return x - y; }');
  const made = await make({ before, after, start, end: start + 5 }, { name: 'cost', parameters: first => first.reverse() });
  const decl = '\n    private int cost(int y, int x) { return x - y; }';
  assert.equal(made.after, file('x - y', 'cost(y, x)', decl));
  const pending = duplicateEdits(made, 'amount');
  assert.equal(changed(pending.after, pending.edits), file('this.amount(y, x)', 'amount(y, x)', decl.replace('cost', 'amount')));
});

test('a missing selected call or a change outside the new calls cannot silently edit a different occurrence', async () => {
  const data = sample();
  for (const after of [data.after.replace('two(int x) { return extracted(x)', 'two(int x) { return x * 3 + 7'), data.after.replace('int four', 'int another')]) {
    await assert.rejects(make({ ...data, after }), /cannot be matched/);
  }
});

test('More options uses the final signature for duplicates, checks the document again and writes no unapproved edit', async () => {
  for (const reject of [false, 'version', 'editor', 'content', 'answer', 'closed']) {
    const data = sample(), uri = 'file:///Lamp.java';
    let text = data.before, writeCount = 0;
    const document = { version: 1, uri, getText: () => text, positionAt: at => pointAt(text, at), offsetAt: point => offsetAt(text, point) };
    const editor = { document, selection: { active: pointAt(text, data.start) } };
    const at = { text, editor, document, uri, start: data.start, end: data.end };
    const vscode = { window: { activeTextEditor: editor }, env: { appName: 'Rocketbrain' },
      commands: { executeCommand: async (id, dest, version, step) => {
        assert.equal(id, 'rocketbrain.desktop.writeStep');
        if (!step.changes.length) return true;
        assert.equal(version, document.version);
        assert.equal(step.stopBefore, false); assert.equal(step.isJoined, true);
        assert.equal(step.changes.length, 1);
        const [change] = step.changes;
        const [a, b, c, d] = change.range, position = (line, column) => offsetAt(text, { line: line - 1, character: column - 1 });
        text = changed(text, [{ start: position(a, b), end: position(c, d), text: change.text }]);
        writeCount++; return true;
      } } };
    await createIntroduce({
      place: () => at, settings: () => ({}), keep() {}, vscode,
      engine: async () => null, textAfter: async () => ({ after: data.after, name: 'extracted', near: data.after.indexOf('extracted('), plan: { files: [] } }),
      inplace: async () => ({ action: 'more', name: 'amount', options: [] }),
      ask: async request => {
        assert.equal(request.title, 'Extract Method');
        return { action: 'refactor', values: { name: 'cost', visibility: 'public', static: true, slots: [{ name: 'size', type: 'int', from: 0, on: true }] } };
      },
      write: async plan => {
        const file = plan.files[0]; document.version++;
        text = '\n' + file.after;
        return () => ({ after: text, placeOf: n => n + 1 });
      },
      execute: async (id, request) => {
        assert.equal(id, 'rocketbrain.desktop.refactoring.duplicates');
        assert.deepEqual(request.ranges.map(pair => text.slice(...pair)), ['x /*keep*/ * 3 + 7', 'y*3+7']);
        if (reject === 'version') document.version++;
        if (reject === 'editor') vscode.window.activeTextEditor = { ...editor };
        if (reject === 'content') text += ' ';
        if (reject === 'closed') document.isClosed = true;
        return reject === 'answer' ? [1, 9] : [1];
      }
    }).run('method');
    assert.equal(writeCount, reject ? 0 : 1);
    assert.equal(text, '\n' + data.result('cost', reject ? [] : [1]).replace('private static int cost(int x) { return x', 'public static int cost(int size) { return size') + (reject === 'content' ? ' ' : ''));
  }
});

const checkout = process.env.ROCKETBRAIN_CODEOSS_SOURCE;
test('Ctrl+Alt+M commits reviewed duplicates with the primary extraction as one undo in the pinned editor', { skip: !checkout }, async () => {
  const frame = smallPage(), list = await loadList(checkout, true), connect = await loadInplace();
  const { before, after, start, end, result } = sample();
  for (const chosen of [[0, 1], [1], [], undefined, 'cancel', 'stale']) {
    const clock = heldClock();
    try {
      const page = twoSides({ frame, list, clock }, before.slice(0, start) + '|' + before.slice(start), { more: { workspace: { textDocuments: [] } } });
      const { document, vscode, model } = page;
      vscode.workspace.textDocuments.push(document);
      connect(page, list);
      const request = async (method, params) => {
        if (method !== 'java/getRefactorEdit') return;
        assert.equal(params.command, 'extractMethod');
        assert.equal(offsetAt(before, params.context.range.start), start);
        return { edit: { documentChanges: [{ textDocument: { uri: String(document.uri) }, edits: [{ range: { start: pointAt(before, 0), end: pointAt(before, before.length) }, newText: after }] }] },
          command: { arguments: [{ offset: after.indexOf('extracted(', after.indexOf('int two')), length: 9 }] } };
      };
      const tools = createRefactoringTools(vscode, { request, java: {}, state: new Map() });
      const name = 'total', begin = page.commands.get('rocketbrain.desktop.refactoring.inplace');
      let reviews = 0;
      page.on('rocketbrain.desktop.refactoring.inplace', request => {
        const answer = begin(request);
        assert.equal(model.getValue(), result(request.choices[0]));
        page.type(name);
        page.press(chosen === 'cancel' ? 'Escape' : 'Enter', { does() {} });
        return answer;
      });
      page.on('rocketbrain.desktop.refactoring.duplicates', data => {
        reviews++;
        assert.equal(model.getValue(), result(name));
        assert.equal(data.version, model.getVersionId());
        assert.deepEqual(data.ranges.map(pair => model.getValue().slice(...pair)), ['x /*keep*/ * 3 + 7', 'y*3+7']);
        if (chosen === 'stale') { page.type('a'); return [0, 1]; }
        return chosen;
      });
      const running = createIntroduce(tools).run('method', { text: before, start, end });
      await page.pass(800); await running; await page.pass(60);
      assert.equal(reviews, chosen === 'cancel' ? 0 : 1);
      if (chosen === 'stale') assert.equal(model.getValue(), result('atotal').replace('int atotal', 'int total'));
      else {
        assert.equal(model.getValue(), chosen === 'cancel' ? before : result(name, chosen));
        if (chosen !== 'cancel') { page.undo(); await page.pass(100); assert.equal(model.getValue(), before); }
      }
      tools.dispose();
    } finally { clock.release(); }
  }
});
