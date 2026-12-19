'use strict';

// Settings > Version Control > Issue Navigation in the Git window: commit message text that matches a pattern becomes a link,
// and only web and mail addresses open.

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const { test } = require('node:test');
const { issueRules, issueSegments, safeIssueUrl } = require('../src/vcs/issue-links');
const { registerGitWindow } = require('../src/vcs/git-window-vscode');
const { fakeVscode } = require('./helpers/git-window-page');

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

test('the Git window gets the links of a commit message and opens web and mail addresses only', async () => {
  const parent = await fs.realpath(os.tmpdir());
  const root = await fs.mkdtemp(path.join(parent, 'rocketbrain-git-issues-'));
  const git = (...args) => run('git', ['-c', 'commit.gpgsign=false', ...args], { cwd: root, windowsHide: true, timeout: 10000,
    env: Object.fromEntries(Object.entries(process.env).filter(([name]) => !/^GIT_/i.test(name))) });
  const calls = [], settings = { issueNavigation: rules }, vscode = fakeVscode(root, calls, settings);
  const window = registerGitWindow({ workspaceState: { get: () => undefined, update: async () => {} } }, vscode, { gitApi: async () => null });
  const told = () => calls.filter(call => call[0] === 'rocketbrain.desktop.gitWindowChanged').map(call => call[1].what);
  try {
    // A Git window that asked before the commands were there reads again (0.403.0 installed check).
    await new Promise(resolve => setImmediate(resolve));
    assert.deepEqual(told(), ['repository']);
    await git('init', '--initial-branch=main');
    await git('config', 'user.name', 'Rocketbrain fixture');
    await git('config', 'user.email', 'fixture@example.invalid');
    await fs.writeFile(path.join(root, 'First.java'), 'class First {}\n');
    await git('add', '--', 'First.java');
    await git('commit', '-m', 'Fix RB-12 and <b>RB-7</b>');
    const { value: { key, refs } } = await window.request('open'), details = async () => (await window.request('details', { key, ids: [refs.head] })).value[0].issues;
    assert.deepEqual(await details(), [{ text: 'Fix ' }, { text: 'RB-12', url: 'https://issues.example.com/RB-12' }, { text: ' and <b>' }, { text: 'RB-7', url: 'https://issues.example.com/RB-7' }, { text: '</b>' }]);
    for (const url of ['https://issues.example.com/RB-7', 'mailto:kim@example.invalid', 'javascript:alert(1)', 'file:///C:/Windows', 'mailto:kim@example.invalid?body=x']) await window.request('openIssue', { url });
    assert.deepEqual(calls.filter(call => call[0] === 'openExternal').map(call => call[1]), ['https://issues.example.com/RB-7', 'mailto:kim@example.invalid']);
    // A pattern removed in Settings takes its links away, and the window reads its commits again.
    settings.issueNavigation = [];
    vscode.configurationChanged('rocketbrain.vcs.issueNavigation');
    assert.equal(await details(), null);
    assert.deepEqual(told(), ['repository', 'repository']);
  } finally {
    window.dispose();
    const resolved = await fs.realpath(root);
    if (path.dirname(resolved) === parent && path.basename(resolved).startsWith('rocketbrain-git-issues-'))
      await fs.rm(resolved, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});
