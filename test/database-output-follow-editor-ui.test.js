'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { ResultsView } = require('../src/results');
const { browserRuntime } = require('./helpers/browser-runtime');

const runtime = browserRuntime();

test('Database Output follows empty and populated SQL editors in the actual webview',
  { skip: runtime.skip, timeout: 45000 }, async t => {
    const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
    t.after(() => browser.close());
    const page = await browser.newPage({ viewport: { width: 1250, height: 760 } });
    const errors = [], unexpected = [];
    page.on('pageerror', error => errors.push(error.stack || error.message));
    await page.route('**/*', async route => {
      const name = route.request().url().split('/').at(-1);
      if (name === 'results.js' || name === 'results.css') {
        const body = fs.readFileSync(path.join(__dirname, '../src/ui', name), 'utf8');
        await route.fulfill({ contentType: name.endsWith('.js') ? 'application/javascript' : 'text/css', body });
      } else { unexpected.push(route.request().url()); await route.abort(); }
    });

    let receive, editorChanged, configurationChanged, showTimestamp = false, softWraps = false;
    let session = 'session-a', delivery = Promise.resolve();
    const vscode = {
      Uri: { joinPath: (root, ...parts) => path.posix.join(root, ...parts) },
      workspace: {
        isTrusted: true,
        getConfiguration(section) {
          if (section === 'rocketbrain.editor') return { get: (key, fallback) => key === 'consoleSoftWraps' ? softWraps : fallback };
          assert.equal(section, 'rocketbrain.database');
          return { get: (key, fallback) => key === 'showTimestampForQueryOutput' ? showTimestamp : fallback };
        },
        onDidChangeConfiguration(handler) { configurationChanged = handler; return { dispose() {} }; }
      },
      commands: { executeCommand: async () => undefined },
      window: {
        onDidChangeActiveTextEditor(handler) { editorChanged = handler; return { dispose() {} }; },
        showErrorMessage(message) { assert.fail(message); }
      }
    };
    const results = new ResultsView(vscode, { extensionUri: '/virtual/rocketbrain', subscriptions: [] },
      { querySessionForEditor: () => session });
    const view = { visible: true, show() {}, onDidDispose() {}, webview: {
      cspSource: 'https://rocketbrain.test',
      asWebviewUri: uri => 'https://rocketbrain.test/' + path.posix.basename(uri),
      onDidReceiveMessage(handler) { receive = handler; return { dispose() {} }; },
      postMessage(message) {
        delivery = delivery.then(() => page.evaluate(data =>
          window.dispatchEvent(new MessageEvent('message', { data })), message));
        return delivery;
      }
    } };
    results.resolveWebviewView(view);
    await page.exposeFunction('__postToHost', message => receive(message));
    await page.evaluate(() => { window.acquireVsCodeApi = () => ({
      postMessage: message => window.__postToHost(message), getState: () => undefined,
      setState() {}
    }); });
    await page.setContent(view.webview.html, { waitUntil: 'networkidle' });
    await delivery;

    const pressed = id => page.locator('#database-output-show-' + id).getAttribute('aria-pressed');
    const switchEditor = async (uri, currentSession) => {
      session = currentSession;
      editorChanged({ document: { uri: { toString: () => uri } } });
      await delivery;
    };
    const first = results.begin('SELECT 1', 'Source A · console',
      { sessionId: 'session-a', queryEditor: { uri: 'file:/a.sql' } });
    results.finish(first, { columns: ['n'], rows: [[1]], rowCount: 1 });
    await delivery;
    assert.equal(await pressed('results'), 'true');
    // DataGrip's Output lines: the statement after its schema prompt, then the outcome.
    const statement = page.locator('#database-output-log .database-output-statement').first();
    const outcome = page.locator('#database-output-log .database-output-message').first();
    assert.equal(await statement.textContent(), 'Source A> SELECT 1', 'the mocked setting hides timestamps');
    assert.equal(await outcome.textContent(), '1 row retrieved starting from 1');
    showTimestamp = true;
    configurationChanged({ affectsConfiguration: key => key === 'rocketbrain.database.showTimestampForQueryOutput' });
    await delivery;
    assert.match(await statement.textContent(), /^\[\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}:\d{3}\] Source A> SELECT 1$/u, 'Apply updates the live Output log');
    assert.match(await outcome.textContent(), /^\[[^\]]+\] 1 row retrieved starting from 1$/u);
    showTimestamp = false;
    configurationChanged({ affectsConfiguration: key => key === 'rocketbrain.database.showTimestampForQueryOutput' });
    await delivery;
    assert.equal(await statement.textContent(), 'Source A> SELECT 1', 'disabling the setting removes the timestamp');

    // Editor | General | Console: Use soft wraps in console decides how the log starts and what Restore Default Layout returns to.
    const softWrap = page.locator('#database-output-soft-wrap');
    const wrapping = () => page.locator('#database-output-log').evaluate(element => getComputedStyle(element).whiteSpace);
    const softWrapsChanged = async value => {
      softWraps = value;
      configurationChanged({ affectsConfiguration: key => key === 'rocketbrain.editor.consoleSoftWraps' });
      await delivery;
    };
    assert.deepEqual([await softWrap.getAttribute('aria-pressed'), await wrapping()], ['false', 'pre']);
    await softWrapsChanged(true);
    assert.deepEqual([await softWrap.getAttribute('aria-pressed'), await wrapping()], ['true', 'pre-wrap'], 'Apply rewraps the open log');
    await page.evaluate(() => document.getElementById('database-output-soft-wrap').click());
    results.sendDatabaseOutput();
    await delivery;
    assert.equal(await wrapping(), 'pre', 'a Soft-Wrap press holds when more output arrives');
    await page.evaluate(() => document.getElementById('database-output-restore-layout').click());
    assert.deepEqual([await softWrap.getAttribute('aria-pressed'), await wrapping()], ['true', 'pre-wrap'],
      'Restore Default Layout returns to the setting');
    await softWrapsChanged(false);
    assert.deepEqual([await softWrap.getAttribute('aria-pressed'), await wrapping()], ['false', 'pre']);

    await switchEditor('file:/b.sql', 'session-b');
    assert.equal(await pressed('output'), 'true', 'an empty SQL console must show its Output tab');
    // Like DataGrip, an empty console's Output log is blank, without a placeholder sentence.
    assert.equal(await page.locator('#database-output-log li').count(), 0);
    assert.equal(await page.locator('#database-output-empty').isVisible(), false);

    const second = results.begin('SELECT 2', 'Source B · console',
      { sessionId: 'session-b', queryEditor: { uri: 'file:/b.sql' } });
    results.finish(second, { columns: ['n'], rows: [[2]], rowCount: 1, durationMs: 670, executionMs: 6, fetchingMs: 664,
      state: { connected: true, connectionId: 21 } });
    await delivery;
    assert.equal(await pressed('results'), 'true', 'running a query selects its Result tab');
    // A new server connection writes DataGrip's "Connected" line before the statement, and row timing is split.
    assert.deepEqual(await page.locator('#database-output-log li').last().locator(':scope > div').allTextContents(),
      ['Connected', 'Source B> SELECT 2', '1 row retrieved starting from 1 in 670 ms (execution: 6 ms, fetching: 664 ms)']);

    await switchEditor('file:/a.sql', 'session-a');
    assert.equal(await pressed('results'), 'true', 'a console with a result restores its Result tab');

    await switchEditor('file:/c.sql', 'session-c');
    const update = results.begin('UPDATE example SET n = 3', 'Source C · console',
      { sessionId: 'session-c', queryEditor: { uri: 'file:/c.sql' } });
    results.finish(update, { columns: [], rows: [], rowCount: 0, affectedRows: 1,
      durationMs: 1, state: { autocommit: true } });
    await delivery;
    assert.equal(await pressed('output'), 'true', 'a statement without a result set must open Output');
    await switchEditor('file:/a.sql', 'session-a');
    await switchEditor('file:/c.sql', 'session-c');
    assert.equal(await pressed('output'), 'true', 'returning to a console after a statement retains its Output tab');
    assert.deepEqual(errors, []);
    assert.deepEqual(unexpected, []);
  });
