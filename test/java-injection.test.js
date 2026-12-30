'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs'), path = require('node:path');
const { javaLanguages, atLiteral, directiveEdit } = require('../src/injection/java-languages');
const { colors, completions } = require('../src/injection/fragment-tokens');
const { scanJavaSql } = require('../src/db/java-sql-usages');

const jdbc = literal => `import org.springframework.jdbc.core.JdbcTemplate;
class Book {
    void load(JdbcTemplate db) {
        db.execute(${literal});
    }
}`;
const active = source => javaLanguages(source).filter(f => f.language);
const colored = (source, fragment) => [...colors(fragment)].map(({ start, end, kind }) => [source.slice(start, end), kind]);
const apply = (source, change) => source.slice(0, change.start) + change.text + source.slice(change.end);
const offers = (marked, catalog) => {
  const at = marked.indexOf('|'), source = marked.replace('|', '');
  return completions(atLiteral(javaLanguages(source), at), at, catalog);
};

test('Java language directives are placed before the call or initializer and removed without changing the string', () => {
  for (const eol of ['\n', '\r\n']) for (const statement of ['String data = "abc";', 'use("abc");']) {
    const source = ['class A {', '    void f() {', '        ' + statement, '    }', '}'].join(eol);
    const fragment = atLiteral(javaLanguages(source), source.indexOf('abc'));
    const text = apply(source, directiveEdit(fragment, 'JSON', eol));
    assert.equal(text, source.replace(statement, '//language=JSON' + eol + '        ' + statement));
    const [json] = active(text);
    assert.equal(json.language, 'json');
    assert.equal(apply(text, directiveEdit(json)), source);
    assert.equal(directiveEdit(fragment, 'JSON\nbad', eol), undefined);
    assert.equal(atLiteral(javaLanguages(source), source.indexOf('abc') - 1), undefined);
  }
});

test('Spring JDBC, text blocks, literal joins and native repositories use the existing source map', () => {
  const fixture = fs.readFileSync(path.join(__dirname, 'fixtures/spring-boot-app/src/main/java/fixture/boot/SqlUsageProbe.java'), 'utf8');
  const queries = active(fixture);
  assert.ok(queries.length >= 3);
  const physical = scanJavaSql(fixture).fragments.sort((a, b) => a.map[0] - b.map[0]);
  assert.deepEqual(queries.map(({ text, map, ends }) => ({ text, map, ends })),
    physical.map(({ text, map, ends }) => ({ text, map, ends })));
  assert.ok(queries.every(f => f.language === 'sql'));
  const source = jdbc('"SEL" + /* keep */ "ECT title FROM books WHERE n = 1"');
  const [fragment] = active(source);
  assert.deepEqual(colored(source, fragment).slice(0, 4), [['SEL', 'keyword'], ['ECT', 'keyword'], ['title', 'name'], ['FROM', 'keyword']]);
  assert.deepEqual(offers(source.replace('ECT', 'EC|T')), []);
  const block = jdbc('"""\r\n          SELECT a\r\n          /* keep\r\n           lines */ FROM t\r\n          """');
  const shown = colored(block, active(block)[0]);
  assert.deepEqual(shown.filter(([, kind]) => kind === 'comment'), [['/* keep', 'comment'], [' lines */', 'comment']]);
  assert.ok(shown.every(([text]) => !text.includes('\r')));
});

test('the user parameters of a query are shown as such, over the lines and strings it is made of', () => {
  const { patternsFor, readUserParameters } = require('../src/db/parameter-patterns'), usual = more => patternsFor({ ...readUserParameters(() => undefined), ...more }, { place: 'literals', language: 'java' });
  const parameters = (source, patterns = usual()) => active(source).flatMap(fragment => [...colors(fragment, undefined, patterns)]).filter(({ kind }) => kind === 'parameter').map(({ start, end }) => source.slice(start, end));
  assert.deepEqual(parameters(jdbc('"SELECT title FROM books WHERE id = ${id} AND n = #n# AND x = $x.y AND z = %name"')), ['${id}', '#n#', '$x.y', '%name']);
  assert.deepEqual(parameters(jdbc('"SELECT title FROM books WHERE id = $" + "{id} AND n = \'${no}\'"')), ['$', '{id}'], 'not in a text of SQL');
  assert.deepEqual(parameters(jdbc('"SELECT title FROM books WHERE id = ${id}"'), usual({ inLiterals: false }) ?? null), []); assert.deepEqual(parameters(jdbc('"SELECT title FROM books WHERE id = ${id}"'), null), []);
});

test('query completion can start with an empty argument or prefix, without broadening Rename', () => {
  assert.ok(offers(jdbc('"|"')).some(item => item.label === 'SELECT'));
  const prefix = jdbc('"se|"'), source = prefix.replace('|', '');
  assert.equal(scanJavaSql(source).fragments.length, 0);
  const select = offers(prefix).find(item => item.label === 'SELECT');
  assert.equal(select.insertText, 'select');
  assert.equal(source.slice(select.start, select.end), 'se');
  const catalog = { dialect: 'postgresql', database: 'shop', tables: [{ name: 'books', columns: [{ name: 'title', type: 'text' }] }] };
  assert.deepEqual(offers(jdbc('"select b.t| from books b"'), catalog).map(x => x.label), ['title']);
  assert.deepEqual(offers(jdbc('"select \'se|\'"'), catalog), []);
  assert.deepEqual(offers(jdbc('"select /* se| */ 1"'), catalog), []);
  catalog.tables[0].name = 'book "titles"';
  const quoted = offers(jdbc('"select * from bo|"'), catalog)[0];
  assert.equal(JSON.parse(`"${quoted.insertText}"`), '"book ""titles"""');
});

test('unrelated literals, JPQL, string builders and uncertain Java are not automatically treated as SQL', () => {
  for (const text of [jdbc('"select " + column'), jdbc('"select 1"').replace('JdbcTemplate db', 'Other db'),
    'import org.springframework.data.jpa.repository.Query;\ninterface R { @Query("select b from Book b") Book get(); }',
    'class X {\n    String sql = "select 1";\n}', jdbc('"select \\u0022"'), jdbc('"select 1"') + '/*',
    'String previous; //language=SQL\nString data = "select 1";', '/*\n//language=SQL\n*/\nString s = "select id";',
    'x'.repeat(262145) + '\n//language=SQL\nString s = "select 1";']) assert.deepEqual(active(text), []);
  for (const text of ['use("one", "two");', 'first(); use("two");', 'use("one" +\n "two");'])
    assert.equal(atLiteral(javaLanguages(text), text.indexOf('two')), undefined);
});

test('RegExp from java.util.regex.Pattern and manual JSON carry Java escape ranges through completion', () => {
  const regex = 'import java.util.regex.Pattern;\nclass A { Pattern r = Pattern.compile("[a-z]+\\\\d{2}"); }';
  const [pattern] = active(regex);
  assert.equal(pattern.language, 'regex');
  assert.ok(colored(regex, pattern).some(([word, kind]) => word === '\\\\d' && kind === 'escape'));
  assert.equal(active(regex.replace('java.util.regex', 'app')).length, 0);
  assert.equal(active(regex.replace('Pattern.compile', 'java.util.regex.Pattern.compile')).length, 1);
  const escaped = offers(regex.replace('d{2}', '|')).find(row => row.label === '\\d');
  assert.equal(escaped.insertText, '\\\\d');
  assert.equal(escaped.end - escaped.start, 2);
  assert.deepEqual(offers(regex.replace('d{2}', '\\\\|')), []);
  const json = '// language=JSON\nString data = "{\\"a\\": true, \\"b\\": 3}";';
  assert.deepEqual(colored(json, active(json)[0]).filter(([, kind]) => kind === 'property'), [['\\"a\\"', 'property'], ['\\"b\\"', 'property']]);
  assert.deepEqual(offers(json.replace('true', 'tr|')).map(row => row.label), ['true']);
  assert.deepEqual(offers(json.replace('true', '\\"tr|\\"')), []);
  assert.deepEqual(offers(json.replace('true, ', 'true, |')), []);
  assert.deepEqual(offers(json.replace('true', '[true, n|]')).map(row => row.label), ['null']);
  assert.deepEqual(active(regex.replace('Pattern r', 'Fake Pattern; Pattern r')), []);
  const comment = '/* keep\n*/ String t = "abc";';
  assert.equal(atLiteral(javaLanguages(comment), comment.indexOf('abc')), undefined);
});

function host(t, marked) {
  const { registerJavaLanguages } = require('../src/injection/java-vscode');
  const state = { seen: [], opened: [], reads: 0, edits: 0, source: marked.replace('|', ''), decorations: new Map() };
  const doc = { languageId: 'java', uri: { scheme: 'file', toString: () => 'file:///w/Book.java' },
    version: 1, eol: 2, getText: () => state.source, positionAt: x => x, offsetAt: x => x };
  const caret = marked.indexOf('|');
  const editor = { document: doc, selection: { start: caret, active: caret, isEmpty: true },
    setDecorations(type, ranges) { state.decorations.set(type, ranges); },
    async edit(work) {
      work({ replace: ({ start, end }, text) => {
        state.source = state.source.slice(0, start) + text + state.source.slice(end);
        doc.version++;
        editor.selection.active += text.length - (end - start);
        editor.selection.start = editor.selection.active;
        state.edits++;
      } });
      return true;
    } };
  const disposable = () => ({ dispose() {} });
  const workspace = { isTrusted: true, getWorkspaceFolder: () => ({ uri: doc.uri }),
    onDidChangeTextDocument: disposable, onDidGrantWorkspaceTrust: disposable };
  const window = { visibleTextEditors: [editor], activeTextEditor: editor, createTextEditorDecorationType: disposable,
    onDidChangeVisibleTextEditors(redraw) { state.redraw = redraw; return disposable(); } };
  const api = {
    workspace, window, EndOfLine: { CRLF: 2 }, DecorationRangeBehavior: { ClosedClosed: 1 },
    Range: class { constructor(start, end) { this.start = start; this.end = end; } },
    CodeActionKind: { RefactorRewrite: {} }, CodeAction: class { constructor(title) { this.title = title; } },
    CompletionItemKind: { Keyword: 1 }, CompletionItem: class { constructor(label) { this.label = label; } },
    commands: {
      registerCommand(id, run) { state.run = run; return disposable(); },
      async executeCommand(id, request) {
        assert.equal(id, 'rocketbrain.desktop.newListPopup');
        state.seen.push(request);
        return state.answer?.();
      }
    },
    languages: {
      registerCodeActionsProvider(selector, provider) {
        state.actions = (token = {}, context = {}) => provider.provideCodeActions(doc, editor.selection, context, token);
        return disposable();
      },
      registerCompletionItemProvider(selector, provider) {
        state.suggest = (token = {}) => provider.provideCompletionItems(doc, editor.selection.active, token);
        return disposable();
      }
    }
  };
  const subscription = registerJavaLanguages(api, {
    embeddedLanguage: { open(...args) { state.opened.push(args); } },
    catalogSnapshot() { state.reads++; }
  });
  t.after(() => subscription.dispose());
  state.choose = name => state.run(state.actions().find(item => item.title === name).command.arguments[0]);
  return Object.assign(state, { doc, editor, window, workspace });
}

test('Alt+Enter uses a single edit, redraws token colors and edits the decoded value at the current position', async t => {
  const state = host(t, 'class Book {\r\n  String data = "tr|ue";\r\n}');
  const original = state.source;
  assert.equal(state.decorations.size, 0);
  assert.equal(state.suggest(), undefined);
  state.answer = () => 'JSON';
  await state.choose('Inject language or reference');
  const [popup] = state.seen;
  assert.ok(popup.caret && popup.untitled && popup.speedSearch && popup.width === 420);
  assert.deepEqual(popup.rows.map(row => row.id), ['JSON', 'RegExp', 'SQL']);
  assert.equal(state.edits, 1);
  assert.equal(state.source, original.replace('  String', '  //language=JSON\r\n  String'));
  state.redraw();
  const ranges = () => [...state.decorations.values()].flat().map(r => state.source.slice(r.start, r.end));
  assert.deepEqual(ranges(), ['true']);
  assert.deepEqual(state.suggest().map(item => item.label), ['true']);
  assert.equal(state.reads, 0);
  await state.choose('Edit JSON Fragment');
  assert.deepEqual(state.opened, [[state.doc, state.source.indexOf('true') + 2, 'json', { javaDraft: true }]]);
  await state.choose('Uninject language or reference');
  assert.equal(state.edits, 2);
  assert.equal(state.source, original);
  state.redraw();
  assert.deepEqual(ranges(), []);
});

test('cancellation, changed trust, version, selection, closed file or another active editor discard the choice', async t => {
  for (const change of [
    () => undefined, () => 'unknown', s => { s.workspace.isTrusted = false; },
    s => { s.doc.version++; }, s => { s.editor.selection.active++; }, s => { s.editor.selection.isEmpty = false; },
    s => { s.doc.isClosed = true; }, s => { s.window.activeTextEditor = { ...s.editor }; }
  ]) {
    const state = host(t, 'String data = "|";');
    state.answer = () => change(state) ?? (change.length ? 'SQL' : undefined);
    await state.choose('Inject language or reference');
    assert.equal(state.edits, 0);
    assert.equal(state.seen.length, 1);
  }
  const state = host(t, jdbc('"se|"'));
  assert.deepEqual(state.actions({ isCancellationRequested: true }), []);
  assert.deepEqual(state.actions({}, { only: { contains: () => false } }), []);
  assert.equal(state.suggest({ isCancellationRequested: true }), undefined);
  assert.equal(state.reads, 0);
  assert.equal(state.suggest().find(item => item.label === 'SELECT').insertText, 'select');
  assert.equal(state.reads, 1);
  state.workspace.isTrusted = false;
  assert.equal(state.suggest(), undefined);
  assert.deepEqual(state.actions(), []);
  assert.equal(state.reads, 1);
});

test('an unfinished injected Java value opens for repair, with a strict review of its replacement', () => {
  const { inspectEmbedded, replacementFor } = require('../src/db/embedded-language');
  const source = 'String json = "{broken";', offset = source.indexOf('broken');
  assert.throws(() => inspectEmbedded('java', 'json', source, offset), /JSON syntax/);
  const draft = inspectEmbedded('java', 'json', source, offset, undefined, { javaDraft: true });
  assert.equal(draft.text, '{broken');
  assert.throws(() => replacementFor(draft, '{still wrong'), /JSON syntax/);
  assert.equal(replacementFor(draft, '{"name":3}'), '"{\\"name\\":3}"');
  const blank = inspectEmbedded('java', 'sql', '""', 1, undefined, { javaDraft: true });
  assert.throws(() => replacementFor(blank, ' '), /nonempty/);
});
