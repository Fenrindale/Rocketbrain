'use strict';

// The page SSH/SSL of Data Sources and Drivers, the window SSH Configurations and its page in Settings, in a browser with the sheet of the workbench: over
// the real session of the window, the real store and a real SSH server of this process (docs/desktop-05780-ssh-tunnels.md).

const assert = require('node:assert/strict'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { randomUUID } = require('node:crypto');
const { test } = require('node:test');
const { buildSync } = require('esbuild');
const { browserRuntime } = require('./helpers/browser-runtime');
const { memento, secret, secretStorage, sshKey, startSshServer, until } = require('./helpers/ssh-server');
const { createDataSourceDialogSession } = require('../src/db/data-source-dialog-session');
const { postgresqlRoute } = require('../src/db/postgresql-jdbc');
const { registerSourceNetwork } = require('../src/db/source-network-vscode');

const runtime = browserRuntime(), workbench = path.join(__dirname, '..', 'desktop', 'workbench'), USER = 'reader-ก';
const manager = { list: () => [], async test() { assert.fail('MySQL was used'); }, async save() { assert.fail('MySQL was used'); }, async remove() {} };

/** An editor with the commands of the extension. `asked` has every question, and `answer` says what the user presses. */
function editor({ profiles = [], trusted = true } = {}) {
  const commands = new Map(), asked = [], subscriptions = [], context = { subscriptions, workspaceState: memento(), globalState: memento(), secrets: secretStorage() }, vscode = { asked, answer: true, profiles,
    ConfigurationTarget: { Global: 1 }, commands: { registerCommand: (id, run) => { commands.set(id, run); return { dispose() {} }; } },
    workspace: { isTrusted: trusted, getConfiguration: () => ({ get: () => vscode.profiles, update: async (_key, value) => { vscode.profiles = value; } }) },
    window: { async showWarningMessage(text, { detail }, action) { asked.push(`${text}\n${detail}`); return vscode.answer ? action : undefined; }, async showInputBox() { return undefined; } } };
  const network = registerSourceNetwork(context, vscode);
  return { vscode, context, network, commands, run: (id, request) => commands.get(id)(request), async close() { for (const item of subscriptions) await item.dispose(); } };
}
function postgres() {
  const saved = new Map(), calls = [];
  return { calls, saved, list: () => [...saved.values()].map(row => structuredClone(row)), async open() {}, normalize: profile => postgresqlRoute({ ...profile, tls: profile.postgresqlTls, jdbcUrl: undefined }),
    async test({ profile }) { calls.push(profile); return { database: 'app', serverVersion: '18' }; }, async remove({ id }) { saved.delete(id); },
    async save({ profile }) { const row = { id: profile.id, profile: structuredClone(profile), revision: randomUUID(), engine: 'postgresql', driverStatus: 'ready' }; saved.set(row.id, row); return structuredClone(row); } };
}

async function browserPage(t, own, { session, light = false, width = 760 } = {}) {
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true }); t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width, height: 640 } }), errors = [], picked = []; page.on('pageerror', error => errors.push(error.message)); t.after(() => assert.deepEqual(errors, []));
  const colors = light ? '--vscode-foreground:#1e1f22;--vscode-descriptionForeground:#6c707e;--vscode-disabledForeground:#a8adbd;--vscode-input-background:#fff;--vscode-menu-background:#fff;--vscode-editor-background:#f7f8fa;--rb-border:#d3d5db;--vscode-list-inactiveSelectionBackground:#d5e1ff;--vscode-textLink-foreground:#315fbd;--vscode-errorForeground:#c0392b'
    : '--vscode-foreground:#dfe1e5;--vscode-descriptionForeground:#8c909c;--vscode-disabledForeground:#6f737a;--vscode-input-background:#2b2d30;--vscode-menu-background:#2b2d30;--vscode-editor-background:#1e1f22;--rb-border:#4e5157;--vscode-list-inactiveSelectionBackground:#2e436e;--vscode-textLink-foreground:#6b9bfa;--vscode-errorForeground:#f75464';
  await page.setContent(`<!DOCTYPE html><style>body{margin:0;font:13px "Segoe UI";${colors};color:var(--vscode-foreground);background:var(--vscode-editor-background)}.monaco-dialog-modal-block{position:fixed;inset:0;z-index:2575}${fs.readFileSync(path.join(workbench, 'rocketbrainWorkbench.css'), 'utf8')}</style>
    <div class="monaco-workbench rb-workbench ${light ? 'vs' : 'vs-dark'}" id="root"><div class="rb-datasources-fields" id="fields" style="width:700px;padding:12px"></div><div id="content" style="padding:12px"></div></div>`);
  await page.exposeFunction('extension', (id, request) => own.run(id, request)); await page.exposeFunction('dispatch', request => session.dispatch(request).catch(error => ({ failed: error.message }))); await page.exposeFunction('pick', title => { picked.push(title); return picked.file; });
  const { outputFiles: [{ text }] } = buildSync({ stdin: { contents: "export { dataSourceNetworkPage } from './rocketbrainDataSourceNetwork.ts'; export { createSshConfigurationsPage, showSshConfigurations } from './rocketbrainSshConfigurations.ts';", resolveDir: workbench, loader: 'ts' }, bundle: true, write: false, format: 'iife', globalName: 'pages', external: ['vs/*'] });
  // A page without an address has no crypto.randomUUID; the windows of the editor have it.
  await page.addScriptTag({ content: `crypto.randomUUID ??= () => '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, digit => (digit ^ crypto.getRandomValues(new Uint8Array(1))[0] & 15 >> digit / 4).toString(16));
${text}` });
  if (session) await page.evaluate(state => {
    // What the window does with a page: it keeps what is typed until something is chosen, and draws the state anew.
    const host = document.getElementById('fields'), dialogs = { root: document.getElementById('root'), closeDialog: undefined }; let pending = {}; window.failures = []; window.dialogs = dialogs;
    const flush = async () => { const values = pending; pending = {}; if (!Object.keys(values).length) return true; const next = await window.dispatch({ action: 'edit', values }); if (next.failed) { window.failures.push(next.failed); pending = { ...values, ...pending }; draw(state); return false; } draw(next); return true; };
    window.flush = flush;
    const draw = window.draw = next => { state = next; host.replaceChildren(...window.pages.dataSourceNetworkPage({ document, state, dialogs, get pending() { return pending; }, touched() {}, policy: 'never', keep() {}, pickFile: window.pick, run: window.extension,
      edit(values) { Object.assign(pending, values); void flush(); }, refresh() { void flush().then(async () => draw(await window.dispatch({ action: 'snapshot' }))); },
      button(label, run, primary, disabled = false) { const button = document.createElement('button'); button.className = 'rb-clone-button'; button.type = 'button'; button.textContent = label; button.disabled = disabled; button.addEventListener('click', run); return button; },
      field(label, value, changed, type = 'text', choices) {
        const row = document.createElement('label'), name = document.createElement('span'), input = document.createElement(choices ? 'select' : 'input'); row.className = 'rb-datasources-field'; name.className = 'rb-datasources-field-label'; name.textContent = label; input.className = 'rb-datasources-input'; input.setAttribute('aria-label', label);
        if (choices) for (const { value: own, label: text } of choices) { const item = document.createElement('option'); item.value = own; item.textContent = text; input.append(item); } else input.type = type;
        input.value = value; input.addEventListener(choices ? 'change' : 'input', () => changed(input.value)); row.append(name, input); return row;
      } })); };
    draw(state);
  }, session.snapshot());
  const shot = async name => { if (process.env.RB_PD_SHOTS) { fs.mkdirSync(process.env.RB_PD_SHOTS, { recursive: true }); await page.screenshot({ path: path.join(process.env.RB_PD_SHOTS, `${name}.png`) }); } };
  return Object.assign(page, { picked, shot, field: name => page.getByLabel(name, { exact: true }), button: name => page.getByRole('button', { name, exact: true }) });
}
const serverOf = async (t, options) => { const server = await startSshServer(options); t.after(() => server.close()); return server; };

test('a data source gets a tunnel whose configuration is made in the window behind the list', { skip: runtime.skip, timeout: 120000 }, async t => {
  const password = secret(), server = await serverOf(t, { users: { [USER]: { password } } }), own = editor(), jdbcAdapter = postgres(); t.after(() => own.close());
  const session = createDataSourceDialogSession(manager, { engine: 'PostgreSQL', jdbcAdapter, sourceNetwork: own.network, sshConfigurations: own.network.ssh });
  await session.dispatch({ action: 'edit', values: { name: 'Shop', host: 'db.example.test', jar: path.resolve('approved.jar'), user: 'app' } }); await session.dispatch({ action: 'tab', value: 'SSH/SSL' });
  const page = await browserPage(t, own, { session }), { field, button } = page; await page.shot('ssl-new');
  assert.deepEqual([await field('Use SSH tunnel').isChecked(), await field('SSH configuration').isDisabled(), await field('SSH Configurations').isDisabled(), await field('Local port').isDisabled(), await field('Local port').getAttribute('placeholder')], [false, true, true, true, '<Dynamic>']);
  await field('Use SSH tunnel').check(); await until(() => field('SSH configuration').isEnabled(), 'the tunnel');
  assert.deepEqual(await field('SSH configuration').locator('option').allTextContents(), ['<create configuration>']);
  await field('SSH Configurations').click();
  const dialog = page.getByRole('dialog', { name: 'SSH Configurations' }); await dialog.getByText('Nothing to show').waitFor(); await page.shot('ssh-window-empty');
  await dialog.getByRole('button', { name: 'Add SSH configuration' }).click();
  await field('Host').fill('127.0.0.1'); await field('Port').fill(String(server.port)); await field('Username').fill(USER); await field('Password').fill('not this one');
  assert.deepEqual(await field('Authentication type').locator('option').allTextContents(), ['Password', 'Key pair', 'OpenSSH config and authentication agent']);
  // Nobody signs in before the key of the server is accepted, and the password is checked by the server.
  own.vscode.answer = false; await button('Test Connection').click(); await dialog.getByText(/was not accepted\. Nobody signed in/u).waitFor();
  assert.ok(own.vscode.asked[0].includes(server.fingerprint)); assert.deepEqual([server.signedIn, server.failures], [[], []]);
  own.vscode.answer = true; await button('Test Connection').click(); await dialog.getByText(/did not accept the user name or the authentication\. Check the user name and the password\./u).waitFor(); await page.shot('ssh-window-wrong');
  const focused = () => page.evaluate(() => document.activeElement.textContent); assert.equal(await focused(), 'Test Connection', 'the keys stay with the window');
  await field('Password').fill(password); await button('Test Connection').click(); await dialog.getByText(`Signed in to 127.0.0.1:${server.port} as ${USER}.`).waitFor(); await page.evaluate(() => window.flush()); assert.equal(await focused(), 'Test Connection');
  assert.equal(own.vscode.asked.length, 2, 'an accepted key is not asked about again'); await page.shot('ssh-window');
  assert.ok(await dialog.evaluate(item => item.scrollWidth <= item.clientWidth && item.querySelector('.rb-sshc-form').scrollWidth <= item.querySelector('.rb-sshc-form').clientWidth), 'nothing is wider than the window');
  assert.deepEqual(own.network.ssh.rows(), [], 'a test keeps nothing');
  await dialog.getByRole('button', { name: 'OK' }).click(); await dialog.waitFor({ state: 'detached' });
  const [row] = own.network.ssh.rows(); await until(async () => await field('SSH configuration').inputValue() === row.id, 'the new configuration in the list');
  assert.deepEqual([await field('SSH configuration').locator('option:checked').textContent(), row.user, row.hasSecret], [`${USER}@127.0.0.1:${server.port}`, USER, true]);
  await field('Local port').fill('70000'); await page.evaluate(() => window.flush()); assert.deepEqual(await page.evaluate(() => window.failures.splice(0)), ['Enter a local port from 1 to 65535, or leave it dynamic.']); assert.equal(await field('Local port').inputValue(), '70000', 'what is wrong stays to be changed');
  await field('Local port').fill(''); await page.evaluate(() => window.flush()); await page.shot('ssl-tunnel');
  // SSH keeps the connection from others, so nothing has to be chosen for the way to another computer.
  assert.equal(await page.getByText(/Up to the SSH server the connection is encrypted/u).count(), 1); assert.equal(await button('Connect Without SSL').count(), 0);
  assert.equal(own.network.get(session.snapshot().selectedId).tunnel.on, false, 'nothing is kept before Apply');
  const after = await session.dispatch({ action: 'apply', connect: false }); assert.deepEqual([after.problem, after.selected.network.tunnel, after.dataSources[0].dirty], [null, { on: true, configuration: row.id, localPort: 0 }, false]);
  assert.equal(jdbcAdapter.list()[0].profile.postgresqlTls, 'disable');
  for (const place of [own.context.workspaceState.dump(), own.context.globalState.dump(), JSON.stringify(after), JSON.stringify(own.vscode.asked), await page.content()]) assert.ok(!place.includes(password));
  assert.ok(own.context.secrets.dump().includes(password));
});

test('the page SSH/SSL has the form of the original, and its files, modes and copies', { skip: runtime.skip, timeout: 120000 }, async t => {
  const own = editor(), jdbcAdapter = postgres(), keySecret = secret(), configuration = randomUUID(); t.after(() => own.close());
  await own.network.ssh.apply({ rows: [{ id: configuration, host: 'gate.example.test', port: 22, user: 'me' }] });
  const [first, second] = ['First', 'Second'].map(name => ({ id: randomUUID(), name, host: `${name.toLowerCase()}.example.test`, port: 5432, user: 'app', database: 'app', schema: 'public', postgresqlTls: 'verify-full', ca: '', jar: path.resolve('approved.jar'), connectionType: 'default' }));
  for (const profile of [first, second]) await jdbcAdapter.save({ profile });
  const file = name => path.join(os.tmpdir(), `ก ${name}`); await own.network.set(second.id, { tunnel: { on: true, configuration, localPort: 5555 }, tls: { cert: file('c.pem'), key: file('c.key') } }, { engine: 'postgresql', keyPassword: keySecret });
  const session = createDataSourceDialogSession(manager, { selectedId: first.id, jdbcAdapter, sourceNetwork: own.network, sshConfigurations: own.network.ssh }), page = await browserPage(t, own, { session, light: true }), { field, button } = page; await page.shot('ssl-light');
  const names = await page.locator('#fields [aria-label]').evaluateAll(items => items.map(item => item.getAttribute('aria-label')));
  assert.deepEqual(names, ['Use SSH tunnel', 'SSH configuration', 'SSH Configurations', 'Copy SSH settings from another data source', 'Local port', 'Use SSL', 'CA file', 'Select CA File', 'IDE', 'Java', 'System', 'Client certificate file', 'Select Client Certificate File', 'Client key file', 'Select Client Key File', 'Client key password', 'Save', 'Mode']);
  const lefts = await page.locator('.rb-datasources-ssl .rb-datasources-general-row > .rb-datasources-field:first-child > .rb-datasources-input').evaluateAll(items => new Set(items.map(item => Math.round(item.getBoundingClientRect().left))).size); assert.equal(lefts, 1, 'one column of fields');
  assert.ok(await page.evaluate(() => { const item = document.getElementById('fields'); return item.scrollWidth <= item.clientWidth; }), 'nothing is wider than the page');
  assert.deepEqual([await field('Use SSL').isChecked(), await field('Mode').inputValue(), await field('Java').isDisabled(), await field('Client key password').getAttribute('placeholder')], [true, 'verify-full', true, '']);
  page.picked.file = file('ca.pem'); await field('Select CA File').click(); await until(async () => await field('CA file').inputValue() === file('ca.pem'), 'the chosen file'); assert.deepEqual([page.picked[0], session.snapshot().selected.profile.ca], ['Select CA File', file('ca.pem')]);
  // Copy from… takes the settings of the other source, and its password of the key without showing it.
  await button('Copy from…').click(); await page.shot('ssl-copy'); assert.deepEqual(await page.getByRole('menuitem').allTextContents(), ['Second']); await page.keyboard.press('Enter');
  await until(async () => await field('Client key file').inputValue() === file('c.key'), 'the copied files'); assert.deepEqual([await field('Client certificate file').inputValue(), await field('Client key password').getAttribute('placeholder'), await field('CA file').inputValue()], [file('c.pem'), '<hidden>', '']);
  await button('Copy SSH settings from another data source').click(); await page.getByRole('menuitem', { name: 'Second' }).click(); await until(async () => await field('Local port').inputValue() === '5555', 'the copied tunnel');
  assert.deepEqual([await field('SSH configuration').inputValue(), await field('Use SSH tunnel').isChecked()], [configuration, true]);
  const after = await session.dispatch({ action: 'apply', connect: false }); assert.equal(after.problem, null); assert.ok(!JSON.stringify(after).includes(keySecret)); assert.equal(await own.network.keyPassword(first.id), keySecret);
  // One of the two files alone is refused before anything is kept.
  await page.evaluate(state => window.draw(state), after); await field('Client key file').fill(''); await page.evaluate(() => window.flush()); const refused = await session.dispatch({ action: 'apply', connect: false });
  assert.match(refused.problem.message, /client certificate file and the client key file together/u); assert.equal(own.network.get(first.id).tls.key, file('c.key'));
});

test('Tools > SSH Configurations keeps the remote workspaces, and an accepted key is refused when it changes', { skip: runtime.skip, timeout: 120000 }, async t => {
  const password = secret(), passphrase = secret(), pair = sshKey('ed25519', { passphrase, cipher: 'aes256-ctr' }), folder = fs.mkdtempSync(path.join(os.tmpdir(), 'rb-ก-')), keyFile = path.join(folder, 'id ก'); fs.writeFileSync(keyFile, pair.private); t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  const workspace = { id: 'build', host: 'build.example.test', user: 'dev', root: '/srv/app', knownHostsPath: path.join(folder, 'known_hosts'), python: 'python3.11' }, broken = { id: 'half', host: 'half.example.test', user: 'dev', root: '/srv', knownHostsPath: 'relative' };
  const own = editor({ profiles: [workspace, broken] }), users = { me: { password, key: pair.public } }; t.after(() => own.close());
  const first = await serverOf(t, { users }), page = await browserPage(t, own), { field, button } = page;
  await page.evaluate(() => { window.updates = 0; window.settings = window.pages.createSshConfigurationsPage({ content: document.getElementById('content'), run: request => window.extension('rocketbrain.ssh.configurations', request), pickFile: window.pick, update: () => { window.updates++; } }); window.settings.render(); });
  const rows = page.locator('.rb-sshc-row'), changed = () => page.evaluate(() => window.settings.changed()), apply = () => page.evaluate(() => window.settings.apply().then(() => '', error => error.message));
  await rows.first().waitFor(); assert.deepEqual([await rows.allTextContents(), await button('Remove').isDisabled(), await button('Edit').isDisabled(), await changed()], [['dev@build.example.test:22', 'dev@half.example.test:22'], true, true, false]);
  assert.deepEqual(await field('Authentication type').locator('option').allTextContents(), ['Key pair', 'OpenSSH config and authentication agent']); await page.shot('ssh-page-workspace');
  // A key pair with a passphrase, in a folder with a letter that is in no code page.
  await button('Add').click(); await field('Host').fill('127.0.0.1'); await field('Port').fill(String(first.port)); await field('Username').fill('me'); await field('Authentication type').selectOption('key');
  page.picked.file = keyFile; await button('Browse').click(); await until(async () => await field('Private key file').inputValue() === keyFile, 'the key file'); await field('Passphrase').fill(passphrase);
  await button('Edit').click(); await page.keyboard.type('Gate'); await page.keyboard.press('Enter'); assert.deepEqual([await rows.allTextContents(), await changed()], [['Gate', 'dev@build.example.test:22', 'dev@half.example.test:22'], true]);
  await button('Test Connection').click(); await page.getByText(`Signed in to 127.0.0.1:${first.port} as me.`).waitFor(); await page.shot('ssh-page');
  // What another window added meanwhile, and the remote workspaces, stay.
  const other = randomUUID(); await own.network.ssh.apply({ rows: [...own.network.ssh.list(), { id: other, host: 'elsewhere.example.test', user: 'you' }] }); assert.equal(await apply(), '');
  assert.deepEqual([own.vscode.profiles, own.network.ssh.rows().map(row => row.label).sort(), await changed()], [[workspace, broken], ['Gate', 'dev@build.example.test:22', 'dev@half.example.test:22', 'you@elsewhere.example.test:22'], false]);
  await rows.filter({ hasText: 'build' }).click(); await field('Port').fill('2222'); assert.equal(await apply(), ''); assert.deepEqual(own.vscode.profiles, [{ ...workspace, port: 2222 }, broken], 'only what was changed of a remote workspace is written');
  assert.ok(!own.context.globalState.dump().includes(passphrase) && !(await page.content()).includes(passphrase));
  // The same address with another key.
  const { port } = first; await first.close(); const second = await serverOf(t, { users, port }); await rows.filter({ hasText: 'Gate' }).click(); assert.equal(await field('Passphrase').getAttribute('placeholder'), '<hidden>');
  await button('Test Connection').click(); await page.getByText(/is another one than the one that was accepted\. Nobody signed in/u).waitFor(); assert.deepEqual([second.signedIn, own.vscode.asked.length], [[], 1]); await page.shot('ssh-page-changed-key');
  await button('Forget Host Key').click(); await button('Forget Host Key').waitFor({ state: 'detached' }); await button('Test Connection').click(); await page.getByText(`Signed in to 127.0.0.1:${port} as me.`).waitFor(); assert.ok(own.vscode.asked[1].includes(second.fingerprint));
  // Duplicate, a mistake that Apply names, and Remove with the key of the list.
  await button('Duplicate').click(); await field('Host').fill('not a host'); assert.match(await apply(), /not a host is no host name/u); await page.getByText(/not a host is no host name/u).waitFor(); assert.equal(own.network.ssh.rows().length, 4);
  await page.getByRole('listbox').focus(); await page.keyboard.press('Delete'); assert.equal(await changed(), false); await rows.filter({ hasText: 'Gate' }).click(); await button('Remove').click(); assert.equal(await apply(), ''); assert.deepEqual([own.network.ssh.rows().some(row => row.name === 'Gate'), own.context.secrets.keys()], [false, []]);
});

test('Settings of Database has the page: it asks the extension, and Apply and Revert know its changes', async () => {
  const { createWorkbench } = require('./support/desktop-workbench-harness.js'), flush = async () => { for (let index = 0; index < 8; index++) await new Promise(resolve => setImmediate(resolve)); };
  const own = editor({ profiles: [{ id: 'build', host: 'build.example.test', user: 'dev', root: '/srv', knownHostsPath: 'C:\\known' }] }), asked = [], configurationService = { keys: () => ({ default: [] }), inspect: () => ({}), getValue: () => undefined, async updateValue() { assert.fail('the extension writes'); } };
  const row = { id: randomUUID(), host: 'gate.example.test', port: 22, user: 'me' }; await own.network.ssh.apply({ rows: [...own.network.ssh.list(), row] });
  const workbench = createWorkbench('datagrip', false, 1, [], { configurationService, externalCommands: { 'rocketbrain.ssh.configurations': async request => { asked.push(request.action); return own.run('rocketbrain.ssh.configurations', JSON.parse(JSON.stringify(request))); } } });
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'recorded:database:Tools > SSH Configurations' }); await flush();
  const within = element => element.children.flatMap(child => [child, ...within(child)]), dialog = () => within(workbench.root.querySelector('.rb-settings-backdrop')), named = name => dialog().find(element => element.attributes.get('aria-label') === name), button = name => dialog().find(element => element.tag === 'button' && element.textContent === name);
  const names = () => dialog().filter(element => element.className.split(' ').includes('rb-sshc-row')).map(element => element.textContent), type = text => { const field = named('Username'); field.value = text; field.listeners.get('input')({}); };
  assert.deepEqual([asked, names(), button('Apply').disabled], [['list'], ['me@gate.example.test:22', 'dev@build.example.test:22'], true]);
  type('you'); assert.deepEqual([names()[0], button('Apply').disabled], ['you@gate.example.test:22', false]); button('Revert changes').click(); await flush(); assert.deepEqual([names()[0], button('Apply').disabled], ['me@gate.example.test:22', true]);
  type('ก'); button('Apply').click(); await flush(); assert.deepEqual([asked, own.network.ssh.rows().map(item => item.user), button('Apply').disabled], [['list', 'apply'], ['ก', 'dev'], true]);
  // What cannot be kept is named at the foot of Settings, and stays to be changed.
  type(''); button('Apply').click(); await flush(); assert.equal(button('Apply').disabled, false); assert.ok(dialog().some(element => /^SSH Configurations: .*user name/iu.test(element.textContent))); await own.close();
});

test('questions stand before our windows, and nothing can be done in a project that is not trusted', { skip: runtime.skip, timeout: 60000 }, async t => {
  const own = editor({ trusted: false }); t.after(() => own.close()); const page = await browserPage(t, own);
  await page.evaluate(() => { const root = document.getElementById('root'); void window.pages.showSshConfigurations({ root, closeDialog: undefined }, { run: request => window.extension('rocketbrain.ssh.configurations', request), pickFile: window.pick }).then(value => { window.ended = [value]; }); });
  await page.getByText('Trust this project to use SSH configurations.').waitFor(); assert.equal(await page.getByRole('button', { name: 'Add', exact: true }).isDisabled(), true); assert.match((await own.run('rocketbrain.ssh.configurations', { action: 'test', row: { id: randomUUID(), host: 'a.test', user: 'b' }, testId: 'x' })).failed, /Trust this workspace/u);
  assert.equal(await page.evaluate(() => { const question = document.createElement('div'); question.className = 'monaco-dialog-modal-block'; document.getElementById('root').append(question); const isFirst = document.elementFromPoint(300, 300) === question; question.remove(); return isFirst; }), true);
  await page.keyboard.press('Escape'); await until(() => page.evaluate(() => !!window.ended && window.ended[0] === undefined), 'the end of the window'); assert.equal(await page.getByRole('dialog').count(), 0);
});
