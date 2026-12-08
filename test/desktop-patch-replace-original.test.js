const test = require('node:test');
const assert = require('node:assert/strict');
const { replaceOriginal } = require('../desktop/patch-workbench.cjs');

test('replacement keeps a declaration before a newly inserted use', () => {
  const declaration = 'const referenceCount = references.references.length;';
  const patched = replaceOriginal(
    `before\n${declaration}\nafter`,
    declaration,
    `${declaration}\nrecord(referenceCount);`
  );
  assert.equal(patched, `before\n${declaration}\nrecord(referenceCount);\nafter`);
  assert.equal(patched.split(declaration).length - 1, 1);
});

test('replacement supports a prelude followed by the original statement', () => {
  const anchor = 'openEditor();';
  assert.equal(
    replaceOriginal(`before\n${anchor}\nafter`, anchor, `recordAttempt();\n${anchor}`),
    `before\nrecordAttempt();\n${anchor}\nafter`
  );
});

test('replacement rejects missing and repeated source anchors', () => {
  assert.throws(() => replaceOriginal('before', 'anchor', 'replacement'), /not unique/);
  assert.throws(() => replaceOriginal('anchor anchor', 'anchor', 'replacement'), /not unique/);
});
