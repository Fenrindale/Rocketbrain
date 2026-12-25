'use strict';

// Introduce Variable and its like from the list of commands behind a name (src/java/command-completion-vscode.js) to the changed text: the
// list, the refactoring (src/java/refactoring-windows.js), the name that is written in the editor (desktop/workbench/rocketbrainRefactoring.ts) and
// the steps of undo are the real ones. The engine is played with the answers of
// Eclipse JDT 1.63: it finds no value where a name without its semicolon and the next line read as a declaration.

const assert = require('node:assert/strict');
const test = require('node:test');
const { registerJavaCommandCompletion } = require('../src/java/command-completion-vscode');
const { registerJavaPostfixTemplates } = require('../src/java/postfix-templates');
const { registerRefactoringWindows } = require('../src/java/refactoring-windows');
const { offsetAt, pointAt } = require('../src/java/usage-target');
const helper = require('./helpers/java-engine-list');
const { loadInplace } = require('./helpers/inplace-editor');
const { heldClock, loadList, smallPage } = require('./helpers/suggest-list-page');
const { twoSides } = require('./helpers/two-sided-editor');

const checkout = process.env.ROCKETBRAIN_CODEOSS_SOURCE, real = { skip: checkout ? false : 'set ROCKETBRAIN_CODEOSS_SOURCE to a checkout of the pinned Code OSS' };
let made; const sources = () => made ??= (async () => { const frame = smallPage(); return { frame, list: await loadList(checkout, true), inplace: await loadInplace() }; })();
const later = time => new Promise(done => { setTimeout(done, time); }), none = { dispose() {} };
const wrapped = (code, below = 'below++;') => `class Lamp {\n    void glow(String name, int below) {\n        ${code}\n        ${below}\n    }\n}\n`;
class MarkdownString { constructor() { this.value = ''; } appendCodeblock(code) { this.value += code; return this; } appendText(words) { this.value += words; return this; } }

/**
 * A row of the list is taken behind the text of an editor. name: what is written for the new thing, or nothing when Escape ends it. keys: what is
 * pressed behind Enter, as [time, key]. atName: the keys at the name instead of the two. type: that of the value. Answers the text with the caret, the messages, and what the engine was asked.
 */
async function taken(marked, label, { name, type = 'String', keys = [], atName, isApp = true, thinking = 40, isRefused = false, offers = [] } = {}) {
  const { frame, list, inplace } = await sources(), clock = heldClock(), hints = [], asked = [], providers = [];
  try {
    const page = twoSides({ list, frame, clock }, marked, { appName: isApp ? 'Rocketbrain' : 'another editor', more: {
      CompletionItemKind: { ...helper.vscode.CompletionItemKind, Event: 22, Snippet: 26 }, MarkdownString, CodeActionKind: {}, WorkspaceEdit: class {}, workspace: { textDocuments: [] },
      languages: { registerCompletionItemProvider: (_, provider) => { providers.push(provider); return none; }, registerCodeActionsProvider: () => none } } }), { vscode, document, model, editor: window } = page;
    vscode.workspace.textDocuments.push(document); vscode.Uri.parse = () => document.uri; inplace(page, list); page.on('rocketbrain.desktop.refactoring.hint', ({ message }) => { hints.push(message); return true; });
    // Who writes the name begins a moment after it is chosen, and types nothing when a letter came first. Undo and Escape go to the name as well.
    const begin = page.commands.get('rocketbrain.desktop.refactoring.inplace'), press = key => { if (key === 'Undo') page.undo(); else if (key === 'Backspace') page.backspace(); else if (key === 'Enter' || key === 'Escape') page.press(key, { does() {} }); else if (key.length === 1) page.type(key); else page.press(key); };
    page.on('rocketbrain.desktop.refactoring.inplace', request => { const answer = begin(request), own = model.getVersionId(); if (own !== request.version) void later(60).then(() => { if (atName) { for (const key of atName) press(key); return; } if (name && model.getVersionId() === own) page.type(name); press(name ? 'Enter' : 'Escape'); }); return answer; });
    const request = async (method, { command, context }) => {
      if (method !== 'java/getRefactorEdit') return null; const text = document.getText(), from = offsetAt(text, context.range.start), to = offsetAt(text, context.range.end), value = text.slice(from, to), isEnded = text[to] === ';'; asked.push([command, value, text.slice(to, text.indexOf('\n', to))]); await later(thinking);
      if (!isEnded && /^\w+$/u.test(value) && /^\s*[a-z]\w*(?:\+\+| =|\.)/u.test(text.slice(to)) || command === 'extractVariableAllOccurrence' || isRefused) return null;
      const place = (start, end = start) => ({ start: pointAt(text, start), end: pointAt(text, end) }), answer = (edits, offset, length) => ({ edit: { changes: { x: edits } }, command: { arguments: [{ offset, length }] } }), stop = to + Number(isEnded), behind = text.indexOf('\n    }', to) + 6;
      if (command === 'extractVariable') return answer([{ range: place(from, stop), newText: `${type} string = ${value};` }], from + type.length + 1, 6);
      return answer([{ range: place(from, to), newText: `extracted(${value})` }, { range: place(behind), newText: `\n\n    private String extracted(String ${value}) {\n        return ${value};\n    }` }], from, 9);
    };
    // What Alt+Enter has for the place, and the change of the one that is taken, which the extension makes as one of the workspace (src/inspections/java-live.js): the answer comes a while behind it.
    vscode.commands.registerCommand('rocketbrain.java.placeOffers', async () => ({ offers })); vscode.commands.registerCommand('rocketbrain.java.inspections.live', async ({ offer }) => { await vscode.window.activeTextEditor.edit(builder => { for (const [start, end, words] of offer.edits) builder.replace({ start: document.positionAt(start), end: document.positionAt(end) }, words); }); await later(30); });
    const java = { projectFiles: { request } }; if (isApp) for (const [id, kind] of [['extractVariable', 'variable'], ['extractMethod', 'method']]) vscode.commands.registerCommand(`rocketbrain.java.${id}`, () => java.refactoringWindows.run(kind));
    if (isApp) java.refactoringWindows = registerRefactoringWindows(vscode, { java, request, usages: { describe: async () => undefined, scopes: async () => [], filesOf: async () => () => true, words: async () => [] }, state: new Map() });
    else for (const [id, command] of [['extractVariable', 'extractVariable'], ['extractMethod', 'extractMethod']]) vscode.commands.registerCommand(`rocketbrain.java.${id}`, async () => { const text = document.getText(), { start, end } = vscode.window.activeTextEditor.selection; await request('java/getRefactorEdit', { command, context: { range: { start: pointAt(text, document.offsetAt(start)), end: pointAt(text, document.offsetAt(end)) } } }); });
    const part = registerJavaCommandCompletion(vscode, { java }); registerJavaPostfixTemplates(vscode, { commands: part }); await page.pass(20);
    const answers = Promise.all(providers.map(provider => provider.provideCompletionItems(document, vscode.window.activeTextEditor.selection.active, {}))); await page.pass(700);
    const item = (await answers).flatMap(answer => answer?.items ?? answer ?? []).find(row => (row.label.label ?? row.label) === label); assert.ok(item, label);
    // The list takes the dots and the letters away with one step, and then runs what stands behind the row.
    const range = ({ start, end }) => ({ startLineNumber: start.line + 1, startColumn: start.character + 1, endLineNumber: end.line + 1, endColumn: end.character + 1 }); window.pushUndoStop(); window.executeEdits('list', [...item.additionalTextEdits.map(edit => ({ range: range(edit.range), text: '' })), { range: range(item.range), text: '' }]); window.pushUndoStop(); const bare = page.shown();
    const run = page.run(item.command.command, ...item.command.arguments); let time = 0; for (const [when, key] of keys) { await page.pass(when - time); time = when; press(key); } for (let left = 40, isOver = false; ; left--) { run.finally(() => { isOver = true; }).catch(() => {}); await page.pass(200); if (isOver) break; assert.ok(left, 'the command ends'); }
    return { shown: page.shown(), hints, asked, bare, page };
  } finally { clock.release(); }
}

test('a variable is introduced for a name whatever the next line begins with', real, async () => {
  for (const below of ['below++;', 'below = 2;', 'System.out.println(below);', 'int other = 1;', 'if (below > 1) below++;', '}']) for (const typed of ['.var', '..introduce var']) {
    const { shown, hints, asked } = await taken(wrapped(`name${typed}|`, below), 'Introduce variable', { name: 'text' }), what = `${typed} above ${below}`;
    assert.deepEqual(hints, [], what); assert.equal(shown, wrapped('String text| = name;', below), what); assert.deepEqual(asked[0].slice(1), ['name', ';'], what);
  }
  for (const [code, value] of [['name.trim()', 'name.trim()'], ['"a"', '"a"']]) assert.equal((await taken(wrapped(`${code}..introduce var|`), 'Introduce variable', { name: 'text' })).shown, wrapped(`String text| = ${value};`), code);
  // A statement that has its semicolon keeps the one.
  assert.equal((await taken(wrapped('name.var|;'), 'Introduce variable', { name: 'text' })).shown, wrapped('String text| = name;'));
  const shown = await taken(wrapped('name..extract m|'), 'Extract method', { name: 'shown' }); assert.equal(shown.shown.replace('|', ''), wrapped('shown(name);').replace(/\}\n$/u, '\n    private String shown(String name) {\n        return name;\n    }\n}\n')); assert.deepEqual(shown.hints, []);
});

test('the new line keeps its semicolon and is one step of undo', real, async () => {
  // Nobody has typed the semicolon, so no step shows it, whatever was done at the name.
  const steps = async (marked, label, more) => { const { shown, page } = await taken(wrapped(marked), label, more), seen = [shown]; while (page.steps.length) { page.undo(); seen.push(page.shown()); } return seen.map(text => text.split('\n')[2].trim()); };
  assert.deepEqual(await steps('name.var|', 'Introduce variable', { name: 'text' }), ['String text| = name;', 'name.var|']); assert.deepEqual(await steps('name.extractM|', 'Extract method', { name: 'shown' }), ['|shown(name);', 'name.extractM|']);
  for (const atName of [['Escape'], ['x', 'Escape'], ['1', 'Enter'], ['Undo'], ['x', 'Undo', 'Undo']]) assert.deepEqual(await steps('name.var|', 'Introduce variable', { atName }), ['name|', 'name.var|'], `${atName}`);
  assert.deepEqual(await steps('name.var|;', 'Introduce variable', { atName: ['Escape'] }), ['name|;', 'name.var|;'], 'the own semicolon stays');
  // The value is the beginning of the type, so the new line reads as if somebody had typed on behind the value.
  for (const [value, type] of [['i', 'int'], ['c', 'char'], ['d', 'double'], ['name', 'String']]) {
    const body = code => wrapped(code).replace('String name', `${type} ${value}`), { shown, page } = await taken(body(`${value}.var|`), 'Introduce variable', { type, name: 'text' }); assert.equal(shown, body(`${type} text| = ${value};`)); page.undo(); assert.equal(page.text(), body(`${value}.var`), 'no semicolon that nobody has typed');
  }
});

test('the semicolon goes again when nothing was introduced', real, async () => {
  const left = await taken(wrapped('name.var|'), 'Introduce variable'); assert.equal(left.shown, wrapped('name|')); assert.deepEqual(left.hints, []);
  const refused = await taken(wrapped('name.var|'), 'Introduce variable', { isRefused: true }); assert.equal(refused.shown, wrapped('name|')); assert.equal(refused.hints.length, 1);
  // No step of undo is left for it.
  refused.page.undo(); assert.equal(refused.page.text(), wrapped('name.var'));
  // Whatever is done with the line or above it while the engine thinks.
  for (const isRefused of [true, false]) for (const [pressed, code, below = 'below++;'] of [[['Backspace'], 'nam'], [['Backspace', 'Backspace', 'x'], 'nax'], [['.', 'x'], 'name.x'], [['End', '/', '/'], 'name;//'], [['ArrowDown', 'x', 'ArrowUp', 'ArrowUp', 'y'], 'name', 'belox++;']]) {
    const { shown } = await taken(wrapped('name.var|'), 'Introduce variable', { isRefused, thinking: 300, keys: pressed.map((key, index) => [60 + index * 20, key]) }), rows = shown.replace('|', '').split('\n').map(row => row.trim()); assert.equal(rows[2], code, `${isRefused}, ${pressed}`);
  }
  const above = await taken(wrapped('name.var|'), 'Introduce variable', { isRefused: true, thinking: 200, keys: [[60, 'ArrowUp'], [80, 'z']] }); assert.equal(above.shown, wrapped('name').replace('glow', 'gloz|w'));
  // Who goes on in the next line meanwhile finds none behind the name either.
  for (const isRefused of [true, false]) for (const when of [60, 100]) for (const more of ['', 'x']) {
    const { shown } = await taken(wrapped('name.var|'), 'Introduce variable', { isRefused, thinking: 200, keys: [[when, 'ArrowDown'], ...more ? [[when + 20, more]] : []] }); if (isRefused || !more) assert.equal(shown.replace('|', ''), wrapped('name', `belo${more}w++;`), `${isRefused}, ${when}, ${more}`);
  }
});

test('a letter that comes while the engine thinks takes no code away', real, async () => {
  const seen = new Set();
  for (let when = 0; when <= 200; when += 5) {
    const { shown, hints } = await taken(wrapped('name.var|'), 'Introduce variable', { name: 'text', keys: [[when, 'x']] }); assert.ok(hints.length <= 1, `${when}`);
    // It stands where the caret was. The refactoring is over, and says so; the name is written only when the letter came behind that.
    assert.ok([wrapped('namex|'), wrapped('String x| = name;'), wrapped('String textx| = name;')].includes(shown), `${when}: ${shown}`); seen.add(hints.length);
  }
  assert.deepEqual([...seen].sort(), [0, 1]);
});

test('the semicolon goes also where somebody types on at once', real, async () => {
  for (const isRefused of [true, false]) for (const gap of [12, 40]) for (let from = 0; from <= 90; from += 10) {
    // Behind a refusal, or around the Escape at the name. What comes before the Escape is written into the name and goes with it.
    const { shown } = await taken(wrapped('name.var|'), 'Introduce variable', { isRefused, keys: [...'.trim()'].map((sign, index) => [(isRefused ? from : 150 + from) + index * gap, sign]) }), code = shown.split('\n')[2].trim(); assert.equal(shown, wrapped(code)); assert.ok(code.startsWith('name') && (isRefused ? ['.trim()|'] : ['.trim()|', 'trim()|', 'rim()|', 'im()|', 'm()|', '()|']).includes(code.slice(4)), `${isRefused}, a letter every ${gap} ms from ${from}: ${code}`);
  }
});

test('letters behind a chosen intention stand together, wherever the caret goes with it', real, async () => {
  const bare = wrapped('String text = name;'), start = bare.indexOf(' = name;'), offers = [{ title: 'Split into declaration and assignment', edits: [[start, start + 8, ';\n        text = name;']] }], marked = wrapped('String text = name..split|;'), done = wrapped('String text|;\n        text = name;');
  assert.equal((await taken(marked, offers[0].title, { offers })).shown, done);
  for (let from = 0; from <= 90; from += 3) {
    const { shown } = await taken(marked, offers[0].title, { offers, keys: [[from, 'a'], [from + 11, 'b']] }), text = shown.replace('|', ''); assert.ok(shown.includes('ab|'), `from ${from}: ${shown}`); assert.ok([bare, done.replace('|', '')].includes(text.replace('ab', '')), `from ${from}: ${shown}`);
  }
});

test('in another editor than the app the code is chosen, and gets its semicolon as well', real, async () => {
  const { shown, asked } = await taken(wrapped('name.var|'), 'Introduce variable', { isApp: false }); assert.deepEqual(asked, [['extractVariable', 'name', ';']]); assert.equal(shown, wrapped('«name»'));
});
