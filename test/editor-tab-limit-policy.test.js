'use strict';

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { patchCompiled, patchSource, policyKey, sourcePath } = require('../desktop/editor-tab-limit-policy.cjs');
const { base, patchCompiledWorkbench } = require('../desktop/patch-workbench.cjs');

const bundlePath = 'D:/Rocketbrain-CodeOSS/codium/resources/app/out/vs/workbench/workbench.desktop.main.js';
const sourceRoot = 'D:/Rocketbrain-CodeOSS/v143-source';
const nativeLimitMethod = 'async doEnsureOpenedEditorsLimit(e,t,i){let n=t.filter(({editor:l})=>!(l.hasCapability(4096)||this.editorGroupService.partOptions.limit?.excludeDirty&&(l.isDirty()&&!l.isSaving()||l.hasCapability(512))));if(e>=n.length)return;let r=n.reverse().filter(({editor:l,groupId:u})=>!(l.isDirty()&&!l.isSaving()||l.hasCapability(512)||i&&l===i.editor&&u===i.groupId||this.editorGroupsContainer.getGroup(u)?.isSticky(l))),a=n.length-e,c=new Map;for(let{groupId:l,editor:u}of r){let p=c.get(l);if(p||(p=[],c.set(l,p)),p.push(u),a--,a===0)break}for(let[l,u]of c){let p=this.editorGroupsContainer.getGroup(l);p&&await p.closeEditors(u,{preserveFocus:!0})}}';
const nativeSerialize = 'serialize(){let e=he.as(An.EditorFactory),t=[...this.mostRecentEditorsMap.values()],i=new Map;return{entries:Vi(t.map(({editor:n,groupId:r})=>{let a=this.editorGroupsContainer.getGroup(r);if(!a)return;let c=i.get(a);c||(c=a.getEditors(1).filter(u=>e.getEditorSerializer(u)?.canSerialize(u)),i.set(a,c));let l=c.indexOf(n);if(l!==-1)return{groupId:r,index:l}}))}}';
const nativeDeserialize = 'deserialize(e){let t=[];for(let{groupId:i,index:n}of e.entries){let r=this.editorGroupsContainer.getGroup(i);if(!r)continue;let a=r.getEditorByIndex(n);if(!a)continue;let c=this.ensureKey(r,a);t.push([c,c]),this.updateEditorResourcesMap(a,!0)}this.mostRecentEditorsMap.fromJSON(t)}';
const compiledFixture = [
  nativeLimitMethod + 'saveState(){}',
  nativeSerialize,
  nativeDeserialize,
  'm9=I([m(1,Dt),m(2,fe)],m9);',
].join(';');

function patchedObserver() {
  const compiled = patchCompiled(compiledFixture);
  const methodStart = compiled.indexOf('async doEnsureOpenedEditorsLimit(');
  const methodEnd = compiled.indexOf('}saveState(){', methodStart) + 1;
  assert.ok(methodStart >= 0 && methodEnd > methodStart);
  const method = compiled.slice(methodStart, methodEnd);
  const anchor = 'm9=I([m(1,Dt),m(2,fe)],m9);';
  const hookStart = compiled.indexOf('(()=>{', compiled.indexOf(anchor) + anchor.length);
  const hookEnd = compiled.indexOf('})();', hookStart) + 5;
  assert.ok(hookStart > 0 && hookEnd > hookStart);

  class Observer {
    constructor(policy, group) {
      this.keyMap = new Map();
      this.editorGroupService = {
        partOptions: { limit: { excludeDirty: false } },
        mainPart: { configurationService: { getValue: key => {
          assert.equal(key, policyKey);
          return policy;
        } } },
      };
      this.editorGroupsContainer = { getGroup: id => id === group.id ? group : undefined };
      this.mostRecentEditorsMap = { values: () => this.opened || [], fromJSON: entries => { this.restored = entries; } };
    }
    ensureKey(group, editor) {
      let entries = this.keyMap.get(group.id);
      if (!entries) { entries = new Map(); this.keyMap.set(group.id, entries); }
      let key = entries.get(editor);
      if (!key) { key = { groupId: group.id, editor }; entries.set(editor, key); }
      return key;
    }
    updateEditorResourcesMap() {}
  }
  new Function('m9', compiled.slice(hookStart, hookEnd))(Observer);
  Observer.prototype.doEnsureOpenedEditorsLimit = new Function(`return ({${method}}).doEnsureOpenedEditorsLimit`)();
  const serializeStart = compiled.indexOf('serialize(){');
  const deserializeStart = compiled.indexOf('deserialize(e){');
  const serializeMethod = compiled.slice(serializeStart, compiled.indexOf('};deserialize(e){', serializeStart) + 1);
  const deserializeMethod = compiled.slice(deserializeStart, compiled.indexOf('};m9=', deserializeStart) + 1);
  assert.ok(serializeMethod.startsWith('serialize(){') && serializeMethod.endsWith('}'));
  assert.ok(deserializeMethod.startsWith('deserialize(e){') && deserializeMethod.endsWith('}'));
  const he = { as: () => ({ getEditorSerializer: () => ({ canSerialize: () => true }) }) };
  Observer.prototype.serialize = new Function('he', 'An', 'Vi',
    `return ({${serializeMethod}}).serialize`)(he, { EditorFactory: 'editor' }, entries => entries.filter(Boolean));
  Observer.prototype.deserialize = new Function(`return ({${deserializeMethod}}).deserialize`)();
  return Observer;
}

function editor(name, dirty = false) {
  return { name, hasCapability: () => false, isDirty: () => dirty, isSaving: () => false };
}

test('Close unchanged follows opening order even after the oldest tab is activated again', async () => {
  const closed = [];
  const group = { id: 7, isSticky: () => false, isPinned: () => false,
    async closeEditors(editors, options) { closed.push({ editors, options }); } };
  const Observer = patchedObserver();
  const observer = new Observer('close-unchanged', group);
  const a = editor('A'), b = editor('B'), c = editor('C');
  for (const entry of [a, b, c]) observer.ensureKey(group, entry);
  await observer.doEnsureOpenedEditorsLimit(2,
    [a, c, b].map(entry => ({ groupId: group.id, editor: entry })),
    { groupId: group.id, editor: c });
  assert.deepEqual(closed, [{ editors: [a], options: { preserveFocus: true } }]);
});

test('overflow keeps dirty, sticky and newly opened tabs but closes an ordinary non-preview tab', async () => {
  const closed = [];
  const a = editor('dirty', true), b = editor('sticky'), c = editor('ordinary non-preview'), d = editor('new');
  const group = { id: 8, isSticky: entry => entry === b, isPinned: entry => entry === c,
    async closeEditors(entries) { closed.push(...entries); } };
  const Observer = patchedObserver();
  const observer = new Observer('close-unchanged', group);
  for (const entry of [a, b, c, d]) observer.ensureKey(group, entry);
  await observer.doEnsureOpenedEditorsLimit(1,
    [d, c, b, a].map(entry => ({ groupId: group.id, editor: entry })),
    { groupId: group.id, editor: d });
  assert.deepEqual(closed, [c]);
});

test('a modified oldest tab still counts toward the limit and a clean tab closes', async () => {
  const closed = [];
  const a = editor('dirty', true), b = editor('clean'), c = editor('new');
  const group = { id: 9, isSticky: () => false, isPinned: () => false,
    async closeEditors(entries) { closed.push(...entries); } };
  const Observer = patchedObserver();
  const observer = new Observer('close-unchanged', group);
  for (const entry of [a, b, c]) observer.ensureKey(group, entry);
  await observer.doEnsureOpenedEditorsLimit(2,
    [c, b, a].map(entry => ({ groupId: group.id, editor: entry })),
    { groupId: group.id, editor: c });
  assert.deepEqual(closed, [b]);
});

test('a dirty tab remains protected while its save is in progress', async () => {
  const closed = [];
  const saving = editor('saving', true), clean = editor('clean'), newest = editor('newest');
  saving.isSaving = () => true;
  const group = { id: 11, isSticky: () => false, isPinned: () => false,
    async closeEditors(entries) { closed.push(...entries); } };
  const Observer = patchedObserver();
  const observer = new Observer('close-unchanged', group);
  for (const entry of [saving, clean, newest]) observer.ensureKey(group, entry);
  await observer.doEnsureOpenedEditorsLimit(2,
    [newest, clean, saving].map(entry => ({ groupId: group.id, editor: entry })),
    { groupId: group.id, editor: newest });
  assert.deepEqual(closed, [clean]);
});

test('opening order survives observer serialization and a later tab receives the next rank', async () => {
  const closed = [];
  const a = editor('A'), b = editor('B'), c = editor('C'), d = editor('D');
  const entries = [a, b, c, d];
  const group = { id: 10, isSticky: () => false, isPinned: () => false, getEditors: () => entries,
    getEditorByIndex: index => entries[index], async closeEditors(items) { closed.push(...items); } };
  const Observer = patchedObserver();
  const before = new Observer('close-unchanged', group);
  for (const entry of [a, b, c]) before.ensureKey(group, entry);
  before.opened = [c, b, a].map(entry => ({ groupId: group.id, editor: entry }));
  const serialized = before.serialize();
  assert.deepEqual(serialized.entries.map(entry => entry.openedOrder), [3, 2, 1]);
  const restored = new Observer('close-unchanged', group);
  restored.deserialize(serialized);
  restored.ensureKey(group, d);
  assert.equal(restored.rocketbrainOpenedSequence, 4);
  await restored.doEnsureOpenedEditorsLimit(3,
    [a, d, c, b].map(entry => ({ groupId: group.id, editor: entry })),
    { groupId: group.id, editor: d });
  assert.deepEqual(closed, [a]);
});

test('legacy observer state without opening order closes the least recent tab first', async () => {
  const closed = [];
  const a = editor('A'), b = editor('B'), c = editor('C'), d = editor('D');
  const entries = [a, b, c, d];
  const group = { id: 12, isSticky: () => false, getEditorByIndex: index => entries[index],
    async closeEditors(items) { closed.push(...items); } };
  const Observer = patchedObserver();
  const restored = new Observer('close-unchanged', group);
  restored.deserialize({ entries: [c, b, a].map(entry => ({ groupId: group.id, index: entries.indexOf(entry) })) });
  restored.ensureKey(group, d);
  await restored.doEnsureOpenedEditorsLimit(3,
    [d, c, b, a].map(entry => ({ groupId: group.id, editor: entry })),
    { groupId: group.id, editor: d });
  assert.deepEqual(closed, [a]);
});

test('compiled policy rejects changed anchors and source patch refuses drift', () => {
  assert.throws(() => patchSource('unrelated'), /Unexpected original/);
  assert.throws(() => patchCompiled('unrelated'), /missing or repeated/);
});

test('pinned source patch is parseable and the installed compiled anchor is unique',
  { skip: fs.existsSync(path.join(sourceRoot, sourcePath)) && fs.existsSync(bundlePath)
    ? false : 'Pinned Code OSS inputs are not installed on this runner' }, () => {
  const source = fs.readFileSync(path.join(sourceRoot, sourcePath), 'utf8');
  const patched = patchSource(source);
  assert.match(patched, /rocketbrainOpenedOrder/);
  assert.match(patched, /openedOrder\?: number/);
  assert.match(patchCompiled(fs.readFileSync(bundlePath, 'utf8')), /rocketbrainLimitOrder/);
});

test('full compiled Workbench pipeline includes the limit policy without touching an installed app',
  { skip: fs.existsSync(bundlePath) ? false : 'Pinned Code OSS bundle is not installed on this runner' }, () => {
  const temporaryRoot = fs.realpathSync(os.tmpdir());
  const staging = fs.mkdtempSync(path.join(temporaryRoot, 'rocketbrain-tab-limit-'));
  const resolved = fs.realpathSync(staging);
  assert.ok(resolved.startsWith(temporaryRoot + path.sep));
  try {
    const entry = path.join(staging, 'out/vs/workbench/workbench.desktop.main.js');
    fs.mkdirSync(path.dirname(entry), { recursive: true });
    fs.copyFileSync(bundlePath, entry);
    const receipt = patchCompiledWorkbench(staging);
    assert.equal(receipt.originalSha256, base.bundleSha256);
    assert.equal(crypto.createHash('sha256').update(fs.readFileSync(entry)).digest('hex'), receipt.patchedSha256);
    assert.match(fs.readFileSync(entry, 'utf8'), /rocketbrainLimitOrder/);
  } finally {
    assert.ok(fs.realpathSync(staging).startsWith(temporaryRoot + path.sep));
    fs.rmSync(staging, { recursive: true, force: true });
  }
});
