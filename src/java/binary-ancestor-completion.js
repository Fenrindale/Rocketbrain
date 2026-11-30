'use strict';

const path=require('node:path');
const {validIdentifier}=require('./file-templates');
const {libraryClass,attachment,archiveFile,sameFile}=require('./library-source');
const {analyzeJavaSources}=require('./signature-compiler');

const importedJar=(project,file)=>(project.libraries||[]).some(entry=>!entry.unavailable&&sameFile(entry.path,file));

async function indexedArchive(name,item,project,request,cancellation) {
  try {
    const target=libraryClass(item.uri);
    const className=target.entries[0].slice(0,-'.java'.length).replaceAll('/','.');
    if (className!==name||className.includes('$')) return;
    const record=attachment(await request('java.project.resolveSourceAttachment',[{classFileUri:target.uri}],cancellation));
    if (path.basename(record.binary)!==target.jar||!importedJar(project,record.binary)) return;
    const binary=await archiveFile(record.binary);
    return {name,file:binary.file,identity:binary.identity};
  } catch (error) {
    if (cancellation?.isCancellationRequested) throw error;
    return undefined;
  }
}

async function binaryAncestorEvidence({ancestors,project,javaHome,sourceUri,request,cancellation}) {
  if (!javaHome||!project.libraries?.length||!request) return new Map();
  const reviewed=(await Promise.all([...ancestors].filter(([name,item])=>name!=='java.lang.Object'&&
    typeof item.uri==='string'&&item.uri.startsWith('jdt://contents/')).map(([name,item])=>
    indexedArchive(name,item,project,request,cancellation)))).filter(Boolean);
  if (!reviewed.length) return new Map();
  const classpath=[...new Set(reviewed.map(item=>item.file))];
  const targets=reviewed.map(item=>({name:item.name,archive:classpath.indexOf(item.file)}));
  const compiled=await analyzeJavaSources({javaHome,classpath,sources:[{uri:sourceUri,text:''}],cancellation,
    inspection:{kind:'binaryAncestorMembers',targets}});
  if (compiled.errors?.length||!Array.isArray(compiled.binaryAncestorMembers)) return new Map();
  const result=new Map();
  for (const record of reviewed) {
    const matches=compiled.binaryAncestorMembers.filter(row=>row.name===record.name&&row.archive===classpath.indexOf(record.file));
    const members=matches.length===1?matches[0].members:undefined;
    if (!Array.isArray(members)||members.length>1000||
      members.some(row=>!['field','method'].includes(row?.kind)||typeof row.name!=='string'||
        typeof row.protected!=='boolean'||typeof row.static!=='boolean'||
        row.kind==='method'&&(!Number.isInteger(row.arity)||row.arity<0||row.arity>255))) continue;
    const known=members.filter(row=>validIdentifier(row.name));
    result.set(record.name,{members:known,async validate(currentProject) {
      if (!currentProject||reviewed.some(item=>!importedJar(currentProject,item.file))||
        (await archiveFile(record.file)).identity!==record.identity) return false;
      compiled.validateClasspath();
      return true;
    }});
  }
  return result;
}

function binaryProtectedItems(name,members,context) {
  const selected=new Map();
  const receiverKind=context.receiverKind||'instance';
  for (const member of members) {
    if (!member.protected||member.static!==(receiverKind==='static')||
        !member.name.toLowerCase().startsWith(context.prefix.toLowerCase())||
        member.kind==='field'&&context.hasArguments) continue;
    const key=member.kind+':'+member.name;
    const parentheses=member.kind==='method'&&!context.hasArguments;
    selected.set(key,{name:member.name,kind:member.kind,fqn:name+'#'+member.name,insert:member.name+(parentheses?'()':''),
      cursorOffset:member.name.length+(parentheses?(selected.has(key)||member.arity?1:2):0),
      visibility:'Protected inherited binary '+receiverKind+' '+member.kind});
  }
  return [...selected.values()];
}

module.exports={binaryAncestorEvidence,binaryProtectedItems};
