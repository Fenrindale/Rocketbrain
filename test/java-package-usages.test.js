'use strict';

// Find Usages of a package lists the package statement of every Java file of the package, as IntelliJ IDEA 2026.3 did; the installed
// 0.399.0 found nothing for a package that no file imports (docs/desktop-04000-repair-file.md).
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL, fileURLToPath } = require('node:url');
const test = require('node:test');
const { createUsageSearch } = require('../src/java/usage-vscode');

test('a package search lists the package statements of its files with the places the engine names', async t => {
  const root = await fs.mkdtemp(path.join(await fs.realpath(os.tmpdir()), 'rb-package-usages-'));
  t.after(() => fs.rm(root, { recursive: true, force: true, maxRetries: 8, retryDelay: 150 }));
  const parse = value => {
    const url = new URL(value), scheme = url.protocol.slice(0, -1);
    return { scheme, authority: url.host, query: url.search, fragment: url.hash, path: url.pathname, fsPath: scheme === 'file' ? fileURLToPath(value) : url.pathname, toString: () => value };
  };
  const uri = file => parse(pathToFileURL(file).href);
  const folder = { uri: uri(root), name: 'shop' }, files = [], documents = new Map();
  const put = async (name, text) => {
    const value = uri(path.join(root, name));
    await fs.mkdir(path.dirname(value.fsPath), { recursive: true });
    await fs.writeFile(value.fsPath, text);
    files.push(value);
    return value;
  };
  const basket = await put('src/shop/cart/Basket.java', 'package shop.cart;\n\npublic class Basket {}\n');
  const test = await put('test/shop/cart/BasketTest.java', '/* package elsewhere; */\npackage shop . cart;\n\nclass BasketTest {}\n');
  const till = await put('src/shop/till/Till.java', 'package shop.till;\n\nimport shop.cart.Basket;\n\nclass Till { Basket basket; }\n');
  await put('src/shop/cart/extra/Extra.java', 'package shop.cart.extra;\n\nclass Extra {}\n');
  const vscode = {
    Uri: { parse }, Position: class { constructor(line, character) { Object.assign(this, { line, character }); } },
    RelativePattern: class { constructor(base, pattern) { Object.assign(this, { base, pattern }); } },
    Range: class { constructor(a, b, c, d) { this.start = { line: a, character: b }; this.end = { line: c, character: d }; } },
    CancellationTokenSource: class { token = { isCancellationRequested: false }; cancel() {} dispose() {} },
    window: {},
    workspace: {
      isTrusted: true, textDocuments: [], getWorkspaceFolder: value => value.scheme === 'file' && !path.relative(root, value.fsPath).startsWith('..') ? folder : undefined,
      findFiles: async glob => files.filter(file => (glob.pattern ?? glob) === '**/*.java' ? file.path.endsWith('.java') : false),
      async openTextDocument(value) {
        if (!documents.has(value.toString())) {
          const text = await fs.readFile(value.fsPath, 'utf8');
          documents.set(value.toString(), { uri: value, languageId: 'java', version: 1, getText: () => text, validatePosition: position => position });
        }
        return documents.get(value.toString());
      }
    }
  };
  // The engine names the import of the package and nothing else, as JDT did for shop.cart here.
  const imported = { uri: till.toString(), range: { start: { line: 2, character: 7 }, end: { line: 2, character: 16 } } };
  const state = { state: 'running', runtimeIdentity: 'owned-jdt' };
  const java = { start: async () => state, getState: () => state, async navigationLocations(kind) { return kind === 'references' ? [imported] : []; } };
  const service = createUsageSearch(vscode, java, (_title, work) => work());
  const report = await service.inspect({ uri: basket, position: { line: 0, character: 9 }, scope: 'workspace', chosen: ['usages'] });
  const places = report.targets.map(item => [parse(item.uri).fsPath, item.range.start.line, item.range.start.character]).sort();
  assert.deepEqual(places, [[basket.fsPath, 0, 8], [till.fsPath, 2, 7], [test.fsPath, 1, 8]].sort());
});
