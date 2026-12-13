'use strict';

// Settings > Version Control > Shelf: Remove successfully applied files from the shelf (orig-idea/settings-vcs-shelf-0267.json).
// The Git Shelf command restores a shelf on a real Git worktree, and the setting decides whether the shelf stays in the list.

const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const os=require('node:os');
const path=require('node:path');
const {randomUUID}=require('node:crypto');
const {test}=require('node:test');
const {shelfController}=require('../src/vcs/shelf');
const {registerShelf,MANAGE}=require('../src/vcs/shelf-vscode');
const {createShelfFixture}=require('./helpers/git-shelf-fixture');

async function owned(t) {
  const parent=await fs.realpath(os.tmpdir()),root=await fs.mkdtemp(path.join(parent,'rb-git-shelf-remove-')),token=randomUUID();
  const marker=path.join(root,'.owner');await fs.writeFile(marker,token,{flag:'wx'});
  t.after(async()=>{
    assert.equal(await fs.readFile(marker,'utf8'),token);
    await fs.rm(root,{recursive:true,force:true,maxRetries:10,retryDelay:300});
  });
  return root;
}
function state() {
  const values=new Map();
  return {get(key,fallback){return values.get(key)??fallback;},async update(key,value){values.set(key,structuredClone(value));}};
}
// The parts of the editor API the Git Shelf command uses: one answer per quick pick, Restore Shelf for the confirmation.
function editor(removeApplied) {
  const commands=new Map(),messages=[],warnings=[],picks=[];
  const vscode={
    Uri:{from:value=>({...value,toString:()=>value.scheme+':'+value.path})},
    workspace:{textDocuments:[],getConfiguration:section=>({get:key=>section==='rocketbrain.vcs.shelf'&&key==='removeApplied'?removeApplied:undefined}),
      registerTextDocumentContentProvider:()=>({dispose(){}}),openTextDocument:async uri=>({uri})},
    commands:{registerCommand:(name,run)=>{commands.set(name,run);return {dispose(){}};}},
    window:{
      showQuickPick:async items=>{picks.push(items);return typeof items[0]==='string'?'Review Restore Here':items[0];},
      showWarningMessage:async(text,options,...actions)=>{warnings.push([text,options?.detail]);return actions.includes('Restore Shelf')?'Restore Shelf':undefined;},
      showInformationMessage:async text=>{messages.push(text);},showErrorMessage:async text=>{messages.push('error: '+text);},
      showTextDocument:async document=>document
    }
  };
  return {vscode,commands,messages,warnings,picks};
}

async function restoreWith(t,removeApplied) {
  const fixture=await createShelfFixture(await owned(t)),storage=state();
  // Shelve two hunks on main, then restore them on the release worktree through the Git Shelf command.
  const capture=shelfController(storage,{async verify(repo){return fixture.identity(repo.root);},checkFile(){}});
  const source=await fixture.identity(fixture.origin),review=await capture.inspect(source);
  const record=await capture.shelve(capture.select(review,review.hunks.filter(h=>h.newLine<15).map(h=>h.id)),'Move two hunks');
  const target=await fixture.identity(fixture.target);
  const repository={...target,root:fixture.target,folder:{uri:{fsPath:fixture.outer}},ticket:1};
  const host=editor(removeApplied);
  const shelf=registerShelf({workspaceState:storage},host.vscode,{required:async()=>repository,chooseRepository:async()=>repository,guard(){}});
  t.after(()=>shelf.dispose());
  const result=await host.commands.get(MANAGE)({repositoryUri:'file:///target'});
  assert.equal(result?.status,'applied',JSON.stringify(host.messages));
  return {host,remaining:await capture.list(target),record};
}

test('a restored Git Shelf stays in the list while Remove successfully applied files from the shelf is off',{timeout:180000},async t=>{
  const {host,remaining,record}=await restoreWith(t,false);
  assert.deepEqual(remaining.map(item=>item.id),[record.id]);
  assert.match(host.warnings[0][1],/The saved shelf stays available\.$/u);
  assert.deepEqual(host.messages,['Restored Move two hunks.']);
});

test('a restored Git Shelf leaves the list while Remove successfully applied files from the shelf is on',{timeout:180000},async t=>{
  const {host,remaining}=await restoreWith(t,true);
  assert.deepEqual(remaining,[]);
  assert.match(host.warnings[0][1],/The saved shelf is removed once Git has restored it\.$/u);
  assert.deepEqual(host.messages,['Restored Move two hunks and removed it from Git Shelf.']);
});
