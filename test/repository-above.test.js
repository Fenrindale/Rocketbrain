'use strict';

const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { repositoryAbove } = require('../src/vcs/repository-above');

test('a project folder finds the repository above it unless that repository ignores it', async t => {
  const root = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'rocketbrain-above-')));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const folder = name => { const made = path.join(root, name); fs.mkdirSync(made, { recursive: true }); return made; };
  const shop = folder('repo/apps/shop'), local = folder('repo/local/copy'), own = folder('repo/own'), repo = path.join(root, 'repo');
  execFileSync('git', ['init', '-q', repo]);
  execFileSync('git', ['init', '-q', own]);
  fs.writeFileSync(path.join(repo, '.gitignore'), 'local/\n');
  assert.equal(await repositoryAbove(shop), repo);
  assert.equal(await repositoryAbove(local), undefined, 'the repository leaves this folder out');
  assert.equal(await repositoryAbove(own), undefined, 'the folder has a repository of its own');
  assert.equal(await repositoryAbove(shop, { git: 'no-such-git-here' }), undefined, 'nothing is opened when Git cannot answer');
});
