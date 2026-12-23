'use strict';

const { toolJavaHome } = require('./bundled-engine');
const fs = require('node:fs');
const path = require('node:path');
const { fxmlCompletionContext } = require('./javafx-completion-context');
const { fxmlComponent, inputsOf, inspectClasses } = require('./javafx-class-index');
const { workspaceRoots, local } = require('./workbench-model');
const { hearDisk, isSkipped } = require('../disk-events');
const { contained } = require('../project-files');
const { engineOf } = require('../project-model-changes');

const node = 'javafx/scene/Node';
const containers = new Set(['javafx/scene/layout/Pane','javafx/scene/Group']);
const minimum = {import:2,tag:1,property:0,value:0};
const dotted = name => name.replaceAll('/','.');
const packageOf = name => dotted(name.slice(0,name.lastIndexOf('/')));
const simple = name => name.slice(name.lastIndexOf('/')+1);
const prefix = (value,start) => value.toLowerCase().startsWith(start.toLowerCase());

function family(entry, classes) {
  const lineage = [];
  while (entry && lineage.length < 32 && !lineage.includes(entry)) {
    lineage.push(entry);
    if (entry.name===node) return lineage;
    entry = classes.get(entry.parent);
  }
  return [];
}

function classFor(tag, imports, classes, packages) {
  if (tag.includes('.')) return classes.get(tag.replaceAll('.','/'));
  const direct = [...new Set(imports.filter(name=>name.endsWith('.'+tag)))];
  if (direct.length) return direct.length===1 ? classes.get(direct[0].replaceAll('.','/')) : undefined;
  const wildcards = [...new Set(imports.filter(name=>name.endsWith('.*')).map(name=>name.slice(0,-2)))];
  if (wildcards.some(name=>!packages.has(name))) return;
  const candidates = wildcards.map(name=>name+'.'+tag).filter(name=>classes.has(name.replaceAll('.','/')));
  return candidates.length===1 ? classes.get(candidates[0].replaceAll('.','/')) : undefined;
}

function properties(lineage) {
  const getters = new Map(), setters = new Map();
  for (const entry of lineage.filter(item=>item.visible)) {
    for (const [method,types] of entry.methods) {
      const kind = method.startsWith('is')?'is':method.slice(0,3);
      const member = method.slice(kind.length), target = kind==='set'?setters:getters;
      if (kind==='set') {
        if (!target.has(member)) target.set(member,new Set());
        for (const type of types) target.get(member).add(type);
      } else if (!target.has(method)) target.set(method,types);
    }
  }
  const available = new Map();
  for (const [member,accepted] of setters) {
    const offered = getters.get('get'+member)||getters.get('is'+member);
    if (offered?.size!==1) continue;
    const type = offered.values().next().value;
    if (accepted.has(type)) available.set(member[0].toLowerCase()+member.slice(1),type);
  }
  return available;
}

function acceptsNodes(hole, classes, packages) {
  if (!hole.parents.length) return true;
  const parent = hole.parents.at(-1);
  if (parent.includes(':')) return false;
  if (/^[a-z][\w]*$/u.test(parent) && hole.parents.length>1) {
    const receiver = classFor(hole.parents.at(-2),hole.imports,classes,packages);
    const lineage = family(receiver,classes);
    if (parent==='children' && lineage.some(entry=>containers.has(entry.name))) return true;
    return properties(lineage).get(parent)==='Ljavafx/scene/Node;';
  }
  const receiver = classFor(parent,hole.imports,classes,packages);
  return family(receiver,classes).some(entry=>containers.has(entry.name));
}

function suggestions(hole, classes) {
  const packages = new Set([...classes.keys()].map(packageOf));
  if (hole.kind==='tag' && !acceptsNodes(hole,classes,packages)) return [];
  if (hole.kind==='tag' || hole.kind==='import') {
    const result = [];
    for (const entry of classes.values()) {
      if (!entry.visible || !entry.constructor || !family(entry,classes).length) continue;
      const qualified = dotted(entry.name), name = simple(entry.name);
      const imported = classFor(name,hole.imports,classes,packages)===entry;
      if (hole.kind==='import' && hole.imports.includes(qualified)) continue;
      if (!prefix(qualified,hole.prefix) && (hole.kind==='import' || !prefix(name,hole.prefix))) continue;
      const text = hole.kind==='tag' && imported && !hole.prefix.includes('.') ? name : qualified;
      result.push({name:text,text,description:packageOf(entry.name),detail:entry.origin==='jar'?'OpenJFX class':'Built Java project class',
        kind:'class',score:text===name?0:1});
    }
    return result.sort((left,right)=>left.score-right.score||left.name.localeCompare(right.name)).slice(0,80);
  }
  const entry = classFor(hole.className,hole.imports,classes,packages);
  if (!entry?.visible || !entry.constructor) return [];
  const available = properties(family(entry,classes));
  if (hole.kind==='value') {
    if (!['Z','Ljava/lang/Boolean;'].includes(available.get(hole.property))) return [];
    return ['true','false'].filter(value=>prefix(value,hole.prefix)).map(text=>({name:text,text,kind:'value'}));
  }
  return [...available.entries()].filter(([name])=>prefix(name,hole.prefix)&&!hole.seen.has(name))
    .sort(([left],[right])=>left.localeCompare(right)).slice(0,80)
    .map(([name,type])=>({name,text:name,kind:'property',template:!hole.equals,type}));
}

const MODULES = 4, UNIT = /\.(?:class|java)$/iu, DESCRIPTOR = /[\\/]module-info\.(?:class|java)$/iu;
const OTHERS = ['.git','.gradle','.idea','node_modules'];
/** What tells a library from the one that stood in its place before, or nothing where there is none. */
function markOf(file) {
  try { const stat = fs.statSync(local(file)); return [stat.size,stat.mtimeMs,stat.ctimeMs,stat.ino].join('|'); } catch { return ''; }
}

/**
 * What the Java engine says of the module of an FXML document, and its libraries and compiled classes on the disk. The engine is asked and
 * the folders are looked through once, and again when the answer may be another one: after a change of the Java projects or of the engine,
 * and after a compiled class, a source or a folder with some of them came, went or changed. The libraries mostly lie outside of the
 * workspace, where nobody tells of them, so those of JavaFX are looked at each time.
 */
function keepModules(vscode, java) {
  const {workspace} = vscode, kept = new Map(), asked = new Map();
  // Counts what was heard, for the answers that are still on their way.
  let turn = 0, disk, listeners = [];

  function forget() { turn++; kept.clear(); }
  function heard(file, what) {
    // What comes or goes may be a folder with classes in it.
    if (isSkipped((workspace.workspaceFolders??[]).map(({uri})=>uri.fsPath),file,OTHERS) || what==='changed' && path.extname(file) && !UNIT.test(file) && !/\.fxml$/iu.test(file)) return;
    turn++;
    for (const [name,module] of kept) {
      if (!contained(module.root,file) && !contained(file,module.root)) continue;
      if (UNIT.test(file) && !DESCRIPTOR.test(file) && module.folders.some(folder=>contained(folder,file))) module.inputs = undefined;
      else if (!/\.fxml$/iu.test(file) || !path.relative(name,file)) kept.delete(name);
    }
  }
  function listen() {
    if (disk) return;
    disk = hearDisk(vscode,heard);
    listeners = [java.workbench?.onDidChange?.(forget), java.onDidChangeProjects?.(forget), workspace.onDidChangeWorkspaceFolders?.(forget),
      workspace.onDidSaveTextDocument?.(({uri})=>{ if (uri.scheme==='file') heard(uri.fsPath,'changed'); })].filter(Boolean);
  }

  /** Goes on when the request is given up: the one for the next key wants the same answer. */
  function moduleOf(document, folder) {
    listen();
    const name = document.fileName, engine = JSON.stringify([folder,...engineOf(java)]), last = kept.get(name), running = asked.get(name);
    if (last?.engine===engine && last.libraries.every(([file,mark])=>markOf(file)===mark)) return last;
    kept.delete(name);
    if (running?.engine===engine && running.at===turn) return running.answer;
    const question = {engine,at:turn};
    asked.set(name,question);
    question.answer = ask(name,folder,engine).finally(()=>{ if (asked.get(name)===question) asked.delete(name); });
    return question.answer;
  }
  async function ask(name, folder, engine) {
    let isAnswered = false, libraries = [];
    const at = turn, component = await fxmlComponent({filename:name,workspace:folder,async request(command,args) {
      const answer = await java.requestWorkspaceCommand(command,args);
      if (command==='java.project.getAll') isAnswered = true;
      if (command==='java.project.getClasspaths') libraries = [...answer?.classpaths||[],...answer?.modulepaths||[]]
        .filter(file=>typeof file==='string' && /javafx-[^\\/]*\.jar$/iu.test(file)).map(file=>[file,markOf(file)]);
      return answer;
    }});
    const module = {component,engine,libraries,root:component?.root||name,
      folders:component ? [...component.outputs].flatMap(([output,sources])=>[output,...sources]) : []};
    // An engine that still reads the projects may know this one a moment later.
    if (disk.isWatching && java.workbench?.onDidChange && at===turn && (component || isAnswered && java.getState().ready)) {
      if (kept.size>=MODULES) kept.delete(kept.keys().next().value);
      kept.set(name,module);
    }
    return module;
  }

  /** The libraries and compiled classes of the module as they are now. A class whose source is open and not saved is left out. */
  function inputsFor(document, module) {
    const edited = workspace.textDocuments.filter(open=>open.isDirty && open.uri.scheme==='file').map(open=>open.uri.fsPath);
    const isDirty = file=>edited.some(open=>!path.relative(file,open)), key = JSON.stringify(edited.filter(file=>/\.java$/iu.test(file)));
    if (kept.get(document.fileName)!==module) return inputsOf(module.component,isDirty);
    // files.watcherExclude can leave out what a build writes. Nobody tells of its classes then.
    if (module.inputs?.key!==key || module.folders.some(folder=>disk.mayMiss(folder))) {
      try { module.inputs = {key,value:inputsOf(module.component,isDirty)}; }
      // What the disk refuses may work a moment later, too many classes stay too many.
      catch (error) { if (error.syscall) throw error; module.inputs = {key,error}; }
    }
    if (module.inputs.error) throw module.inputs.error;
    return module.inputs.value;
  }

  return { moduleOf, inputsFor, dispose() { disk?.dispose(); for (const item of listeners.splice(0)) item.dispose(); forget(); } };
}

function registerFxmlCompletion(vscode, java, selector) {
  const cache = new Map(), modules = keepModules(vscode,java);
  let disposed = false;

  async function completions(document,position,cancellation) {
    if (disposed || cancellation?.isCancellationRequested || !vscode.workspace.isTrusted || document.isClosed ||
        document.uri.scheme!=='file' || document.uri.authority || !document.fileName.endsWith('.fxml')) return [];
    const folder = vscode.workspace.getWorkspaceFolder(document.uri);
    if (!folder) return [];
    const version = document.version, text = document.getText();
    const hole = fxmlCompletionContext(text,document.offsetAt(position));
    if (!hole || hole.prefix.length<minimum[hole.kind]) return [];
    try {
      const workspace = workspaceRoots([folder])[0];
      const module = await modules.moduleOf(document,workspace), {component} = module;
      if (!component || disposed || cancellation?.isCancellationRequested || document.version!==version) return [];
      const javaHome = toolJavaHome(vscode,java.getState().javaHome);
      if (typeof javaHome!=='string' || !path.isAbsolute(javaHome)) return [];
      const inputs = modules.inputsFor(document,module), fingerprint = JSON.stringify([javaHome,inputs]);
      const key = component.root+'\0'+component.scope;
      let record = cache.get(key);
      if (record?.fingerprint!==fingerprint) {
        if (cache.size>=4 && !record) {
          const oldest = cache.keys().next().value;
          cache.get(oldest).abort.abort();
          cache.delete(oldest);
        }
        record?.abort.abort();
        const abort = new AbortController();
        const result = inspectClasses(inputs,javaHome,abort.signal);
        record = {fingerprint,abort,result};
        cache.set(key,record);
        result.catch(()=>{if(cache.get(key)===record)cache.delete(key);});
      }
      const classes = await record.result;
      if (disposed || cancellation?.isCancellationRequested || document.isClosed || document.version!==version ||
          !vscode.workspace.isTrusted || !vscode.workspace.getWorkspaceFolder(document.uri) ||
          fingerprint!==JSON.stringify([javaHome,modules.inputsFor(document,module)])) return [];
      return suggestions(hole,classes).map((candidate,index)=>{
        const kind = {class:vscode.CompletionItemKind.Class,property:vscode.CompletionItemKind.Property,value:vscode.CompletionItemKind.Value};
        const item = new vscode.CompletionItem(candidate.name,kind[candidate.kind]);
        item.detail = 'Rocketbrain FXML'+(candidate.detail?' · '+candidate.detail:'');
        if (candidate.description) item.documentation = candidate.description;
        item.range = new vscode.Range(document.positionAt(hole.start),document.positionAt(hole.end));
        item.insertText = candidate.template ? new vscode.SnippetString(candidate.text+'="${1}"') : candidate.text;
        item.sortText = '0'+String(index).padStart(3,'0');
        return item;
      });
    } catch {
      // Incomplete or unobserved module inputs must not yield guessed FXML suggestions.
      return [];
    }
  }

  const provider = vscode.languages.registerCompletionItemProvider(selector,{provideCompletionItems:completions},'<',' ','=','"',"'",'.');
  return { completions, dispose() {
    disposed=true;
    provider.dispose();
    modules.dispose();
    for (const item of cache.values()) item.abort.abort();
    cache.clear();
  } };
}

module.exports = { registerFxmlCompletion, suggestions };
