'use strict';

const assert = require('node:assert/strict');
const {test} = require('node:test');
const path = require('node:path');
const os = require('node:os');
const {localGlobalStorageUri} = require('../src/db/local-storage-uri');

test('local console storage uses a file URI or the extension host local path', () => {
  const folder = path.join(os.tmpdir(), 'rocketbrain-storage-lookup');
  const vscode = {Uri:{file: fsPath => ({scheme:'file',fsPath})}};
  const direct = {scheme:'file',fsPath:folder};
  assert.equal(localGlobalStorageUri({globalStorageUri:direct},vscode),direct);
  assert.deepEqual(localGlobalStorageUri({globalStorageUri:{scheme:'vscode-userdata',fsPath:folder},
    globalStoragePath:folder},vscode),{scheme:'file',fsPath:folder});
  assert.throws(()=>localGlobalStorageUri({globalStorageUri:{scheme:'vscode-userdata',fsPath:folder}},vscode),
    /Local application storage/);
  assert.throws(()=>localGlobalStorageUri({globalStoragePath:'relative/path'},vscode),
    /Local application storage/);
});
