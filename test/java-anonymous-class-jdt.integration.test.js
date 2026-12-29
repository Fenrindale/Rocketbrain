'use strict';

// Completing an anonymous class with the real Java engine: its proposals, the import that it sends after the completion and the methods
// that it writes go through src/java/completion-list.js and src/java/anonymous-class.js. Only the editor is played here.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { fileURLToPath, pathToFileURL } = require('node:url');
const { registerAnonymousClass, anonymousChoices, writeAnonymous, fillAnonymous } = require('../src/java/anonymous-class');
const { shapeCompletions } = require('../src/java/completion-list');
const { resolveLaunch, serverSettings } = require('../src/java/runtime');
const { StdioLsp, until } = require('./helpers/stdio-lsp');

const config = process.env.ROCKETBRAIN_JAVA_TEST_CONFIG;
class Position { constructor(line, character) { this.line = line; this.character = character; } }
class Range { constructor(start, end) { this.start = start; this.end = end; } }
class Selection { constructor(anchor, active) { Object.assign(this, { anchor, active, isEmpty: anchor.line === active.line && anchor.character === active.character }); } }
class SnippetString { constructor(value) { this.value = value; } }
class CompletionItem { constructor(label, kind) { this.label = label; this.kind = kind; } }
class CompletionList { constructor(items, isIncomplete) { this.items = items; this.isIncomplete = isIncomplete; } }
const CompletionItemKind = {}; ['Text', 'Method', 'Function', 'Constructor', 'Field', 'Variable', 'Class', 'Interface', 'Module', 'Property', 'Unit', 'Value', 'Enum', 'Keyword', 'Snippet'].forEach((name, index) => { CompletionItemKind[name] = index; CompletionItemKind[index] = name; });

/** An editor over a file that the engine has open. Every change is told to it, as the extension does. */
function editorOf(lsp, uri, marked) {
  let text = marked.replace('|', ''), version = 1, chosen = [marked.indexOf('|'), marked.indexOf('|')]; const heard = new Set();
  const positionAt = offset => { const rows = text.slice(0, offset).split('\n'); return new Position(rows.length - 1, rows.at(-1).length); }, offsetAt = ({ line, character }) => text.split('\n').slice(0, line).reduce((sum, row) => sum + row.length + 1, 0) + character;
  const put = list => {
    for (const item of list.map(item => ({ start: offsetAt(item.range.start), end: offsetAt(item.range.end), text: item.text })).sort((a, b) => b.start - a.start)) { text = text.slice(0, item.start) + item.text + text.slice(item.end); chosen = chosen.map(offset => offset >= item.end ? offset + item.text.length - (item.end - item.start) : offset > item.start ? item.start + item.text.length : offset); }
    lsp.notify('textDocument/didChange', { textDocument: { uri, version: ++version }, contentChanges: [{ text }] }); for (const run of heard) run({ document });
  };
  const document = { languageId: 'java', uri: { scheme: 'file', fsPath: '', toString: () => uri }, isClosed: false, eol: 1, get version() { return version; }, getText: () => text, positionAt, offsetAt };
  const editor = { document, options: { tabSize: 4, insertSpaces: true }, get selection() { return new Selection(positionAt(chosen[0]), positionAt(chosen[1])); }, set selection(value) { chosen = [offsetAt(value.anchor), offsetAt(value.active)]; }, get selections() { return [this.selection]; }, async edit(change) { const list = []; change({ replace: (range, next) => list.push({ range, text: next }) }); put(list); return true; } };
  const show = () => chosen[0] === chosen[1] ? `${text.slice(0, chosen[0])}|${text.slice(chosen[0])}` : `${text.slice(0, chosen[0])}«${text.slice(...chosen)}»${text.slice(chosen[1])}`;
  return { document, editor, put, show, heard };
}

/** What the app has beside this: the commands that write into its window (desktop/workbench/rocketbrainCompletionKeys.ts), and keys. */
function windowOf(vscode, { document, editor, put, heard }) {
  let unseen; const take = () => { if (unseen === undefined) return false; const start = document.positionAt(unseen), end = document.positionAt(unseen + 1); unseen = undefined; put([{ range: new Range(start, end), text: '' }]); return true; }, placed = ([line, column, endLine, endColumn]) => new Range(new Position(line - 1, column - 1), new Position(endLine - 1, endColumn - 1));
  vscode.env = { appName: 'Rocketbrain' }; vscode.workspace.onDidChangeTextDocument = run => { heard.add(run); return { dispose() { heard.delete(run); } }; };
  vscode.commands.registerCommand('rocketbrain.desktop.unseenText', (_, version, line, column, text) => { if (version !== document.version) return false; const place = new Position(line - 1, column - 1); unseen = document.offsetAt(place); put([{ range: new Range(place, place), text }]); return true; }); vscode.commands.registerCommand('rocketbrain.desktop.unseenText.take', take);
  vscode.commands.registerCommand('rocketbrain.desktop.writeStep', (_, version, { changes, select }) => { if (version !== document.version) return false; take(); put(changes.map(({ range, text }) => ({ range: placed(range), text }))); if (select) { const { start, end } = placed(select); editor.selection = new Selection(start, end); } return true; });
  return letter => { take(); const { start, end } = new Range(editor.selection.anchor, editor.selection.active); put([{ range: new Range(start, end), text: letter }]); };
}

test('the engine completes anonymous classes with their methods, whatever the file knows of their type', { skip: !config && 'Set ROCKETBRAIN_JAVA_TEST_CONFIG to a file with the javaHome and the serverPath of the Java engine.', timeout: 420000 }, async t => {
  const { javaHome, serverPath } = JSON.parse(fs.readFileSync(config, 'utf8')), temp = fs.realpathSync.native(os.tmpdir()), root = fs.realpathSync.native(fs.mkdtempSync(path.join(temp, 'rb-anonymous-'))), storage = fs.realpathSync.native(fs.mkdtempSync(path.join(temp, 'rb-anonymous-data-')));
  t.after(() => { for (const folder of [root, storage]) fs.rmSync(folder, { recursive: true, force: true, maxRetries: 8, retryDelay: 250 }); });
  fs.mkdirSync(path.join(root, 'src', 'demo'), { recursive: true }); const first = path.join(root, 'src', 'demo', 'Start.java'); fs.writeFileSync(first, 'package demo;\n\nclass Start {\n}\n');
  fs.writeFileSync(path.join(root, 'src', 'demo', 'Outer.java'), 'package demo;\n\nclass Outer {\n    interface Inner { void run(); }\n}\n');
  fs.writeFileSync(path.join(root, 'src', 'demo', 'Gauge.java'), 'package demo;\n\nabstract class Gauge {\n    Gauge(int size) {}\n    abstract int level();\n}\n');
  fs.writeFileSync(path.join(root, 'src', 'demo', 'Jug.java'), 'package demo;\n\nabstract class Jug {\n    protected abstract String pour(String into, int... cups) throws Exception;\n\n    abstract int left();\n}\n'); fs.writeFileSync(path.join(root, 'src', 'demo', 'Menu.java'), 'package demo;\n\ninterface Menu {\n    java.util.List<String> teas();\n}\n');
  const rootUri = pathToFileURL(root).href, settings = serverSettings([{ name: 'JavaSE-25', path: javaHome, default: true }]), lsp = new StdioLsp(resolveLaunch({ javaHome, serverPath, storagePath: storage }));
  try {
    await lsp.request('initialize', { processId: process.pid, rootUri, workspaceFolders: [{ uri: rootUri, name: 'demo' }], capabilities: { workspace: { workspaceFolders: true, configuration: true }, textDocument: { completion: { completionList: { itemDefaults: ['editRange', 'insertTextFormat'] }, completionItem: { snippetSupport: true, documentationFormat: ['markdown'], insertReplaceSupport: true, labelDetailsSupport: true, resolveSupport: { properties: ['documentation', 'detail', 'additionalTextEdits'] } }, contextSupport: true } } },
      initializationOptions: { bundles: [], workspaceFolders: [rootUri], settings, extendedClientCapabilities: { classFileContentsSupport: true, overrideMethodsPromptSupport: false } } }, 120000);
    lsp.notify('initialized', {}); lsp.notify('workspace/didChangeConfiguration', { settings });
    const java = { projectFiles: { request: (method, params) => lsp.request(method, params, 60000) }, completionProposals: params => lsp.request('textDocument/completion', { ...params, context: { triggerKind: 1 } }, 60000) }; let count = 0;
    const open = marked => { const name = `Kettle${count++}`, file = path.join(root, 'src', 'demo', `${name}.java`), uri = pathToFileURL(file).href, own = marked.replaceAll('Kettle', name); fs.writeFileSync(file, own.replace('|', '')); lsp.notify('textDocument/didOpen', { textDocument: { uri, languageId: 'java', version: 1, text: own.replace('|', '') } }); return { uri, name, ...editorOf(lsp, uri, own) }; };
    const vscodeFor = editor => { const commands = new Map(); return { Position, Range, Selection, SnippetString, CompletionItem, CompletionList, CompletionItemKind, EndOfLine: { LF: 1, CRLF: 2 }, Uri: { parse: value => ({ value: String(value), toString: () => decodeURIComponent(String(value)).toLowerCase().replace(/^file:\/\/\/([a-z]):/u, 'file:///$1:') }) }, window: { activeTextEditor: editor }, workspace: { openTextDocument: async ({ value }) => { const text = fs.readFileSync(fileURLToPath(value), 'utf8'); return { getText: () => text }; } }, commands: { registerCommand: (id, run) => { commands.set(id, run); return { dispose() {} }; }, executeCommand: async (id, ...given) => commands.get(id)?.(...given) } }; };
    const itemsOf = made => java.completionProposals({ textDocument: { uri: made.uri }, position: { ...made.editor.selection.active } });
    /** Basic completion: the first proposal of a name goes in, the command behind it runs, and the import comes when the engine sends it. */
    async function basic(marked, wanted, { isTab = false, typed = '', gap = 30 } = {}) {
      const made = open(marked), vscode = vscodeFor(made.editor), type = typed && windowOf(vscode, made); registerAnonymousClass(vscode, { java });
      const place = ({ line, character }) => new Position(line, character), ranged = ({ start, end }) => new Range(place(start), place(end)), answer = await until(async () => { const found = await itemsOf(made), list = found?.items ?? found ?? []; return list.some(item => item.label.startsWith(wanted)) ? found : undefined; }, 90000);
      const from = new Map(), items = (answer.items ?? answer).map(item => {
        const edit = item.textEdit ?? answer.itemDefaults?.editRange;
        const own = Object.assign(new CompletionItem(item.labelDetails ? { label: item.label, ...item.labelDetails } : item.label, item.kind - 1), {
          sortText: item.sortText, filterText: item.filterText, detail: item.detail,
          insertText: new SnippetString(item.textEdit?.newText ?? item.textEditText ?? item.insertText ?? item.label),
          range: edit?.insert ? { inserting: ranged(edit.insert), replacing: ranged(edit.replace) } : ranged(edit.range ?? edit),
          command: { title: 'Accept', command: 'test.accept', arguments: [null] }
        });
        from.set(own, item); return own;
      });
      const shaped = shapeCompletions(vscode, made.document, made.editor.selection.active, { items, isIncomplete: false }).items, item = shaped.find(one => (one.label.label ?? one.label).startsWith(wanted)); assert.ok(item, wanted);
      if (isTab && wanted === 'Gauge') assert.deepEqual(item.range.inserting.end, made.editor.selection.active);
      const range = item.range.inserting ? item.range[isTab ? 'replacing' : 'inserting'] : item.range, start = made.document.offsetAt(range.start), indent = /^ */u.exec(made.document.getText().slice(made.document.getText().lastIndexOf('\n', start - 1) + 1))[0], body = item.insertText.value.replaceAll('\n', `\n${indent}`).replaceAll('\t', '    '), at = body.indexOf('$0');
      made.put([{ range, text: body.replace('$0', '') }]); const caret = made.document.positionAt(start + (at < 0 ? body.length : at)); made.editor.selection = new Selection(caret, caret);
      const resolving = lsp.request('completionItem/resolve', from.get(item), 60000).then(resolved => { const edits = resolved?.additionalTextEdits ?? []; if (edits.length) made.put(edits.map(edit => ({ range: edit.range, text: edit.newText }))); return edits.length; }), original = item.command.arguments[0];
      const keys = (async () => { for (const letter of typed) { type(letter); await new Promise(done => { setTimeout(done, gap); }); } })();
      await Promise.all([resolving, keys, original?.command ? vscode.commands.executeCommand(original.command, ...original.arguments) : undefined]); return made.show().replaceAll(made.name, 'Kettle');
    }
    async function smart(marked) {
      const made = open(marked), choices = await until(async () => { const found = await anonymousChoices(java, made.editor); return found.length ? found : undefined; }, 60000); await writeAnonymous(vscodeFor(made.editor), java, made.editor, choices[0]); return made.show().replaceAll(made.name, 'Kettle');
    }
    // The names of the parameters come from the sources of the JDK; one without them has names after the types.
    const named = text => text.replaceAll('compare(String s, String s1)', 'compare(String o1, String o2)'), same = async (made, wanted, more) => assert.equal(named(await made), wanted, more);
    const inKettle = (code, head = '') => `package demo;\n\n${head}class Kettle {\n    void boil() {\n        ${code}\n    }\n}\n`, IMPORT = 'import java.util.Comparator;\n\n', compare = '() {\n            @Override\n            public int compare(String o1, String o2) {\n                «return 0;»\n            }\n        }', run = '() {\n            @Override\n            public void run() {\n                |\n            }\n        }';
    await until(async () => (await itemsOf(open(inKettle('Runnable job = new Runn|'))))?.items?.length, 180000);
    await same(basic(inKettle('Runnable job = new Runn|'), 'Runnable'), inKettle(`Runnable job = new Runnable${run}`));
    await same(basic(inKettle('Comparator<String> order = new Compar|;', IMPORT), 'Comparator'), inKettle(`Comparator<String> order = new Comparator<String>${compare};`, IMPORT));
    // The import comes after the completion.
    await same(basic(inKettle('Comparator<String> order = new Compar|'), 'Comparator'), inKettle(`Comparator<String> order = new Comparator<String>${compare}`, IMPORT));
    await same(basic(inKettle('java.util.Comparator<String> order = new Compar|;'), 'Comparator'), inKettle(`java.util.Comparator<String> order = new Comparator<String>${compare};`, IMPORT));
    for (const there of ['Comp|arator<String>();', '|Comparator<String>();']) await same(basic(inKettle(`Comparator<String> order = new ${there}`, IMPORT), 'Comparator', { isTab: true }), inKettle(`Comparator<String> order = new Comparator<String>${compare};`, IMPORT), there);
    await same(basic(inKettle('Comparator<? super String> order = new Comp|;', IMPORT), 'Comparator'), inKettle(`Comparator<? super String> order = new Comparator<String>${compare};`, IMPORT));
    const map = await basic(inKettle('Consumer<Map<String, Integer>> use = new Consu|;', 'import java.util.Map;\nimport java.util.function.Consumer;\n\n'), 'Consumer'); assert.ok(map.includes('new Consumer<Map<String, Integer>>() {\n            @Override\n            public void accept(Map<String, Integer> '), map);
    const list = await basic(inKettle('List<String> names = new Li|;', 'import java.util.List;\n\n'), 'List'); assert.ok([...list.matchAll(/@Override/gu)].length >= 23, list); assert.ok(list.startsWith('package demo;\n\nimport java.util.Collection;\nimport java.util.Iterator;\nimport java.util.List;\nimport java.util.ListIterator;\n\nclass Kettle {'), list); assert.ok(list.endsWith('            }\n        };\n    }\n}\n'), list);
    // Types of the project: an abstract class with its methods as they are declared, and a result whose name means another type in this file.
    await same(basic(inKettle('Jug jug = new Ju|;'), 'Jug'), inKettle('Jug jug = new Jug() {\n            @Override\n            protected String pour(String into, int... cups) throws Exception {\n                «return "";»\n            }\n\n            @Override\n            int left() {\n                return 0;\n            }\n        };'));
    await same(basic(inKettle('List shown = null;\n        Menu menu = new Men|', 'import java.awt.List;\n\n'), 'Menu'), inKettle('List shown = null;\n        Menu menu = new Menu() {\n            @Override\n            public java.util.List<String> teas() {\n                «return java.util.List.of();»\n            }\n        }', 'import java.awt.List;\n\n'));
    // Without its semicolon the engine reads over the class. In a block it answers for the class around, which lacks a method of its own here; behind a return it names no method.
    const idle = code => `package demo;\n\nclass Kettle implements Runnable {\n    Runnable job(boolean now) {\n        ${code}\n    }\n}\n`;
    await same(basic(idle('if (now) {\n            Runnable job = new Runn|\n        }\n        return null;'), 'Runnable'), idle(`if (now) {\n            Runnable job = new Runnable${run.replaceAll('\n', '\n    ')}\n        }\n        return null;`));
    await same(basic(idle('return new Runn|'), 'Runnable'), idle(`return new Runnable${run}`));
    // Who types on at once finds the letters in the first method, whatever the engine makes of them between the braces.
    for (const [typed, gap] of [['int k = 5;', 5], ['int k = 5;', 60], ['go();', 25], ['System.out.println("a");', 15], ['// a', 40], ['int k', 0]]) {
      await same(basic(inKettle('Runnable job = new Runn|'), 'Runnable', { typed, gap }), inKettle(`Runnable job = new Runnable${run.replace('|', `${typed}|`)}`), `${typed}, ${gap} ms`);
      await same(basic(inKettle('Comparator<String> order = new Compar|'), 'Comparator', { typed, gap }), inKettle(`Comparator<String> order = new Comparator<String>${compare.replace('«return 0;»', `${typed}|`)}`, IMPORT), `${typed}, ${gap} ms`);
    }
    // The engine names the T of a class as Kettle.T, and an Entry without its Map and without an import.
    const own = await basic(`package demo;\n\n${IMPORT}class Kettle<T> {\n    Comparator<T> order = new Comp|;\n}\n`, 'Comparator'); assert.match(own, /order = new Comparator<T>\(\) \{\n {8}@Override\n {8}public int compare\(T \w+, T \w+\) \{\n {12}«return 0;»/u);
    const entry = await basic(inKettle('Map.Entry<String, Integer> first = new Ent|;', 'import java.util.Map;\n\n'), 'Entry'); assert.match(entry, /^package demo;\n\nimport java\.util\.Map;\n\nclass[\s\S]*first = new Map\.Entry<String, Integer>\(\) \{\n {12}@Override\n {12}public String getKey\(\) \{\n {16}«return "";»/u);
    // Smart completion brings the import itself, and the semicolon.
    await same(smart(inKettle('Runnable job = new |')), inKettle(`Runnable job = new Runnable${run};`));
    await same(smart(inKettle('Comparator<String> order = new Comp|;')), inKettle(`Comparator<String> order = new Comparator<String>${compare};`, IMPORT));
    await same(smart(inKettle('Comparator<? super String> order = new |;', IMPORT)), inKettle(`Comparator<? super String> order = new Comparator<String>${compare};`, IMPORT));
    await same(smart(inKettle('new Thread(new |);')), inKettle(`new Thread(new Runnable${run});`));
    await same(basic(inKettle('Outer.Inner job = new Outer.Inn|;'), 'Inner'), inKettle(`Outer.Inner job = new Outer.Inner${run};`));
    await same(smart(inKettle('Outer.Inner job = new Outer.Inn|;')), inKettle(`Outer.Inner job = new Outer.Inner${run};`));
    const level = inKettle('Gauge g = new Gauge(3) {\n            @Override\n            int level() {\n                «return 0;»\n            }\n        };');
    await same(basic(inKettle('Gauge g = new Gau|(3);'), 'Gauge'), level);
    await same(smart(inKettle('Gauge g = new Gau|(3);')), level);
    await same(basic(inKettle('Gauge g = new Gau|ge(3);'), 'Gauge', { isTab: true }), level);
    // Enter in the middle inserts an empty constructor before the suffix.
    // Even with that unfinished statement JDT must see the anonymous type.
    for (const suffix of ['ge', 'xyz']) {
      const made = open(inKettle(`Gauge g = new Gauge() {\n            |\n        }${suffix}(3);`)), vscode = vscodeFor(made.editor);
      windowOf(vscode, made);
      assert.equal(await fillAnonymous(vscode, java, made.editor, { name: 'Gauge' }), true, made.show());
      assert.equal(made.show().replaceAll(made.name, 'Kettle'), level.replace('Gauge(3)', 'Gauge()').replace('};', `}${suffix}(3);`));
    }
    const lists = 'import java.util.ArrayList;\nimport java.util.List;\n\n';
    await same(basic(inKettle('new ArrayLis|;', lists), 'ArrayList'), inKettle('new ArrayList<|>();', lists));
    await same(basic(inKettle('List<String> names = new ArrayLis|;', lists), 'ArrayList'), inKettle('List<String> names = new ArrayList<>(|);', lists));
    const job = code => `package demo;\n\nclass Kettle {\n    Runnable job() {\n        ${code}\n    }\n}\n`; await same(smart(job('return new |')), job(`return new Runnable${run};`));
  } finally { await lsp.close(); }
});
