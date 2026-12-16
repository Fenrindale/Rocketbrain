'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { registerJavaImplementOverride, methodList, singleSourceEdit } =
  require('../src/java/implement-override-vscode');
const { editedText } = require('../src/java/refactoring');

const abstract = Object.freeze({ bindingKey: 'base#run(java.lang.String)', name: 'run',
  parameters: ['String'], unimplemented: true, declaringClass: 'sample.Base', declaringClassType: 'class' });
const concrete = Object.freeze({ bindingKey: 'base#label()', name: 'label',
  parameters: [], unimplemented: false, declaringClass: 'sample.Base', declaringClassType: 'class' });

function fixture() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'rocketbrain-method-ui-'));
  const file = path.join(root, 'Child.java');
  const source = 'package sample; class Child extends Base { }\n';
  fs.writeFileSync(file, source);
  const uri = { scheme: 'file', fsPath: file, authority: '', query: '', fragment: '',
    toString: () => pathToFileURL(file).href };
  const document = { uri, languageId: 'java', version: 1, isDirty: false, isClosed: false,
    text: source, getText() { return this.text; } };
  const handlers = new Map(), calls = [], messages = [];
  let chosen = null, review = 'apply', modifyBeforeReview = false;
  const vscode = {
    ProgressLocation: { Notification: 1 },
    workspace: { isTrusted: true, getWorkspaceFolder: () => ({ uri: { fsPath: root } }) },
    window: { activeTextEditor: { document, selection: { active: { line: 0, character: 22 } } },
      withProgress: async (_options, action) => action({}, { isCancellationRequested: false }),
      showQuickPick: async () => chosen,
      showInformationMessage: async message => { messages.push(message); },
      showErrorMessage: async message => { messages.push(message); } },
    commands: { registerCommand: (name, action) => { handlers.set(name, action); return { dispose() { handlers.delete(name); } }; } }
  };
  const methods = [abstract, concrete];
  const java = {
    requestOverrideMethods: async (method, params) => {
      calls.push({ method, params });
      if (method === 'java/listOverridableMethods') return { type: 'Child', methods };
      const selected = params.overridableMethods;
      const newText = selected.map(item => `\n    @Override public String ${item.name}(${item.parameters.join(', ')}) { return null; }`).join('');
      const lines = document.getText().split('\n');
      const line = lines.findIndex(value => value.includes('}'));
      const character = lines[line].indexOf('}');
      return { changes: { [uri.toString()]: [{ range: { start: { line, character },
        end: { line, character } }, newText }] } };
    },
    refactoring: {
      previewWorkspaceEdit: async (edit, options) => {
        singleSourceEdit(edit, uri.toString());
        await options.validate();
        return { edit, options };
      },
      review: async plan => {
        if (modifyBeforeReview) { document.text += '// late edit'; document.version++; }
        if (review === 'cancel') return { state: 'cancelled' };
        plan.options.preApply();
        document.text = editedText(document.text, plan.edit.changes[uri.toString()]);
        document.version++;
        return { state: 'applied' };
      }
    }
  };
  const api = registerJavaImplementOverride({}, vscode, { java });
  return { root, file, source, document, handlers, calls, messages, methods, java,
    select(method) { chosen = [{ method }]; },
    makeDirty(text) { document.text = text; document.version++; document.isDirty = true; },
    cancelPicker() { chosen = undefined; },
    cancelReview() { review = 'cancel'; },
    changeBeforeReview() { modifyBeforeReview = true; },
    close() { api.dispose(); fs.rmSync(root, { recursive: true, force: true }); } };
}

test('Ctrl+I command selects an inherited abstract overload and applies the generated source edit', async () => {
  const f = fixture();
  try {
    f.select(abstract);
    const result = await f.handlers.get('rocketbrain.java.implementMethods')();
    assert.equal(result.state, 'applied');
    assert.match(f.document.text, /@Override public String run\(String\)/);
    assert.equal(f.calls.filter(call => call.method === 'java/addOverridableMethods').length, 1);
    assert.deepEqual(f.calls.find(call => call.method === 'java/addOverridableMethods').params.overridableMethods, [abstract]);
  } finally { f.close(); }
});

test('the desktop app opens its own windows for both commands', async () => {
  const f = fixture(), ran = [];
  try {
    f.java.refactoringWindows = { run: async kind => { ran.push(kind); } };
    await f.handlers.get('rocketbrain.java.implementMethods')(); await f.handlers.get('rocketbrain.java.overrideMethods')();
    assert.deepEqual(ran, ['implement', 'override']); assert.equal(f.calls.length, 0);
  } finally { f.close(); }
});

test('Ctrl+O command selects inherited concrete method and picker cancellation writes nothing', async () => {
  const f = fixture();
  try {
    f.cancelPicker();
    assert.equal((await f.handlers.get('rocketbrain.java.overrideMethods')()).state, 'cancelled');
    assert.equal(f.document.text, f.source);
    assert.equal(f.calls.some(call => call.method === 'java/addOverridableMethods'), false);
    f.select(concrete);
    assert.equal((await f.handlers.get('rocketbrain.java.overrideMethods')()).state, 'applied');
    assert.match(f.document.text, /@Override public String label\(\)/);
  } finally { f.close(); }
});

test('Implement Methods preserves unsaved Java edits in the active buffer and leaves disk untouched', async () => {
  const f = fixture();
  try {
    const unsaved = '// unsaved user note\n' + f.source;
    f.makeDirty(unsaved);
    f.select(abstract);
    assert.equal((await f.handlers.get('rocketbrain.java.implementMethods')()).state, 'applied');
    assert.ok(f.document.text.startsWith('// unsaved user note\n'));
    assert.match(f.document.text, /@Override public String run\(String\)/);
    assert.equal(f.document.isDirty, true);
    assert.equal(fs.readFileSync(f.file, 'utf8'), f.source);
  } finally { f.close(); }
});

test('review cancellation and late source changes cannot apply generated methods', async () => {
  const first = fixture();
  try {
    first.select(abstract); first.cancelReview();
    assert.equal((await first.handlers.get('rocketbrain.java.implementMethods')()).state, 'cancelled');
    assert.equal(first.document.text, first.source);
  } finally { first.close(); }
  const second = fixture();
  try {
    second.makeDirty('// unsaved user note\n' + second.source);
    second.select(abstract); second.changeBeforeReview();
    assert.equal(await second.handlers.get('rocketbrain.java.implementMethods')(), null);
    assert.doesNotMatch(second.document.text, /@Override/);
    assert.ok(second.document.text.startsWith('// unsaved user note\n'));
    assert.equal(fs.readFileSync(second.file, 'utf8'), second.source);
    assert.match(second.messages.at(-1), /source changed/);
  } finally { second.close(); }
});

test('candidate categories and generated edits reject wrong methods and other files', () => {
  assert.deepEqual(methodList({ type: 'Child', methods: [abstract, concrete] }, 'implement').methods, [abstract]);
  assert.deepEqual(methodList({ type: 'Child', methods: [abstract, concrete] }, 'override').methods, [concrete]);
  assert.throws(() => methodList({ type: 'Child', methods: [abstract, abstract] }, 'implement'), /invalid method/);
  assert.throws(() => singleSourceEdit({ changes: { 'file:///Other.java': [{ range: {}, newText: 'bad' }] } },
    'file:///Child.java'), /current Java file/);
});
