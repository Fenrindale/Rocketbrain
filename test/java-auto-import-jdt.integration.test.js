'use strict';

// What the page Auto Import tells the real Java engine (src/java/auto-import.js, docs/desktop-05580-auto-import.md): classes that are left out and static members that are offered count
// at once, without a new start of the engine, and a class name that a dot follows has its imports as well.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { pathToFileURL } = require('node:url');
const { engineFilters, engineStatics, isShownStatic, staticMembers } = require('../src/java/auto-import');
const { importCandidates, kindOf } = require('../src/java/import-hint-vscode');
const { resolveLaunch, serverSettings } = require('../src/java/runtime');
const { StdioLsp, until } = require('./helpers/stdio-lsp');

const config = process.env.ROCKETBRAIN_JAVA_TEST_CONFIG;

test('the engine leaves out classes and offers static members as the settings say, without a new start', { skip: !config && 'Set ROCKETBRAIN_JAVA_TEST_CONFIG to a file with the javaHome and the serverPath of the Java engine.', timeout: 420000 }, async t => {
  const { javaHome, serverPath } = JSON.parse(fs.readFileSync(config, 'utf8')), temp = fs.realpathSync.native(os.tmpdir()), root = fs.realpathSync.native(fs.mkdtempSync(path.join(temp, 'rb-auto-import-'))), storage = fs.realpathSync.native(fs.mkdtempSync(path.join(temp, 'rb-auto-import-data-')));
  t.after(() => { for (const folder of [root, storage]) fs.rmSync(folder, { recursive: true, force: true, maxRetries: 8, retryDelay: 250 }); });
  const folder = path.join(root, 'src', 'demo'); fs.mkdirSync(folder, { recursive: true }); fs.writeFileSync(path.join(folder, 'Start.java'), 'package demo;\n\nclass Start {\n}\n');
  const settingsOf = (excluded, favorites) => serverSettings([{ name: 'JavaSE-25', path: javaHome, default: true }], { filteredTypes: engineFilters(excluded), favoriteStaticMembers: engineStatics(staticMembers(favorites)) });
  const rootUri = pathToFileURL(root).href, lsp = new StdioLsp(resolveLaunch({ javaHome, serverPath, storagePath: storage }));
  try {
    await lsp.request('initialize', { processId: process.pid, rootUri, workspaceFolders: [{ uri: rootUri, name: 'demo' }], capabilities: { workspace: { workspaceFolders: true, configuration: true }, textDocument: { publishDiagnostics: {}, codeAction: { codeActionLiteralSupport: { codeActionKind: { valueSet: ['quickfix'] } } }, completion: { completionItem: { snippetSupport: true, labelDetailsSupport: true, resolveSupport: { properties: ['documentation', 'additionalTextEdits'] } }, contextSupport: true } } },
      initializationOptions: { bundles: [], workspaceFolders: [rootUri], settings: settingsOf([], []), extendedClientCapabilities: { classFileContentsSupport: true } } }, 120000);
    lsp.notify('initialized', {}); const tell = (excluded, favorites) => lsp.notify('workspace/didChangeConfiguration', { settings: settingsOf(excluded, favorites) }); tell([], []);
    let count = 0;
    const open = marked => { const name = `Cup${count++}`, file = path.join(folder, `${name}.java`), uri = pathToFileURL(file).href, text = `package demo;\n\nclass ${name} {\n    ${marked}\n}\n`, at = text.indexOf('|'), plain = text.replace('|', ''), rows = plain.slice(0, at).split('\n'); fs.writeFileSync(file, plain); lsp.notify('textDocument/didOpen', { textDocument: { uri, languageId: 'java', version: 1, text: plain } }); return { uri, text: plain, position: { line: rows.length - 1, character: rows.at(-1).length } }; };
    const details = async made => { const answer = await lsp.request('textDocument/completion', { textDocument: { uri: made.uri }, position: made.position, context: { triggerKind: 1 } }, 60000); return (answer?.items ?? answer ?? []).map(item => String(item.detail ?? '')); };
    /** The classes that the engine would import for the unknown name before |, by its own problem. */
    const imports = async (marked, name) => {
      const made = open(marked), line = made.position.line, end = made.position.character, start = end - name.length, range = { start: { line, character: start }, end: { line, character: end } }, row = made.text.split('\n')[line];
      const seen = () => lsp.notifications.filter(item => item.method === 'textDocument/publishDiagnostics' && decodeURIComponent(item.params.uri).toLowerCase() === decodeURIComponent(made.uri).toLowerCase()).at(-1)?.params.diagnostics.find(item => item.range.start.line === line && item.range.start.character === start);
      const problem = await until(async () => seen(), 60000); assert.equal(kindOf(String(problem.code), problem.message, name, row.slice(0, start), row.slice(end)), 'class', `${problem.code} ${problem.message}`);
      return importCandidates(await lsp.request('textDocument/codeAction', { textDocument: { uri: made.uri }, range, context: { diagnostics: [problem], only: ['quickfix'] } }, 60000), name, 'demo');
    };
    await until(async () => (await details(open('Lis|')).catch(() => [])).includes('java.util.List'), 240000);
    assert.ok((await details(open('Lis|'))).includes('java.awt.List')); assert.deepEqual((await imports('List| all;', 'List')).filter(name => /^java\.(?:awt|util)\.List$/u.test(name)), ['java.util.List', 'java.awt.List']);
    // A dot behind the name: the engine calls it a name that cannot be resolved.
    assert.ok((await imports('Object all = Arrays|.asList(1);', 'Arrays')).includes('java.util.Arrays')); assert.ok((await imports('Object all = List|.of();', 'List')).includes('java.util.List'));
    tell(['java.awt'], []); await until(async () => !(await details(open('Lis|'))).includes('java.awt.List'), 30000); const left = await details(open('Lis|')); assert.ok(left.includes('java.util.List')); assert.ok(!left.some(name => name.startsWith('java.awt.')));
    assert.deepEqual((await imports('List| all;', 'List')).filter(name => /^java\.(?:awt|util)\.List$/u.test(name)), ['java.util.List']); tell([], []); await until(async () => (await details(open('Lis|'))).includes('java.awt.List'), 30000);
    // Static members: those of the list, and only as members of their class.
    const statics = async (marked, favorites) => (await details(open(marked))).map(detail => detail.split(/\(| :/u, 1)[0]).filter(member => isShownStatic(member, staticMembers(favorites))), some = ['java.util.Objects', '-java.util.Objects.requireNonNullElse', 'java.lang.Long.MAX_VALUE'];
    assert.deepEqual(await statics('Object all = requireNonN|;', []), []); tell([], some); await until(async () => (await statics('Object all = requireNonN|;', some)).length > 0, 30000);
    assert.deepEqual([...new Set(await statics('Object all = requireNonN|;', some))].sort(), ['java.util.Objects.requireNonNull', 'java.util.Objects.requireNonNullElseGet']); assert.deepEqual(await statics('Object all = MAX_VAL|;', some), ['java.lang.Long.MAX_VALUE']);
  } finally { await lsp.close(); }
});
