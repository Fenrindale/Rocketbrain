'use strict';

const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {test}=require('node:test');
const {registerProfileConsoleFiles}=require('../src/db/profile-console-files');

const first='11111111-1111-4111-8111-111111111111';
const second='22222222-2222-4222-8222-222222222222';

function fixture(t,root) {
  if (!root) {
    root=fs.mkdtempSync(path.join(os.tmpdir(),'rb-profile-console-'));
    t.after(()=>{
      assert.equal(path.dirname(root),os.tmpdir());
      assert.match(path.basename(root),/^rb-profile-console-/);
      fs.rmSync(root,{recursive:true,force:true});
    });
  }
  let provider;
  class Uri {
    constructor(scheme,value){this.scheme=scheme;this.path=value;this.fsPath=scheme==='file'?value:undefined;}
    toString(){return this.scheme+':'+encodeURI(this.path);}
    static from(value){return new Uri(value.scheme,value.path);}
    static file(value){return new Uri('file',value);}
  }
  class EventEmitter {event=()=>({dispose(){}});fire(){}dispose(){}}
  const vscode={Uri,EventEmitter,FileType:{File:1,Directory:2},FileChangeType:{Created:1,Changed:2,Deleted:3},
    FileSystemError:{FileNotFound:()=>Error('FileNotFound'),NoPermissions:()=>Error('NoPermissions'),
      FileNotADirectory:()=>Error('FileNotADirectory')},
    workspace:{registerFileSystemProvider(_scheme,value){provider=value;return {dispose(){}};}}};
  const context={globalStorageUri:Uri.file(root),subscriptions:[]};
  const files=registerProfileConsoleFiles(vscode,context);
  return {root,files,provider,vscode,context};
}

test('profile SQL consoles restore distinct texts in order after restart, scoped to source and schema',t=>{
  const f=fixture(t);
  const a=f.files.openOrCreate(first,'orders','Orders · orders','SELECT 1;',[]);
  f.provider.writeFile(a.uri,Buffer.from('SELECT 10;'),{overwrite:true});
  const b=f.files.openOrCreate(first,'orders','Orders · orders','SELECT 2;',[a.uri.toString()]);
  f.provider.writeFile(b.uri,Buffer.from('SELECT 20;'),{overwrite:true});
  assert.equal(a.created,true);assert.equal(b.created,true);
  assert.notEqual(a.uri.toString(),b.uri.toString());
  const source=JSON.parse(fs.readFileSync(path.join(f.root,'profile-sql-consoles',first,
    f.files.listPersistent(first)[0].uri.path.split('/').at(-1).slice(0,36)+'.json'),'utf8'));
  assert.deepEqual(Object.keys(source).sort(),
    ['format','profileId','id','uri','name','database','text','ctime','mtime','digest'].sort());
  f.files.remove(a.uri);
  assert.equal(f.files.listPersistent(first).length,2,'closing an editor preserves SQL');
  const restarted=fixture(t,f.root);
  const restoredA=restarted.files.openOrCreate(first,'orders','Orders · orders','ignored',[]);
  const restoredB=restarted.files.openOrCreate(first,'orders','Orders · orders','ignored',[restoredA.uri.toString()]);
  assert.equal(restoredA.created,false);assert.equal(restoredB.created,false);
  assert.equal(restoredA.uri.toString(),a.uri.toString());
  assert.equal(restoredB.uri.toString(),b.uri.toString());
  assert.equal(Buffer.from(restarted.provider.readFile(restoredA.uri)).toString(),'SELECT 10;');
  assert.equal(Buffer.from(restarted.provider.readFile(restoredB.uri)).toString(),'SELECT 20;');
  const otherSource=restarted.files.openOrCreate(second,'orders','Other','SELECT 3;',[]);
  const otherSchema=restarted.files.openOrCreate(first,'audit','Orders · audit','SELECT 4;',[]);
  assert.equal(otherSource.created,true);assert.equal(otherSchema.created,true);
  assert.notEqual(otherSource.uri.toString(),a.uri.toString());
  assert.notEqual(otherSchema.uri.toString(),a.uri.toString());
  const draft=f.files.create('Draft','SELECT 5;');
  assert.throws(()=>fixture(t,f.root).provider.readFile(draft),/FileNotFound/,
    'the separate SQL Draft store owns draft recovery');
});

test('oversized and corrupted saved consoles fail without replacing prior bytes',t=>{
  const f=fixture(t), opened=f.files.openOrCreate(first,'orders','Orders','SELECT 1;',[]);
  const file=path.join(f.root,'profile-sql-consoles',first,opened.uri.path.split('/').at(-1).slice(0,36)+'.json');
  const before=fs.readFileSync(file);
  assert.throws(()=>f.provider.writeFile(opened.uri,Buffer.alloc(256*1024+1),{overwrite:true}),/NoPermissions/);
  assert.deepEqual(fs.readFileSync(file),before);
  const altered=JSON.parse(before.toString());
  altered.host='secret.invalid';
  fs.writeFileSync(file,JSON.stringify(altered));
  const changed=fs.readFileSync(file);
  assert.throws(()=>f.provider.writeFile(opened.uri,Buffer.from('SELECT 9;'),{overwrite:true}),
    /metadata is invalid/);
  assert.deepEqual(fs.readFileSync(file),changed);
  const restarted=fixture(t,f.root);
  assert.throws(()=>restarted.files.openOrCreate(first,'orders','Orders','SELECT 2;',[]),/metadata is invalid/);
  assert.deepEqual(fs.readFileSync(file),changed);
  assert.throws(()=>restarted.provider.readFile(opened.uri),/metadata is invalid/);
});

test('explicit provider deletion removes saved console; closing a document alone does not',t=>{
  const f=fixture(t), opened=f.files.openOrCreate(first,'orders','Orders','SELECT 1;',[]);
  f.files.remove(opened.uri);
  assert.equal(f.files.listPersistent(first).length,1);
  f.provider.delete(opened.uri);
  assert.deepEqual(f.files.listPersistent(first),[]);
  const restarted=fixture(t,f.root);
  assert.throws(()=>restarted.provider.readFile(opened.uri),/FileNotFound/);
});
