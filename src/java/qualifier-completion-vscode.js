'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { qualifierHole,qualifierDraft,qualifierCandidates,insertion } = require('../spring/qualifier-completion');
const { hearDisk,isSkipped } = require('../disk-events');
const { contained } = require('../project-files');
const { engineOf } = require('../project-model-changes');
const { local } = require('./workbench-model');

const PLACES=4, RETRY_MS=10000, MOST_CLASSES=20000;
/** What the search for the sources of a project leaves out. */
const LEFT_OUT=['.git','.gradle','.metadata','node_modules','build','target','out','bin','dist'];
const NOT_COMPILING='The project does not compile: ';

/** What tells a file of the classpath from the one that stood in its place before. */
async function markOf(file) {
  try {
    const stat=await fs.stat(file);
    return stat.isDirectory()?'folder':[stat.size,stat.mtimeMs,stat.ctimeMs,stat.ino].join('|');
  } catch { return ''; }
}

/** What tells the class files below a folder from those that were there before. Nothing where that cannot be told, or would take too long. */
async function classesIn(folder) {
  const marks=[];let left=MOST_CLASSES;
  async function walk(place) {
    await Promise.all((await fs.readdir(place,{withFileTypes:true})).map(async item=>{
      const file=path.join(place,item.name);
      if (item.isSymbolicLink()||--left<0) throw Error('Not looked at.');
      if (item.isDirectory()) await walk(file);
      else if (/\.class$/iu.test(item.name)) marks.push(file+'|'+await markOf(file));
    }));
  }
  try { await walk(folder); } catch { return undefined; }
  return marks.sort().join('\n');
}

/**
 * What the compiler says of the injection that a qualifier belongs to. It reads the whole project and its classpath for that, but not the
 * name between the quotes: one answer serves every key typed there, also the keys typed while the compiler is still at work. The compiler is
 * asked again when the code around the name is another one, and when something it has read may be: a source or a class file, a library, the
 * Java projects, the engine, or which of the open files are not saved.
 */
function keepAttributions(vscode,{java,classSources,compile,assertUnchangedSourceSnapshots}) {
  const {workspace}=vscode, answers=new Map(), projectRoots=new Set();
  // Counts what was heard, for a search that is still under way.
  let turn=0, listing, disk, listeners=[];

  function forget(isConcerned=()=>true) { for (const answer of answers.values()) if (isConcerned(answer)) answer.isOld=true; }
  function forgetAll() { turn++;listing=undefined;forget(); }
  function heard(file,what) {
    if (/\.class$/iu.test(file)) { forget(answer=>!answer.folders||answer.folders.some(folder=>contained(folder,file)));return; }
    const isSource=/\.java$/iu.test(file);
    if (!isSource&&what==='changed'&&path.extname(file)) return;
    // Compiled classes go with their folder, and only the folder is told. The search begins at the project, which may itself stand in a
    // folder with one of the names.
    const roots=[...projectRoots], folders=(workspace.workspaceFolders??[]).map(({uri})=>uri.fsPath);
    if (!roots.some(root=>contained(file,root))&&isSkipped([...folders,...roots],file,LEFT_OUT)) {
      if (!isSource) forget(answer=>!answer.folders||answer.folders.some(folder=>contained(file,folder)||contained(folder,file)));
      return;
    }
    turn++;listing=undefined;
    // Of the file with the name counts the text in the editor, but the compiler's run fails when it is saved meanwhile.
    forget(answer=>!isSource||what!=='changed'||answer.isRunning||path.relative(answer.file,file)!=='');
  }
  function listen() {
    if (disk) return;
    disk=hearDisk(vscode,heard);
    listeners=[java.workbench?.onDidChange?.(forgetAll),java.onDidChangeProjects?.(forgetAll),workspace.onDidChangeWorkspaceFolders?.(forgetAll),
      // The search leaves out what the user hides, too.
      workspace.onDidChangeConfiguration?.(event=>{ if (['files.exclude','search'].some(name=>event.affectsConfiguration(name))) forgetAll(); }),
      workspace.onDidSaveTextDocument?.(({uri})=>{ if (uri.scheme==='file') heard(uri.fsPath,'changed'); }),
      workspace.onDidCloseTextDocument?.(({uri})=>{ answers.get(uri.toString())?.token.cancel();answers.delete(uri.toString()); })].filter(Boolean);
  }
  /** Whether each change below this folder would be told, apart from what lies below folders with the left out names. */
  const isTold=(folder,leftOut)=>Boolean(disk.isWatching&&java.workbench?.onDidChange)&&!disk.mayMiss(folder,leftOut)&&
    (workspace.workspaceFolders??[]).some(({uri})=>uri.scheme==='file'&&contained(uri.fsPath,folder));
  /** The Java files that are open and not saved, without this one. */
  const othersEdited=uri=>workspace.textDocuments.filter(document=>document.isDirty&&!document.isClosed&&document.uri.scheme==='file'&&
    /\.java$/iu.test(document.uri.path)&&path.relative(document.uri.fsPath,uri.fsPath)!=='').map(document=>document.uri.fsPath);
  const editedBeside=uri=>othersEdited(uri).sort().join('\n');

  async function sourcesOf(project,uri,token) {
    const key=JSON.stringify([project.uri,project.sourceRoots.map(root=>[root.path,root.unavailable])]);
    if (listing?.key===key) {
      const edited=othersEdited(uri);
      if (edited.length&&listing.sources.some(source=>edited.some(file=>!path.relative(vscode.Uri.parse(source.uri).fsPath,file)))) {
        throw Error('Save each Java source before compiler analysis.');
      }
      return listing.sources;
    }
    const at=turn, sources=await classSources(project,token,uri);
    if (at===turn&&isTold(local(project.uri),LEFT_OUT)) listing={key,sources};
    return sources;
  }
  /** The report and the sources it is about, or nothing where the compiler cannot say anything. */
  async function attribute(answer,{uri,draft,edited,state,project}) {
    const {token}=answer.token;
    const observed=await java.requestWorkspaceCommand('java.project.getClasspaths',[project.uri,{scope:'runtime'}],token);
    answer.classpath=await Promise.all([...new Set((observed?.classpaths??[]).map(local))].map(async file=>[file,await markOf(file)]));
    answer.folders=answer.classpath.filter(([,mark])=>mark==='folder').map(([file])=>file);
    // Of the classes elsewhere, and of those that files.watcherExclude leaves out, nobody tells. They are compared like the libraries.
    if (!answer.isOld) answer.classes=await Promise.all(answer.folders.filter(folder=>!isTold(folder,['node_modules'])).map(async folder=>[folder,await classesIn(folder)]));
    if (answer.classes.some(([,mark])=>mark===undefined)) answer.isOld=true;
    let isListed=false, isCompiled=false;
    try {
      const sources=await sourcesOf(project,uri,token);
      isListed=true;
      const anchor=sources.find(source=>!path.relative(vscode.Uri.parse(source.uri).fsPath,uri.fsPath));
      if (!anchor) return undefined;
      const repaired=sources.map(source=>source===anchor?{...source,text:draft.text}:source);
      const report=await compile(state,project,repaired,{kind:'springQualifier',uri:anchor.uri,start:draft.start,end:draft.end},
        token,{draftUri:uri,errorTitle:NOT_COMPILING});
      isCompiled=true;
      assertUnchangedSourceSnapshots(sources,uri);
      report.validateClasspath();
      return {report,sources:repaired,uri:anchor.uri};
    } catch (error) {
      if (token.isCancellationRequested) throw error;
      // Code that does not compile, or sources that are too many or not saved, stay so until something is told. What the disk refuses, or
      // was another one after the run, is tried again at the next key, and everything else, also a search that failed, after a while: it can
      // take as long as a success.
      const isLasting=isListed?error.message?.startsWith(NOT_COMPILING):!error.isPassing&&!error.syscall&&editedBeside(uri)===edited;
      if (!isLasting) { answer.until=error.syscall||isCompiled?0:Date.now()+RETRY_MS;listing=undefined; }
      return undefined;
    }
  }

  /** The answer for this place, or nothing. */
  async function attributionAt(request) {
    listen();
    const {uri,draft,edited,state,project}=request, id=uri.toString(), last=answers.get(id);
    projectRoots.add(local(project.uri));
    const place=JSON.stringify([draft.start,draft.end,project.uri,project.compliance,state.javaHome,state.runtimeIdentity,engineOf(java),edited]);
    if (last&&!last.isOld&&last.text===draft.text&&last.place===place&&Date.now()<last.until) {
      const result=await last.work;
      // Libraries mostly lie outside of the workspace, where nobody tells of them.
      const areSame=async(list,look)=>(await Promise.all(list.map(([file])=>look(file)))).every((mark,index)=>mark===list[index][1]);
      if (await areSame(last.classpath,markOf)&&await areSame(last.classes,classesIn)&&!last.isOld) return result;
      last.isOld=true;
      return request.cancellation?.isCancellationRequested?undefined:attributionAt(request);
    }
    last?.token.cancel();
    if (!last&&answers.size>=PLACES) {
      const [idle]=[...answers].find(([,answer])=>!answer.isRunning)??[];
      if (!idle) return undefined;
      answers.delete(idle);
    }
    const answer={text:draft.text,place,file:uri.fsPath,token:new vscode.CancellationTokenSource(),classpath:[],classes:[],folders:undefined,
      isOld:!isTold(local(project.uri),LEFT_OUT),isRunning:true,until:Infinity};
    answers.set(id,answer);
    answer.work=attribute(answer,request).finally(()=>{ answer.isRunning=false;answer.token.dispose(); });
    answer.work.catch(()=>{ if (answers.get(id)===answer) answers.delete(id); });
    return answer.work;
  }

  return { attributionAt,editedBeside,dispose() {
    for (const answer of answers.values()) answer.token.cancel();
    answers.clear();listing=undefined;disk?.dispose();
    for (const item of listeners.splice(0)) item.dispose();
  } };
}

function registerQualifierCompletion(vscode,{java,projects,findProject,classSources,compile,assertUnchangedSourceSnapshots,managed}) {
  const attributions=keepAttributions(vscode,{java,classSources,compile,assertUnchangedSourceSnapshots});
  let disposed=false;

  async function suggest(document,position,cancellation) {
    if (disposed||cancellation?.isCancellationRequested||!vscode.workspace.isTrusted||document.languageId!=='java'||
        document.isClosed||document.uri.scheme!=='file'||!vscode.workspace.getWorkspaceFolder(document.uri)||
        java.getState().state!=='running'||!vscode.workspace.getConfiguration('rocketbrain.spring').get('enabled',true)) return [];
    const {version,uri}=document, text=document.getText();
    const hole=qualifierHole(text,document.offsetAt(position));
    if (!hole) return [];
    try {
      const state=await projects(cancellation), project=findProject(state.projects,uri);
      const input=await java.spring.qualifierInputs(project.uri);
      if (!input||disposed||cancellation?.isCancellationRequested||document.version!==version) return [];
      const draft=qualifierDraft(text,hole), edited=attributions.editedBeside(uri);
      const found=await attributions.attributionAt({uri,draft,edited,state,project,cancellation});
      if (!found) return [];
      const runtime=vscode.workspace.workspaceFolders.length===1?java.spring.runtime.snapshot():null;
      const suggestions=qualifierCandidates({ ...input,sources:found.sources,uri:found.uri,text:draft.text,
        attributed:found.report.springQualifier,hole,runtime });
      const current=java.getState();
      if (disposed||cancellation?.isCancellationRequested||document.isClosed||document.version!==version||!input.valid()||
          attributions.editedBeside(uri)!==edited||current.state!=='running'||current.runtimeIdentity!==state.runtimeIdentity) return [];
      return suggestions.map((suggestion,index)=>{
        const item = new vscode.CompletionItem(suggestion.value,vscode.CompletionItemKind.Value);
        item.insertText=insertion(hole,suggestion.value);
        item.range=new vscode.Range(document.positionAt(hole.start),document.positionAt(hole.end));
        item.sortText='0'+String(index).padStart(3,'0');
        item.detail='Rocketbrain Spring · '+suggestion.selector+' · '+suggestion.type;
        const environment=suggestion.profiles.join(', ')||'default';
        item.documentation=(suggestion.evidence==='declared'?'Declared candidate for profiles ':'Observed candidate for profiles ')+environment+
          (suggestion.observed?' · name and type observed in the connected runtime.':'')+'\n'+
          vscode.workspace.asRelativePath(vscode.Uri.parse(suggestion.uri));
        return item;
      });
    } catch {
      // Incomplete enclosing code and transient build inputs may leave other providers available.
      return [];
    }
  }

  const provider=vscode.languages.registerCompletionItemProvider({scheme:'file',language:'java'},{
    provideCompletionItems:(document,position,cancellation)=>managed(()=>suggest(document,position,cancellation))
  },'"');
  return { dispose() {
    disposed=true;provider.dispose();attributions.dispose();
  } };
}

module.exports = { registerQualifierCompletion };
