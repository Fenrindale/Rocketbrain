'use strict';

// Download JDK (desktop/workbench/rocketbrainDownloadJdk.ts) in a browser: what it shows, chooses, asks and answers.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { buildSync } = require('esbuild');
const { browserRuntime } = require('./helpers/browser-runtime');

const workbenchDir = path.join(__dirname, '..', 'desktop', 'workbench'), runtime = browserRuntime(), skip = runtime.skip;
const bundle = () => buildSync({ stdin: { contents: "export * from './rocketbrainDownloadJdk';", resolveDir: workbenchDir, loader: 'ts' }, bundle: true, write: false, format: 'iife', globalName: 'made' }).outputFiles[0].text;
const jdk = (id, vendor, version, size, folder) => ({ id, vendor, version, size, location: `c:\\Users\\Public\\.jdks\\${folder}-${version}` });
const versions = [{ major: 27, isLts: false, jdks: [jdk('a', 'Oracle OpenJDK', '27.0.1.1', 215_700_000, 'openjdk'), jdk('b', 'Eclipse Temurin', '27.0.1.1', 140_000_000, 'temurin')] },
  { major: 25, isLts: true, jdks: [jdk('c', 'Amazon Corretto', '25.0.5.1', 210_000_000, 'corretto'), jdk('d', 'Eclipse Temurin', '25.0.5.1', 141_250_000, 'temurin')] },
  { major: 8, isLts: true, jdks: [jdk('e', 'BellSoft Liberica', '8.0.492', 108_000_000, 'liberica')] }];

async function open(t, { waits = false, fails = false } = {}) {
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true }); t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 900, height: 640 } }), errors = []; page.on('pageerror', error => errors.push(error.message)); t.after(() => assert.deepEqual(errors, []));
  await page.setContent(`<!DOCTYPE html><style>body{margin:0;font:13px "Segoe UI"}${fs.readFileSync(path.join(workbenchDir, 'rocketbrainWorkbench.css'), 'utf8')}</style><button id="before">before</button><div class="monaco-workbench rb-workbench" style="height:600px"></div>`);
  await page.addScriptTag({ content: bundle() });
  await page.evaluate(([versions, waits, fails]) => {
    document.getElementById('before').focus(); window.calls = []; window.why = ''; window.fails = fails; window.go = () => {};
    window.host = { root: document.querySelector('.monaco-workbench'), closeDialog: undefined, element: (tag, name) => { const item = document.createElement(tag); item.className = name; return item; } };
    const execute = async (command, request) => {
      const id = command.split('.').pop(); calls.push([id, request]);
      if (id === 'list') { if (waits) await new Promise(resolve => { window.go = resolve; }); if (window.fails) throw Error('The list of JDKs could not be loaded. ENOTFOUND'); return versions; }
      return id === 'check' ? window.why : id === 'browse' ? window.picked : undefined;
    };
    window.answer = 'open'; void made.showDownloadJdkDialog(host, { execute }).then(value => { window.answer = value ?? 'nothing'; });
  }, [versions, waits, fails]);
  const combo = name => page.getByRole('combobox', { name, exact: true }), button = name => page.getByRole('button', { name, exact: true }), place = page.getByRole('textbox', { name: 'Location', exact: true });
  const rows = () => page.locator('.rb-ps-popup-row').allInnerTexts().then(all => all.map(row => row.replace(/\s+/gu, ' ').trim()));
  return { page, combo, button, place, rows, size: () => page.locator('.rb-download-jdk-size').innerText(), problem: () => page.locator('.rb-download-jdk-problem').innerText(), says: name => combo(name).innerText().then(text => text.replace(/\s+/gu, ' ').trim()),
    choose: async (name, row) => { await combo(name).click(); await page.locator('.rb-ps-popup-row').filter({ hasText: row }).first().click(); await page.waitForFunction(() => !document.querySelector('.rb-ps-popup')); }, focused: () => page.evaluate(() => document.activeElement.getAttribute('aria-label') ?? document.activeElement.textContent),
    answer: () => page.waitForFunction(() => window.answer !== 'open').then(() => page.evaluate(() => window.answer)), calls: () => page.evaluate(() => window.calls) };
}

test('it begins with the newest version and its first vendor, and shows the folder and the size', { skip }, async t => {
  const view = await open(t, { waits: true });
  assert.deepEqual([await view.says('Version'), await view.combo('Version').isEnabled(), await view.button('Download').isEnabled(), await view.button('Cancel').isEnabled(), await view.focused()], ['Loading…', false, false, true, 'Cancel']);
  await view.page.evaluate(() => window.go()); await view.page.waitForFunction(() => !document.querySelector('.rb-ps-combo').disabled);
  assert.deepEqual([await view.says('Version'), await view.says('Vendor'), await view.place.inputValue(), await view.size(), await view.focused()], ['27', 'Oracle OpenJDK 27.0.1.1', 'C:\\Users\\Public\\.jdks\\openjdk-27.0.1.1', 'Archive size: 215.7 MB', 'Vendor']);
  const box = await view.page.locator('.rb-download-jdk-dialog').boundingBox(); assert.equal(Math.round(box.width), 494);
  if (process.env.RB_SHOT) await view.page.locator('.rb-download-jdk-dialog').screenshot({ path: path.join(process.env.RB_SHOT, 'download-jdk.png') });
  await view.combo('Version').click(); assert.deepEqual(await view.rows(), ['27', '25', '1.8']); await view.page.keyboard.press('Escape');
  await view.page.waitForFunction(() => !document.querySelector('.rb-ps-popup')); assert.equal(await view.page.locator('.rb-download-jdk-dialog').count(), 1, 'Escape closes the list only');
});

test('a vendor stays with another version, and the folder follows until it is typed', { skip }, async t => {
  const view = await open(t); await view.choose('Vendor', 'Eclipse Temurin'); assert.equal(await view.place.inputValue(), 'C:\\Users\\Public\\.jdks\\temurin-27.0.1.1');
  await view.choose('Version', '25'); assert.deepEqual([await view.says('Vendor'), await view.size(), await view.focused()], ['Eclipse Temurin 25.0.5.1', 'Archive size: 141.3 MB', 'Version']);
  await view.combo('Vendor').click(); assert.deepEqual(await view.rows(), ['Amazon Corretto 25.0.5.1', 'Eclipse Temurin 25.0.5.1']); await view.page.keyboard.press('Escape');
  await view.choose('Version', '1.8'); assert.deepEqual([await view.says('Version'), await view.says('Vendor')], ['1.8', 'BellSoft Liberica 8.0.492']);
  await view.place.fill('D:\\jdks\\eight '); await view.combo('Vendor').focus(); await view.page.keyboard.press('Enter');
  assert.deepEqual(await view.answer(), { id: 'e', folder: 'D:\\jdks\\eight' }); assert.deepEqual((await view.calls()).at(-1), ['check', { folder: 'D:\\jdks\\eight' }]);
  assert.deepEqual([await view.page.locator('.rb-dialog-backdrop').count(), await view.page.evaluate(() => [document.activeElement.id, String(host.closeDialog)])], [0, ['before', 'undefined']]);
});

test('a folder that cannot be used is told below it, and the button in the field chooses one', { skip }, async t => {
  const view = await open(t); await view.page.evaluate(() => { window.why = 'The folder is not empty. Choose another one.'; }); await view.button('Download').click();
  await view.page.waitForFunction(() => document.querySelector('.rb-download-jdk-problem').textContent); assert.deepEqual([await view.problem(), await view.focused(), await view.page.evaluate(() => window.answer)], ['The folder is not empty. Choose another one.', 'Location', 'open']);
  await view.page.evaluate(() => { window.why = ''; window.picked = 'd:\\jdks\\new'; }); await view.button('Browse…').click(); await view.page.waitForFunction(() => document.querySelector('.rb-ps-input').value === 'D:\\jdks\\new'); assert.equal(await view.problem(), '');
  await view.place.fill(''); assert.equal(await view.button('Download').isEnabled(), false); await view.place.fill('D:\\x'); assert.equal(await view.button('Download').isEnabled(), true);
  await view.page.keyboard.press('Escape'); assert.equal(await view.answer(), 'nothing');
});

test('a list that cannot be loaded can be asked for again', { skip }, async t => {
  const view = await open(t, { fails: true }); await view.page.waitForFunction(() => document.querySelector('.rb-download-jdk-problem').textContent);
  assert.match(await view.problem(), /^The list of JDKs could not be loaded\. ENOTFOUND Try again$/u); assert.deepEqual([await view.button('Download').isEnabled(), await view.combo('Vendor').isEnabled()], [false, false]);
  await view.page.evaluate(() => { window.fails = false; }); await view.button('Try again').click(); await view.page.waitForFunction(() => !document.querySelector('.rb-ps-combo').disabled);
  assert.deepEqual([await view.says('Vendor'), await view.problem(), await view.button('Download').isEnabled()], ['Oracle OpenJDK 27.0.1.1', '', true]);
  await view.button('Cancel').click(); assert.equal(await view.answer(), 'nothing');
});
