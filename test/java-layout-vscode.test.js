'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { fakeDocument, fakeVscode } = require('./helpers/fake-document');
const { engine, layout, skip } = require('./helpers/java-layout-cases');
const { hearEngines } = require('../src/java/engine-client');
const { applyEdits } = require('../src/java/java-layout');
const { DROP, INDENT_ONLY, PREVIEW, createJavaLayouts, registerJavaLayout, smallest, withoutLayouts } = require('../src/java/java-layout-vscode');

// Reformat Code for Java as the window asks for it: which settings count, what is changed in the text, and what goes on without the process.

const SECTION = 'rocketbrain.java.codeStyle', roots = [];
test.after(() => { for (const root of roots) fs.rmSync(root, { recursive: true, force: true }); });
/** A window with one Java file. files: those of its folder. settings: by their whole names. calls: what the layout was asked for, when it isn't the real one. */
function windowOf(text, { files = {}, settings = {}, options, answer, today, isTrusted, name = 'src/a/A.java' } = {}) {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'rb-java-window-'))); roots.push(root);
  for (const [file, own] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true }); fs.writeFileSync(path.join(root, file), own); } fs.mkdirSync(path.join(root, path.dirname(name)), { recursive: true });
  const document = fakeDocument(text, { path: path.join(root, name) }), all = { 'editor.tabSize': 4, 'editor.insertSpaces': true, 'editor.wordWrapColumn': 120, ...settings }, fake = fakeVscode(document, { settings: all, options }), { vscode } = fake, calls = [], said = [], errors = [], formatters = [];
  vscode.workspace.getWorkspaceFolder = () => ({ uri: { fsPath: root } }); vscode.workspace.isTrusted = isTrusted ?? true; let granted; vscode.workspace.onDidGrantWorkspaceTrust = listener => { granted = listener; return { dispose() {} }; };
  const get = vscode.workspace.getConfiguration; vscode.workspace.getConfiguration = (section, scope) => section ? get(section, scope) : { get: key => all[key] };
  vscode.TextEdit = class { constructor(range, newText) { Object.assign(this, { range, newText }); } static setEndOfLine(eol) { return { newEol: eol }; } }; vscode.EndOfLine = { LF: 1, CRLF: 2 }; vscode.window.showErrorMessage = message => { errors.push(message); };
  vscode.languages.registerDocumentFormattingEditProvider = (selector, provider) => { formatters.push(provider); return { dispose() {} }; }; vscode.languages.registerDocumentRangeFormattingEditProvider = (selector, provider) => { formatters.push(provider); return { dispose() {} }; };
  const create = answer ? () => ({ layout: async (given, how) => { calls.push({ text: given, ...how }); return answer(given, how); }, dispose() {} }) : () => ({ layout: (...given) => layout().layout(...given), dispose() {} });
  const given = { engine: () => engine, storage: path.join(root, 'none'), output: { appendLine: line => said.push(line) }, today, create }, laidOut = edits => applyEdits(document.getText(), edits.filter(edit => edit.range).map(edit => ({ start: document.offsetAt(edit.range.start), end: document.offsetAt(edit.range.end), text: edit.newText })));
  return { root, document, vscode, calls, said, errors, formatters, given, laidOut, settings: all, commands: fake.commands, grant: () => { vscode.workspace.isTrusted = true; granted(); } };
}
const whole = (window, how = { tabSize: 4, insertSpaces: true }, token) => createJavaLayouts(window.vscode, window.given).provide(window.document, undefined, how, token);
const RAW = 'class A{\n  int a( int b ){\n    return b;}\n}\n', DONE = 'class A {\n    int a(int b) {\n        return b;\n    }\n}\n';

test('a whole file is laid out by the settings of the page and with the indents of the settings, whatever the editor found in the file', async () => {
  const window = windowOf(RAW, { answer: () => [], settings: { [SECTION]: { BRACE_STYLE: 2, INDENT_SIZE: 7, NOTHING: 1, ALIGN_MULTILINE_PARAMETERS: true }, 'editor.indentSize': 3, 'editor.tabSize': 8, 'editor.wordWrapColumn': 100 } });
  await whole(window, { tabSize: 2, insertSpaces: false }); const [{ text, style, ranges }] = window.calls; assert.equal(text, RAW); assert.equal(ranges, undefined);
  // The indents are settings of the editor; those of the table are left alone.
  assert.deepEqual(style, { RIGHT_MARGIN: 100, TAB_SIZE: 8, INDENT_SIZE: 3, USE_TAB_CHARACTER: false, BRACE_STYLE: 2 });
  window.settings['editor.insertSpaces'] = false; window.settings['editor.indentSize'] = 'tabSize'; window.settings[SECTION] = { RIGHT_MARGIN: 90 }; await whole(window);
  assert.deepEqual(window.calls[1].style, { RIGHT_MARGIN: 90, TAB_SIZE: 8, INDENT_SIZE: 8, USE_TAB_CHARACTER: true });
});

test('parts of a file get the indents that the editor found in it', async () => {
  const window = windowOf(RAW, { answer: () => [], options: { tabSize: 8, indentSize: 2, insertSpaces: true } }), { Position, Range } = window.vscode, layouts = createJavaLayouts(window.vscode, window.given), range = (a, b) => new Range(new Position(a, 0), new Position(b, 0));
  await layouts.provide(window.document, [range(2, 3), range(0, 1)], { tabSize: 2, insertSpaces: true }); assert.deepEqual(window.calls[0].ranges, [[0, 9], [27, 42]]);
  assert.deepEqual(window.calls[0].style, { RIGHT_MARGIN: 120, TAB_SIZE: 8, INDENT_SIZE: 2, USE_TAB_CHARACTER: false });
  // Who chose everything means the file.
  await layouts.provide(window.document, [new Range(new Position(0, 0), new Position(4, 0))], { tabSize: 2, insertSpaces: true }); assert.equal(window.calls[1].ranges, undefined); assert.equal(window.calls[1].style.INDENT_SIZE, 4);
});

test('.editorconfig of the project goes before the settings, with its names of IntelliJ IDEA', async () => {
  const files = { '.editorconfig': 'root = true\n[*]\nindent_size = 3\nmax_line_length = 88 ; as wide as that\nij_java_brace_style = next_line\n[*.java]\nij_java_block_brace_style = next_line\nij_continuation_indent_size = 5\nij_java_align_multiline_parameters = false\n[*.kt]\nindent_size = 7\n',
    'src/a/.editorconfig': '[A.java]\nij_java_align_multiline_parameters = true\nindent_size = 2\n' };
  const window = windowOf(RAW, { files, answer: () => [], settings: { [SECTION]: { BRACE_STYLE: 5, RIGHT_MARGIN: 70, SPACE_BEFORE_COMMA: true } } }); await whole(window);
  assert.deepEqual(window.calls[0].style, { RIGHT_MARGIN: 88, TAB_SIZE: 2, INDENT_SIZE: 2, USE_TAB_CHARACTER: false, SPACE_BEFORE_COMMA: true, BRACE_STYLE: 2, ALIGN_MULTILINE_PARAMETERS: true, CONTINUATION_INDENT_SIZE: 5 });
  // It counts for a part as well, and one that nobody can read counts as not there.
  fs.writeFileSync(path.join(window.root, 'src/a/.editorconfig'), Buffer.from([0xff, 0xfe, 0xff])); await whole(window); assert.equal(window.calls[1].style.BRACE_STYLE, 5); assert.equal(window.calls[1].style.INDENT_SIZE, 4); assert.match(window.said.join('\n'), /\.editorconfig/u);
});

test('.editorconfig counts for a new file whose folder is made with it', async () => {
  const window = windowOf(RAW, { files: { '.editorconfig': 'root = true\n[*.java]\nindent_size = 2\n[src/b/**]\nij_java_method_brace_style = next_line\n' }, answer: () => [] }), layouts = createJavaLayouts(window.vscode, window.given), file = path.join(window.root, 'src/b/c/New.java');
  await layouts.withLayout({ uri: { scheme: 'file', fsPath: file, path: file, toString: () => `file://${file}` }, languageId: 'java' }, [{ start: 0, end: 0, text: 'class New { }\n' }], { before: '', isOwn: true });
  assert.equal(window.calls.length, 1); assert.equal(window.calls[0].style.INDENT_SIZE, 2); assert.equal(window.calls[0].style.METHOD_BRACE_STYLE, 2); assert.deepEqual(window.said, []);
});

test('another line end that .editorconfig wants comes in a step of its own', async () => {
  const files = { '.editorconfig': '[*]\nend_of_line = crlf\n' }, window = windowOf(DONE, { files, answer: () => [] }); assert.deepEqual(await whole(window), [{ newEol: 2 }]);
  const edits = await whole(windowOf(RAW, { files, answer: () => [{ start: 7, end: 7, text: ' ' }] })); assert.equal(edits.length, 1); assert.equal(edits[0].newText, ' ');
});

test('what goes on without the layout: the engine is asked, and somebody hears of it when that is not there either', async () => {
  const fail = () => { throw Error('No engine here.'); }, asked = [], engineEdits = [{ range: {}, newText: 'x' }];
  let window = windowOf(RAW, { answer: fail, today: async (document, range, options) => { asked.push([range, options]); return engineEdits; } }); assert.deepEqual(await whole(window), engineEdits); assert.deepEqual(asked, [[undefined, { tabSize: 4, insertSpaces: true }]]);
  assert.deepEqual(window.errors, []); assert.deepEqual(window.said, ['Layout of Java: No engine here.']);
  window = windowOf(RAW, { answer: fail, today: () => undefined }); assert.deepEqual(await whole(window), []); assert.deepEqual(window.errors, ['No engine here.']);
  // Who asks for it with hearEngines says so in his own words, and nobody else does.
  window = windowOf(RAW, { answer: fail, today: () => undefined }); const heard = await hearEngines(window.document.uri, ['textDocument/formatting'], () => whole(window)); assert.equal(heard.failure, 'No engine here.'); assert.ok(!heard.isAnswered); assert.deepEqual(window.errors, []);
  window = windowOf(RAW, { answer: () => [] }); assert.equal((await hearEngines(window.document.uri, ['textDocument/formatting'], () => whole(window))).isAnswered, true);
});

test('an answer for a text that is no more, or for nobody, is thrown away', async () => {
  let window = windowOf(RAW, { answer: () => { window.document.set('class B {}'); return [{ start: 7, end: 7, text: ' ' }]; } }); assert.equal(await whole(window), undefined);
  window = windowOf(RAW, { answer: (text, { signal }) => new Promise((resolve, reject) => signal.addEventListener('abort', () => reject(signal.reason))), today: () => assert.fail('nobody waits') });
  let stop; const token = { isCancellationRequested: false, onCancellationRequested: listener => { stop = listener; } }, waited = whole(window, undefined, token); await new Promise(resolve => { setImmediate(resolve); }); token.isCancellationRequested = true; stop(); assert.equal(await waited, undefined); assert.deepEqual(window.errors, []);
});

test('nothing is registered before the folder is trusted, and one command shows a text of its own', async () => {
  const window = windowOf(RAW, { isTrusted: false, answer: text => [{ start: 7, end: 7, text: ' ' }] }), own = registerJavaLayout(window.vscode, window.given); assert.equal(own.isOn, false); assert.equal(window.formatters.length, 0);
  assert.equal(await window.commands.get(PREVIEW)('class A{}', { BRACE_STYLE: 2 }), 'class A {}'); assert.deepEqual(window.calls[0].style, { BRACE_STYLE: 2 }); assert.equal(await window.commands.get(PREVIEW)(7), undefined);
  window.grant(); assert.equal(own.isOn, true); assert.equal(window.formatters.length, 2); window.grant(); assert.equal(window.formatters.length, 2);
  assert.equal((await window.formatters[0].provideDocumentFormattingEdits(window.document, { tabSize: 4, insertSpaces: true })).length, 1); own.dispose(); assert.equal(await window.formatters[0].provideDocumentFormattingEdits(window.document, {}), undefined);
});

test('the line breaks go in one layout of the text that was there when the window Reformat File asked for it', async () => {
  const window = windowOf(RAW, { answer: () => [] }), { Position, Range } = window.vscode, own = registerJavaLayout(window.vscode, window.given), drop = window.commands.get(DROP), kept = () => window.calls.at(-1).style.KEEP_LINE_BREAKS, [file, part] = window.formatters, how = { tabSize: 4, insertSpaces: true }; window.vscode.window.activeTextEditor = { document: window.document };
  drop(); await file.provideDocumentFormattingEdits(window.document, how); assert.equal(kept(), false); await file.provideDocumentFormattingEdits(window.document, how); assert.equal(kept(), undefined);
  drop(); await part.provideDocumentRangeFormattingEdits(window.document, new Range(new Position(1, 0), new Position(2, 0)), how); assert.equal(kept(), false);
  drop(); window.document.set(`${RAW}// end\n`); await file.provideDocumentFormattingEdits(window.document, how); assert.equal(kept(), undefined, 'the text has changed since');
  // Nobody asked for a layout: the window takes its word back.
  drop(true); drop(false); await file.provideDocumentFormattingEdits(window.document, how); assert.equal(kept(), undefined, 'nothing had changed');
  window.vscode.window.activeTextEditor = undefined; drop(); await file.provideDocumentFormattingEdits(window.document, how); assert.equal(kept(), undefined); own.dispose();
});

test('a change is as small as it can be and never takes a line end of two signs apart', () => {
  const text = 'a  b\r\n  c', of = (start, end, own) => { const edit = smallest(text, { start, end, text: own }); return [text.slice(edit.start, edit.end), edit.text, edit.start]; };
  assert.deepEqual(of(1, 3, ' '), [' ', '', 2]); assert.deepEqual(of(4, 8, '\r\n    '), ['', '  ', 8]); assert.deepEqual(of(4, 8, '\r\n\r\n  '), ['', '\r\n', 6]); assert.deepEqual(of(4, 8, ' '), ['\r\n ', '', 4]); assert.deepEqual(of(0, 4, 'a  b'), ['', '', 4]);
});

// ----- With the process

test('Reformat Code changes the blanks alone, and what is laid out stays', { skip, timeout: 120_000 }, async () => {
  const window = windowOf(RAW), edits = await whole(window); assert.equal(window.laidOut(edits), DONE); for (const { newText } of edits) assert.equal(newText.trim(), ''); assert.ok(edits.length >= 5);
  window.document.set(DONE); assert.deepEqual(await whole(window), []);
  const other = windowOf(RAW.replaceAll('\n', '\r\n')); assert.equal(other.laidOut(await whole(other)), DONE.replaceAll('\n', '\r\n'));
});

test('who only wants to know the indents gets no line that comes or goes', { skip, timeout: 120_000 }, async () => {
  const text = 'class A {\nint a(int b) {\nif (b > 1) return\n1 + 2;   return b; }\n/** @param b so\n * and   so */ int c;\n}\n', window = windowOf(text, { settings: { [SECTION]: { BRACE_STYLE: 2, IF_BRACE_FORCE: 3, CALL_PARAMETERS_WRAP: 2, KEEP_LINE_BREAKS: false, RIGHT_MARGIN: 20 } } });
  const found = window.laidOut(await whole(window, { tabSize: 2, insertSpaces: true, [INDENT_ONLY]: true })); assert.match(found, /\n  int a\(int b\)/u); assert.match(found, /return\n\s+1 \+ 2;/u); assert.ok(!/if \(b > 1\) \{/u.test(found)); assert.match(found, /and {3}so/u);
});

test('a line that no layout would begin there gets its indent all the same, and the blanks within the lines stay', { skip, timeout: 120_000 }, async () => {
  const code = `class A
{
int a( int  b,
int c )
{
if (b > 1)
{
return b;
}
else
{
return 2;
}
try
{
open( );
}
catch (RuntimeException e)
{
}
finally
{
}
run( b , () ->
{
stop();
}
);
}
}
`, wanted = `class A
{
    int a( int  b,
           int c )
    {
        if (b > 1)
        {
            return b;
        }
        else
        {
            return 2;
        }
        try
        {
            open( );
        }
        catch (RuntimeException e)
        {
        }
        finally
        {
        }
        run( b , () ->
                {
                    stop();
                }
        );
    }
}
`, window = windowOf(code); assert.equal(window.laidOut(await whole(window, { tabSize: 4, insertSpaces: true, [INDENT_ONLY]: true })), wanted);
});

test('new code gets the layout of the page, and what stands around it stays as it is', { skip, timeout: 120_000 }, async () => {
  const text = 'class A {\n    int  old( ){ return 1; }\n}\n', at = text.lastIndexOf('}'), added = '\n    void a(int b) {\n        if (b > 1) return;\n    }\n', given = [{ start: at, end: at, text: added }], options = { tabSize: 4, insertSpaces: true };
  const of = async (style, how) => { const window = windowOf(text, { settings: { [SECTION]: style }, options }), layouts = createJavaLayouts(window.vscode, window.given), { changes, placeOf } = await layouts.withLayout(window.document, given, how); return { after: applyEdits(text, changes), changes, placeOf }; };
  const { after, placeOf } = await of({ METHOD_BRACE_STYLE: 2, SPACE_WITHIN_IF_PARENTHESES: true }), made = applyEdits(text, given);
  assert.equal(after, 'class A {\n    int  old( ){ return 1; }\n\n    void a(int b)\n    {\n        if ( b > 1 ) return;\n    }\n}\n');
  for (const word of ['void a', 'b > 1', 'return;', 'int  old']) assert.equal(placeOf(made.indexOf(word)), after.indexOf(word), word);
  // Code of our own makers is as the usual settings want it: nobody is asked.
  assert.equal((await of({}, { isOwn: true })).changes, given); assert.notEqual((await of({ METHOD_BRACE_STYLE: 2 }, { isOwn: true })).changes, given);
});

test('the empty line in which somebody goes on writing keeps the depth of code there', { skip, timeout: 120_000 }, async () => {
  const text = 'class A {\n    int a;\n}\n', at = text.lastIndexOf('}'), options = { tabSize: 4, insertSpaces: true };
  const of = async (style, marked, isCaret = true) => {
    const window = windowOf(text, { settings: { [SECTION]: style }, options }), layouts = createJavaLayouts(window.vscode, window.given), place = marked.indexOf('|'), given = [{ start: at, end: at, text: marked.replace('|', '') }];
    const { changes, placeOf } = await layouts.withLayout(window.document, given, { isOwn: true, ...isCaret && { caret: at + place } }), after = applyEdits(text, changes), moved = placeOf(at + place); return (after.slice(0, moved) + '|' + after.slice(moved)).slice(at);
  };
  const body = '\n    void go() {\n        |\n    }\n';
  assert.equal(await of({ METHOD_BRACE_STYLE: 2 }, body), '\n    void go()\n    {\n        |\n    }\n}\n');
  // Next line, each shifted: the code stands deeper than the usual settings have it.
  assert.equal(await of({ METHOD_BRACE_STYLE: 4 }, body), '\n    void go()\n        {\n            |\n        }\n}\n');
  assert.equal(await of({ CLASS_BRACE_STYLE: 2 }, '\n    void go(int b) {\n        if (b > 1) {\n            |\n        }\n    }\n'), '\n    void go(int b) {\n        if (b > 1) {\n            |\n        }\n    }\n}\n');
  // Nobody writes there, or the line has code: it is laid out like the others.
  assert.equal(await of({ METHOD_BRACE_STYLE: 2 }, body, false), '\n    void go()\n    {\n|\n    }\n}\n');
  assert.equal(await of({ METHOD_BRACE_STYLE: 2 }, '\n    void go() {\n        |a=1;\n    }\n'), '\n    void go()\n    {\n        |a = 1;\n    }\n}\n');
});

test('Complete Statement keeps the caret after the tabs in a Windows file', { skip, timeout: 120_000 }, async () => {
  const text = 'class Demo {\r\n\tvoid run()\r\n}\r\n', at = text.indexOf('()') + 2;
  const window = windowOf(text, { settings: { [SECTION]: { METHOD_BRACE_STYLE: 2 } }, options: { tabSize: 4, insertSpaces: false } });
  const given = [{ start: at, end: at, text: ' {\r\n\t\t\r\n\t}' }], caret = at + given[0].text.indexOf('\t\t') + 2;
  const { changes, placeOf } = await createJavaLayouts(window.vscode, window.given).withLayout(window.document, given, { isOwn: true, caret });
  const after = applyEdits(text, changes), moved = placeOf(caret);
  assert.equal(after.slice(0, moved) + '|' + after.slice(moved), 'class Demo {\r\n\tvoid run()\r\n\t{\r\n\t\t|\r\n\t}\r\n}\r\n');
});

test('an edit across the temporary caret comment cannot enter the document', async () => {
  const text = 'class A {\n}\n', at = text.indexOf('}'), given = [{ start: at, end: at, text: '    void go() {\n        \n    }\n' }];
  const caret = at + given[0].text.indexOf('\n    }');
  const window = windowOf(text, { answer: marked => {
    assert.equal(marked.slice(caret, caret + 4), '/**/');
    return [{ start: caret - 1, end: caret + 4, text: '/**/ ' }];
  } });
  const { changes, placeOf } = await createJavaLayouts(window.vscode, window.given).withLayout(window.document, given, { caret });
  assert.deepEqual(changes, given);
  assert.equal(placeOf(caret), caret);
  assert.deepEqual(window.said, []);
});

test('no new code, code that nobody can lay out, and one that takes a whole file: they are written as they are', async () => {
  const text = 'class A {\n    int a;\n}\n', of = async (given, answer) => { const window = windowOf(text, { answer }); return (await createJavaLayouts(window.vscode, window.given).withLayout(window.document, given)).changes; }, never = () => assert.fail('asked');
  const name = [{ start: 18, end: 19, text: 'long' }]; assert.equal(await of(name, never), name); const twice = [{ start: 3, end: 9, text: 'a b' }, { start: 5, end: 7, text: 'c d' }]; assert.equal(await of(twice, never), twice);
  const code = [{ start: 21, end: 21, text: 'int b=1;\n' }]; assert.equal(await of(code, () => { throw Error('no'); }), code);
  // Only what lies in the new code is changed.
  assert.deepEqual(await of(code, () => [{ start: 7, end: 8, text: '' }, { start: 26, end: 26, text: ' ' }]), [{ start: 21, end: 21, text: 'int b =1;\n' }]);
});

test('an action of the engine writes its code as the page wants it', async () => {
  const text = 'class A {\n    int a;\n}\n', window = windowOf(text, { answer: () => [{ start: 26, end: 26, text: ' ' }] }), { Position, Range, TextEdit } = window.vscode, uri = window.document.uri, sets = [], edit = new TextEdit(new Range(new Position(2, 0), new Position(2, 0)), 'int b=1;\n');
  const entries = new Map([[uri, [edit]]]), action = { edit: { entries: () => [...entries], set: (key, value) => { sets.push(value); entries.set(key, value); } } }; assert.equal(await createJavaLayouts(window.vscode, window.given).laidAction(action), action);
  assert.equal(sets.length, 2); assert.equal(sets[0], undefined); assert.equal(sets[1][0].newText, 'int b =1;\n'); assert.equal(await createJavaLayouts(window.vscode, window.given).laidAction(undefined), undefined);
});

test('the engine offers no layouts of its own beside ours', () => {
  const of = (...names) => ({ registrations: names.map(name => ({ id: name, method: `textDocument/${name}` })) });
  assert.deepEqual(withoutLayouts(of('formatting', 'hover', 'rangeFormatting', 'rangesFormatting', 'onTypeFormatting')), of('hover', 'onTypeFormatting'));
});
