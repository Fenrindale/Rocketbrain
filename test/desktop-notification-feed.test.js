'use strict';

// The Notifications tool window of both modes: what is new (desktop/workbench/rocketbrainNotificationFeed.ts), the bell, Mark All Notifications as
// Read, and Find… in the page (src/db/notifications-vscode.js). docs/desktop-06010-tool-windows.md.

const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const esbuild = require('esbuild');
const { browserRuntime } = require('./helpers/browser-runtime');
const { normalizeSnapshot, registerDatabaseNotifications } = require('../src/db/notifications-vscode');

const runtime = browserRuntime(), plain = value => JSON.parse(JSON.stringify(value));

function feedOf() {
  const code = esbuild.buildSync({ stdin: { contents: "export * from './rocketbrainNotificationFeed';", resolveDir: path.resolve(__dirname, '../desktop/workbench'), loader: 'ts' }, bundle: true, format: 'cjs', write: false }).outputFiles[0].text, module = { exports: {} };
  vm.runInNewContext(code, { module, exports: module.exports });
  const commands = {}, heard = new Set(), bells = [], opened = [], marks = new Set(), model = { notifications: [], onDidChangeNotification: run => { heard.add(run); return { dispose: () => heard.delete(run) }; } }, state = { isShown: false };
  const say = (raw, more) => { const item = { severity: 1, message: { raw }, source: 'Git', ...more, close() { model.notifications.splice(model.notifications.indexOf(item), 1); for (const run of heard) run(); } }; model.notifications.unshift(item); for (const run of heard) run(); return item; };
  const feed = module.exports.connectNotificationFeed({ service: { model }, link: 'command:own?', open: at => opened.push(at), isShown: () => state.isShown,
    command: (id, run) => { commands[id.split('.').at(-1)] = run; return { dispose: () => delete commands[id.split('.').at(-1)] }; },
    button: () => ({ classList: { toggle: (name, on) => on ? marks.add(name) : marks.delete(name) } }), bell: look => { const bell = { ...look, dispose() { bell.isGone = true; } }; bells.push(bell); return bell; } });
  return { feed, commands, bells, opened, marks, say, heard, show(on) { state.isShown = on; feed.update(); }, rows: () => plain(commands.notificationsSnapshot()).notifications };
}

test('a notification is counted until the window was open, and is new until it is closed again', () => {
  const app = feedOf(), look = () => { const live = app.bells.filter(bell => !bell.isGone); assert.equal(live.length, 1); return [live[0].text, live[0].tooltip, app.marks.has('rb-tool-unread')]; };
  assert.deepEqual(look(), ['$(bell)', 'No new notifications', false]); app.say('One'); assert.deepEqual(look(), ['$(bell-dot)', '1 new notification', true]); const two = app.say('Two'); assert.deepEqual(look(), ['$(bell-dot)', '2 new notifications', true]);
  two.close(); assert.deepEqual(look(), ['$(bell-dot)', '1 new notification', true]); app.show(true); assert.deepEqual(look(), ['$(bell)', 'No new notifications', false]); assert.deepEqual(app.rows().map(row => row.isNew), [true], 'it keeps its point while it is read');
  app.say('Three'); assert.deepEqual(look()[1], 'No new notifications', 'the window is open'); app.show(false); assert.deepEqual(app.rows().map(row => [row.message, row.isNew]), [['Three', undefined], ['One', undefined]]);
  app.say('Four'); app.show(true); app.commands.notificationsMarkRead(); assert.deepEqual(app.rows().filter(row => row.isNew), []); app.show(false);
  app.say('Five'); app.commands.notificationsMarkRead(); assert.deepEqual(look(), ['$(bell)', 'No new notifications', false]);
  app.feed.closeFirst(); assert.deepEqual(app.rows().map(row => row.message), ['Four', 'Three', 'One']); assert.equal(app.commands.notificationsClearAll(), true); assert.deepEqual(app.rows(), []);
  app.feed.dispose(); assert.deepEqual([app.heard.size, Object.keys(app.commands).length, app.bells.filter(bell => !bell.isGone).length], [0, 0, 0]);
});

test('only a link of our own opens its file, and a service without a model has nothing to show', () => {
  const app = feedOf(); app.say('See', { message: { raw: 'See it', linkedText: { nodes: ['See ', { label: 'it', href: 'command:own?7' }, { label: 'other', href: 'https://example.com' }] } } });
  const [row] = app.rows(); assert.deepEqual(row.parts, ['See ', { label: 'it' }, { label: 'other' }]); assert.deepEqual(normalizeSnapshot({ available: true, notifications: [row] }).notifications[0].isNew, true);
  assert.deepEqual([app.commands.notificationLink(row.id, 1), app.commands.notificationLink(row.id, 2), app.commands.notificationLink(row.id, 0), app.commands.notificationLink(99, 1)], [true, false, false, false]); assert.deepEqual(app.opened, [7]);
});

test('Find… keeps what holds the words; the first Escape empties the field and the second closes it', { skip: runtime.skip }, async t => {
  let provider; const commands = {}, posted = [], shown = [], rows = [{ id: 1, severity: 1, message: 'Pushed 2 commits', source: 'Git', isNew: true }, { id: 2, severity: 3, message: 'Connection refused', source: 'Database' }];
  const vscode = { window: { registerWebviewViewProvider: (id, value) => { provider = value; return { dispose() {} }; } }, commands: { registerCommand: (id, run) => { commands[id] = run; return { dispose() {} }; }, executeCommand: async id => id.endsWith('Snapshot') ? { available: true, notifications: rows } : undefined } };
  const registration = registerDatabaseNotifications(vscode); t.after(() => registration.dispose()); const listen = () => ({ dispose() {} }), view = { visible: true, show: keep => shown.push(keep), webview: { postMessage: async message => { posted.push(message); return true; }, onDidReceiveMessage: listen }, onDidChangeVisibility: listen, onDidDispose: listen };
  provider.resolveWebviewView(view); await new Promise(resolve => setImmediate(resolve)); await commands['rocketbrain.db.notifications.find'](); assert.deepEqual(shown, [false]); assert.deepEqual(posted.at(-1), { type: 'find' });
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true }); t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 420, height: 400 } }), errors = []; page.on('pageerror', error => errors.push(String(error)));
  await page.setContent(view.webview.html.replace(/<meta http-equiv="Content-Security-Policy"[^>]*>/u, '<script>window.acquireVsCodeApi = () => ({ postMessage() {}, getState() {}, setState() {} });</script>')); const tell = message => page.evaluate(value => window.postMessage(value, '*'), message), texts = () => page.$$eval('.item', items => items.map(item => [item.classList.contains('new'), item.innerText.includes('Pushed') ? 'push' : 'refuse'])), field = page.getByLabel('Find in notifications');
  await tell(posted.find(message => message.type === 'snapshot')); await page.waitForSelector('.item'); assert.deepEqual(await texts(), [[true, 'push'], [false, 'refuse']]); assert.equal(await field.isVisible(), false);
  if (process.env.RB_PD_SHOTS) await page.screenshot({ path: path.join(process.env.RB_PD_SHOTS, 'notifications.png') });
  await tell({ type: 'find' }); await field.waitFor(); assert.equal(await page.evaluate(() => document.activeElement.getAttribute('aria-label')), 'Find in notifications'); await page.keyboard.type('DATA'); assert.deepEqual(await texts(), [[false, 'refuse']]);
  await tell({ type: 'snapshot', available: true, notifications: rows }); await page.waitForTimeout(50); assert.deepEqual(await texts(), [[false, 'refuse']], 'news leaves the words alone'); await field.fill('nothing'); assert.match(await page.locator('#list').innerText(), /No notification holds these words/u);
  if (process.env.RB_PD_SHOTS) await page.screenshot({ path: path.join(process.env.RB_PD_SHOTS, 'notifications-find.png') });
  await page.keyboard.press('Escape'); assert.equal(await field.isVisible(), true); assert.equal((await texts()).length, 2); await page.keyboard.press('Escape'); assert.equal(await field.isVisible(), false);
  await page.keyboard.press('Control+F'); assert.equal(await field.isVisible(), true); assert.deepEqual(errors, []);
});
