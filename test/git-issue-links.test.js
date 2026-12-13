'use strict';

// Settings > Version Control > Issue Navigation in the Git Log window: commit message text that matches a pattern becomes a link,
// and only an http or https link from the selected commit opens.

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const { test } = require('node:test');
const { issueRules, issueSegments, safeIssueUrl } = require('../src/vcs/issue-links');
const { page, registerGitToolWindows } = require('../src/vcs/git-tool-windows-vscode');

const run = promisify(execFile);
const rules = [{ issueRegexp: 'RB-(\\d+)', linkRegexp: 'https://issues.example.com/RB-$1' }];

test('issue rules keep valid patterns only and links keep to http and https', () => {
  assert.deepEqual(issueRules([...rules, { issueRegexp: '(', linkRegexp: 'https://x.example/$0' }, { issueRegexp: 'A', linkRegexp: ' ' },
    { issueRegexp: '', linkRegexp: 'https://x.example' }, { issueRegexp: 'x'.repeat(501), linkRegexp: 'https://x.example' }, null, 'RB-1'])
    .map(rule => [rule.pattern.source, rule.link]), [['RB-(\\d+)', 'https://issues.example.com/RB-$1']]);
  assert.deepEqual(issueRules({ issueRegexp: 'A', linkRegexp: 'https://x.example' }), []);
  assert.equal(safeIssueUrl('https://issues.example.com/RB-1'), 'https://issues.example.com/RB-1');
  assert.equal(safeIssueUrl('javascript:alert(1)'), undefined);
  assert.equal(safeIssueUrl('file:///C:/Windows'), undefined);
  assert.equal(safeIssueUrl('RB-1'), undefined);
});

test('issue segments link each match with its groups, earlier and longer matches first', () => {
  assert.deepEqual(issueSegments('Fix RB-12 and RB-7.\nSee RB-x', issueRules(rules)), [
    { text: 'Fix ' }, { text: 'RB-12', url: 'https://issues.example.com/RB-12' }, { text: ' and ' },
    { text: 'RB-7', url: 'https://issues.example.com/RB-7' }, { text: '.\nSee RB-x' }]);
  const overlap = issueRules([{ issueRegexp: 'RB-\\d', linkRegexp: 'https://a.example/$0' },
    { issueRegexp: 'RB-\\d+', linkRegexp: 'https://b.example/$0' }, { issueRegexp: 'javascript', linkRegexp: 'javascript:$0' }]);
  assert.deepEqual(issueSegments('RB-123 javascript', overlap), [
    { text: 'RB-123', url: 'https://b.example/RB-123' }, { text: ' javascript' }]);
  assert.deepEqual(issueSegments('No issue here', issueRules(rules)), [{ text: 'No issue here' }]);
  assert.deepEqual(issueSegments('', issueRules(rules)), [{ text: '' }]);
  // A tracker entry: the project key pattern with the whole match in the link.
  const tracker = issueRules([{ issueRegexp: '\\b[A-Z][A-Z0-9_]+-\\d+\\b', linkRegexp: 'https://jira.example.com/browse/$0' }]);
  assert.deepEqual(issueSegments('PROJ-42: fix', tracker), [{ text: 'PROJ-42', url: 'https://jira.example.com/browse/PROJ-42' }, { text: ': fix' }]);
});

test('the Log window shows issue IDs of the selected commit as links without letting markup through', () => {
  const log = { repositoryKey: 'k', refs: [], tags: [], commits: [{ id: 'a'.repeat(40), subject: 'Fix RB-12', author: 'A', date: '2026-12-13T10:00:00',
    decoration: '' }], current: 'main' };
  const details = { id: 'a'.repeat(40), message: 'Fix RB-12 <b>now</b>', author: 'A', authored: '2026-12-13', committer: 'A', committed: '2026-12-13',
    files: [] };
  const html = page('log', [], null, log, details, {}, '', null, 'nonce', null, null, undefined, issueRules(rules));
  assert.match(html, /<pre>Fix <button class="issue-link" data-action="issueLink" data-link="0" title="https:\/\/issues\.example\.com\/RB-12">RB-12<\/button> &lt;b&gt;now&lt;\/b&gt;<\/pre>/);
  assert.match(html, /link:target\.dataset\.link/);
  assert.match(page('log', [], null, log, details, {}, '', null, 'nonce'), /<pre>Fix RB-12 &lt;b&gt;now&lt;\/b&gt;<\/pre>/);
});

test('Issue Navigation links of the selected commit open in the browser and nothing else does', async () => {
  const parent = await fs.realpath(os.tmpdir());
  const root = await fs.mkdtemp(path.join(parent, 'rocketbrain-git-issues-'));
  const git = (...args) => run('git', ['-c', 'commit.gpgsign=false', ...args], { cwd: root, windowsHide: true, timeout: 10000,
    env: Object.fromEntries(Object.entries(process.env).filter(([name]) => !/^GIT_/i.test(name))) });
  try {
    await git('init', '--initial-branch=main');
    await git('config', 'user.name', 'Rocketbrain fixture');
    await git('config', 'user.email', 'fixture@example.invalid');
    await fs.writeFile(path.join(root, 'First.java'), 'class First {}\n');
    await git('add', '--', 'First.java');
    await git('commit', '-m', 'Fix RB-12 and RB-7');
    const registrations = new Map(), opened = [], listeners = [];
    let setting = rules;
    const vscode = {
      workspace: { isTrusted: true, workspaceFolders: [{ uri: { scheme: 'file', fsPath: root } }],
        onDidChangeWorkspaceFolders: () => ({ dispose() {} }), openTextDocument: async input => input,
        getConfiguration: section => ({ get: (key, fallback) => section === 'rocketbrain.vcs' && key === 'issueNavigation' ? setting : fallback }),
        onDidChangeConfiguration: listener => { listeners.push(listener); return { dispose() {} }; } },
      window: { registerWebviewViewProvider: (id, provider) => { registrations.set(id, provider); return { dispose() {} }; },
        showInformationMessage: async () => undefined, showWarningMessage: async () => undefined, showTextDocument: async () => undefined },
      commands: { registerCommand: () => ({ dispose() {} }), executeCommand: async id => id },
      env: { openExternal: async uri => { opened.push(uri); return true; } },
      Uri: { file: fsPath => ({ scheme: 'file', fsPath }), parse: text => `parsed:${text}` },
    };
    const context = { workspaceState: { get: () => undefined, update: async () => {} } };
    const api = registerGitToolWindows(context, vscode);
    const logView = { webview: { html: '', onDidReceiveMessage: () => ({ dispose() {} }) }, onDidDispose: () => ({ dispose() {} }) };
    registrations.get('rocketbrain.gitLog').resolveWebviewView(logView);
    await api.refresh('log');
    const commit = api.getState().log.commits[0];
    await api.handle('log', { action: 'issueLink', link: '0' });
    assert.match(api.getState().error, /Select a current issue link/);
    await api.handle('log', { action: 'commit', id: commit.id });
    assert.match(logView.webview.html, /data-link="1"[^>]*>RB-7<\/button>/);
    await api.handle('log', { action: 'issueLink', link: '1' });
    assert.deepEqual(opened, ['parsed:https://issues.example.com/RB-7']);
    for (const link of ['2', '-1', '0x1', undefined]) await api.handle('log', { action: 'issueLink', link });
    assert.equal(opened.length, 1);
    // A pattern removed in Settings takes its links away from the open window.
    setting = [];
    for (const listener of listeners) listener({ affectsConfiguration: key => key === 'rocketbrain.vcs.issueNavigation' });
    assert.doesNotMatch(logView.webview.html, /issue-link"/);
    await api.handle('log', { action: 'issueLink', link: '0' });
    assert.equal(opened.length, 1);
    api.dispose();
  } finally {
    const resolved = await fs.realpath(root);
    if (path.dirname(resolved) === parent && path.basename(resolved).startsWith('rocketbrain-git-issues-'))
      await fs.rm(resolved, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});
