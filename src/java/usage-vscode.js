'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { localUri } = require('./dependency-workspace');
const { destination,localEvidence,requestLocations,samePoint,validPoint } = require('./navigation-symbols');
const { parseJavaFile } = require('../spring/java');
const { javaFile } = require('./java-syntax');
const { CONFIG,xmlAnchors,configurationAnchors,javaValueAnchors } = require('./usage-spring');
const { createUsageResultsView } = require('./usage-results-view');
const { createUsagePopup } = require('./usage-popup-vscode');
const { chosenBoxes,declaredAt,offsetAt,packageStatementName,parameterAt,pointAt,rowPlace,savedBoxes,typeWordAt,unknownTarget,usageBoxes,usageHeading } = require('./usage-target');
const { OTHER,nameIn,usageKinds } = require('./usage-kind');
const { contained } = require('../project-files');
const { onLines } = require('../vcs/search-scopes');
const { isRocketbrainDesktop } = require('../workspace-mode');

const SCOPE = {file:'Current File',folder:'Containing Workspace Folder',workspace:'Open Workspace'};
const LABEL = {java:'Java reference',kotlin:'Kotlin reference','spring-class':'Spring XML bean class',
  'spring-property':'Spring property usage','spring-config':'Application configuration key',text:OTHER};
const EXCLUDE = '**/{.git,.idea,.gradle,.metadata,node_modules,target,build,out,bin,dist,test-output,.vscode-test}/**';
// The signs of a regular expression that a searched word may hold: file names are searched too.
const SIGNS = /[\\^$.*+?()[\]{}|/]/gu;
const LIMIT = 250, DESKTOP_LIMIT = 1000, MAX_TEXT_FILES = 4000, MAX_MEMBERS = 80;
// Files without text worth searching, and the sources the language server already knows.
const NOT_TEXT = /\.(?:java|class|jar|zip|gz|7z|war|png|jpe?g|gif|ico|bmp|webp|pdf|woff2?|ttf|otf|exe|dll|so|dylib|sqlite|db|mp[34]|iml)$/iu;
const MAX_RECENT = 20;
const PROJECT = Object.freeze({id:'project',label:'Project Files'});
const SAVED = 'rocketbrain.java.findUsagesOptions';
const MAX_RESOURCE_BYTES = 1024*1024;
const key = file => process.platform === 'win32' ? path.resolve(file).toLowerCase() : path.resolve(file);
const equalRange = (a,b) => samePoint(a.start,b.start) && samePoint(a.end,b.end);
const order = (a,b) => a.line-b.line || a.character-b.character;
const at = (range,point) => order(range.start,point) <= 0 && order(point,range.end) < 0;
const sameSource = (a,b) => a && b && a.disk === b.disk && a.buffer === b.buffer;
const insideName = ({start,end}) => ({line:start.line,character:start.character+(start.line===end.line && end.character-start.character>1 ? 1 : 0)});
const symbolAt = (text,point) => {
  const line = text.split(/\r?\n/)[point.line] || '';
  for (const match of line.matchAll(/[A-Za-z_$][\w$]*/g)) {
    if (match.index <= point.character && point.character <= match.index + match[0].length) return match[0];
  }
  return undefined;
};

function createUsageSearch(vscode,java,progress,state) {
  const reports = new WeakMap(), isDesktop = isRocketbrainDesktop(vscode) && !vscode.env?.remoteName;
  let memory;
  let disposed = false;

  function check(cancellation) {
    if (disposed || !vscode.workspace.isTrusted) throw Error('Trust the workspace before finding usages.');
    if (cancellation?.isCancellationRequested) throw Error('Usage search was cancelled.');
  }

  async function localSource(uri,cancellation) {
    check(cancellation);
    const source = await localEvidence(vscode,uri);
    const open = vscode.workspace.textDocuments.find(doc => !doc.isClosed && localUri(doc.uri) && key(doc.uri.fsPath) === key(uri.fsPath));
    if (open && Buffer.byteLength(open.getText()) <= MAX_RESOURCE_BYTES) return {uri:uri.toString(),text:open.getText()};
    const info = await fs.stat(uri.fsPath);
    if (open || info.size > MAX_RESOURCE_BYTES) throw Error('A usage source exceeds the file size limit.');
    const bytes = await fs.readFile(uri.fsPath);
    if (bytes.length > MAX_RESOURCE_BYTES || !sameSource(source,await localEvidence(vscode,uri))) throw Error('A usage source changed during reading.');
    return {uri:uri.toString(),text:new TextDecoder('utf-8',{fatal:true}).decode(bytes)};
  }

  function collect(scope,origin,includeDeclaration,cancellation) {
    const folder = vscode.workspace.getWorkspaceFolder(origin);
    const originFolder = key(folder.uri.fsPath);
    const belongs = uri => {
      const candidate = localUri(uri) && vscode.workspace.getWorkspaceFolder(uri);
      return candidate && key(candidate.uri.fsPath) === originFolder;
    };
    const allowed = uri => localUri(uri) && vscode.workspace.getWorkspaceFolder(uri) && (scope === 'workspace' ||
      (scope === 'file' ? key(uri.fsPath) === key(origin.fsPath) : belongs(uri)));
    const lanes = new Set(), results = [], notes = new Set();
    const find = async (pattern,maximum,folderOnly = false) => {
      const glob = scope === 'folder' || folderOnly ? new vscode.RelativePattern(folder,pattern) : pattern;
      const files = await vscode.workspace.findFiles(glob,EXCLUDE,maximum+1,cancellation);
      check(cancellation);
      if (files.length > maximum) notes.add('A workspace source scan reached its file limit.');
      return files.slice(0,maximum).filter(folderOnly ? belongs : allowed);
    };
    const scan = async (pattern,scanFile,maximum) => {
      const files = scope === 'file' ? [origin] : await find(pattern,maximum);
      for (const uri of files) {
        check(cancellation);
        let next;
        try { next = await scanFile(uri); }
        catch { check(cancellation); notes.add('Some matching files could not be inspected.'); continue; }
        if (next?.unsupported) notes.add('Some configuration uses unsupported XML or YAML syntax.');
        if (next) results.push(...next.anchors);
        if (results.length > 4000) { notes.add('The reference scan reached its result limit.'); break; }
      }
    };
    // what: how a Java file uses the name, for the kind of the usage.
    const add = (items,provider,what) => {
      lanes.add(provider);
      if (!Array.isArray(items)) throw Error('A usage provider returned an invalid reference set.');
      if (items.length > 5000) notes.add('A language server reference set exceeded the processing limit.');
      for (const item of items.slice(0,5000)) results.push({...item,provider,...(what && {what})});
    };
    return {allowed,find,scan,add,lanes,results,notes,includeDeclaration};
  }

  function parameters(uri,position) {
    return {textDocument:{uri:uri.toString()},position:{line:position.line,character:position.character}};
  }

  async function openClass(uri,range,cancellation) {
    const source = await localSource(uri,cancellation);
    return parseJavaFile(source).types.find(type => range && equalRange(type.range,range));
  }

  async function classAnchor(document,point,cancellation) {
    const {uri} = document;
    const self = parseJavaFile({uri:uri.toString(),text:document.getText()}).types.find(type => at(type.range,point));
    if (self) return self;
    const found = await requestLocations(vscode,token => java.navigationLocations('declaration',parameters(uri,point),token),cancellation);
    if (!Array.isArray(found) || found.length !== 1) return;
    const other = destination(vscode,found[0],false);
    if (other && /\.java$/i.test(other.uri.path)) return openClass(other.uri,other.range,cancellation);
  }

  async function findClassFromXml(source,collection,cancellation) {
    const simple = source.key.split('.').at(-1);
    const candidates = await collection.find('**/'+simple+'.java',80,true);
    const matches = [];
    for (const uri of candidates) {
      const file = await localSource(uri,cancellation);
      const type = parseJavaFile(file).types.find(type => type.fqn === source.key);
      if (type) matches.push(type);
    }
    if (matches.length !== 1) collection.notes.add('The XML class has no unique Java declaration in its workspace folder.');
    return matches.length === 1 ? matches[0] : undefined;
  }

  async function springClasses(fqn,collection,cancellation) {
    collection.lanes.add('spring-class');
    await collection.scan('**/src/{main,test}/resources/**/*.xml',async uri => {
      if (!/\.xml$/i.test(uri.path)) return;
      const value = xmlAnchors(await localSource(uri,cancellation));
      return {...value,anchors:value.anchors.filter(item => item.provider === 'spring-class' && item.key === fqn)};
    },250);
  }

  async function valueSites(model,uri,cancellation) {
    const file = await localSource(uri,cancellation), text = file.text.replace(/\r\n/g,'\n');
    const starts = [0];
    for (const match of text.matchAll(/\n/g)) starts.push(match.index+1);
    return javaValueAnchors(model,{...file,text},point => (starts[point.line] ?? text.length)+point.character);
  }

  async function springProperty(property,collection,model,cancellation) {
    collection.lanes.add('spring-property');
    if (model.truncated) collection.notes.add('Spring model source indexing reached its file or byte limit.');
    const javaSources = new Set(model.injections.filter(item => item.valueRange && typeof item.expression === 'string').map(item => item.uri));
    for (const value of javaSources) {
      const uri = vscode.Uri.parse(value);
      if (collection.allowed(uri)) {
        try { collection.results.push(...(await valueSites(model,uri,cancellation)).filter(site => site.key === property)); }
        catch { check(cancellation); collection.notes.add('Some matching files could not be inspected.'); }
      }
    }
    await collection.scan('**/src/{main,test}/resources/**/*.xml',async uri => {
      if (!/\.xml$/i.test(uri.path)) return;
      const result = xmlAnchors(await localSource(uri,cancellation));
      return {...result,anchors:result.anchors.filter(item => item.provider === 'spring-property' && item.key === property)};
    },250);
    if (!collection.includeDeclaration) return;
    collection.lanes.add('spring-config');
    await collection.scan('**/application*.{properties,yml,yaml}',async uri => {
      if (!CONFIG.test(uri.path)) return;
      const result = configurationAnchors(await localSource(uri,cancellation));
      return {...result,anchors:result.anchors.filter(item => item.key === property)};
    },150);
  }

  async function runtime() {
    const active = await java.start();
    if (active.state !== 'running') throw Error(active.message || 'Start the independent Java language server.');
    return active;
  }
  const textOf = async uri => (await vscode.workspace.openTextDocument(uri)).getText();

  /** The declaration behind the name at a place, where it stands, and the file it stands in. */
  async function describe(document,point,cancellation) {
    const text = document.getText(), here = declaredAt(text,offsetAt(text,point)), from = {uri:document.uri,point};
    if (!here) return;
    if (here.kind === 'package') return {target:here,uri:document.uri,text,point,from};
    await runtime();
    const found = await requestLocations(vscode,token => java.navigationLocations('declaration',parameters(document.uri,point),token),cancellation);
    const declared = Array.isArray(found) && found.length ? destination(vscode,found[0],true) : undefined;
    const own = declared && await textOf(declared.uri).catch(() => undefined);
    const target = own && declaredAt(own,offsetAt(own,declared.range.start));
    if (target) return {target:{...target,isLibrary:!declared.local},uri:declared.uri,text:own,point:declared.range.start,from};
    return {target:here.kind === 'local' ? unknownTarget(here.name) : here,uri:document.uri,text,point,from,isUnresolved:here.kind === 'local' && !found?.length};
  }

  async function placeOf(document,point,expected,cancellation) {
    const place = await describe(document,point,cancellation), same = item => item?.target.title === expected?.title && item.target.heading === expected.heading;
    if (!expected || same(place)) return place;
    const text = document.getText(), from = offsetAt(text,point), word = expected.word.replace(/\$/gu,'\\$');
    const near = [...text.matchAll(new RegExp('(?<![\\p{L}\\p{N}_$])'+word+'(?![\\p{L}\\p{N}_$])','gu'))].map(match => match.index)
      .sort((a,b) => Math.abs(a-from)-Math.abs(b-from)).slice(0,8);
    for (const offset of near) {
      const {line,character} = pointAt(text,offset), other = await describe(document,new vscode.Position(line,character),cancellation);
      if (same(other)) return other;
    }
    throw Error('The source changed and '+expected.title+' is not where it was. Search the symbol again.');
  }

  /** Everything the boxes of the window ask for, except the words in other files. */
  async function collectChosen({target,uri,text,point,from,isUnresolved},chosen,collection,cancellation) {
    const ask = async (kind,source,position) => {
      const found = await requestLocations(vscode,token => java.navigationLocations(kind,
        {...parameters(source,position),...(kind === 'references' && {context:{includeDeclaration:false}})},token),cancellation);
      const items = found === null || found === undefined ? [] : Array.isArray(found) ? found : [found];
      if (kind !== 'references' || target.kind === 'package') return items;
      // The engine names the whole call or the whole expression that makes an object. The name in it is the usage.
      const named = [];
      for (const item of items.slice(0,5000)) {
        const at = destination(vscode,item,false), own = at && /\.java$/iu.test(at.uri.path) && await textOf(at.uri);
        if (!own) { named.push(item); continue; }
        const [start,end] = nameIn(own,offsetAt(own,at.range.start),offsetAt(own,at.range.end));
        // For a name that it cannot resolve the engine answers with the usages of the method or the field around it.
        if (isUnresolved && own.slice(start,end) !== target.name) continue;
        named.push({uri:at.uri.toString(),range:{start:pointAt(own,start),end:pointAt(own,end)}});
      }
      return named;
    };
    const add = (items,what) => collection.add(items,'java',what);
    const members = async (offsets,what) => {
      if (offsets.length > MAX_MEMBERS) collection.notes.add('Only the first '+MAX_MEMBERS+' members were searched.');
      for (const offset of offsets.slice(0,MAX_MEMBERS)) add(await ask('references',uri,pointAt(text,offset)),what);
    };
    const usesBoxes = usageBoxes(target).some(box => box.id === 'usages');
    const own = !usesBoxes || chosen.has('usages'), made = target.kind === 'class' ? chosen.has('constructors') : own;
    if (own || made) {
      let found = await ask('references',from.uri,from.point);
      if (own !== made) {
        // The usages of a class hold the places where it is made.
        const kinds = new Map(), kept = [];
        for (const item of found) {
          const at = destination(vscode,item,false);
          if (!at) continue;
          const file = at.uri.toString();
          if (!kinds.has(file)) { const source = await textOf(at.uri); kinds.set(file,{source,kind:usageKinds(source)}); }
          const {source,kind} = kinds.get(file);
          if (/^New (?:instance|anonymous)/u.test(kind(offsetAt(source,at.range.start),'type')) === made) kept.push(item);
        }
        found = kept;
      }
      add(found,target.usage);
    }
    // The engine names the imports and qualified names of a package. IntelliJ IDEA 2026.3 also listed the package statement of every Java
    // file of the package; the installed 0.399.0 found nothing for a package that no file imports (docs/desktop-04000-repair-file.md).
    if (target.kind === 'package' && own) {
      const statements = [];
      for (const file of await collection.find('**/*.java',MAX_TEXT_FILES)) {
        check(cancellation);
        const source = await textOf(file).catch(() => undefined), name = source === undefined ? undefined : packageStatementName(source,target.name);
        if (name) statements.push({uri:file.toString(),range:{start:pointAt(source,name[0]),end:pointAt(source,name[1])}});
      }
      add(statements,target.usage);
    }
    if (chosen.has('constructors')) await members(target.constructors,'made');
    if (chosen.has('methods')) await members(target.methods,'read');
    if (chosen.has('fields')) await members(target.fields,'field');
    if (chosen.has('accessors')) await members(target.accessors,'method');
    if (chosen.has('overloads')) await members(target.overloads,target.usage);
    if (chosen.has('base')) {
      const seen = new Set([uri.toString()+JSON.stringify(point)]);
      let top;
      for (let next = {uri,point}; next && seen.size < 16;) {
        const above = (await ask('super',next.uri,next.point)).map(item => destination(vscode,item,true)).find(Boolean);
        const id = above && above.uri.toString()+JSON.stringify(above.range.start);
        next = id && !seen.has(id) ? {uri:above.uri,point:above.range.start} : undefined;
        if (next) { seen.add(id); top = next; }
      }
      if (top) add(await ask('references',top.uri,top.point),'method');
    }
    if (chosen.has('overriding')) add(await ask('implementation',uri,point),'method');
    if (['derived','implementing','derivedInterfaces'].some(id => chosen.has(id))) {
      const found = [];
      for (const item of await ask('implementation',uri,point)) {
        const at = destination(vscode,item,false);
        if (!at) continue;
        const source = await textOf(at.uri), isInterface = ['interface','@interface'].includes(typeWordAt(source,offsetAt(source,at.range.start)));
        if (chosen.has('derived') || chosen.has(isInterface ? 'derivedInterfaces' : 'implementing')) found.push(item);
      }
      add(found,'read');
    }
    if (chosen.has('inOverriding') && target.method !== undefined) {
      for (const item of await ask('implementation',uri,pointAt(text,target.method))) {
        const at = destination(vscode,item,false);
        if (!at) continue;
        const source = await textOf(at.uri), name = parameterAt(source,offsetAt(source,at.range.start),target.index);
        if (name !== undefined) add(await ask('references',at.uri,pointAt(source,name)),'field');
      }
    }
    if (chosen.has('classes')) {
      const folder = path.dirname(uri.fsPath), files = (await fs.readdir(folder)).filter(name => /\.java$/iu.test(name));
      if (files.length > MAX_MEMBERS) collection.notes.add('Only the first '+MAX_MEMBERS+' files of the package were searched.');
      for (const name of files.slice(0,MAX_MEMBERS)) {
        const file = vscode.Uri.file(path.join(folder,name)), source = await textOf(file).catch(() => undefined);
        for (const type of source === undefined ? [] : parseJavaFile({uri:file.toString(),text:source}).types) {
          add(await ask('references',file,insideName(type.range)),'type');
        }
      }
    }
  }

  /** A whole word in the files that are not Java. */
  async function textOccurrences(word,collection,cancellation) {
    collection.lanes.add('text');
    const files = (await collection.find('**/*',MAX_TEXT_FILES)).filter(uri => !NOT_TEXT.test(uri.path));
    const pattern = new RegExp('(?<![\\p{L}\\p{N}_$])'+word.replace(SIGNS,'\\$&')+'(?![\\p{L}\\p{N}_$])','gu');
    const open = new Map(vscode.workspace.textDocuments.filter(item => !item.isClosed && item.isDirty && localUri(item.uri)).map(item => [key(item.uri.fsPath),item]));
    const look = async uri => {
      const unsaved = open.get(key(uri.fsPath));
      if (!unsaved && (await fs.stat(uri.fsPath)).size > MAX_RESOURCE_BYTES) return;
      const text = unsaved ? unsaved.getText() : (await fs.readFile(uri.fsPath,'utf8')).replace(/^\ufeff/u,'');
      if (text.includes('\0')) return;
      for (const {index} of text.matchAll(pattern)) {
        collection.results.push({uri:uri.toString(),range:{start:pointAt(text,index),end:pointAt(text,index+word.length)},provider:'text'});
      }
    };
    for (let at = 0; at < files.length; at += 24) {
      check(cancellation);
      await Promise.all(files.slice(at,at+24).map(uri => look(uri).catch(() => {})));
    }
  }

  /** The places of a word that are not code: in the comments and the strings of the Java files, and in files of other kinds. */
  async function words(word,origin,{comments=false,texts=false},cancellation) {
    const collection = collect('folder',origin,false,cancellation);
    if (texts) await textOccurrences(word,collection,cancellation);
    const found = collection.results.map(({uri,range}) => ({uri:vscode.Uri.parse(uri),range}));
    if (comments) for (const uri of await collection.find('**/*.java',MAX_TEXT_FILES)) {
      const open = vscode.workspace.textDocuments.find(item => !item.isClosed && item.uri.toString() === uri.toString());
      const text = open?.getText() ?? (await fs.readFile(uri.fsPath,'utf8').catch(() => '')).replace(/^\ufeff/u,'');
      if (!text.includes(word)) continue;
      const code = new Set(javaFile(text).tokens.map(token => token.start));
      for (const {index} of text.matchAll(new RegExp('(?<![\\p{L}\\p{N}_$])'+word.replace(SIGNS,'\\$&')+'(?![\\p{L}\\p{N}_$])','gu'))) {
        if (!code.has(index)) found.push({uri,range:{start:pointAt(text,index),end:pointAt(text,index+word.length)}});
      }
    }
    return found;
  }

  /** Which files a scope of the window holds. */
  async function filesOf(within,origin,uris) {
    if (within.id === PROJECT.id) return () => true;
    if (within.id === 'current') return uri => key(uri.fsPath) === key(origin.fsPath);
    const ask = request => vscode.commands.executeCommand('rocketbrain.project.findScope',{id:within.id,...request});
    const places = await ask() ?? {};
    const held = new Set((places.filter ? await ask({files:[...new Set(uris.map(uri => uri.fsPath))]}) : places.files ?? []).map(key));
    // Only changes… holds lines, not whole files. They count from 1, the ranges of the engine from 0.
    const lines = places.lines && new Map(Object.entries(places.lines).map(([file,list]) => [key(file),list]));
    return (uri,range) => held.has(key(uri.fsPath)) && (!lines || !range || onLines(lines.get(key(uri.fsPath)) ?? [],range.start.line+1,range.end.line+1)) || (places.folders ?? []).some(folder => contained(folder,uri.fsPath));
  }

  async function usageTypes(observed) {
    const kinds = new Map();
    for (const item of observed) {
      if (!item.what || !/\.java$/iu.test(item.uri.path)) continue;
      const file = key(item.uri.fsPath);
      if (!kinds.has(file)) { const text = await textOf(item.uri); kinds.set(file,{text,kind:usageKinds(text)}); }
      const {text,kind} = kinds.get(file);
      item.type = kind(offsetAt(text,item.range.start),item.what);
    }
  }

  // chosen: the boxes of the Find Usages window. Without them this is the plain search outside Desktop.
  // expected: the name and the words of the symbol an earlier search found, which may have moved since.
  async function inspect({uri,position,scope='folder',includeDeclaration=false,cancellation,chosen,within=PROJECT,expected} = {}) {
    check(cancellation);
    if (!Object.hasOwn(SCOPE,scope) || !localUri(uri) || !vscode.workspace.getWorkspaceFolder(uri) || !validPoint(position)) {
      throw Error('Choose a source symbol and usage scope in an open local workspace.');
    }
    const origin = await localEvidence(vscode,uri), document = await vscode.workspace.openTextDocument(uri);
    const point = new vscode.Position(position.line,position.character), {version,languageId} = document;
    if (!samePoint(point,document.validatePosition(point))) throw Error('The usage search position is outside the source.');
    const collection = collect(scope,uri,includeDeclaration,cancellation);
    let identity, model, symbol, place;
    const addJava = async (source,position) => {
      const active = await runtime();
      identity = {kind:'java',key:active.runtimeIdentity};
      const params = {...parameters(source,position),context:{includeDeclaration}};
      const references = await requestLocations(vscode,token => java.navigationLocations('references',params,token),cancellation);
      collection.add(references ?? [],'java');
    };
    if (languageId === 'kotlin') {
      const active = await java.kotlinEditor.start({document});
      if (active.state !== 'running' || !active.projectUri) throw Error('Start the independent Kotlin language server for this project.');
      identity = {kind:'kotlin',key:active.projectUri};
      const definitions = await requestLocations(vscode,token => java.kotlinEditor.definition(document,point,token),cancellation);
      const declaration = Array.isArray(definitions) && definitions.length === 1 && destination(vscode,definitions[0],false);
      const project = vscode.Uri.parse(active.projectUri).fsPath;
      const relative = declaration && path.relative(project,declaration.uri.fsPath);
      const inProject = declaration && relative !== '..' && !relative.startsWith('..'+path.sep) && !path.isAbsolute(relative) && /\.kt$/i.test(declaration.uri.path);
      if (inProject) await localEvidence(vscode,declaration.uri);
      const anchor = inProject ? await vscode.workspace.openTextDocument(declaration.uri) : document;
      const selection = inProject ? insideName(declaration.range) : point;
      const references = await requestLocations(vscode,token => java.kotlinEditor.references(anchor,selection,includeDeclaration,token),cancellation);
      collection.add(references ?? [],'kotlin');
    } else if (languageId === 'java') {
      if (document.getText().split(/\r?\n/)[point.line]?.includes('${')) {
        model = await java.spring.analyze();
        symbol = (await valueSites(model,uri,cancellation)).find(item => at(item.range,point));
      }
      if (!symbol && chosen) {
        identity = {kind:'java',key:(await runtime()).runtimeIdentity};
        place = await placeOf(document,point,expected,cancellation);
        if (!place) throw Error('Place the caret on a name.');
        const boxes = new Set(chosen), {target} = place;
        await collectChosen(place,boxes,collection,cancellation);
        if (target.usage === 'type' && boxes.has('usages')) await springClasses(target.title,collection,cancellation);
        if (boxes.has('text')) await textOccurrences(target.text,collection,cancellation);
      } else if (!symbol) {
        await addJava(uri,point);
        const type = scope !== 'file' && await classAnchor(document,point,cancellation);
        if (type) {
          symbol = {key:type.fqn};
          await springClasses(type.fqn,collection,cancellation);
        }
      }
    } else {
      const file = await localSource(uri,cancellation);
      const isXml = /\.xml$/i.test(uri.path);
      const {anchors} = isXml ? xmlAnchors(file) : configurationAnchors(file);
      symbol = anchors.find(item => at(item.range,point));
      if (!symbol) throw Error('Select a Spring XML bean class, a literal Spring placeholder, or an application configuration key.');
      if (symbol.provider === 'spring-class') {
        const type = await findClassFromXml(symbol,collection,cancellation);
        if (type) {
          const javaUri = vscode.Uri.parse(type.uri);
          await vscode.workspace.openTextDocument(javaUri);
          await addJava(javaUri,insideName(type.range));
        }
        await springClasses(symbol.key,collection,cancellation);
      }
    }
    if (symbol && (symbol.provider === 'spring-config' || symbol.provider === 'spring-property')) {
      await springProperty(symbol.key,collection,model || await java.spring.analyze(),cancellation);
    }
    check(cancellation);
    const observed = [], seen = new Set(), evidence = new Map(), limit = chosen ? DESKTOP_LIMIT : LIMIT;
    const inScope = await filesOf(within,uri,collection.results.map(item => destination(vscode,item,false)?.uri).filter(Boolean));
    for (const item of collection.results) {
      check(cancellation);
      const target = destination(vscode,item,false);
      if (!target || !collection.allowed(target.uri) || !inScope(target.uri,target.range)) continue;
      const file = key(target.uri.fsPath), range = JSON.stringify(target.range), id = file+'|'+range;
      if (seen.has(id)) continue;
      seen.add(id);
      if (observed.length === limit) { collection.notes.add('Only the first '+limit+' unique locations are shown.'); break; }
      if (!evidence.has(file)) evidence.set(file,await localEvidence(vscode,target.uri).catch(() => null));
      const source = evidence.get(file);
      if (!source) continue;
      observed.push({...target,source,provider:item.provider,what:item.what});
    }
    await usageTypes(observed);
    if (document.isClosed || document.version !== version || !sameSource(origin,await localEvidence(vscode,uri))) {
      throw Error('The source changed during usage search. Search the symbol again.');
    }
    observed.sort((a,b) => a.source.relative.localeCompare(b.source.relative) || order(a.range.start,b.range.start));
    const targets = observed.map((item,id) => {
      const displayPath = scope === 'workspace' && vscode.workspace.workspaceFolders?.length > 1 ?
        path.join(vscode.workspace.getWorkspaceFolder(item.uri).name,item.source.relative) : item.source.relative;
      return Object.freeze({id,uri:item.uri.toString(),range:item.range,displayPath,provider:item.provider,label:item.type ?? LABEL[item.provider]});
    });
    const report = Object.freeze({scope,symbol:symbol?.key || symbolAt(document.getText(),point),providers:Object.freeze([...collection.lanes]),
      notes:Object.freeze([...collection.notes]),targets:Object.freeze(targets),
      ...(place && {target:Object.freeze(place.target),heading:usageHeading(place.target,new Set(chosen)),where:within.label})});
    reports.set(report,{document,version,origin,observed,identity});
    return report;
  }

  async function reveal(report,id,{preserveFocus=false}={}) {
    check();
    const review = reports.get(report), target = review?.observed[id];
    if (!Number.isSafeInteger(id) || !target) throw Error('Select an observed location from the current usage search.');
    const {document,version,origin,identity} = review;
    const runtime = identity?.kind === 'java' ? java.getState() : identity && java.kotlinEditor.getState();
    if (document.isClosed || document.version !== version || identity &&
        (runtime.state !== 'running' || (runtime.runtimeIdentity || runtime.projectUri) !== identity.key) ||
        !sameSource(origin,await localEvidence(vscode,document.uri).catch(() => null))) throw Error('The source or provider changed. Search the symbol again.');
    const opened = await vscode.workspace.openTextDocument(target.uri);
    if (!sameSource(target.source,await localEvidence(vscode,target.uri).catch(() => null))) throw Error('The usage location changed. Search the symbol again.');
    const {start,end} = target.range;
    const selection = new vscode.Range(start.line,start.character,end.line,end.character);
    if (!samePoint(start,opened.validatePosition(selection.start)) || !samePoint(end,opened.validatePosition(selection.end))) {
      throw Error('The usage range is no longer available. Search the symbol again.');
    }
    check();
    if (document.isClosed || document.version !== version) throw Error('The source changed during navigation. Search the symbol again.');
    await vscode.window.showTextDocument(opened,{selection,preview:true,preserveFocus,
      ...(preserveFocus && vscode.ViewColumn?.Beside ? {viewColumn:vscode.ViewColumn.Beside} : {})});
    return report.targets[id];
  }

  const resultsView = createUsageResultsView(vscode,{inspect,reveal,progress,desktop:isDesktop,
    settings:(query,session) => showSettings(query,session)});
  async function describeTarget(report,id) {
    const target = reports.get(report)?.observed[id];
    if (!target || !sameSource(target.source,await localEvidence(vscode,target.uri).catch(() => null))) return null;
    const document = await vscode.workspace.openTextDocument(target.uri);
    if (document.isClosed || target.range.start.line >= document.lineCount) return null;
    const snippet = document.lineAt(target.range.start.line).text.trim().slice(0,180);
    return sameSource(target.source,await localEvidence(vscode,target.uri).catch(() => null)) ? snippet : null;
  }
  const popup = createUsagePopup(vscode,{inspect,reveal,resultsView,describeTarget});

  async function showPopup() {
    if (!popup) throw Error('The independent usage popup is unavailable in this workbench.');
    if (popup.isOpen()) return popup.show();
    const editor = vscode.window.activeTextEditor;
    if (!editor || editor.document.isClosed) throw Error('Open a Java, Kotlin, or Spring source file to show usages.');
    const {document} = editor, {active:position} = editor.selection, {version} = document;
    if (!validPoint(position) || !localUri(document.uri) || !vscode.workspace.getWorkspaceFolder(document.uri)) {
      throw Error('Choose a source symbol in an open local workspace.');
    }
    const query = {uri:document.uri,position,scope:'folder'};
    if (document.isClosed || document.version !== version) throw Error('The source changed before usage search.');
    return popup.show(query);
  }

  const saved = () => memory ??= state?.get?.(SAVED) ?? {};
  function remember(target,chosen,within) {
    memory = {boxes:savedBoxes(target,chosen,saved().boxes),within:within ?? saved().within};
    return state?.update?.(SAVED,memory);
  }
  const scopeList = async () => await vscode.commands.executeCommand('rocketbrain.project.findScopes',{usages:true}) ?? [PROJECT];
  /** The scope of the last search, when this project has it too. */
  async function lastScope(list) {
    const {within} = saved();
    if (!within || within.id === PROJECT.id) return PROJECT;
    const found = (list ?? await scopeList()).find(item => item.id === within.id && !item.off);
    return found ? {id:found.id,label:found.label} : PROJECT;
  }
  const recent = [];
  /** Desktop: one search with its boxes and its scope, into the Find tool window. */
  async function search(query,{newTab=false,session}={}) {
    const report = await progress('Find Usages',cancellation => inspect({...query,cancellation})), {target,heading,where} = report;
    const kept = Object.freeze({...query,expected:Object.freeze({title:target.title,heading:target.heading,word:target.word ?? target.name.split(".").at(-1)})});
    recent.unshift({label:target.heading+" '"+target.title+"' in "+where,query:kept});
    recent.length = Math.min(recent.length,MAX_RECENT);
    void vscode.commands.executeCommand('setContext','rocketbrain.java.recentUsages',true);
    if (!report.targets.length) {
      await vscode.commands.executeCommand('rocketbrain.desktop.findNothing',{heading:heading+' of '+target.name,where,notes:report.notes});
      return report;
    }
    if (report.targets.length === 1 && query.chosen.includes('single')) { await reveal(report,0); return report; }
    await resultsView.present(report,kept,{newTab,session});
    if (report.notes.length) void vscode.window.showInformationMessage(report.notes.join(' '));
    return report;
  }
  /** The place under the caret, for the searches of Java files in Desktop. */
  async function underCaret() {
    const editor = vscode.window.activeTextEditor;
    if (!isDesktop || !resultsView || editor?.document.languageId !== 'java') return;
    const {document,selection:{active:position}} = editor, text = document.getText();
    // A literal Spring placeholder has its own search.
    if (text.split(/\r?\n/)[position.line]?.includes('${')) return;
    return {uri:document.uri,position:{line:position.line,character:position.character},scope:'workspace'};
  }
  const describeQuery = query => progress('Find Usages',async cancellation => {
    check(cancellation);
    const document = await vscode.workspace.openTextDocument(query.uri);
    const place = await placeOf(document,new vscode.Position(query.position.line,query.position.character),query.expected,cancellation);
    if (!place) throw Error('Place the caret on a name.');
    return place;
  });
  /** Find Usages Settings: the window, then the search with what was chosen in it. */
  async function showSettings(query,session) {
    query ??= await underCaret();
    if (!query) return choose({chooseScope:true});
    const {target} = await describeQuery(query), list = await scopeList(), chosen = new Set(query.chosen ?? chosenBoxes(target,saved().boxes));
    const scoped = !['parameter','local'].includes(target.kind), within = query.within && list.some(item => item.id === query.within.id && !item.off) ? query.within : await lastScope(list);
    const answer = await vscode.commands.executeCommand('rocketbrain.desktop.projectItemDialog',{kind:'form',title:'Find Usages',ok:'Find',width:374,
      subject:{kind:target.heading,name:target.title},caption:'Find:',checks:usageBoxes(target).map(({id,label,hint}) => ({id,label,hint,checked:chosen.has(id)})),
      ...(scoped && {scopes:{value:within.id,list}}),tab:resultsView.hasSession() ? 'on' : 'off'});
    if (answer?.action !== 'ok') return;
    const boxes = new Set(answer.checks), picked = scoped && list.find(item => item.id === answer.scope), scope = picked ? {id:picked.id,label:picked.label} : PROJECT;
    await remember(target,boxes,scoped ? scope : undefined);
    return search({uri:query.uri,position:query.position,scope:'workspace',expected:query.expected,chosen:[...boxes],within:scope},{newTab:answer.tab === true,session:answer.tab ? undefined : session});
  }
  /** The searches made since the window was opened, the last one first. */
  async function showRecent() {
    if (!recent.length) return;
    const searches = [...recent], index = await vscode.commands.executeCommand('rocketbrain.desktop.chooseRecentUsages',{choices:searches.map(({label}) => ({label}))});
    if (searches[index]) return search(searches[index].query);
  }

  async function choose({chooseScope=false}={}) {
    const own = !chooseScope && await underCaret();
    if (own) return searchHere(own);
    const editor = vscode.window.activeTextEditor;
    if (!editor) throw Error('Open a Java, Kotlin, or Spring source file to find usages.');
    const {document} = editor, {active:position} = editor.selection, {version} = document;
    const choice = chooseScope || !resultsView ?
      await vscode.window.showQuickPick(Object.entries(SCOPE).map(([scope,label]) => ({scope,label})),{title:'Find JVM & Spring Usages · Scope'}):
      {scope:'folder'};
    if (!choice) return;
    if (document.isClosed || document.version !== version) throw Error('The source changed after scope selection. Search the symbol again.');
    const query = {uri:document.uri,position,scope:choice.scope};
    const report = await progress('Find JVM & Spring Usages',cancellation => inspect({...query,cancellation}));
    if (resultsView) {
      await resultsView.present(report,query);
      if (!report.targets.length) void vscode.window.showInformationMessage(
        ['No usages found in '+SCOPE[report.scope]+'.',...report.notes].join(' '));
      return report;
    }
    if (!report.targets.length) {
      void vscode.window.showInformationMessage(['No usages found in '+SCOPE[report.scope]+'.',...report.notes].join(' '));
      return report;
    }
    const selected = await vscode.window.showQuickPick(report.targets.map(target => ({target,label:target.displayPath,
      description:'Line '+(target.range.start.line+1)+':'+(target.range.start.character+1),detail:target.label})),{
      title:[report.symbol || 'Usages',report.targets.length+ ' results',SCOPE[report.scope]].join(' · '),
      placeHolder:report.notes.join(' ') || 'Select a usage to open its source',matchOnDescription:true,matchOnDetail:true});
    if (selected) await reveal(report,selected.target.id);
    return report;
  }

  /** A search at a place with the boxes and the scope of the last search, as Find Usages starts without its window. */
  async function searchHere(own) {
    const {target} = await describeQuery(own), boxes = chosenBoxes(target,saved().boxes);
    return search({...own,chosen:[...boxes],within:['parameter','local'].includes(target.kind) ? PROJECT : await lastScope()});
  }
  /** The place in a source that stands for a Project view row: the class of a Java file, or the package the first Java file of a folder names. */
  async function placeOfRow(item) {
    const uri = item?.resourceUri ?? item;
    if (!isDesktop || !resultsView || !uri || uri.scheme !== 'file' || typeof uri.fsPath !== 'string') throw Error('Choose a Java file or a package in the Project view.');
    const directory = ((await vscode.workspace.fs.stat(uri)).type & vscode.FileType.Directory) !== 0;
    const files = directory ? (await vscode.workspace.fs.readDirectory(uri)).filter(([name,type]) => (type & vscode.FileType.File) && /\.java$/iu.test(name))
      .map(([name]) => name).sort().slice(0,40).map(name => vscode.Uri.joinPath(uri,name)) : /\.java$/iu.test(uri.fsPath) ? [uri] : [];
    for (const file of files) {
      const text = await textOf(file), offset = rowPlace(text,directory ? undefined : path.basename(file.fsPath).replace(/\.java$/iu,''));
      if (offset !== undefined) return {uri:file,position:pointAt(text,offset)};
    }
    throw Error(directory ? 'No Java file of this folder names its package.' : 'This file has no class named after it.');
  }
  /** Find Usages of a row (docs/desktop-03990-find-usages-row.md): IntelliJ IDEA 2026.3 searched the class of a file and the package of a folder. */
  const searchRow = async item => searchHere({...await placeOfRow(item),scope:'workspace'});
  const nothingOf = name => vscode.commands.executeCommand('rocketbrain.desktop.findNothing',{heading:`Usages of ${name}`,where:PROJECT.label});
  /** Alt+F7 on a file that no menu row searches for, such as a text file: the hint of the original, or what its class is used for. */
  async function findRow({uri,name}) {
    const place = await placeOfRow(uri).catch(() => undefined);
    return place ? searchHere({...place,scope:'workspace'}) : nothingOf(name);
  }
  /** Show Usages and Find Usages Settings of a row (docs/desktop-04910-project-row-keys.md). */
  async function showRowPopup({uri,name}) {
    if (!popup) return;
    const place = await placeOfRow(uri).catch(() => undefined);
    if (!place) return nothingOf(name);
    return popup.show({...place,position:new vscode.Position(place.position.line,place.position.character),scope:'folder',isRow:true});
  }
  async function showRowSettings({uri,name}) {
    const place = await placeOfRow(uri).catch(() => undefined);
    return place ? showSettings({...place,scope:'workspace'}) : nothingOf(name);
  }

  return {inspect,reveal,choose,searchRow,findRow,showRowPopup,showRowSettings,describe,words,scopes:scopeList,filesOf,showSettings:() => showSettings(),showRecent,showPopup,resultsView,popup,
    dispose(){disposed=true;popup?.dispose();resultsView?.dispose();}};
}

module.exports = { createUsageSearch };
