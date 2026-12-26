'use strict';

const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const os=require('node:os');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const {test}=require('node:test');
const {javaInlayHints,hintedMethod,kotlinInlayHints,semanticTokenAt}=require('../src/java/code-hints');
const {registerCodeHints}=require('../src/java/code-hints-vscode');
const {JAVA_EXCLUDED,hintOptions,exclusion}=require('../src/inlay-hint-settings');
const {resolveLaunch,serverSettings}=require('../src/java/runtime');
const {kotlinEditorLaunch,kotlinProtocolUri}=require('../src/java/kotlin-editor-runtime');
const {positionAt}=require('../src/spring/java');
const {StdioLsp,until}=require('./helpers/stdio-lsp');
const {javaHintsFixture,kotlinHintsFixture}=require('./helpers/code-hints-fixture');

const whole=text=>({start:{line:0,character:0},end:positionAt(text,text.length)});

const defaults=hintOptions({});
// ‹…› marks what the original writes into this source (observed with one call of every kind, docs/desktop-02940-inlay-hints.md).
function marked(source) {
  let text='';const hints=[];
  for(const part of source.split(/(‹[^›]*›)/)) if(part.startsWith('‹'))hints.push([positionAt(text,text.length),part.slice(1,-1)]);else text+=part;
  return {text,hints};
}
const hovers={one:'void demo.Hints.one(int width)',two:'void demo.Hints.two(int width, int height)',keys:'void demo.Hints.keys(String key, String value)',
  setWidth:'void demo.Hints.setWidth(int width)',applyColor:'void demo.Hints.applyColor(String color)',nums:'void demo.Hints.nums(String s1, String s2)',
  rest:'void demo.Hints.rest(String title, Object... items)',fn:'void demo.Hints.fn(Function<String, Integer> mapper, int times)',width:'int demo.Hints.width(int seed)',
  make:'Hints demo.Hints.make(int width)',Thread:'java.lang.Thread.Thread(ThreadGroup group, String name)',max:'int java.lang.Math.max(int a, int b)',
  of:'<E> List<E> java.util.List.of(E e1, E e2)',nCopies:'<T> List<T> java.util.Collections.nCopies(int n, T o)',
  fill:'void java.util.Arrays.fill(int[] arg0, int arg1)\n\n**fill** ([int[]](x) a, [int](x) val)\n\nvoid fill(int[] a, int val)',
  stream:'Stream<List<Integer>> java.util.Collection.stream()',flatMap:'<R> Stream<Integer> java.util.stream.Stream.flatMap(Function<T, R> mapper)',
  map:'<R> Stream<String> java.util.stream.Stream.map(Function<T, R> mapper)',filter:'Stream<String> java.util.stream.Stream.filter(Predicate<T> predicate)',toList:'List<String> java.util.stream.Stream.toList()'};
async function shown(source,{raw=[],stored={},range}={}) {
  const {text,hints}=marked(source),options=hintOptions(stored),asked=[];
  const found=await javaInlayHints(raw,{text,range:range??whole(text),options,excluded:exclusion(options['params.java.exclude']),
    signature:async offset=>{const name=/^[\w$]+/.exec(text.slice(offset))[0];asked.push(name);return hovers[name]??'';}});
  return {found:found.map(({position,label})=>[position,label]),expected:hints,asked};
}

test('parameter names stand before literals and expressions with an operator, and never before what the exclude list names',async()=>{
  const calls=await shown(['class Hints {','    void calls(int a, String b, boolean flag, int[] list) {',
    '        one(‹width:›5); one(‹width:›-5); one(+a); one(a); one(‹width:›a + 1); one((7)); one((int) 7L); one(list[0]); one(flag ? 1 : 2);',
    '        one(Integer.parseInt("3")); two(a, b); two(a, ‹height:›4); keys("k", "v"); setWidth(9); applyColor("red"); nums("a", "b");',
    '        rest(‹title:›"t", ‹...items:›1, 2, 3); rest(‹title:›"t", ‹...items:›flag); rest(b); rest(‹title:›null); fn(s -> 1, ‹times:›2);',
    '        new Thread(‹group:›null, ‹name:›"worker"); make(‹width:›3).one(‹width:›4); Math.max(1, 2); List.of("a", "b");',
    '        Arrays.fill(list, ‹val:›0); Collections.nCopies(‹n:›3, ‹o:›"x"); two(width(‹seed:›1), ‹height:›2);',
    '        one(switch (a) { case 1 -> 2; default -> 3; });','    }','    void one(int width) { }','}',''].join('\n'));
  assert.deepEqual(calls.found,calls.expected);
  // "println" says enough with one argument, so nobody is asked about it.
  assert.equal((await shown('class A { void a() { System.out.println("x"); } }')).asked.length,0);
});

/** The parameter names of the editor over an engine that answers a hover when the test says so. */
function editorHints(text,options={}) {
  const none=()=>({dispose(){}}),sent=[];let provider,told=0;
  const document={languageId:'java',version:1,isClosed:false,getText:()=>text,uri:{scheme:'file',authority:'',query:'',fragment:'',toString:()=>'file:///Spare.java'}};
  const vscode={EventEmitter:class{event=none;fire(){told++;}dispose(){}},Position:class{constructor(line,character){Object.assign(this,{line,character});}},InlayHintKind:{Type:1,Parameter:2},
    InlayHint:class{constructor(position,label){Object.assign(this,{position,label});}},commands:{registerCommand:none},
    languages:{registerInlayHintsProvider:(_,value)=>{provider=value;return none();}},
    workspace:{isTrusted:true,textDocuments:[document],getWorkspaceFolder:()=>({}),onDidChangeConfiguration:none,getConfiguration:()=>({get:()=>undefined})}};
  const hints=registerCodeHints(vscode,{output:{appendLine:line=>assert.fail(line)},readJava:async()=>[],readKotlin:async()=>[],retries:[],
    readHover:(_,position,token)=>new Promise((resolve,reject)=>{sent.push({position,token,resolve:()=>resolve({contents:{value:hovers.one}}),reject});}),...options});
  const later=()=>new Promise(resolve=>{setImmediate(resolve);});
  return {document,sent,hints,later,told:()=>told,ask:(token={isCancellationRequested:false})=>({token,labels:provider.provideInlayHints(document,whole(text),token).then(list=>list.map(item=>item.label))}),
    /** Answers what is sent, in turn, until nothing more comes; how many were under way at once. */
    async answer(from=0){let most=0;for(let at=from;at<sent.length;){most=Math.max(most,sent.length-at);sent[at++].resolve();await later();}return most;}};
}
const calls=count=>`class Spare {\n    void go() {\n${'        one(5);\n'.repeat(count)}    }\n}\n`;

test('the engine gets a few hovers at a time, and none that nobody waits for',async()=>{
  const all=editorHints(calls(95)),first=all.ask();await all.later();assert.equal(all.sent.length,4);
  assert.equal(await all.answer(),4);assert.equal(all.sent.length,95);assert.deepEqual(await first.labels,Array(95).fill('width:'));
  assert.deepEqual(await all.ask().labels,Array(95).fill('width:'));assert.equal(all.sent.length,95,'what was read is kept for this text');
  // The text changes while the first four are under way: these go on in the engine, and the others are never sent.
  const text=editorHints(calls(40)),before=text.ask();await text.later();before.token.isCancellationRequested=true;text.document.version++;
  const after=text.ask();await text.later();assert.equal(text.sent.length,4,'the four of the old text are still under way');
  assert.equal(await text.answer(),4);assert.equal(text.sent.length,44);assert.ok(text.sent.slice(4).every(item=>item.token===after.token));
  assert.deepEqual([await before.labels,await after.labels],[[],Array(40).fill('width:')]);
});

test('a hover of a request that was given up is asked for again, and one that fails holds nobody up',async()=>{
  // The view moves on in the same text: the names of the first request count for nobody, those that were read stay.
  const view=editorHints(calls(9)),first=view.ask();await view.later();view.sent[0].resolve();await view.later();assert.equal(view.sent.length,5);
  first.token.isCancellationRequested=true;const next=view.ask();await view.answer(1);
  assert.deepEqual([await first.labels,await next.labels],[[],Array(9).fill('width:')]);assert.equal(view.sent.length,13,'one was read, four were under way, eight are asked for again');
  // Two editors show the file. The one that asked first goes away before the turn of its hovers, and the other one has all names.
  const both=editorHints(calls(9)),left=both.ask();await both.later();const right=both.ask();await both.later();left.token.isCancellationRequested=true;assert.equal(both.sent.length,4);
  both.sent[0].reject(Error('cancelled'));await both.later();await both.answer(1);assert.deepEqual([await left.labels,await right.labels],[[],Array(9).fill('width:')]);assert.equal(both.sent.length,10,'three came though nobody waited, the one that failed and the five not sent are asked for again');
  const failed=editorHints(calls(9)),labels=failed.ask().labels;await failed.later();for(const item of failed.sent.slice())item.reject(Error('closed'));await failed.later();await failed.answer(4);assert.equal((await labels).length,5);
  // Nothing more is sent when the hints are gone.
  const gone=editorHints(calls(9)),last=gone.ask().labels;await gone.later();gone.hints.dispose();await gone.answer();assert.equal(gone.sent.length,4);assert.deepEqual(await last,[]);
});

test('after an engine that did not answer the names are asked for again, later each time, and only for the text they are missing in',async()=>{
  const pause=time=>new Promise(resolve=>{setTimeout(resolve,time);});
  const told=async(view,count)=>{for(let left=200;view.told()<count&&left;left--)await pause(5);assert.equal(view.told(),count);};
  // The engine has stopped for a moment: the list itself fails, then a hover, then everything is there.
  const lines=[];let isBusy=true;
  const view=editorHints(calls(2),{retries:[20,40],output:{appendLine:line=>lines.push(line)},readJava:async()=>{if(isBusy)throw Error('The engine is busy.');return [];}});
  assert.deepEqual(await view.ask().labels,[]);assert.deepEqual(lines,['Code hints: The engine is busy.']);
  assert.deepEqual(await view.ask().labels,[]);await told(view,1);await pause(60);assert.equal(view.told(),1,'two editors with one text bring one more question');
  isBusy=false;const second=view.ask();await view.later();view.sent[0].reject(Error('closed'));view.sent[1].resolve();
  assert.deepEqual(await second.labels,['width:']);await told(view,2);
  const third=view.ask();await view.later();assert.equal(view.sent.length,3,'the name that was read is kept');view.sent[2].resolve();
  assert.deepEqual(await third.labels,['width:','width:']);await pause(60);assert.equal(view.told(),2,'nothing is missing');
  // It does not go on for ever, and a new text starts anew.
  isBusy=true;await view.ask().labels;await pause(60);assert.equal(view.told(),2,'both turns were used');
  view.document.version++;await view.ask().labels;await told(view,3);
  // Nobody is told about a text that has changed, was closed, or whose hints are gone.
  await view.ask().labels;view.document.version++;await pause(60);assert.equal(view.told(),3);
  await view.ask().labels;view.document.isClosed=true;await pause(40);assert.equal(view.told(),3);
  view.document.isClosed=false;await view.ask().labels;view.hints.dispose();await pause(60);assert.equal(view.told(),3);
});

test('an engine that starts after the turns were used is asked as often as any other, for a text nobody has changed',async()=>{
  const pause=time=>new Promise(resolve=>{setTimeout(resolve,time);});
  let answer=()=>undefined;
  const view=editorHints(calls(1),{retries:[15],readHover:async()=>answer()});
  await view.ask().labels;await pause(40);assert.equal(view.told(),1);await view.ask().labels;await pause(40);assert.equal(view.told(),1,'the only turn was used while no engine ran');
  view.hints.refresh();assert.equal(view.told(),2);
  answer=()=>{throw Error('busy');};assert.deepEqual(await view.ask().labels,[]);await pause(40);assert.equal(view.told(),3,'its first failure is followed by a turn');
  answer=()=>({contents:hovers.one});assert.deepEqual(await view.ask().labels,['width:']);
  // The turn that was waiting is not needed any more when everybody has been told.
  const early=editorHints(calls(1),{retries:[30],readHover:async()=>undefined});
  await early.ask().labels;early.hints.refresh();assert.equal(early.told(),1);await pause(60);assert.equal(early.told(),1);
});

test('an engine that does not know the file yet is asked again, one that knows a part of it or was not needed is not',async()=>{
  const pause=time=>new Promise(resolve=>{setTimeout(resolve,time);});
  const view=(text,answer)=>editorHints(text,{retries:[5],readHover:async(_,position)=>({contents:answer(position)})});
  const unknown=view(calls(2),()=>[]);assert.deepEqual(await unknown.ask().labels,[]);await pause(40);assert.equal(unknown.told(),1);
  const partly=view(calls(2),({line})=>line===2?hovers.one:'');assert.deepEqual(await partly.ask().labels,['width:']);await pause(40);assert.equal(partly.told(),0);
  const none=view('class Spare { }\n',()=>assert.fail('nothing to ask'));assert.deepEqual(await none.ask().labels,[]);await pause(40);assert.equal(none.told(),0);
  // A request that was given up says nothing about the engine.
  const token={isCancellationRequested:false},left=editorHints(calls(1),{retries:[5]}),asked=left.ask(token);await left.later();token.isCancellationRequested=true;left.sent[0].reject(Error('cancelled'));
  assert.deepEqual(await asked.labels,[]);await pause(40);assert.equal(left.told(),0);
});

test('the options of the Java page turn the kinds of calls on and off',async()=>{
  const check=async(source,stored)=>{const result=await shown(source,{stored});assert.deepEqual(result.found,result.expected,JSON.stringify(stored));};
  const call=line=>'class A { void a(int a, int b, String s) { '+line+' } }';
  await check(call('one(5);'),{'params.java':false});
  await check(call('applyColor(‹color:›"red");'),{'params.java.sameName':true});
  await check(call('two(‹width:›a, ‹height:›b); fn(s, b);'),{'params.java.multiple':true});
  await check(call('nums(‹s1:›"a", ‹s2:›"b");'),{'params.java.numbered':true});
  await check(call('one(‹width:›a); one(‹width:›s.length());'),{'params.java.complex':true});
  await check(call('new Thread("g", "n");'),{'params.java.new':false});
  await check(call('one(5);'),{'params.java.exclude':['*.one(width)']});
  await check(call('two(1, 2); one(‹width:›1);'),{'params.java.exclude':['(width, height)']});
  // An enum constant is a call too; the language server gives its names.
  const text='enum Day { MON(1, "m"); Day(int number, String label) { } }',raw=[{position:{line:0,character:15},label:'number:'},{position:{line:0,character:18},label:[{value:'label:',command:{command:'x'}}]}];
  assert.deepEqual((await shown(text,{raw})).found.map(([,label])=>label),['number:','label:']);
  assert.deepEqual((await shown(text,{raw,stored:{'params.java.enum':false}})).found,[]);
});

test('types: lambda parameters, variables on request, and the steps of a chain that goes over several lines',async()=>{
  const chain=['class A { void a(java.util.Map<String, java.util.List<Integer>> map) {','  var total = map.values().stream()‹Stream<List<...>>›',
    '      .flatMap(v -> v.stream())‹Stream<Integer>›','      .map(v -> "n" + v)‹Stream<String>›','      .filter(s -> s.isEmpty())','      .toList();','} }'].join('\n');
  const result=await shown(chain);
  assert.deepEqual(result.found,result.expected);
  assert.deepEqual((await shown(chain,{stored:{'types.java.chains':false}})).found,[]);
  assert.deepEqual((await shown(chain,{stored:{'types.java.chains.unique':4}})).found,[]);
  const text='class A { java.util.function.BiFunction<String, String, String> f = (p, q) -> p; void a() { var x = f; } }';
  const raw=[{position:{line:0,character:text.indexOf('p, q')},label:'String'},{position:{line:0,character:text.indexOf('x = f')+1},label:': BiFunction<String, List<String>, String>'}];
  assert.deepEqual((await shown(text,{raw})).found.map(([,label])=>label),['String']);
  assert.deepEqual((await shown(text,{raw,stored:{'types.java.lambda':false,'types.java.var':true}})).found.map(([,label])=>label),[': BiFunction<String, List<...>, String>']);
});

test('stale positions, commands and the lines outside the asked range are left out',async()=>{
  const text='class A { void a() {\n  one(1);\n  one(2);\n} }',raw=[{position:{line:9,character:0},label:'stale:'},{position:{line:1,character:0},label:'bad\u0007:'}];
  const second={start:{line:2,character:0},end:{line:2,character:9}};
  const {found}=await shown(text,{raw,range:second});
  assert.deepEqual(found,[[{line:2,character:6},'width:']]);
});

test('the menu of a hint names the method for the exclude list, but not for an enum constant',async()=>{
  const text='class A { void a() { one(5); other(6); } } enum Day { MON(1); Day(int n) { } }';
  const signature=async offset=>hovers[/^\w+/.exec(text.slice(offset))[0]]??'';
  const found=await hintedMethod(text,text.indexOf('5'),signature);
  assert.deepEqual(found,{name:'one',pattern:'demo.Hints.one(width)'});
  const excluded=exclusion([found.pattern]);
  assert.equal(excluded.test({qualified:'demo.Hints.one',names:['width']}),true);
  assert.equal(excluded.test({qualified:'demo.Other.one',names:['width']}),false);
  assert.deepEqual(await hintedMethod(text,text.indexOf('6'),signature),{name:'other',pattern:'*.other'});
  assert.equal(await hintedMethod(text,text.indexOf('1)'),signature),undefined);
  assert.equal(await hintedMethod(text,0,signature),undefined);
});

test('Kotlin names literal arguments, and each kind of inferred type has an option of its own',()=>{
  const text='class A {\n  val size = 1\n  fun a() = size\n  fun b() { val inner = call("x", size); run { it -> 1 } }\n}\n';
  const at=(part,more=0)=>positionAt(text,text.indexOf(part)+part.length+more);
  const raw=[{position:at('val size'),label:': Int'},{position:at('fun a()'),label:': Int'},{position:at('val inner'),label:': String'},{position:at('{ it'),label:': Int'},
    {position:at('call('),label:'text:'},{position:at('"x", '),label:'count:'}];
  const select=stored=>kotlinInlayHints(raw,{text,range:whole(text),options:hintOptions(stored)}).map(({label,position})=>raw.findIndex(hint=>hint.label===label&&hint.position.line===position.line&&hint.position.character===position.character));
  assert.deepEqual(select({}),[4]);
  assert.deepEqual(select({'params.kotlin':false,'types.kotlin.property':true}),[0]);
  assert.deepEqual(select({'params.kotlin':false,'types.kotlin.return':true}),[1]);
  assert.deepEqual(select({'params.kotlin':false,'types.kotlin.local':true}),[2]);
  assert.deepEqual(select({'params.kotlin':false,'types.kotlin.parameter':true}),[3]);
});

test('stored options keep their types, and the exclude list reads the patterns of the original',()=>{
  assert.equal(defaults['params.java'],true);
  assert.deepEqual(defaults['params.java.exclude'],[...JAVA_EXCLUDED]);
  const read=hintOptions({'params.java':'no','vision.above':700,'vision.beside':3,'vision.position':'default','vision.usages.position':'top','params.java.exclude':['a',5]});
  assert.deepEqual([read['params.java'],read['vision.above'],read['vision.beside'],read['vision.position'],read['vision.usages.position'],read['params.java.exclude']],[true,5,3,'right','top',['a']]);
  assert.deepEqual(hintOptions(null),hintOptions({}));
  const own=exclusion(JAVA_EXCLUDED),test=(qualified,...names)=>own.test({qualified,names});
  assert.deepEqual([test('a.B.range','beginIndex','endIndex'),test('a.B.range','begin','size'),test('a.BadException','text'),test('a.B.setName','value'),test('a.B.setPair','a','b'),
    test('java.lang.Math.max','a','b'),test('java.util.Set.of','e1'),test('a.B.go','message'),test('a.B.go','text')],[true,false,true,true,false,true,true,true,false]);
  assert.deepEqual([own.early('println',1),own.early('println',2),own.early('go',1)],[true,false,false]);
  assert.equal(exclusion(['','broken(','  ']).test({qualified:'a.B.c',names:[]}),false);
});

test('semantic classification decodes UTF-16 relative tokens with exact ranges and modifiers',()=>{
  const text='// line\r\nclass Example { int x; }\r\n';
  const legend={tokenTypes:['class','variable'],tokenModifiers:['declaration','readonly']};
  const data=Uint32Array.from([1,6,7,0,1,0,14,1,1,3]);
  assert.deepEqual(semanticTokenAt(text,{line:1,character:8},legend,data),{
    text:'Example',type:'class',modifiers:['declaration'],range:{start:{line:1,character:6},end:{line:1,character:13}}
  });
  assert.equal(semanticTokenAt(text,{line:1,character:15},legend,data),null);
  assert.equal(semanticTokenAt(text,{line:1,character:7},legend,Uint32Array.from([1,6,300,0,0])),null);
});

const config=process.env.ROCKETBRAIN_JAVA_TEST_CONFIG,kotlinHome=process.env.ROCKETBRAIN_KOTLIN_EDITOR_HOME;
for(const language of ['java','kotlin'])test('actual '+language+' provider classifies code and supplies argument and inferred type hints',{
  skip:!config||language==='kotlin'&&!kotlinHome,timeout:155000
},async t=>{
  const {javaHome,serverPath,gradleHome}=JSON.parse(await fs.readFile(config,'utf8'));
  const kotlin=language==='kotlin',parent=await fs.realpath(os.tmpdir()),root=await fs.mkdtemp(path.join(parent,'rb-code-hints-'));
  t.after(async()=>{
    const verified=await fs.realpath(root);
    assert.equal(path.dirname(verified),parent);assert.match(path.basename(verified),/^rb-code-hints-/);
    await fs.rm(verified,{recursive:true,force:true,maxRetries:10,retryDelay:250});
  });
  const project=path.join(root,'project'),dir=path.join(project,kotlin?'src/main/kotlin/editor/fixture':'src/main/java/editor/fixture');
  if(kotlin)await fs.cp(path.join(__dirname,'fixtures/java/kotlin-editor'),project,{recursive:true});
  await fs.mkdir(dir,{recursive:true});
  if(!kotlin)await fs.copyFile(path.join(__dirname,'fixtures/java/debugger/pom.xml'),path.join(project,'pom.xml'));
  const file=path.join(dir,kotlin?'KotlinHints.kt':'JavaHints.java');
  const text=kotlin?kotlinHintsFixture:javaHintsFixture('editor.fixture','JavaHints');
  await fs.writeFile(file,text,{flag:'wx'});
  const uriFor=kotlin?kotlinProtocolUri:file=>pathToFileURL(file).href,uri=uriFor(file),rootUri=uriFor(project);
  const settings=kotlin?{kotlin:{inlayHints:{typeHints:true,parameterHints:true,chainedHints:false}}}:
    serverSettings([{name:'JavaSE-25',path:javaHome,default:true}]);
  const launch=kotlin?await kotlinEditorLaunch({serverHome:kotlinHome,javaHome,gradleHome,root:project,
    gradleUserHome:process.env.ROCKETBRAIN_KOTLIN_EDITOR_GRADLE_HOME||path.join(root,'gradle'),storageRoot:path.join(root,'storage')}):
    resolveLaunch({javaHome,serverPath,storagePath:path.join(root,'storage')});
  const lsp=new StdioLsp(launch);
  try {
    const initialize=await lsp.request('initialize',{processId:process.pid,rootUri,rootPath:project,
      workspaceFolders:[{uri:rootUri,name:'Code Hints Fixture'}],capabilities:{workspace:{configuration:true,workspaceFolders:true},
        textDocument:{inlayHint:{dynamicRegistration:false},semanticTokens:{requests:{full:true},tokenTypes:[],tokenModifiers:[],formats:['relative']}}},
      initializationOptions:{workspaceFolders:[rootUri],settings}},75000);
    const legend=initialize.capabilities.semanticTokensProvider?.legend;
    assert.ok(initialize.capabilities.inlayHintProvider&&legend);
    lsp.notify('initialized',{});
    lsp.notify('workspace/didChangeConfiguration',{settings});
    lsp.notify('textDocument/didOpen',{textDocument:{uri,languageId:language,version:1,text}});
    const range=whole(text),textDocument={uri};
    const raw=await until(async()=>{
      const hints=await lsp.request('textDocument/inlayHint',{textDocument,range},25000);
      return hints?.length?hints:undefined;
    },60000);
    const signature=async offset=>{const hover=await lsp.request('textDocument/hover',{textDocument,position:positionAt(text,offset)},25000);
      return [hover?.contents??[]].flat().map(item=>typeof item==='string'?item:item?.value??'').join('\n');};
    const group=stored=>{const options=hintOptions(stored);return kotlin?kotlinInlayHints(raw,{text,range,options}):
      javaInlayHints(raw,{text,range,options,excluded:exclusion(options['params.java.exclude']),signature});};
    const types={'types.java.var':true,'types.kotlin.local':true},names=hints=>hints.filter(hint=>hint.kind===2).map(hint=>hint.label.trim());
    const literals=await group({'types.java.lambda':false}),onlyTypes=await group({...types,'params.java':false,'params.kotlin':false});
    const all=kotlin?literals:await group({...types,'params.java.complex':true});
    assert.deepEqual(names(literals),['caption:','count:'],JSON.stringify(raw));
    assert.equal(literals.length,2);
    // Both calls of renderHint, and the library method in its body.
    if(!kotlin)assert.deepEqual(names(all).sort(),['caption:','caption:','count:','count:','count:'],JSON.stringify(raw));
    assert.ok(onlyTypes.length&&onlyTypes.every(hint=>hint.kind===1)&&onlyTypes.some(hint=>/\bString\b/.test(hint.label)),JSON.stringify(raw));
    const point=positionAt(text,text.indexOf('renderHint("literal"')+2);
    const token=await until(async()=>{
      const response=await lsp.request('textDocument/semanticTokens/full',{textDocument},25000);
      return semanticTokenAt(text,point,legend,response?.data)||undefined;
    },50000);
    assert.equal(token.text,'renderHint');
    assert.match(token.type,/method|function/);
    const evidence=process.env.ROCKETBRAIN_HINT_RECEIPTS;
    if(evidence)await fs.writeFile(path.join(evidence,'v76-'+language+'-code-hints.json'),JSON.stringify({language,
      all:all.map(item=>item.label),literals:literals.map(item=>item.label),types:onlyTypes.map(item=>item.label),token},null,2)+'\n');
  }finally{try{await lsp.close();}finally{await launch.dispose?.();}}
});
