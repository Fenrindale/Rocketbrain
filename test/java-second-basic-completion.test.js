'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { fileURLToPath,pathToFileURL } = require('node:url');
const { test } = require('node:test');
const { BASIC_COMMAND, COMMAND, THIRD_COMMAND, ACCEPT_COMMAND, SECOND_PICKER_CONTEXT, memberCompletionContext, observedInstanceReceiver, observedPackagePrivateType,
  observedPrivateMembers, observedPrivateNestedType, registerBasicCompletionCycle, registerSecondBasicCompletion,
  typeCompletionContext, staticMethodContext, observedUnimportedMethod, observedProjectType } = require('../src/java/second-basic-completion');
const { resolveLaunch,serverSettings } = require('../src/java/runtime');
const { StdioLsp,positionOf,until } = require('./helpers/stdio-lsp');
const { runJavaFixture } = require('./helpers/instance-inline-fixture');
const { WRITE } = require('../src/one-step-edit');
const { ConvertedCommands } = require('./helpers/converted-commands');
const { suggestControllers } = require('./helpers/suggest-acceptance');

const source = 'package editor.consumer;\nclass Current { Object create() { return new LayerSec(); } }';
const hidden = 'package editor.hidden;\nclass LayerSecondHidden {}\n';
const visible = 'package editor.hidden;\npublic class LayerSecondVisible {}\n';
const memberSource = source.replace(/ \}$/u,
  ' void member(editor.hidden.LayerSecondVisible receiver) { receiver.layerSe(); } }');
const memberTarget = visible.replace('{}','{\n  private static class LayerSecondNested {}\n' +
  '  private class LayerSecondInner {}\n  private int layerSecondField;\n' +
  '  private static void layerSecondStatic() {}\n  private void layerSecondSecret() {}\n' +
  '  private void layerSecondSecret(int argument) {}\n  public void layerSecondAccessible() {}\n}');
const memberOffset = memberSource.indexOf('receiver.layerSe') + 'receiver.layerSe'.length;
const config = process.env.ROCKETBRAIN_JAVA_TEST_CONFIG;
const contextOffset = source.indexOf('LayerSec') + 'LayerSec'.length;

async function javaRuntime() {
  const options = JSON.parse(await fs.readFile(config,'utf8'));
  const settings = options.settings || options;
  return {javaHome:settings.javaHome || settings['rocketbrain.java.javaHome'],
    serverPath:settings.serverPath || settings['rocketbrain.java.serverPath']};
}

function index(text,name,containerName = 'editor.hidden',kind = 5) {
  return { name,containerName,kind,location:{range:{start:positionOf(text,name),end:positionOf(text,name,name.length)}} };
}

function selectionRange(reply) {
  return reply?.[0]?.targetSelectionRange || reply?.[0]?.range;
}

test('expanded Java type completion accepts a bounded code position and skips comments, strings and arbitrary identifiers', () => {
  const point = typeCompletionContext(source,contextOffset);
  assert.equal(point.prefix,'LayerSec');
  assert.equal(point.kind,'new');
  assert.equal(point.packageName,'editor.consumer');
  assert.equal(source.slice(point.start,point.end),'LayerSec');
  for (const text of [
    'class Current { String example = "new LayerSec"; }',
    'class Current { /* new LayerSec */ }',
    'class Current { void run() { receiver.LayerSec(); } }',
    'class Current { void run() { int LayerSec; } }'
  ]) assert.equal(typeCompletionContext(text,text.indexOf('LayerSec')+8),undefined);
});

test('expanded Java types require exact indexed package and declaration, inaccessible visibility and a unique lexical source anchor', () => {
  const context = typeCompletionContext(source,contextOffset);
  const proof = index(hidden,'LayerSecondHidden');
  assert.deepEqual(observedPackagePrivateType(hidden,proof,context),{
    name:'LayerSecondHidden',fqn:'editor.hidden.LayerSecondHidden',kind:'class'
  });
  assert.equal(observedPackagePrivateType(visible,index(visible,'LayerSecondVisible'),context),undefined);
  assert.equal(observedPackagePrivateType(hidden,proof,{...context,packageName:'editor.hidden'}),undefined);
  assert.equal(observedPackagePrivateType(hidden,{...proof,containerName:'another.folder'},context),undefined);
  assert.equal(observedPackagePrivateType(hidden,{...proof,location:{range:{
    start:{line:0,character:0},end:{line:0,character:6}
  }}},context),undefined);
  const nested = 'package editor.hidden;\nclass Outer {\n  private class LayerSecondHidden {}\n}';
  assert.equal(observedPackagePrivateType(nested,index(nested,'LayerSecondHidden','editor.hidden.Outer'),context),undefined);
  assert.equal(observedPackagePrivateType(hidden,proof,{...context,kind:'implements'}),undefined);
});

test('private static nested types require a known enclosing accessible type and preserve type constraints', () => {
  const context = typeCompletionContext(source,contextOffset);
  const owner = 'editor.hidden.LayerSecondVisible';
  const nested = index(memberTarget,'LayerSecondNested',owner);
  assert.deepEqual(observedPrivateNestedType(memberTarget,nested,context),{
    name:'LayerSecondNested',fqn:owner+'.LayerSecondNested',kind:'class',visibility:'Private nested type'
  });
  assert.equal(observedPrivateNestedType(memberTarget,nested,{...context,kind:'implements'}),undefined);
  assert.equal(observedPrivateNestedType(memberTarget,{...nested,containerName:'editor.hidden.Other'},context),undefined);
  assert.equal(observedPrivateNestedType(memberTarget,index(memberTarget,'LayerSecondInner',owner),context),undefined);
  const inaccessibleOwner = memberTarget.replace('public class','class');
  assert.equal(observedPrivateNestedType(inaccessibleOwner,index(inaccessibleOwner,'LayerSecondNested',owner),context),undefined);
});

test('project-wide class completion admits only indexed, accessible source declarations', () => {
  const context = typeCompletionContext(source,contextOffset);
  const declared = index(visible,'LayerSecondVisible');
  assert.deepEqual(observedProjectType(visible,declared,context),{
    name:'LayerSecondVisible',fqn:'editor.hidden.LayerSecondVisible',kind:'class',
    visibility:'Project source',insert:'editor.hidden.LayerSecondVisible',
    cursorOffset:'editor.hidden.LayerSecondVisible'.length
  });
  assert.equal(observedProjectType(hidden,index(hidden,'LayerSecondHidden'),context),undefined);
  assert.equal(observedProjectType(visible,{...declared,containerName:'editor.other'},context),undefined);
  assert.equal(observedProjectType(visible,{...declared,location:{range:{start:{line:0,character:0},end:{line:0,character:6}}}},context),undefined);
  assert.equal(observedProjectType(memberTarget,index(memberTarget,'LayerSecondNested','editor.hidden.LayerSecondVisible'),context),undefined);
});

test('private member candidates require a Java variable and return only declared instance members while preserving existing arguments', () => {
  const context = memberCompletionContext(memberSource,memberOffset);
  assert.equal(context.receiver,'receiver');
  assert.equal(context.prefix,'layerSe');
  assert.equal(context.hasArguments,true);
  const definition = index(memberSource,'receiver').location.range;
  assert.equal(observedInstanceReceiver(memberSource,definition,context),true);
  assert.equal(observedInstanceReceiver(memberSource,index(memberSource,'Current').location.range,{...context,receiver:'Current'}),false);
  for (const text of ['this.layerSe','super.layerSe','class NotJava { String value = "receiver.layerSe"; }']) {
    assert.equal(memberCompletionContext(text,text.indexOf('layerSe')+7),undefined);
  }
  const qualified = 'widget.receiver.layerSe';
  assert.equal(memberCompletionContext(qualified,qualified.length)?.receiver,'receiver');
  const typeDefinition = index(memberTarget,'LayerSecondVisible').location.range;
  assert.deepEqual(observedPrivateMembers(memberTarget,typeDefinition,context),[{
    name:'layerSecondSecret',fqn:'editor.hidden.LayerSecondVisible#layerSecondSecret',insert:'layerSecondSecret',
    cursorOffset:'layerSecondSecret'.length,kind:'method',visibility:'Private instance method'
  }]);
  const withoutCall = memberCompletionContext(memberSource.replace('layerSe()','layerSe'),memberOffset);
  assert.deepEqual(observedPrivateMembers(memberTarget,typeDefinition,withoutCall).map(item => [item.insert,item.cursorOffset]),[
    ['layerSecondSecret()','layerSecondSecret('.length],['layerSecondField','layerSecondField'.length]
  ]);
  const loneMethod = memberTarget.replace('  private void layerSecondSecret(int argument) {}\n','');
  assert.equal(observedPrivateMembers(loneMethod,typeDefinition,withoutCall)[0].cursorOffset,'layerSecondSecret()'.length);
  assert.deepEqual(observedPrivateMembers(memberTarget,index(memberTarget,'layerSecondSecret').location.range,context),[]);
});

test('expanded Java members distinguish a type receiver from an instance and honor package access', () => {
  const text=memberTarget.replace('  private int layerSecondField;',[
    '  private int layerSecondField;',
    '  int layerSecondLocal;',
    '  static int layerSecondStaticField;',
    '  protected static int layerSecondProtected;'
  ].join('\n'));
  const context={prefix:'layerSecond',receiver:'LayerSecondVisible',receiverStart:5,hasArguments:false,
    receiverKind:'static',receiverType:'editor.hidden.LayerSecondVisible',packageName:'editor.consumer'};
  const target=index(text,'LayerSecondVisible').location.range;
  const rows=overrides=>observedPrivateMembers(text,target,{...context,...overrides}).map(({name,visibility})=>[name,visibility]);
  assert.deepEqual(rows(),[['layerSecondStatic','Private static method'],['layerSecondStaticField','Package-private static field']]);
  assert.deepEqual(rows({packageName:'editor.hidden'}),[['layerSecondStatic','Private static method']]);
  assert.deepEqual(rows({receiverType:'editor.hidden.AnotherType'}),[]);
  assert.deepEqual(rows({receiverKind:'instance'}),[['layerSecondSecret','Private instance method'],
    ['layerSecondField','Private instance field'],['layerSecondLocal','Package-private instance field']]);
});

test('unimported static methods require an exact source declaration and an accessible top-level owner', () => {
  const caller='package editor.client;\nclass Caller { int read() { return prefixLa(3); } }';
  const contextFor=text=>staticMethodContext(text,text.indexOf('prefixLa')+'prefixLa'.length);
  const utility='package editor.util;\npublic class Tools { public static int prefixLargest(int value) { return value; } }';
  const indexed=index(utility,'prefixLargest','editor.util.Tools',6);
  const context=contextFor(caller);
  assert.equal(observedUnimportedMethod(utility,indexed,context)?.insert,'editor.util.Tools.prefixLargest');
  for (const source of [
    caller.replace('class Caller','import static editor.util.Tools.*;\nclass Caller'),
    caller.replace('class Caller','import static editor.util.Tools.prefixLargest;\nclass Caller'),
    caller.replace('return prefixLa','int editor = 3; return prefixLa')
  ]) {
    const point=source.lastIndexOf('prefixLa')+'prefixLa'.length;
    assert.equal(observedUnimportedMethod(utility,indexed,staticMethodContext(source,point)),undefined);
  }
  const packagePrivate=utility.replace('public class','class');
  assert.equal(observedUnimportedMethod(packagePrivate,index(packagePrivate,'prefixLargest','editor.util.Tools',6),context),undefined);
  const privateMethod=utility.replace('public static','private static');
  assert.equal(observedUnimportedMethod(privateMethod,index(privateMethod,'prefixLargest','editor.util.Tools',6),context),undefined);
  assert.equal(observedUnimportedMethod(utility,{...indexed,containerName:'editor.util.Other'},context),undefined);
  assert.equal(contextFor(caller.replace('return prefixLa(3);','return helper.prefixLa(3);')),undefined);
});

test('repeat Ctrl+Space expands only a previous explicit completion at the same visible Java caret', async () => {
  const calls=[];
  let press, selectionChanged, editorChanged;
  const position={line:2,character:8};
  const editor={document:{languageId:'java',version:1},selections:[{}],selection:{isEmpty:true,active:position}};
  const disposable=()=>({dispose(){}});
  const vscode={commands:{
    registerCommand(id,callback){assert.equal(id,BASIC_COMMAND);press=callback;return disposable();},
    executeCommand:async id=>calls.push(id)
  },window:{
    activeTextEditor:editor,
    onDidChangeActiveTextEditor(callback){editorChanged=callback;return disposable();},
    onDidChangeTextEditorSelection(callback){selectionChanged=callback;return disposable();}
  }};
  const registered=registerBasicCompletionCycle(vscode);
  const visible={suggestionsVisible:true};
  const trigger='editor.action.triggerSuggest';
  await press(visible);
  await press(visible);
  assert.deepEqual(calls.splice(0),[trigger,COMMAND]);
  await press(visible);
  assert.deepEqual(calls.splice(0),[THIRD_COMMAND]);
  await press();
  await press();
  editor.document.version++;
  await press(visible);
  selectionChanged({textEditor:editor,selections:[{isEmpty:true,active:{line:3,character:0}}]});
  await press(visible);
  editorChanged();
  await press(visible);
  assert.deepEqual(calls.splice(0),[trigger,trigger,trigger,trigger,trigger]);
  registered.dispose();
});

const checkout=process.env.ROCKETBRAIN_CODEOSS_SOURCE;
test('Code OSS opens no list while one is open, and hides one that is', {skip:!checkout && 'no checkout in ROCKETBRAIN_CODEOSS_SOURCE'}, async () => {
  const text=await fs.readFile(path.join(checkout,'src/vs/editor/contrib/suggest/browser/suggestController.ts'),'utf8');
  assert.match(text,/id = 'editor\.action\.triggerSuggest'[\s\S]{0,600}?precondition: [^\n]*SuggestContext\.Visible\.toNegated\(\)/u);
  assert.match(text,/id: 'hideSuggestWidget',\s*precondition: SuggestContext\.Visible,\s*handler: x => x\.cancelSuggestWidget\(\)/u);
});

test('repeated Java completion adds reviewed candidates to the editor suggestion list without a Quick Pick', async () => {
  const root=path.resolve('inline-completion-project');
  const uri=file=>({scheme:'file',fsPath:file,path:pathToFileURL(file).pathname,toString:()=>pathToFileURL(file).href});
  const original=uri(path.join(root,'editor','consumer','Current.java'));
  const hiddenUri=uri(path.join(root,'editor','hidden','LayerSecondHidden.java'));
  const visibleUri=uri(path.join(root,'editor','hidden','LayerSecondVisible.java'));
  let buffer=source;
  const pointAt=offset=>{
    const lines=buffer.slice(0,offset).split('\n');
    return {line:lines.length-1,character:lines.at(-1).length,offset};
  };
  const document={uri:original,languageId:'java',version:1,isClosed:false,
    getText:()=>buffer,offsetAt:point=>point.offset,positionAt:pointAt};
  class Selection {constructor(anchor,active){this.active=active;this.isEmpty=anchor.offset===active.offset;}}
  const editor={document,selection:new Selection(pointAt(contextOffset),pointAt(contextOffset)),
    get selections(){return [this.selection];},
    async edit(work){work({replace(range,value){
      buffer=buffer.slice(0,range.start.offset)+value+buffer.slice(range.end.offset);
      document.version++;
    }});return true;}};
  const target=(file,text)=>({uri:file,languageId:'java',version:1,isClosed:false,getText:()=>text});
  const targets=new Map([[hiddenUri.toString(),target(hiddenUri,hidden)],[visibleUri.toString(),target(visibleUri,visible)]]);
  const handlers=new Map(), commands=[], state={state:'running',runtimeIdentity:'inline-fixture',indexGeneration:1};
  let provider,quickPickCount=0;
  const disposable=()=>({dispose(){}});
  // The list of the editor: it is not opened while one is open, with rows or with the words that there are none, and only an open one is hidden.
  const list={isOpen:false,opened:0};
  handlers.set('editor.action.triggerSuggest',()=>{if(!list.isOpen){list.isOpen=true;list.opened++;}});
  handlers.set('hideSuggestWidget',()=>{list.isOpen=false;});
  const vscode={
    CompletionItem:class {constructor(label,kind){this.label=label;this.kind=kind;}},
    CompletionItemKind:{Class:6,Method:1,Field:4},
    Range:class {constructor(start,end){this.start=start;this.end=end;}},Selection,
    CancellationTokenSource:class {token={isCancellationRequested:false,onCancellationRequested:()=>disposable()};cancel(){}dispose(){}},
    Uri:{parse:value=>uri(fileURLToPath(value))},
    languages:{registerCompletionItemProvider(selector,entry){
      assert.deepEqual(selector,{scheme:'file',language:'java'});provider=entry;return disposable();}},
    window:{activeTextEditor:editor,showQuickPick(){quickPickCount++;assert.fail('inline completion opened Quick Pick');},
      showErrorMessage:message=>assert.fail(message),
      onDidChangeActiveTextEditor:()=>disposable(),onDidChangeTextEditorSelection:()=>disposable()},
    workspace:{isTrusted:true,getWorkspaceFolder:()=>({uri:uri(root)}),
      openTextDocument:async value=>targets.get(value.toString())},
    commands:{registerCommand(id,handler){handlers.set(id,handler);return disposable();},
      async executeCommand(id,...args){commands.push(id);return handlers.get(id)?.(...args);}}
  };
  const java={start:async()=>({...state}),getState:()=>({...state}),
    workbench:{getSnapshot:()=>({projects:[{name:'inline-fixture',sourceRoots:[{path:path.join(root,'editor')}]}]})}};
  const indexed=(text,name,file)=>({...index(text,name),location:{
    ...index(text,name).location,uri:file.toString()}});
  const expanded=registerSecondBasicCompletion(vscode,{java,searchSymbols:async()=>[
    indexed(hidden,'LayerSecondHidden',hiddenUri),indexed(visible,'LayerSecondVisible',visibleUri)]});
  const basic=registerBasicCompletionCycle(vscode,expanded);
  const press=handlers.get(BASIC_COMMAND);
  const cancellation={isCancellationRequested:false,onCancellationRequested:()=>disposable()};
  try {
    await press();
    await press({suggestionsVisible:true});
    assert.deepEqual(commands.splice(0),['editor.action.triggerSuggest',COMMAND,'hideSuggestWidget','editor.action.triggerSuggest']);
    assert.deepEqual(list,{isOpen:true,opened:2},'the second list opens over the first one');
    const second=await provider.provideCompletionItems(document,editor.selection.active,cancellation);
    assert.deepEqual(second.map(item=>item.label),['LayerSecondHidden']);
    assert.equal(second[0].insertText,'');
    assert.equal(second[0].command.command,ACCEPT_COMMAND);
    assert.equal(second[0].range.start,editor.selection.active);
    assert.equal(buffer,source,'candidates must not edit the document before acceptance');

    // The desktop app takes back a list as well that was asked for and is not there yet.
    const {env}=vscode;
    vscode.env={...env,appName:'Rocketbrain'};
    handlers.set('rocketbrain.desktop.closeSuggestions',handlers.get('hideSuggestWidget'));
    await press({suggestionsVisible:true});
    vscode.env=env;
    assert.deepEqual(commands.splice(0),[THIRD_COMMAND,'rocketbrain.desktop.closeSuggestions','editor.action.triggerSuggest']);
    assert.deepEqual(list,{isOpen:true,opened:3});
    const third=await provider.provideCompletionItems(document,editor.selection.active,cancellation);
    assert.deepEqual(third.map(item=>item.label),['LayerSecondHidden','LayerSecondVisible']);
    const chosen=third.find(item=>item.label==='LayerSecondVisible');
    await vscode.commands.executeCommand(chosen.command.command,...chosen.command.arguments);
    assert.equal(buffer,source.replace('LayerSec','editor.hidden.LayerSecondVisible'));
    assert.equal(editor.selection.active.offset,source.indexOf('LayerSec')+'editor.hidden.LayerSecondVisible'.length);
    assert.equal(quickPickCount,0);

    // Enter and Tab as the editor answers them, with the candidate and its command as they arrive there.
    const host=new ConvertedCommands((id,...args)=>vscode.commands.executeCommand(id,...args));
    const controllers=suggestControllers({executeCommand:(id,...args)=>host.execute(id,...args)});
    const midSource=source.replace('LayerSec','LayerSecSuffix');
    for (const [form,mode,expected] of Object.keys(controllers).flatMap(form=>[
      [form,'Enter',source.replace('LayerSec','editor.hidden.LayerSecondVisibleSuffix')],
      [form,'Tab',source.replace('LayerSec','editor.hidden.LayerSecondVisible')]
    ])) {
      buffer=midSource;document.version++;editor.selection=new Selection(pointAt(contextOffset),pointAt(contextOffset));
      await press();await press({suggestionsVisible:true});await press({suggestionsVisible:true});
      const choices=await provider.provideCompletionItems(document,editor.selection.active,cancellation);
      const candidate=choices.find(item=>item.label==='LayerSecondVisible');
      assert.ok(candidate);
      assert.equal(buffer,midSource,'the widget must leave the right-hand text intact before acceptance');
      await controllers[form](mode,host.completion(candidate));
      assert.equal(buffer,expected,mode === 'Tab' ? 'Tab must replace the right-hand identifier text' :
        'Enter must insert before the right-hand identifier text');
      assert.equal(editor.selection.active.offset,source.indexOf('LayerSec')+'editor.hidden.LayerSecondVisible'.length);
    }

    // The app writes the text and sets the caret with one message, so no key comes in between.
    buffer=source;document.version++;editor.selection=new Selection(pointAt(contextOffset),pointAt(contextOffset));
    await press();await press({suggestionsVisible:true});
    const [near]=await provider.provideCompletionItems(document,editor.selection.active,cancellation), written=[];
    handlers.set(WRITE,(...step)=>{written.push(step);return true;});vscode.env={...env,appName:'Rocketbrain'};
    await vscode.commands.executeCommand(near.command.command,...near.command.arguments);vscode.env=env;handlers.delete(WRITE);
    const start=source.indexOf('LayerSec'), columns=(from,to)=>[from,to].flatMap(at=>[pointAt(at).line+1,pointAt(at).character+1]);
    assert.deepEqual(written,[[original.toString(),document.version,{changes:[{range:columns(start,contextOffset),text:'editor.hidden.LayerSecondHidden'}],stopBefore:true,stopAfter:true,
      select:columns(start,start).map((at,index)=>index%2?at+'editor.hidden.LayerSecondHidden'.length:at),within:columns(start,contextOffset)}]]);
    assert.equal(buffer,source,'nothing is written a second time');

    buffer=source;document.version++;editor.selection=new Selection(pointAt(contextOffset),pointAt(contextOffset));
    await press();await press({suggestionsVisible:true});
    const stale=(await provider.provideCompletionItems(document,editor.selection.active,cancellation))[0];
    buffer+='\n// changed';document.version++;
    for (const accept of Object.values(controllers)) for (const key of ['Enter','Tab']) await accept(key,host.completion(stale));
    assert.equal(buffer,source+'\n// changed','a stale completion must not edit the Java source');
  } finally { basic.dispose();expanded.dispose(); }
});

for (const mode of ['type','member','project']) test('expanded completion edits only the indexed ' +
  (mode === 'member' ? 'member prefix' : 'type name') + ' in ' + mode + ' mode', async () => {
  const member=mode==='member', projectWide=mode==='project';
  const root = path.resolve('second-completion-project');
  const uri = file => ({scheme:'file',fsPath:file,path:new URL(pathToFileURL(file)).pathname,toString:() => pathToFileURL(file).href});
  const targetUri = uri(path.join(root,'editor','hidden',member || projectWide ? 'LayerSecondVisible.java' : 'LayerSecondHidden.java'));
  const initial = member ? memberSource : source;
  const document = {
    uri:uri(path.join(root,'editor','consumer','Current.java')),languageId:'java',version:1,
    getText:() => buffer,offsetAt:point => point.offset,positionAt:offset => {
      const lines = buffer.slice(0,offset).split('\n');
      return {line:lines.length-1,character:lines.at(-1).length,offset};
    }
  };
  let buffer = initial;
  let handler, third;
  const cursor = document.positionAt(member ? memberOffset : contextOffset);
  const editor = {
    document,selection:{isEmpty:true,active:cursor},selections:[{}],
    edit:async (work,options) => {
      assert.deepEqual(options,{undoStopBefore:true,undoStopAfter:true});
      work({ replace(range,text) {
        buffer = buffer.slice(0,range.start.offset) + text + buffer.slice(range.end.offset);
        document.version++;
      } });
      return true;
    }
  };
  const target = { uri:targetUri,languageId:'java',version:1,getText:() => member ? memberTarget : projectWide ? visible : hidden };
  const vstub = {
    ProgressLocation:{ Notification:1 },
    Range:class { constructor(start,end) { this.start=start; this.end=end; } },
    Selection:class { constructor(anchor,active) { this.anchor=anchor; this.active=active; } },
    CancellationTokenSource:class { token={}; cancel() {} dispose() {} },
    Uri:{ parse:value => uri(fileURLToPath(value)) },
    window:{
      activeTextEditor:editor,
      withProgress:async (_options,work) => work(null,{isCancellationRequested:false}),
      showQuickPick:async (items,options) => {
        assert.equal(options.title,member ? 'Expanded Java Members' : projectWide ? 'Project Java Types' : 'Expanded Java Types');
        assert.match(items[0].detail,projectWide ? /insert qualified name/ : /access must be changed separately/);
        return items[0];
      },
      showErrorMessage:error => assert.fail(error),showInformationMessage:error => assert.fail(error)
    },
    workspace:{isTrusted:true,getWorkspaceFolder:() => ({uri:uri(root)}),openTextDocument:async () => target},
    commands:{
      executeCommand:async (id,key,enabled) => {
        if (id === 'hideSuggestWidget') return;
        if (id === 'workbench.action.closeQuickOpen' && projectWide) return;
        assert.equal(id,'setContext');
        assert.equal(key,SECOND_PICKER_CONTEXT);
        assert.equal(typeof enabled,'boolean');
      },
      registerCommand(id,run) { assert.ok([COMMAND,THIRD_COMMAND].includes(id)); if (id === COMMAND) handler=run; else third=run; }
    }
  };
  const ready = { state:'running',runtimeIdentity:'fixture' };
  const java = {
    start:async () => ready,getState:() => ready,
    navigationLocations:async (relation,params) => {
      assert.ok(member);
      assert.deepEqual(params,{textDocument:{uri:document.uri.toString()},position:positionOf(memberSource,'receiver.layerSe')});
      return relation === 'declaration' ? [{uri:document.uri.toString(),range:index(memberSource,'receiver').location.range}] :
        [{targetUri:targetUri.toString(),targetSelectionRange:index(memberTarget,'LayerSecondVisible').location.range}];
    },
    workbench:{getSnapshot:() => ({projects:[{name:'imported',sourceRoots:[{path:root}]}]})}
  };
  const found = projectWide ? index(visible,'LayerSecondVisible') : index(hidden,'LayerSecondHidden');
  found.location.uri = targetUri.toString();
  registerSecondBasicCompletion(vstub,{java,searchSymbols:async params => {
    assert.ok(!member);
    assert.deepEqual(params,{query:'LayerSec*',projectName:'imported',sourceOnly:true,maxResults:80});
    return [found];
  }});
  await (projectWide ? third : handler)();
  const inserted = member ? 'layerSecondSecret' : projectWide ? 'editor.hidden.LayerSecondVisible' : 'editor.hidden.LayerSecondHidden';
  assert.equal(buffer,initial.replace(member ? 'layerSe' : 'LayerSec',inserted));
  assert.equal(target.getText(),member ? memberTarget : projectWide ? visible : hidden);
  assert.equal(editor.selection.active.offset,buffer.indexOf(inserted) + inserted.length);
});

test('real Eclipse JDT LS supplies additional package-private types, nested types and instance members omitted by ordinary completion', {
  skip:!config,timeout:150000
}, async t => {
  const {javaHome,serverPath}=await javaRuntime();
  const parent = await fs.realpath(os.tmpdir());
  const owned = await fs.mkdtemp(path.join(parent,'rb-second-completion-'));
  let lsp;
  t.after(async () => {
    await lsp?.close();
    const verified = await fs.realpath(owned);
    assert.equal(path.dirname(verified),parent);
    assert.match(path.basename(verified),/^rb-second-completion-/);
    await fs.rm(verified,{recursive:true,force:true,maxRetries:10,retryDelay:250});
  });
  const project = path.join(owned,'project');
  const projectName = 'SecondCompletionFixture';
  const liveSource = memberSource;
  const liveVisible = memberTarget;
  const files = new Map([
    ['.project', '<projectDescription><name>'+projectName+'</name><comment></comment><projects></projects><buildSpec><buildCommand><name>org.eclipse.jdt.core.javabuilder</name><arguments></arguments></buildCommand></buildSpec><natures><nature>org.eclipse.jdt.core.javanature</nature></natures></projectDescription>'],
    ['.classpath','<classpath><classpathentry kind="src" path="src"/><classpathentry kind="con" path="org.eclipse.jdt.launching.JRE_CONTAINER"/><classpathentry kind="output" path="bin"/></classpath>'],
    ['src/editor/consumer/Current.java', liveSource],
    ['src/editor/hidden/LayerSecondHidden.java', hidden],
    ['src/editor/hidden/LayerSecondVisible.java', liveVisible]
  ]);
  for (const [relative,text] of files) {
    const file = path.join(project,relative);
    await fs.mkdir(path.dirname(file),{recursive:true});
    await fs.writeFile(file,text,{flag:'wx'});
  }
  lsp = new StdioLsp(resolveLaunch({javaHome,serverPath,storagePath:path.join(owned,'engine')}));
  const rootUri = pathToFileURL(project).href;
  const uri = pathToFileURL(path.join(project,'src/editor/consumer/Current.java')).href;
  const settings = serverSettings([{name:'JavaSE-25',path:javaHome,default:true}]);
  await lsp.request('initialize',{
    processId:process.pid,rootUri,rootPath:project,
    workspaceFolders:[{uri:rootUri,name:projectName}],
    capabilities:{workspace:{configuration:true,workspaceFolders:true},textDocument:{
      completion:{completionItem:{snippetSupport:false}},documentSymbol:{hierarchicalDocumentSymbolSupport:true}
    }},
    initializationOptions:{workspaceFolders:[rootUri],settings,extendedClientCapabilities:{classFileContentsSupport:true}}
  },75000);
  lsp.notify('initialized',{});
  lsp.notify('textDocument/didOpen',{textDocument:{uri,languageId:'java',version:1,text:liveSource}});
  const context = typeCompletionContext(source,contextOffset);
  const ordinary = await until(async () => {
    const request = await lsp.request('textDocument/completion',{
      textDocument:{uri},position:positionOf(liveSource,'LayerSec','LayerSec'.length),context:{triggerKind:1}
    },18000);
    const rows = Array.isArray(request) ? request : request?.items;
    return rows?.some(item => item.label.includes('LayerSecondVisible')) ? rows : undefined;
  },68000);
  assert.equal(ordinary.some(item => item.label.includes('LayerSecondHidden')),false);
  assert.equal(ordinary.some(item => item.label.includes('LayerSecondNested')),false);
  const indexed = await lsp.request('java/searchSymbols',{
    query:context.prefix+'*',projectName,sourceOnly:true,maxResults:80
  },25000);
  const symbol = indexed.find(item => item.name === 'LayerSecondHidden');
  assert.ok(symbol, JSON.stringify(indexed));
  assert.equal(observedPackagePrivateType(hidden,symbol,context)?.fqn,'editor.hidden.LayerSecondHidden');
  const nested = indexed.find(item => item.name === 'LayerSecondNested');
  assert.equal(nested?.containerName,'editor.hidden.LayerSecondVisible');
  assert.equal(observedPrivateNestedType(liveVisible,nested,context)?.fqn,'editor.hidden.LayerSecondVisible.LayerSecondNested');
  const member = await lsp.request('textDocument/completion',{
    textDocument:{uri},position:positionOf(liveSource,'receiver.layerSe','receiver.layerSe'.length),context:{triggerKind:1}
  },22000);
  const memberOptions = Array.isArray(member) ? member : member?.items || [];
  assert.ok(memberOptions.some(item => item.label.includes('layerSecondAccessible')));
  assert.equal(memberOptions.some(item => item.label.includes('layerSecondSecret')),false);
  const params = {textDocument:{uri},position:positionOf(liveSource,'receiver.layerSe')};
  const [receiver,declaration] = await Promise.all([
    lsp.request('textDocument/typeDefinition',params,22000),lsp.request('textDocument/definition',params,22000)
  ]);
  const location = receiver?.[0]?.targetUri || receiver?.[0]?.uri;
  assert.match(location || '',/\/LayerSecondVisible\.java$/u);
  assert.equal(fileURLToPath(declaration?.[0]?.targetUri || declaration?.[0]?.uri),fileURLToPath(uri));
  const memberContext = memberCompletionContext(liveSource,memberOffset);
  assert.equal(observedInstanceReceiver(liveSource,selectionRange(declaration),memberContext),true);
  assert.deepEqual(observedPrivateMembers(liveVisible,selectionRange(receiver),memberContext).map(item => item.name),['layerSecondSecret']);
  const withoutCall = memberCompletionContext(liveSource.replace('layerSe()','layerSe'),memberOffset);
  assert.deepEqual(observedPrivateMembers(liveVisible,selectionRange(receiver),withoutCall).map(item => item.name),
    ['layerSecondSecret','layerSecondField']);
  const declarations = await lsp.request('textDocument/documentSymbol',{textDocument:{uri:location}},22000);
  assert.ok(declarations.some(type => type.children?.some(child => child.name.startsWith('layerSecondSecret'))));
});

test('actual Spring Maven JDT expands direct members, inaccessible inherited members and unimported static calls', {
  skip:!config,timeout:120000
},async t=>{
  const {javaHome,serverPath}=await javaRuntime();
  const parent=await fs.realpath(os.tmpdir());
  const root=await fs.mkdtemp(path.join(parent,'rb-spring-second-completion-'));
  const project=path.join(root,'project'),sourceRoot=path.join(project,'src','main','java');
  const consumer=path.join(sourceRoot,'fixture','app','CompletionConsumer.java');
  const facade=path.join(sourceRoot,'fixture','repo','CompletionFacade.java');
  const ancestor=path.join(sourceRoot,'fixture','repo','CompletionAncestor.java');
  const utility=path.join(sourceRoot,'fixture','utilities','CompletionTools.java');
  const store=path.join(sourceRoot,'fixture','repo','CompletionStore.java');
  const initial=[
    'package fixture.app;',
    'import fixture.repo.*;',
    'import org.springframework.stereotype.Component;',
    'import org.springframework.context.annotation.AnnotationConfigApplicationContext;',
    '@Component public class CompletionConsumer {',
    '    private final CompletionFacade facade = new CompletionFacade();',
    '    int read() { return this.facade.delegate.layerEx(7); }',
    '    int staticRead() { return CompletionStore.staticEx(5); }',
    '    int inheritedRead() { return facade.delegate.layerInh(3); }',
    '    int globalRead() { return globalEx(2); }',
    '    int globalExpandedLocal(int value) { return value; }',
    '    public static void main(String[] args) {',
    '        try (var context = new AnnotationConfigApplicationContext(CompletionConsumer.class)) {',
    '            var bean = context.getBean(CompletionConsumer.class);',
    '            System.out.print(bean.read() + ":" + bean.staticRead() + ":" + bean.inheritedRead() + ":" + bean.globalRead());',
    '        }',
    '    }',
    '}', ''
  ].join('\n');
  const accessSource=[
    'package fixture.repo;',
    'public class CompletionStore extends CompletionAncestor {',
    '    public int layerExpandedVisible(int value) { return value; }',
    '    int layerExpandedPackage(int value) { return value * 2; }',
    '    public static int staticExpandedVisible(int value) { return value; }',
    '    private static int staticExpandedHidden(int value) { return value * 3; }',
    '}', ''
  ].join('\n');
  const files=new Map([[consumer,initial],[store,accessSource],[facade,
    'package fixture.repo;\npublic class CompletionFacade {\n public final CompletionStore delegate = new CompletionStore();\n}\n'],
    [ancestor,'package fixture.repo;\npublic class CompletionAncestor {\n' +
      ' public int layerInheritedVisible(int value) { return value; }\n' +
      ' protected int layerInheritedProtected(int value) { return value * 4; }\n' +
      ' private int layerInheritedPrivate(int value) { return value * 5; }\n}\n'],
    [utility,'package fixture.utilities;\npublic class CompletionTools {\n' +
      ' public static int globalExpandedTool(int value) { return value * 5; }\n' +
      ' public int globalExpandedInstance(int value) { return value * 6; }\n' +
      ' private static int globalExpandedPrivate(int value) { return value * 7; }\n}\n']]);
  for (const [file,text] of files) {
    await fs.mkdir(path.dirname(file),{recursive:true});
    await fs.writeFile(file,text,{flag:'wx'});
  }
  await fs.writeFile(path.join(project,'pom.xml'),`<project xmlns="http://maven.apache.org/POM/4.0.0">
    <modelVersion>4.0.0</modelVersion><groupId>fixture</groupId><artifactId>spring-second-completion</artifactId><version>1.0</version>
    <properties><maven.compiler.release>25</maven.compiler.release></properties>
    <dependencies><dependency><groupId>org.springframework</groupId><artifactId>spring-context</artifactId><version>7.0.10</version></dependency></dependencies>
  </project>`,{flag:'wx'});
  const launch=resolveLaunch({javaHome,serverPath,storagePath:path.join(root,'engine')});
  const lsp=new StdioLsp(launch);
  t.after(async()=>{
    await lsp.close();
    const owned=await fs.realpath(root);
    assert.equal(path.dirname(owned),parent);
    assert.match(path.basename(owned),/^rb-spring-second-completion-/);
    await fs.rm(owned,{recursive:true,force:true,maxRetries:8,retryDelay:180});
  });
  const projectUri=pathToFileURL(project).href,uri=pathToFileURL(consumer).href;
  const settings=serverSettings([{name:'JavaSE-25',path:javaHome,default:true}],{includeSourceMethodDeclarations:true});
  await lsp.request('initialize',{
    processId:process.pid,rootUri:projectUri,workspaceFolders:[{uri:projectUri,name:'spring-second-completion'}],
    capabilities:{workspace:{configuration:true,workspaceFolders:true}},
    initializationOptions:{workspaceFolders:[projectUri],settings}
  },65000);
  lsp.notify('initialized',{});
  lsp.notify('workspace/didChangeConfiguration',{settings});
  lsp.notify('textDocument/didOpen',{textDocument:{uri,languageId:'java',version:1,text:initial}});
  const command=(name,...args)=>lsp.request('workspace/executeCommand',{command:name,arguments:args},25000);
  const classpath=await until(async()=>{
    const projects=await command('java.project.getAll');
    if (!projects?.some(value=>!path.relative(fileURLToPath(value),project))) return;
    const result=await command('java.project.getClasspaths',projectUri,{scope:'runtime'});
    return result?.classpaths?.some(value=>/spring-context-7\.0\.10\.jar$/u.test(value)) ?
      result.classpaths.filter(value=>/\.jar$/iu.test(value)) : undefined;
  },68000);
  const normal=async (prefix,visible,hidden)=>{
    const reply=await lsp.request('textDocument/completion',{
      textDocument:{uri},position:positionOf(initial,prefix,prefix.length),context:{triggerKind:1}
    },25000);
    const names=(Array.isArray(reply)?reply:reply?.items || []).map(item=>item.label);
    assert.ok(names.some(name=>name.includes(visible)),JSON.stringify(names));
    assert.equal(names.some(name=>name.includes(hidden)),false);
  };
  await normal('layerEx','layerExpandedVisible','layerExpandedPackage');
  await normal('staticEx','staticExpandedVisible','staticExpandedHidden');
  await normal('layerInh','layerInheritedVisible','layerInheritedProtected');
  await normal('globalEx','globalExpandedLocal','globalExpandedTool');

  const sourceUri=file=>({scheme:'file',fsPath:file,path:pathToFileURL(file).pathname,toString:()=>pathToFileURL(file).href});
  const positionAt=(text,offset)=>{
    const lines=text.slice(0,offset).split('\n');
    return {line:lines.length-1,character:lines.at(-1).length,offset};
  };
  const snapshots=new Map([...files].map(([file,text])=>[file,{uri:sourceUri(file),version:1,languageId:'java',getText:()=>text,
    positionAt:offset=>positionAt(text,offset)}]));
  const document=snapshots.get(consumer);
  let buffer=initial, handler, nextChoice;
  document.getText=()=>buffer;
  document.offsetAt=point=>point.offset;
  document.positionAt=offset=>positionAt(buffer,offset);
  class Range {constructor(start,end){this.start=start;this.end=end;}}
  class Selection {constructor(anchor,active){this.anchor=anchor;this.active=active;this.isEmpty=anchor.offset===active.offset;}}
  const editor={document,selections:[{}],async edit(change){
    change({replace(range,value){buffer=buffer.slice(0,range.start.offset)+value+buffer.slice(range.end.offset);}});
    document.version++;
    lsp.notify('textDocument/didChange',{textDocument:{uri,version:document.version},contentChanges:[{text:buffer}]});
    return true;
  }};
  const state={state:'running',runtimeIdentity:'spring-maven'};
  const vscode={Range,Selection,ProgressLocation:{Notification:1},
    CancellationTokenSource:class {token={};cancel(){} dispose(){}},
    Uri:{parse:value=>sourceUri(fileURLToPath(value))},
    window:{activeTextEditor:editor,
      withProgress:async (_opts,run)=>run(null,{isCancellationRequested:false}),
      showQuickPick:async items=>{
        assert.deepEqual(items.map(item=>item.label),[nextChoice]);
        assert.match(items[0].detail,nextChoice==='globalExpandedTool' ? /insert qualified name/u : /access must be changed separately/u);
        return items[0];
      },showInformationMessage:message=>assert.fail(message),showErrorMessage:message=>assert.fail(message)
    },workspace:{isTrusted:true,getWorkspaceFolder:()=>({uri:sourceUri(project)}),
      openTextDocument:async uri=>snapshots.get(uri.fsPath)},
    commands:{executeCommand:async (id,key,enabled)=>{
      if (id === 'hideSuggestWidget') return;
      assert.equal(id,'setContext');
      assert.equal(key,SECOND_PICKER_CONTEXT);
      assert.equal(typeof enabled,'boolean');
    },
      registerCommand(id,callback){assert.ok([COMMAND,THIRD_COMMAND].includes(id));if (id === COMMAND) handler=callback;}}
  };
  const java={start:async()=>state,getState:()=>state,
    workbench:{getSnapshot:()=>({projects:[{name:'spring-second-completion',sourceRoots:[{path:sourceRoot}]}]})},
    navigationLocations:(relation,params)=>lsp.request(relation==='declaration'?'textDocument/definition':'textDocument/typeDefinition',params,25000)
  };
  registerSecondBasicCompletion(vscode,{java,searchSymbols:params=>lsp.request('java/searchSymbols',params,25000),
    requestHierarchy:(method,params)=>lsp.request(method,params,25000)});
  for (const [prefix,choice] of [['layerEx','layerExpandedPackage'],['staticEx','staticExpandedHidden'],
    ['layerInh','layerInheritedProtected'],['globalEx','globalExpandedTool']]) {
    nextChoice=choice;
    const point=document.positionAt(buffer.indexOf(prefix)+prefix.length);
    editor.selection=new Selection(point,point);
    await handler();
    assert.ok(buffer.includes(choice+'('));
    assert.equal(editor.selection.active.offset,buffer.indexOf(choice)+choice.length);
  }
  assert.equal(await fs.readFile(store,'utf8'),accessSource);
  assert.ok(buffer.includes('fixture.utilities.CompletionTools.globalExpandedTool(2)'));
  lsp.notify('textDocument/didClose',{textDocument:{uri}});
  await fs.writeFile(consumer,buffer);
  await fs.writeFile(store,accessSource.replace('    int layerExpandedPackage','    public int layerExpandedPackage')
    .replace('    private static int staticExpandedHidden','    public static int staticExpandedHidden'));
  await fs.writeFile(ancestor,files.get(ancestor).replace(' protected int layerInheritedProtected',' public int layerInheritedProtected'));
  assert.deepEqual(await runJavaFixture({javaHome,file:consumer,files:[...files.keys()],binaryDirectory:path.join(root,'classes'),
    className:'fixture.app.CompletionConsumer',classpath}),{output:'14:15:12:10'});
});
