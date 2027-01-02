'use strict';

// How long the popup with the parameters of a SQL call waits (src/db/parameter-popup.js).
const test = require('node:test');
const assert = require('node:assert/strict');
const { popupIsWanted } = require('../src/db/parameter-popup');
const properties = Object.assign({}, ...[require('../package.json').contributes.configuration].flat().map(item => item.properties));

const INVOKED = 1, TYPED = 2, CHANGED = 3;
function wait(delay, context, { cancelAfter, closed = false } = {}) {
  const vscode = { workspace: { getConfiguration: section => ({ get: (key, fallback) => section === 'rocketbrain.sql' && key === 'parameterInfoDelay' ? delay ?? fallback : assert.fail(key) }) } }, token = { isCancellationRequested: false, onCancellationRequested: listener => { token.cancel = () => { token.isCancellationRequested = true; listener(); }; } }, started = performance.now();
  if (cancelAfter !== undefined) setTimeout(() => token.cancel(), cancelAfter); return popupIsWanted(vscode, { uri: 'a', isClosed: closed }, token, context).then(isWanted => [isWanted, performance.now() - started]);
}
test('only the popup that opens by itself waits', async () => {
  assert.equal(properties['rocketbrain.sql.parameterInfoDelay'].default, 1000);
  for (const context of [undefined, { triggerKind: INVOKED, isRetrigger: false }, { triggerKind: TYPED, isRetrigger: true }]) { const [isWanted, took] = await wait(5000, context); assert.ok(isWanted && took < 1000, JSON.stringify(context)); }
  for (const triggerKind of [TYPED, CHANGED]) { const [isWanted, took] = await wait(120, { triggerKind, isRetrigger: false }); assert.ok(isWanted && took >= 100, String(took)); } assert.ok((await wait(0, { triggerKind: TYPED }))[1] < 100);
});
test('the next letter and a closed text end the wait without a popup', async () => {
  const [isWanted, took] = await wait(5000, { triggerKind: TYPED, isRetrigger: false }, { cancelAfter: 30 }); assert.ok(!isWanted && took < 1000); assert.equal((await wait(10, { triggerKind: TYPED }, { closed: true }))[0], false);
});
