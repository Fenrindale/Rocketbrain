'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const esbuild = require('esbuild');
const { browserRuntime } = require('./helpers/browser-runtime');
const { openDebugWindows } = require('./helpers/debug-window-page');

const runtime = browserRuntime(), browser = { skip: runtime ? false : 'no browser', timeout: 120_000 };
const load = () => { const built = esbuild.buildSync({ entryPoints: [path.join(__dirname, '..', 'desktop', 'workbench', 'rocketbrainHttpResponses.ts')], bundle: true, write: false, format: 'cjs', platform: 'node', logLevel: 'silent' }).outputFiles[0].text, module = { exports: {} }; new Function('module', 'exports', 'require', built)(module, module.exports, require); return module.exports; };

const answer = (more = {}) => ({ number: 1, name: 'list', method: 'GET', url: 'http://x.example/a', file: 'D:/p/a.http', line: 2, state: 'done', status: 200, statusText: 'OK', time: 39.4, length: 52, stream: false, socket: false, failed: 0, before: false, after: false,
  sent: { method: 'GET', href: 'http://x.example/a', headers: [['Accept', '*/*']] }, head: { version: 'HTTP/1.1', status: 200, statusText: 'OK', headers: [['Content-Type', 'application/json'], ['X-Own', '1']] }, headTime: 20, redirects: [], kind: 'json', own: 'json', language: 'json', text: '{\n  "a": 1\n}',
  saved: { name: '2026-01-02T030405.200.json', file: 'D:/p/.idea/httpRequests/2026-01-02T030405.200.json' }, files: [], messages: [], logs: { before: [], after: [] }, tests: [], jar: false, ...more });
const marked = shown => { const lines = shown.text.split('\n'); return shown.marks.map(mark => [mark.look, lines[mark.line - 1].slice(mark.from - 1, mark.to - 1), mark.action?.kind]); };

test('the text of an answer holds the request, the status, one line for the headers, the body, its file and the last line', () => {
  const { httpResponseText } = load(), shown = httpResponseText(answer());
  assert.equal(shown.text, ['GET http://x.example/a', '', '', 'HTTP/1.1 200 OK', '(Headers) …Content-Type: application/json…', '', '{', '  "a": 1', '}', '', 'Response file saved.', '> 2026-01-02T030405.200.json', '', 'Response code: 200 (OK); Time: 39ms (39 ms); Content length: 52 bytes (52 B)'].join('\n'));
  assert.equal(shown.language, 'rocketbrain-answer-json');
  assert.deepEqual(marked(shown), [['address', 'GET http://x.example/a', undefined], ['status', 'HTTP/1.1 200 OK', undefined], ['headers', '(Headers) …Content-Type: application/json…', 'headers'], ['note', 'Response file saved.', undefined], ['link', '2026-01-02T030405.200.json', 'open'], ['note', 'Response code: 200 (OK); Time: 39ms (39 ms); Content length: 52 bytes (52 B)', undefined]]);
  assert.deepEqual([shown.chips, shown.folds], [[{ line: 2, text: 'Show Request', action: { kind: 'sent' } }], [{ line: 5, open: false, action: { kind: 'headers' } }]]);
  // Opened parts show all they hold.
  const open = httpResponseText(answer({ sent: { method: 'POST', href: 'http://x.example/a', version: 'HTTP/2', headers: [['Accept', '*/*']], text: 'one\r\ntwo' } }), { sent: true, headers: true });
  assert.deepEqual(open.text.split('\n').slice(0, 11), ['POST http://x.example/a', '', 'Accept: */*', '', 'one', 'two', '', 'HTTP/1.1 200 OK', 'Content-Type: application/json', 'X-Own: 1', '']);
  assert.deepEqual([open.chips[0].text, open.folds], ['Hide Request', [{ line: 9, open: true, action: { kind: 'headers' } }]]);
});

test('pages, streams, connections, pictures and failures each have their own lines', () => {
  const { httpResponseText, httpLogText, httpSize, httpStatus } = load(), tail = shown => shown.text.split('\n');
  const page = httpResponseText(answer({ kind: 'html', own: 'html', text: '<p>', jar: true, files: ['D:/p/out.html'], cut: true, redirects: [{ status: 301, href: 'http://x.example', to: 'http://x.example/a' }] }));
  assert.deepEqual(page.chips.map(chip => [tail(page)[chip.line - 1], chip.text, chip.action.kind]), [['', 'Show Request', 'sent'], ['> 2026-01-02T030405.200.json', 'Show Preview', 'preview'], ['Cookies are preserved between requests:', 'Disable', 'keepNoCookies']]);
  assert.ok(tail(page).includes('301 -> http://x.example/a')); assert.ok(page.text.includes('> D:/p/out.html')); assert.match(page.text, /beginning of the answer/u);
  assert.deepEqual(page.marks.find(mark => mark.action?.kind === 'file').action, { kind: 'file', value: 0 });
  // The line with the code stands before the events of a stream.
  const stream = httpResponseText(answer({ state: 'running', stream: true, kind: 'text', own: undefined, language: undefined, time: undefined, length: undefined, saved: undefined, text: 'data: 1\n\ndata: 2\n' }));
  assert.deepEqual(tail(stream).slice(5), ['', 'Response code: 200 (OK); Time: 20ms (20 ms)', '', 'data: 1', '', 'data: 2'].concat(tail(stream).length > 11 ? [''] : []));
  const socket = httpResponseText(answer({ method: 'WEBSOCKET', socket: true, sent: undefined, text: undefined, kind: undefined, saved: undefined, messages: [{ from: 'client', at: 1, text: 'hi\nyou' }, { from: 'server', at: 2, text: 'hello' }], closed: { code: 1000, reason: 'bye' } }));
  assert.deepEqual(tail(socket).slice(4), ['', '→ hi', 'you', '← hello', '', 'The connection was closed: 1000 bye', '', 'Response code: 200 (OK); Time: 39ms (39 ms)']);
  const failed = httpResponseText(answer({ state: 'error', sent: undefined, head: undefined, text: undefined, kind: undefined, saved: undefined, time: undefined, error: 'This variable has no value: who' }));
  assert.deepEqual([tail(failed), marked(failed).at(-1)], [['GET http://x.example/a', '', 'This variable has no value: who'], ['error', 'This variable has no value: who', undefined]]);
  const picture = httpResponseText(answer({ kind: 'image', own: 'image', text: undefined }), {}, { node: {}, height: 80 }); assert.deepEqual([picture.zone.line, picture.zone.height, tail(picture)[6]], [6, 80, 'Response file saved.']);
  assert.deepEqual([httpSize(999), httpSize(10570), httpSize(2500000), httpStatus(answer()), httpStatus(answer({ state: 'error' }))], ['999 B', '10.57 kB', '2.5 MB', 'Status: 200 (39 ms)', 'Failed']);
  assert.match(httpResponseText(answer({ time: 61234 })).text, /Time: 61234ms \(1 m 1 s 234 ms\)/u);
  assert.deepEqual(marked(httpLogText([{ text: 'a\nb', level: 'log' }, { text: 'bad', level: 'error' }], 'none')), [['error', 'bad', undefined]]);
});

test('the depth of a picture comes from its first bytes', () => {
  const { httpImageDepth } = load(), png = kind => `${'x'.repeat(24)}\x08${String.fromCharCode(kind)}`;
  assert.deepEqual([httpImageDepth('image/png', png(6)), httpImageDepth('image/png', png(2)), httpImageDepth('image/png', png(3)), httpImageDepth('image/gif', `${'x'.repeat(10)}\xf7`), httpImageDepth('image/jpeg', ''), httpImageDepth('image/svg+xml', '')], [32, 24, 8, 8, 24, undefined]);
});

// A page with the Run window and the answers of a run.
async function withRun(options, work) {
  const opened = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
  try {
    const page = await opened.newPage(), errors = []; page.on('pageerror', error => errors.push(error.message)); page.setDefaultTimeout(5000); const { calls } = await openDebugWindows(page, { kind: 'run', height: 420, ...options }), settle = () => page.waitForTimeout(90);
    const texts = selector => page.$$eval(selector, items => items.filter(item => item.offsetParent).map(item => item.textContent)), shot = name => process.env.RB_PD_SHOTS ? page.screenshot({ path: path.join(process.env.RB_PD_SHOTS, `${name}.png`) }) : undefined;
    const start = (items, contents, more = {}) => page.evaluate(({ items, contents, more }) => {
      window.state = { id: 'h1', name: 'a', file: 'D:/p/a.http', environment: '', live: false, items, ...more.state }; window.contents = contents;
      window.answer = (command, args) => command === 'rocketbrain.http.runState' ? window.state : command === 'rocketbrain.http.response' ? { ...window.contents[args.number], ...args.format ? { kind: args.format, text: `as ${args.format}` } : {} } : command === 'rocketbrain.http.tests' ? more.tests : undefined;
      window.program = maker.start('a | list', { run: true, window: { type: 'http', icon: 'http', httpRun: 'h1' } });
    }, { items, contents, more });
    await work({ page, calls, settle, texts, start, shot, lines: () => page.$eval('.rb-http-text .test-viewer', node => node.innerText) }); assert.deepEqual(errors, []);
  } finally { await opened.close(); }
}
const brief = content => { const { number, name, method, url, file, line, state, status, statusText, time, length, stream, socket, failed, before, after, tests } = content; return { number, name, method, url, file, line, state, status, statusText, time, length, stream, socket, failed, before, after, tests: tests.length }; };

test('one request shows its answer alone; its chips, links and buttons act', browser, () => withRun({}, async ({ page, calls, settle, texts, start, shot, lines }) => {
  const content = answer(); await start([brief(content)], { 1: content }); await settle(); await settle();
  assert.match(await lines(), /^GET http:\/\/x\.example\/a\n+ ?Show Request/u); assert.deepEqual([await texts('.rb-http-list'), await texts('.rb-http-tabs .rb-dbg-tab'), await texts('.rb-http-talk')], [[], [], []]);
  // No camera and no exit for a run of requests.
  assert.deepEqual(await page.$$eval('.rb-dbg-bar > .rb-dbg-button', items => items.filter(item => item.offsetParent).map(item => item.getAttribute('aria-label'))), ['Rerun', 'Stop', 'More']);
  assert.deepEqual(await page.$$eval('.rb-http-strip > button', items => items.map(item => `${item.disabled ? '(off) ' : ''}${item.getAttribute('aria-label')}`)), ['View Settings', 'Use Soft Wraps', 'Scroll to the Top', 'Scroll to the End', 'Copy Response Body', 'Open Response File in Editor']);
  await shot('http-one');
  await page.click('.rb-http-chip'); assert.match(await lines(), /Hide Request\s+Accept: \*\/\*/u);
  await page.click('.rb-http-mark-headers'); assert.match(await lines(), /X-Own: 1/u);
  await page.click('.rb-http-mark-link'); assert.deepEqual(calls.at(-1), ['rocketbrain.http.act', { id: 'h1', number: 1, action: 'open' }]);
  await page.click('.rb-http-strip > [aria-label="Copy Response Body"]'); assert.deepEqual(calls.at(-1), ['copy', '{\n  "a": 1\n}']);
  await page.click('.rb-http-strip > [aria-label="View Settings"]'); assert.deepEqual(await page.$$eval('.rb-tool-window-context-menu button', items => items.map(item => `${item.getAttribute('aria-checked') === 'true' ? '✓' : ''}${item.textContent.trim()}`)), ['Text', '✓JSON', 'XML', 'HTML']);
  await page.click('.rb-tool-window-context-menu button:has-text("XML")'); await settle(); assert.match(await lines(), /as xml/u);
  await page.click('.rb-http-strip > [aria-label="Use Soft Wraps"]'); assert.equal(await page.$eval('.rb-http-text .test-viewer', node => node.style.whiteSpace), 'pre-wrap');
  assert.equal(await page.$eval('.rb-dbg-run-tabs .rb-dbg-tab-icon', node => /codicon-pass/u.test(node.className)), true);
}));

test('a run of a file lists its requests; one with a handler has tabs, and its tests stand in the test runner', browser, () => withRun({}, async ({ page, calls, settle, texts, start, shot, lines }) => {
  const one = answer({ after: true, failed: 1, tests: [{ name: 'fine', ok: true }, { name: 'bad', ok: false }], logs: { before: [], after: [{ text: 'from the handler', level: 'log' }] } }), two = answer({ number: 2, name: 'second', state: 'error', status: undefined, head: undefined, text: undefined, kind: undefined, saved: undefined, error: 'No connection' });
  const at = { className: null, output: '', failure: null, durationMs: 1 }, tests = { id: 'h1:1', title: 'Test Results', state: 'completed', startedAt: 1, endedAt: 3, runningNodeId: null, output: '', nodes: [{ ...at, id: 'all', parentId: null, kind: 'project', label: 'Test Results', status: 'failed', order: 0 }, { ...at, id: 'tests', parentId: 'all', kind: 'suite', label: 'Tests', status: 'failed', order: 1 },
    { ...at, id: 'test:0', parentId: 'tests', kind: 'test', label: 'fine', status: 'passed', order: 2 }, { ...at, id: 'test:1', parentId: 'tests', kind: 'test', label: 'bad', status: 'failed', order: 3, failure: { message: 'not so', stack: 'not so\n    at a.http:9' } }] };
  await start([brief(one), brief(two)], { 1: one, 2: two }, { tests }); await settle(); await settle();
  assert.deepEqual(await texts('.rb-http-row'), ['listStatus: 200 (39 ms)', 'secondFailed']); assert.match(await lines(), /No connection/u);
  await page.locator('.rb-http-row').first().click(); await settle(); assert.deepEqual(await texts('.rb-http-tabs .rb-dbg-tab'), ['Console', 'Request', 'Response Handler', 'Tests']);
  await page.click('.rb-http-tabs :text-is("Request")'); assert.match(await lines(), /^GET http:\/\/x\.example\/a\s+Accept: \*\/\*/u); assert.equal(await page.$eval('.rb-http-text .test-viewer', node => node.dataset.language), 'rocketbrain-http');
  await page.click('.rb-http-tabs :text-is("Response Handler")'); assert.equal((await lines()).trim(), 'from the handler');
  await page.click('.rb-http-tabs :text-is("Tests")'); await settle(); await settle(); assert.deepEqual(await texts('.rb-tr-name'), ['Test Results', 'Tests', 'fine', 'bad']); await shot('http-tests');
  assert.ok((await page.$$eval('.rb-http-tests-bar > button', items => items.map(item => item.getAttribute('aria-label')))).includes('Show Passed'));
  // F4 on a request goes to its line; the keys walk the list.
  await page.focus('.rb-http-list'); await page.keyboard.press('ArrowDown'); await settle(); assert.match(await lines(), /No connection/u); await page.keyboard.press('F4'); assert.deepEqual(calls.at(-1), ['rocketbrain.http.act', { id: 'h1', number: 2, action: 'source' }]);
  assert.equal(await page.$eval('.rb-dbg-run-tabs .rb-dbg-tab-icon', node => /codicon-error/u.test(node.className)), true);
}));

test('an open connection takes messages, and a picture is shown in place of a body', browser, () => withRun({}, async ({ page, calls, settle, texts, start, shot, lines }) => {
  const open = answer({ method: 'WEBSOCKET', state: 'running', socket: true, talking: true, text: undefined, kind: undefined, saved: undefined, messages: [{ from: 'server', at: 2, text: 'hello' }] }); await start([brief(open)], { 1: open }, { state: { live: true } }); await settle(); await settle();
  assert.match((await texts('.rb-http-talk-head'))[0], /^Message to be sent to WebSocket/u); await page.fill('.rb-http-talk .test-viewer', '{"a": 1}'); await shot('http-talk'); await page.keyboard.press('Control+Enter'); await settle();
  assert.deepEqual(calls.filter(call => call[0] === 'rocketbrain.http.act').at(-1), ['rocketbrain.http.act', { id: 'h1', number: 1, action: 'send', value: '{"a": 1}' }]); assert.equal(await page.$eval('.rb-http-talk .test-viewer', node => node.value), '');
  await page.click('.rb-http-talk-kind'); await page.click('.rb-tool-window-context-menu button:has-text("JSON")'); assert.equal(await page.$eval('.rb-http-talk .test-viewer', node => node.dataset.language), 'json');
  await page.click('.rb-http-talk [aria-label="Close Connection"]'); assert.deepEqual(calls.at(-1), ['rocketbrain.http.act', { id: 'h1', number: 1, action: 'close' }]);
  const dot = 'iVBORw0KGgoAAAANSUhEUgAAAAUAAAAFCAYAAACNbyblAAAAHElEQVQI12P4//8/w38GIAXDIBKE0DHxgljNBAAO9TXL0Y4OHwAAAABJRU5ErkJggg==', image = answer({ kind: 'image', own: 'image', text: undefined, language: undefined, length: 85, image: { type: 'image/png', data: dot } });
  await page.evaluate(({ image, item }) => { window.state = { ...window.state, live: false, items: [item] }; window.contents = { 1: image }; program.end(); windows.side('run').testChanged('h1'); }, { image, item: brief(image) }); await settle(); await settle();
  assert.equal((await texts('.rb-http-image-about'))[0], '5x5 PNG (32-bit color) 85 B'); await page.click('.rb-http-image [aria-label="Zoom In"]'); await page.click('.rb-http-image [aria-label="Show Chessboard"]'); assert.equal(await page.$eval('.rb-http-image img', node => node.style.width), '10px'); await shot('http-image'); assert.doesNotMatch(await lines(), /hello/u);
}));

test('a run of requests in Services has the gray status behind its name and no way to debug it', browser, () => withRun({ services: { state: { configurations: [{ id: 'c1', name: 'a | list', type: 'http' }], selectedId: 'c1' }, kept: null } }, async ({ page, settle, texts, start, shot }) => {
  const content = answer(); await start([brief(content)], { 1: content }); await settle(); await page.evaluate(() => program.end()); await settle(); await settle(); await shot('http-services');
  assert.ok((await texts('.rb-gitw-row')).some(text => /a \| list\s*Status: 200 \(39 ms\)/u.test(text)), JSON.stringify(await texts('.rb-gitw-row')));
  assert.deepEqual(await page.$$eval('.rb-svc-right .rb-dbg-bar > .rb-dbg-button', items => items.filter(item => item.offsetParent).map(item => `${item.disabled ? '(off) ' : ''}${item.getAttribute('aria-label')}`)), ["Run 'a | list'", "(off) Debug 'a | list'", '(off) Stop', 'More']);
}));
