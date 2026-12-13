'use strict';

// Appearance & Behavior > System Settings > Data Sharing, Date Formats, Kerberos Authentication, Language and Region, Passwords,
// Process Elevation and Server Certificates as recorded in DataGrip and IntelliJ IDEA 2026.3 (orig-dg/settings-*-0275.png and .json,
// orig-idea the same). Only Server Certificates has a Rocketbrain setting behind it (http.proxyStrictSSL); the other rows are disabled.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { transformSync } = require('esbuild');
const { createWorkbench } = require('./support/desktop-workbench-harness.js');

const flush = () => new Promise(resolve => setImmediate(resolve));
const source = fs.readFileSync(path.join(__dirname, '..', 'desktop', 'workbench', 'rocketbrainSystemSettingsPages.ts'), 'utf8');
const body = /^\/\/ BEGIN ROCKETBRAIN SYSTEM SETTINGS PAGES\r?\n([\s\S]+?)^\/\/ END ROCKETBRAIN SYSTEM SETTINGS PAGES/m.exec(source)[1];
const rows = new Function(`${transformSync(body.replace(/^export /gm, ''), { loader: 'ts', target: 'es2022' }).code}
return { dataSharingRows, dateFormatSample, dateFormatRows, passwordRows, serverCertificateRows };`)();

const open = async (page, { mode = 'datagrip', values = {} } = {}) => {
  const writes = [];
  const configurationService = { keys: () => ({ default: [] }),
    inspect: key => key in values ? { value: values[key], userValue: values[key], defaultValue: true } : key === 'http.proxyStrictSSL' ? { value: true, defaultValue: true } : {},
    async updateValue(...args) { writes.push(args.slice(0, 2)); } };
  const workbench = createWorkbench(mode, false, 1, [], { configurationService });
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page });
  await flush();
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const all = () => descendants(workbench.root.querySelector('.rb-settings-backdrop').children[0]);
  const of = className => all().filter(element => element.className.split(/\s+/).includes(className));
  const controls = () => descendants(of('rb-dbmisc-page')[0]).filter(element => ['input', 'select', 'button'].includes(element.tag))
    .map(control => [control.attributes.get('aria-label') ?? control.type, control.type === 'checkbox' || control.type === 'radio' ? control.checked
      : control.tag === 'select' ? control.children.map(option => option.textContent).join() : control.value ?? '', control.disabled]);
  const labels = () => of('rb-dbmisc-label').map(label => label.textContent);
  const button = text => all().find(element => element.tag === 'button' && element.textContent === text);
  const apply = async () => { button('Apply').click(); await flush(); await flush(); };
  return { all, of, controls, labels, button, apply, writes };
};

test('the pages follow the page width of each mode where their controls end at the right edge', () => {
  for (const width of [611, 617]) {
    const passwords = rows.passwordRows(width);
    assert.equal(passwords.find(row => row.text === 'Database:').width, width - 128);
    assert.equal(passwords.find(row => row.kind === 'tool').left, width - 22);
    assert.equal(passwords.find(row => row.text === 'PGP key').width, width - 402);
    assert.equal(rows.serverCertificateRows(width).find(row => row.kind === 'table').width, width);
    assert.equal(rows.dataSharingRows(width).find(row => row.kind === 'heading').width, width);
  }
  assert.equal(rows.dateFormatSample('en-US'), '31 Dec 2100 23:59');
  assert.equal(rows.dateFormatRows('S').find(row => row.kind === 'comment').text, 'S');
});

test('Server Certificates stages http.proxyStrictSSL off when non-trusted certificates are accepted, and on again when not', async () => {
  const page = await open('server-certificates');
  assert.equal(page.of('rb-settings-heading')[0].textContent, 'Appearance & Behavior › System Settings › Server Certificates');
  const box = page.of('rb-dbmisc-check')[0];
  assert.deepEqual([box.checked, box.disabled], [false, false]);
  assert.deepEqual(['Add', 'Remove'].map(name => page.all().find(element => element.attributes.get('aria-label') === name).disabled), [true, true]);
  assert.equal(page.of('rb-dbmisc-empty')[0].textContent, 'No certificates');
  assert.equal(page.of('rb-dbmisc-header').length, 0, 'the accepted certificates list has no column names');
  assert.equal(page.of('rb-dbmisc-note-text')[0].textContent, 'No certificate selected');
  box.checked = true; box.listeners.get('change')();
  assert.equal(page.button('Apply').disabled, false);
  await page.apply();
  assert.deepEqual(page.writes, [['http.proxyStrictSSL', false]]);
  const off = await open('server-certificates', { values: { 'http.proxyStrictSSL': false } });
  const checked = off.of('rb-dbmisc-check')[0];
  assert.equal(checked.checked, true);
  checked.checked = false; checked.listeners.get('change')();
  assert.equal(off.button('Apply').disabled, false);
  checked.checked = true; checked.listeners.get('change')();
  assert.equal(off.button('Apply').disabled, true, 'putting the box back leaves nothing to apply');
});

test('Passwords, Data Sharing, Date Formats and Language and Region keep their rows disabled in both modes', async () => {
  for (const mode of ['datagrip', 'intellij']) {
    const passwords = await open('passwords', { mode });
    assert.deepEqual(passwords.labels(), ['In KeePass', 'Protect master password using PGP key (No keys configured)', 'Do not save, forget passwords after restart']);
    assert.equal(passwords.controls().every(control => control[2]), true);
    assert.deepEqual(passwords.controls().filter(control => control[0] === 'radio').map(control => control[1]), [false, false],
      'Rocketbrain keeps passwords in its own store, so neither choice is marked');
    assert.equal(passwords.all().find(element => element.tag === 'input' && element.attributes.get('aria-label') === 'Database:').value, '',
      'no path of this computer is shown');
    const sharing = await open('data-sharing', { mode });
    assert.deepEqual(sharing.controls().map(control => control.slice(1)), [[false, true], [false, true]]);
    const dates = await open('date-formats', { mode });
    assert.deepEqual(dates.controls().map(control => control.slice(1)), [[false, true], ['dd MMM yyyy', true], [true, true], [true, true]]);
    const language = await open('language-region', { mode });
    assert.deepEqual(language.controls(), [['Language:', 'English', true], ['Region:', 'Not specified', true]]);
  }
});

test('Kerberos Authentication is a DataGrip page and Process Elevation an IntelliJ IDEA page', async () => {
  const kerberos = await open('kerberos');
  assert.deepEqual(kerberos.labels(), ['Kerberos debug logging', 'JGSS debug logging']);
  const field = kerberos.all().find(element => element.tag === 'input' && element.attributes.get('aria-label') === 'Krb5 config:');
  assert.deepEqual([field.value, field.placeholder, field.disabled], ['', 'Default location when empty', true]);
  assert.equal(kerberos.of('rb-dbmisc-field-icon').length, 2);
  const elevation = await open('process-elevation', { mode: 'intellij' });
  assert.deepEqual(elevation.controls().map(control => control.slice(1)), [[false, true], ['15 min', true], [true, true]]);
  assert.equal(elevation.of('rb-dbmisc-note').length, 1);
});
