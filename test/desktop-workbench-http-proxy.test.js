'use strict';

// Appearance & Behavior > System Settings > HTTP Proxy as recorded in IntelliJ IDEA and DataGrip 2026.3
// (orig-idea/settings-http-proxy-0265.json, -manual-0265.json, orig-dg/settings-http-proxy-0265.json).

const assert = require('node:assert/strict');
const test = require('node:test');
const path = require('node:path');
const { createWorkbench } = require('./support/desktop-workbench-harness.js');

const flush = () => new Promise(resolve => setImmediate(resolve));
// The editor's proxy settings with their Code OSS defaults.
const defaults = () => new Map([['http.proxySupport', 'override'], ['http.proxy', ''], ['http.noProxy', []]]);

const open = async (mode, stored = {}) => {
  const writes = [], values = new Map(Object.entries(stored)), known = defaults();
  const configurationService = {
    keys: () => ({ default: [...known.keys()] }),
    inspect: key => ({ defaultValue: known.get(key), userValue: values.get(key), value: values.has(key) ? values.get(key) : known.get(key) }),
    getValue: key => values.has(key) ? values.get(key) : known.get(key),
    async updateValue(key, value, ...rest) { writes.push([key, value, ...rest]); if (value === undefined) values.delete(key); else values.set(key, value); },
  };
  const workbench = createWorkbench(mode, false, 1, [], { configurationService });
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'http-proxy' });
  await flush();
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const all = () => descendants(workbench.root.querySelector('.rb-settings-backdrop').children[0]);
  const page = () => all().find(element => element.className === 'rb-proxy-page');
  // A choice or a box by its name, a field by its name.
  const box = name => all().find(element => element.tag === 'label' && element.children[1]?.textContent === name)?.children[0];
  const field = name => all().find(element => element.tag === 'input' && element.attributes?.get('aria-label') === name);
  const button = text => all().find(element => element.tag === 'button' && element.textContent === text);
  const pick = name => { const input = box(name); input.checked = true; input.listeners.get('change')(); };
  const type = (name, value) => { const input = field(name); input.value = value; input.listeners.get('input')(); };
  const apply = async () => { button('Apply').click(); await flush(); await flush(); };
  // Lists made inside the workbench come from its own realm; JSON gives them this one.
  const written = () => Object.fromEntries(writes.map(([key, value]) => [key, value === undefined ? value : JSON.parse(JSON.stringify(value))]));
  return { workbench, all, page, box, field, button, pick, type, apply, writes, written };
};

test('HTTP Proxy has the originals\' choices and rows, with Auto-detect chosen while the editor follows the system', async () => {
  for (const mode of ['intellij', 'datagrip']) {
    const proxy = await open(mode);
    assert.ok(proxy.all().some(element => element.className === 'rb-settings-heading' &&
      element.textContent.startsWith('Appearance & Behavior › System Settings › HTTP Proxy')));
    assert.equal(proxy.page().dataset.mode, mode === 'intellij' ? 'java' : 'database');
    const order = proxy.page().children.map(element => element.tag === 'label' ? element.children[1].textContent
      : element.tag === 'input' ? `[${element.attributes.get('aria-label')}]` : element.textContent);
    assert.deepEqual(order, ['No proxy', 'Auto-detect proxy settings', 'System proxy settings…', 'Automatic proxy configuration URL:',
      '[Proxy configuration file address]', 'Like https://example.com/wpad.pac', 'Clear Passwords', 'Manual proxy configuration', 'HTTP', 'SOCKS',
      'Host name:', '[Host name]', 'Port number:', '[Port number]', 'No proxy for:', '[No proxy for]', 'Like *.example.com, 192.168.*',
      'Proxy authentication', 'Login:', '[Login]', 'Password:', '[Password]', 'Remember', 'Check Connection']);
    assert.equal(proxy.box('Auto-detect proxy settings').checked, true);
    assert.equal(proxy.box('No proxy').checked, false);
    assert.equal(proxy.box('HTTP').checked, true);
    assert.equal(proxy.field('Port number').value, '80');
    // Only the three choices are on until Manual proxy configuration is chosen; the rest have no Rocketbrain behavior.
    for (const name of ['No proxy', 'Auto-detect proxy settings', 'Manual proxy configuration']) assert.equal(proxy.box(name).disabled, false, name);
    for (const name of ['HTTP', 'SOCKS', 'Automatic proxy configuration URL:', 'Proxy authentication', 'Remember']) assert.equal(proxy.box(name).disabled, true, name);
    for (const name of ['Host name', 'Port number', 'No proxy for', 'Proxy configuration file address', 'Login', 'Password']) assert.equal(proxy.field(name).disabled, true, name);
    for (const name of ['System proxy settings…', 'Clear Passwords', 'Check Connection']) assert.equal(proxy.button(name).disabled, true, name);
  }
});

test('Manual proxy configuration turns on its rows and Apply writes the address and the hosts to reach without it', async () => {
  const proxy = await open('intellij');
  proxy.pick('Manual proxy configuration');
  for (const name of ['HTTP', 'SOCKS']) assert.equal(proxy.box(name).disabled, false, name);
  for (const name of ['Host name', 'Port number', 'No proxy for']) assert.equal(proxy.field(name).disabled, false, name);
  for (const name of ['Proxy authentication', 'Automatic proxy configuration URL:']) assert.equal(proxy.box(name).disabled, true, name);
  proxy.type('Host name', 'proxy.local');
  proxy.type('Port number', '3128');
  proxy.type('No proxy for', 'localhost, *.corp.local; 10.0.0.1');
  assert.equal(proxy.writes.length, 0, 'the rows are staged');
  assert.ok(proxy.all().some(element => element.className === 'rb-settings-revert-link'));
  await proxy.apply();
  assert.deepEqual(proxy.written(), { 'http.proxy': 'http://proxy.local:3128', 'http.noProxy': ['localhost', '*.corp.local', '10.0.0.1'] });

  const socks = await open('datagrip');
  socks.pick('Manual proxy configuration');
  socks.pick('SOCKS');
  socks.type('Host name', '127.0.0.1');
  socks.type('Port number', '1080');
  await socks.apply();
  assert.deepEqual(socks.written(), { 'http.proxy': 'socks5://127.0.0.1:1080' });
});

test('a saved proxy opens on Manual with its rows, and No proxy turns the proxy off for extensions and clears the address', async () => {
  const proxy = await open('intellij', { 'http.proxy': 'socks5://gate.example:9050', 'http.noProxy': ['localhost', '127.0.0.1'] });
  assert.equal(proxy.box('Manual proxy configuration').checked, true);
  assert.equal(proxy.box('SOCKS').checked, true);
  assert.equal(proxy.field('Host name').value, 'gate.example');
  assert.equal(proxy.field('Port number').value, '9050');
  assert.equal(proxy.field('No proxy for').value, 'localhost, 127.0.0.1');
  proxy.pick('No proxy');
  assert.equal(proxy.field('Host name').disabled, true);
  await proxy.apply();
  assert.deepEqual(proxy.written(), { 'http.proxySupport': 'off', 'http.proxy': undefined });

  // Auto-detect after No proxy gives both settings back to their defaults.
  const off = await open('datagrip', { 'http.proxySupport': 'off' });
  assert.equal(off.box('No proxy').checked, true);
  off.pick('Auto-detect proxy settings');
  await off.apply();
  assert.deepEqual(off.written(), { 'http.proxySupport': undefined });
});

test('Revert changes puts the choice and the manual rows back to the saved settings', async () => {
  const proxy = await open('intellij');
  proxy.pick('Manual proxy configuration');
  proxy.type('Host name', 'proxy.local');
  proxy.all().find(element => element.className === 'rb-settings-revert-link').click();
  await flush();
  assert.equal(proxy.box('Auto-detect proxy settings').checked, true);
  assert.equal(proxy.field('Host name').value, '');
  await proxy.apply();
  assert.deepEqual(proxy.writes, []);
});

test('choosing Manual proxy configuration alone is a change, and Apply without a host name keeps the saved choice', async () => {
  const proxy = await open('intellij');
  assert.equal(proxy.button('Apply').disabled, true);
  proxy.pick('Manual proxy configuration');
  assert.ok(proxy.all().some(element => element.className === 'rb-settings-revert-link'));
  assert.equal(proxy.button('Apply').disabled, false);
  assert.equal(proxy.all().find(element => element.className === 'rb-settings-status').textContent, '', 'the footer says nothing about changes, as in the original');
  await proxy.apply();
  assert.deepEqual(proxy.writes, []);
  assert.equal(proxy.box('Auto-detect proxy settings').checked, true);
  assert.equal(proxy.button('Apply').disabled, true);
});

test('the proxy address reads as the manual rows show it', () => {
  const esbuild = require('esbuild');
  const code = esbuild.buildSync({ entryPoints: [path.resolve(__dirname, '../desktop/workbench/rocketbrainHttpProxyPage.ts')], bundle: true,
    format: 'cjs', platform: 'node', write: false }).outputFiles[0].text;
  const module = { exports: {} };
  new Function('module', 'exports', code)(module, module.exports);
  const { parseProxy, proxyUrl, proxyMode, noProxyList } = module.exports;
  assert.deepEqual(parseProxy('http://proxy.local:3128'), { scheme: 'http', host: 'proxy.local', port: 3128 });
  assert.deepEqual(parseProxy('proxy.local'), { scheme: 'http', host: 'proxy.local', port: 80 });
  assert.deepEqual(parseProxy('socks5h://user:secret@gate:9050/'), { scheme: 'socks', host: 'gate', port: 9050 });
  assert.deepEqual(parseProxy('http://[::1]:8080'), { scheme: 'http', host: '[::1]', port: 8080 });
  assert.equal(parseProxy(''), undefined);
  assert.equal(parseProxy('http://host:99999'), undefined);
  assert.equal(proxyUrl({ scheme: 'socks', host: ' gate ', port: 1080 }), 'socks5://gate:1080');
  assert.equal(proxyMode('off', 'http://x:1'), 'none');
  assert.equal(proxyMode('override', ''), 'auto');
  assert.equal(proxyMode('fallback', 'http://x:1'), 'manual');
  assert.deepEqual(noProxyList(' a, b;a ,, c '), ['a', 'b', 'c']);
});
