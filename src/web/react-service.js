'use strict';

// Runs in a separate Node process with the TypeScript of one project (src/web/kept-worker.js) and answers one request after the other. The
// language service stays. A file is read again when it is another one on the disk. The folders are listed again when `files` is another
// number, which says that something came or went in them, when a configuration file is another one, and when a changed file isn't in the list.
function reactService() {
  const fs=require('node:fs');
  const path=require('node:path');
  const {createHash}=require('node:crypto');
  const largest=4*1024*1024, budget=40*1024*1024;
  const fold=file=>process.platform==='win32' ? file.toLowerCase() : file;
  const texts=new Map(), spare=new Map(), drafts=new Map(), physicalPaths=new Map(), missing=new Set(), checked=new Set();
  let ts, input, registry, project, draftCount=0;

  function inside(candidate) {
    const relative=path.relative(input.root,candidate);
    return !path.isAbsolute(relative) && relative!=='..' && !relative.startsWith('..'+path.sep);
  }
  function physical(file) {
    const absolute=path.resolve(file);
    if (!inside(absolute) || missing.has(absolute)) return;
    if (!physicalPaths.has(absolute)) {
      let current;
      try { current=fs.realpathSync(absolute); } catch { /* The compiler probes candidate import paths. */ }
      if (!current || !inside(current)) { missing.add(absolute); return; }
      physicalPaths.set(absolute,current);
    }
    return physicalPaths.get(absolute);
  }
  function statOf(file) {
    try { return fs.statSync(file); } catch { /* It is gone. */ }
  }
  const versionOf=stat=>stat ? [stat.mtimeMs,stat.ctimeMs,stat.size,stat.ino].join(' ') : '';
  // Packages come and go here. Not every editor hears of that.
  const packages=()=>['node_modules','node_modules/@types'].map(name=>versionOf(statOf(path.join(input.root,name)))).join();

  /** The text of a file as it is now: the one of the editor, or the kept one while the disk has the same file. */
  function record(real) {
    const key=fold(real);
    if (drafts.has(key)) return drafts.get(key);
    if (checked.has(key)) return texts.get(key);
    checked.add(key);
    const old=texts.get(key) ?? spare.get(key), stat=statOf(real), version=versionOf(stat);
    if (old?.version===version && texts.has(key)) return old;
    if (texts.delete(key)) project.bytes-=old.bytes;
    if (!stat?.isFile() || stat.size>largest) return;
    if (stat.size>budget-project.bytes) { project.isFull=true; return; }
    let kept=old;
    if (old?.version!==version) {
      const bytes=fs.readFileSync(real);
      kept={file:real,version,bytes:bytes.length,text:bytes.toString('utf8').replace(/^\uFEFF/,'')};
    }
    project.bytes+=kept.bytes;
    texts.set(key,kept);
    return kept;
  }
  const fileExists=file=>Boolean(physical(file) && ts.sys.fileExists(file));
  const directoryExists=file=>Boolean(physical(file) && ts.sys.directoryExists(file));
  const readDirectory=(root,...args)=>directoryExists(root) ? ts.sys.readDirectory(root,...args).filter(physical) : [];
  // Read for what it says about the project: its configuration, and the manifests of the packages that are imported.
  function readFile(file) {
    const real=physical(file), found=real && record(real);
    if (real) project.settings.set(real,found?.version);
    return found?.text;
  }

  function openProject() {
    const before=project;
    // Nothing is read again, but only what the new service asks for counts for the budget.
    spare.clear();
    for (const [key,kept] of texts) spare.set(key,kept);
    for (const kept of [texts,physicalPaths,missing,checked]) kept.clear();
    project={files:input.files,config:input.config,packages:packages(),bytes:0,settings:new Map(),strangers:new Set()};
    // With the backslashes of Windows the compiler throws where it should tell what is wrong in the file.
    const raw=ts.readConfigFile(input.config.split(path.sep).join('/'),readFile);
    const parsed=raw.error ? undefined : ts.parseJsonConfigFileContent(raw.config,
      {useCaseSensitiveFileNames:ts.sys.useCaseSensitiveFileNames,readFile,fileExists,readDirectory},input.root);
    if (parsed && !parsed.errors.length && !parsed.projectReferences?.length && parsed.options.jsx!==undefined && parsed.fileNames.length<=256) {
      const options={...parsed.options,noEmit:true};
      const source=file=>{ const real=physical(file); return real && record(real); };
      project.fileNames=parsed.fileNames;
      project.service=ts.createLanguageService({
        getCompilationSettings:()=>options,
        getScriptFileNames:()=>parsed.fileNames,
        getScriptVersion:file=>source(file)?.version ?? '',
        getScriptSnapshot(file) {
          const found=source(file);
          return found && ts.ScriptSnapshot.fromString(found.text);
        },
        getCurrentDirectory:()=>input.root,
        getDefaultLibFileName:settings=>ts.getDefaultLibFilePath(settings),
        useCaseSensitiveFileNames:()=>ts.sys.useCaseSensitiveFileNames,
        fileExists,readFile,readDirectory,directoryExists,
        realpath:file=>physical(file)||file,
        getDirectories:file=>directoryExists(file)?ts.sys.getDirectories(file).filter(item=>physical(path.resolve(file,item))):[]
      },registry);
      project.service.getProgram();
    }
    // The old service lets go of its files after the new one took them, so that what both have is parsed once.
    before?.service?.dispose();
    spare.clear();
    for (const real of strangers()) project.strangers.add(fold(real));
  }
  /** The changed files the project doesn't have, although they are there. */
  const strangers=()=>input.changed.map(physical).filter(real=>real && ![texts,drafts,project.strangers].some(known=>known.has(fold(real))));
  /** Whether other files may belong to the project, or an import may lead to another one. */
  function isOld() {
    if (!project || project.files!==input.files || project.config!==input.config || project.packages!==packages()) return true;
    if ([...project.settings].some(([file,version])=>record(file)?.version!==version)) return true;
    return strangers().length>0 || [...texts.values()].some(({file})=>!record(file));
  }
  function takeDrafts() {
    const now=new Map();
    for (const {file,text} of [...input.drafts,{file:input.file,text:input.source}]) {
      const real=physical(file);
      if (!real) continue;
      const key=fold(real), old=drafts.get(key);
      now.set(key,old?.text===text ? old : {text,version:'draft '+ ++draftCount});
    }
    drafts.clear();
    for (const [key,draft] of now) drafts.set(key,draft);
  }

  return request=>{
    input=request;
    ts??=require(input.entry);
    registry??=ts.createDocumentRegistry();
    missing.clear();
    checked.clear();
    takeDrafts();
    const isKept=!isOld();
    if (!isKept) openProject();
    project.service?.getProgram();
    // What is no longer imported still counts for the budget. Before a file is left out for it, they are counted anew.
    if (isKept && project.isFull) openProject();
    const {service,fileNames}=project;
    if (!service || !fileNames.some(file=>!path.relative(file,input.file))) return;
    const program=service.getProgram(), source=program?.getSourceFile(input.file);
    if (!source) return;
    const tags=[];
    function findTags(node) {
      if ((ts.isJsxOpeningElement(node)||ts.isJsxSelfClosingElement(node)) &&
          ts.isIdentifier(node.tagName) && /^[A-Z]/.test(node.tagName.text)) tags.push(node);
      ts.forEachChild(node,findTags);
    }
    findTags(source);
    if (input.action==='check') {
      const diagnostics=service.getSemanticDiagnostics(input.file).filter(item=>Number.isSafeInteger(item.start) &&
        tags.some(tag=>tag.getStart(source)<=item.start&&item.start<tag.end)).slice(0,100);
      return {types:ts.version,diagnostics:diagnostics.map(item=>({
        code:item.code,start:item.start,end:item.start+(item.length||1),
        message:ts.flattenDiagnosticMessageText(item.messageText,'\n').slice(0,1600)
      }))};
    }
    const point=input.offset;
    const tag=tags.filter(item=>item.tagName.end<=point&&point<=item.end).sort((a,b)=>b.pos-a.pos)[0];
    if (!tag) return;
    const attributes=tag.attributes.properties;
    const attribute=attributes.find(item=>ts.isJsxAttribute(item)&&
      item.name.getStart(source)<=point&&point<=item.name.end);
    if (attributes.some(item=>item.getStart(source)<=point&&point<item.end&&item!==attribute)) return;
    const checker=program.getTypeChecker();
    const parameter=checker.getResolvedSignature(tag)?.parameters[0];
    if (!parameter) return;
    const props=checker.getTypeOfSymbolAtLocation(parameter,tag);
    if (props.flags&(ts.TypeFlags.Any|ts.TypeFlags.Unknown)) return;
    const all=checker.getPropertiesOfType(props).filter(item=>/^[A-Za-z_$][\w$]*$/u.test(item.name));
    const existing=new Set(attributes.filter(ts.isJsxAttribute).filter(item=>item!==attribute).map(item=>item.name.getText(source)));
    if (input.action==='complete') {
      return {types:ts.version,component:tag.tagName.text,props:all.filter(item=>!existing.has(item.name)).slice(0,120).map(item=>({
        name:item.name,type:checker.typeToString(checker.getTypeOfSymbolAtLocation(item,tag)).slice(0,240),
        optional:Boolean(item.flags&ts.SymbolFlags.Optional)
      }))};
    }
    const prop=attribute && all.find(item=>item.name===attribute.name.getText(source));
    if (!prop) return;
    const locations=[];
    const snapshots=new Map();
    function append(file,start,end,definition) {
      if (!physical(file)) return;
      if (!snapshots.has(file)) {
        const target=program.getSourceFile(file);
        snapshots.set(file,target && createHash('sha256').update(target.text).digest('hex'));
      }
      const sha256=snapshots.get(file);
      if (sha256) locations.push({file,start,end,sha256,definition});
    }
    if (input.action==='definition') {
      for (const declaration of prop.declarations||[]) {
        const origin=declaration.getSourceFile();
        if (declaration.name) append(origin.fileName,declaration.name.getStart(origin),declaration.name.end,true);
      }
    } else {
      for (const symbol of service.findReferences(input.file,attribute.name.getStart(source))||[]) {
        for (const reference of symbol.references) {
          const {start,length}=reference.textSpan;
          const definition=reference.fileName===symbol.definition.fileName && start===symbol.definition.textSpan.start;
          append(reference.fileName,start,start+length,definition);
          if (locations.length>=200) break;
        }
        if (locations.length>=200) break;
      }
    }
    return {types:ts.version,component:tag.tagName.text,prop:prop.name,locations};
  };
}

module.exports={reactService};
