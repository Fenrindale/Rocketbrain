'use strict';

// The step of the package that takes the templates for the comments of a folding region out of the languages Code OSS brings
// (desktop/region-snippets.cjs). It runs here as the package runs it, on small extensions of this test.

const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const script = path.join(__dirname, '../desktop/region-snippets.cjs');
const region = (start, end) => ({ 'Region Start': { prefix: start, body: ['//#region $0'], description: 'Start' }, 'Region End': { prefix: end, body: ['//#endregion'], description: 'End' } });
const loop = { prefix: ['for', '#for'], body: ['for ($1) {', '\t$0', '}'], description: 'Loop' };

/** Extensions in a folder of their own: name -> { snippets: [[language, file]], files: { file: templates } }. */
function withExtensions(extensions, run) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'rocketbrain-regions-'));
  try {
    for (const [name, { snippets, files = {} }] of Object.entries(extensions)) {
      fs.mkdirSync(path.join(folder, name, 'snippets'), { recursive: true }); for (const [file, templates] of Object.entries(files)) fs.writeFileSync(path.join(folder, name, file), JSON.stringify(templates));
      fs.writeFileSync(path.join(folder, name, 'package.json'), JSON.stringify({ name, contributes: { languages: [{ id: name }], ...(snippets && { snippets: snippets.map(([language, file]) => ({ language, path: `./${file}` })) }) } }));
    }
    const read = (...file) => JSON.parse(fs.readFileSync(path.join(folder, ...file), 'utf8')); run({ folder, read, step: () => spawnSync(process.execPath, [script, folder], { encoding: 'utf8' }) });
  } finally { fs.rmSync(folder, { recursive: true, force: true }); }
}

test('the languages of the package have no template for a folding region', () => {
  const java = { snippets: [['java', 'snippets/java.code-snippets']], files: { 'snippets/java.code-snippets': region('#region', '#endregion') } };
  withExtensions({
    java, theme: {}, vb: { snippets: [['vb', 'snippets/vb.code-snippets']], files: { 'snippets/vb.code-snippets': { ...region('#Region', '#End Region'), Loop: loop } } },
    script: { snippets: [['one', 'snippets/one.code-snippets'], ['two', 'snippets/one.code-snippets']], files: { 'snippets/one.code-snippets': { Loop: loop, ...region('#region', '#endregion') } } },
    plain: { snippets: [['plain', 'snippets/plain.code-snippets']], files: { 'snippets/plain.code-snippets': { Loop: loop } } }
  }, ({ folder, read, step }) => {
    fs.mkdirSync(path.join(folder, 'node_modules')); const untouched = fs.readFileSync(path.join(folder, 'plain', 'package.json'), 'utf8');
    const { status, stdout, stderr } = step(); assert.equal(status, 0, stderr); assert.deepEqual(JSON.parse(stdout).regionSnippetsRemoved.sort(), ['java', 'one', 'vb']);
    // Nothing is left for Java, so its extension names no templates; the others keep the rest of theirs.
    assert.deepEqual(read('java', 'package.json').contributes, { languages: [{ id: 'java' }] });
    for (const [name, file] of [['vb', 'vb'], ['script', 'one'], ['plain', 'plain']]) assert.deepEqual(read(name, 'snippets', `${file}.code-snippets`), { Loop: loop }, name);
    assert.deepEqual(read('script', 'package.json').contributes.snippets.map(({ language }) => language), ['one', 'two']); assert.equal(fs.readFileSync(path.join(folder, 'plain', 'package.json'), 'utf8'), untouched);
  });
  // Another Code OSS that names them in another way must not be packaged with them unseen.
  withExtensions({ java: { ...java, files: { 'snippets/java.code-snippets': region('region', 'endregion') } } }, ({ step }) => { const { status, stderr } = step(); assert.equal(status, 1); assert.match(stderr, /not the ones that were expected/u); });
  withExtensions({ vb: { snippets: [], files: {} } }, ({ step }) => assert.equal(step().status, 1));
});

test('the package takes them out of its built-in extensions, whichever build it is made of', () => {
  const lines = fs.readFileSync(path.join(__dirname, '../scripts/package-desktop.ps1'), 'utf8').split(/\r?\n/u), at = lines.findIndex(line => line.includes("'region-snippets.cjs'"));
  assert.equal(lines[at], "& node (Join-Path $desktop 'region-snippets.cjs') $bundledExtensions"); assert.match(lines[at + 1], /^if \(\$LASTEXITCODE -ne 0\) \{ throw /u);
});
