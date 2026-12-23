'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { inside, selectNode, smallJson } = require('./vue-tools');
const { keepWorkers, stampOf } = require('./kept-worker');
const { reactService } = require('./react-service');

const maxSourceBytes=256*1024;
const nodeSetting='rocketbrain.react.nodePath';

async function localFile(root,file) {
  const physical=await fs.realpath(file).catch(()=>undefined);
  if (physical && inside(root,physical) && (await fs.stat(physical)).isFile()) return physical;
}

const readManifest=file=>smallJson(file,'React project metadata exceeds its inspection limit.');
/** The processes that answer. Each keeps the TypeScript of its project loaded, with what it read of the project. */
const reactWorkers=()=>keepWorkers({label:'React',serve:reactService,timeoutMs:8500});

async function inspectReactProject(workspace,file) {
  const boundary=await fs.realpath(workspace);
  const source=await localFile(boundary,file);
  if (!source?.endsWith('.tsx')) return;
  for (let root=path.dirname(source);inside(boundary,root);root=path.dirname(root)) {
    const manifest=await localFile(root,path.join(root,'package.json'));
    if (manifest) {
      const project=await readManifest(manifest);
      if (typeof(project.dependencies?.react ?? project.devDependencies?.react)==='string') {
        const compilerManifest=await localFile(root,path.join(root,'node_modules/typescript/package.json'));
        if (!compilerManifest) return;
        const compiler=await readManifest(compilerManifest);
        if (compiler.name!=='typescript') return;
        const entry=await localFile(root,path.join(path.dirname(compilerManifest),'lib/typescript.js'));
        const appConfig=await localFile(root,path.join(root,'tsconfig.app.json'));
        const config=appConfig ?? await localFile(root,path.join(root,'tsconfig.json'));
        if (entry && config) return {root,source,config,entry};
        return;
      }
    }
    if (!path.relative(root,boundary)) return;
  }
}

/**
 * workers: the kept ones. Without them a process answers this question only. files: another number once files came or went in the project.
 * changed: the files that were written since then. drafts: {file,text} of the other files that are open with changes.
 */
async function inspectReactProps({workspace,file,source,offset,action,nodePath,signal,workers,files=0,changed=[],drafts=[]}) {
  if (!['complete','definition','references','check'].includes(action) ||
      typeof source!=='string' || Buffer.byteLength(source)>maxSourceBytes ||
      !Number.isSafeInteger(offset) || offset<0 || offset>source.length) return;
  const project=await inspectReactProject(workspace,file);
  if (!project) return;
  const node=await selectNode(nodePath,nodeSetting);
  const own=workers ?? reactWorkers();
  let ready;
  try {
    const key=JSON.stringify([node,project.entry,stampOf(await fs.stat(project.entry))]);
    ready=await own.ask({root:project.root,node,key},{source,offset,action,files,changed,drafts,root:project.root,file:project.source,
      entry:project.entry,config:project.config},signal);
  } finally { if (!workers) own.stop(); }
  if (!ready) return;
  const verified=[];
  for (const location of ready.locations||[]) {
    const physical=await localFile(project.root,location.file);
    if (physical && /\.[cm]?tsx?$/u.test(physical) &&
        !path.relative(location.file,physical) && !physical.split(path.sep).includes('node_modules')) {
      verified.push({...location,file:physical});
    }
  }
  return {...ready,locations:verified};
}

module.exports={inspectReactProps,reactWorkers};
