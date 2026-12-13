'use strict';

// Settings > Version Control > Commit: Limit body line and Limit subject line also hold in Rocketbrain's Commit tool window
// (orig-dg/settings-vcs-commit-body-0266.json and -subject-0266.json for the two rows and their right margins).

const assert = require('node:assert/strict');
const test = require('node:test');
const { page, overLimits, limitText } = require('../src/vcs/git-tool-windows-vscode');

const snapshot = { branch: 'main', staged: [], unstaged: [], canCommit: false };
const options = { showStaged: true, showUnstaged: true, openMode: 'diff' };

test('lines past the commit message limits are found by line, with the first line on its own limit when it has one', () => {
  const message = 's'.repeat(60) + '\n\n' + 'b'.repeat(80) + '\nshort';
  assert.deepEqual(overLimits(message, { on: false, body: 72, subject: 50 }), []);
  assert.deepEqual(overLimits(message, { on: true, body: 72, subject: null }), [{ line: 3, over: 8, limit: 72 }]);
  assert.deepEqual(overLimits(message, { on: true, body: 72, subject: 50 }), [{ line: 1, over: 10, limit: 50 }, { line: 3, over: 8, limit: 72 }]);
  assert.deepEqual(overLimits('x'.repeat(73), { on: true, body: 72, subject: null }), [{ line: 1, over: 1, limit: 72 }]);
  assert.equal(limitText([{ line: 1, over: 1, limit: 72 }]), 'Line 1 is 1 character past 72');
  assert.equal(limitText([1, 2, 3, 4].map(line => ({ line, over: 2, limit: 72 }))),
    'Line 1 is 2 characters past 72 · Line 2 is 2 characters past 72 · Line 3 is 2 characters past 72 · 1 more');
});

test('the Commit tool window shows the note for its draft and checks again as the message is typed', () => {
  const draft = 'b'.repeat(75);
  const html = page('commit', [], null, snapshot, null, options, draft, null, 'nonce', null, null, { on: true, body: 72, subject: null });
  assert.match(html, /<p class="limit" id="messageLimit" role="status" data-on="1" data-body="72" data-subject="">Line 1 is 3 characters past 72<\/p>/);
  assert.match(html, /const overLimits=function overLimits\(message, limits\)/);
  assert.match(html, /limitNote\.textContent=limitText\(overLimits\(event\.target\.value,limits\)\)/);
  const off = page('commit', [], null, snapshot, null, options, draft, null, 'nonce');
  assert.match(off, /data-on="0" data-body="72" data-subject=""><\/p>/);
  const subject = page('commit', [], null, snapshot, null, options, 's'.repeat(55), null, 'nonce', null, null, { on: true, body: 72, subject: 50 });
  assert.match(subject, /data-subject="50">Line 1 is 5 characters past 50<\/p>/);
});
