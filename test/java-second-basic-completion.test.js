'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { fileURLToPath,pathToFileURL } = require('node:url');
const { test } = require('node:test');
const { COMMAND, memberCompletionContext, observedInstanceReceiver, observedPackagePrivateType, observedPrivateMembers,
  observedPrivateNestedType, registerSecondBasicCompletion, typeCompletionContext } = require('../src/java/second-basic-completion');
const { resolveLaunch,serverSettings } = require('../src/java/runtime');
const { StdioLsp,positionOf,until } = require('./helpers/stdio-lsp');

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

test('private member candidates require a Java variable and return only declared instance members while preserving existing arguments', () => {
  const context = memberCompletionContext(memberSource,memberOffset);
  assert.equal(context.receiver,'receiver');
  assert.equal(context.prefix,'layerSe');
  assert.equal(context.hasArguments,true);
  const definition = index(memberSource,'receiver').location.range;
  assert.equal(observedInstanceReceiver(memberSource,definition,context),true);
  assert.equal(observedInstanceReceiver(memberSource,index(memberSource,'Current').location.range,{...context,receiver:'Current'}),false);
  for (const text of ['widget.receiver.layerSe','this.layerSe','super.layerSe','class NotJava { String value = "receiver.layerSe"; }']) {
    assert.equal(memberCompletionContext(text,text.indexOf('layerSe')+7),undefined);
  }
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

for (const member of [false,true]) test('expanded completion edits only the indexed ' + (member ? 'member prefix' : 'type name'), async () => {
  const root = path.resolve('second-completion-project');
  const uri = file => ({scheme:'file',fsPath:file,path:new URL(pathToFileURL(file)).pathname,toString:() => pathToFileURL(file).href});
  const targetUri = uri(path.join(root,'editor','hidden',member ? 'LayerSecondVisible.java' : 'LayerSecondHidden.java'));
  const initial = member ? memberSource : source;
  const document = {
    uri:uri(path.join(root,'editor','consumer','Current.java')),languageId:'java',version:1,
    getText:() => buffer,offsetAt:point => point.offset,positionAt:offset => {
      const lines = buffer.slice(0,offset).split('\n');
      return {line:lines.length-1,character:lines.at(-1).length,offset};
    }
  };
  let buffer = initial;
  let handler;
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
  const target = { uri:targetUri,languageId:'java',version:1,getText:() => member ? memberTarget : hidden };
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
        assert.equal(options.title,member ? 'Expanded Java Members' : 'Expanded Java Types');
        assert.match(items[0].detail,/access must be changed separately/);
        return items[0];
      },
      showErrorMessage:error => assert.fail(error),showInformationMessage:error => assert.fail(error)
    },
    workspace:{isTrusted:true,getWorkspaceFolder:() => ({uri:uri(root)}),openTextDocument:async () => target},
    commands:{
      executeCommand:async id => assert.equal(id,'hideSuggestWidget'),
      registerCommand(id,run) { assert.equal(id,COMMAND); handler=run; }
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
  const found = index(hidden,'LayerSecondHidden');
  found.location.uri = targetUri.toString();
  registerSecondBasicCompletion(vstub,{java,searchSymbols:async params => {
    assert.ok(!member);
    assert.deepEqual(params,{query:'LayerSec*',projectName:'imported',sourceOnly:true,maxResults:80});
    return [found];
  }});
  await handler();
  const inserted = member ? 'layerSecondSecret' : 'editor.hidden.LayerSecondHidden';
  assert.equal(buffer,initial.replace(member ? 'layerSe' : 'LayerSec',inserted));
  assert.equal(target.getText(),member ? memberTarget : hidden);
  assert.equal(editor.selection.active.offset,buffer.indexOf(inserted) + inserted.length);
});

test('real Eclipse JDT LS supplies additional package-private types, nested types and instance members omitted by ordinary completion', {
  skip:!config,timeout:150000
}, async t => {
  const options = JSON.parse(await fs.readFile(config,'utf8'));
  const settingsConfig = options.settings || options;
  const javaHome = settingsConfig.javaHome || settingsConfig['rocketbrain.java.javaHome'];
  const serverPath = settingsConfig.serverPath || settingsConfig['rocketbrain.java.serverPath'];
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
