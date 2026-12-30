'use strict';

const { lexJava } = require('../spring/java');
const { validIdentifier } = require('./file-templates');
const { substitute } = require('./expected-completion');
const { isLeftOut } = require('./completion-list');

const TYPE_KINDS = new Set([4,7,22]);
const MEMBER_KINDS = new Map([[2,'method'],[5,'field'],[13,'field'],[21,'field']]);
const DELIMITERS = new Set([';',',',')',']','}',':']);
const MAX_OPTIONS = 12;
// Behind a bare `new` the engine names no class of the JDK that implements the expected collection. These are the usual ones, and javac tries them.
const USUAL = Object.fromEntries(Object.entries({
  'Iterable Collection SequencedCollection List':['ArrayList','LinkedList'],'Set':['HashSet','LinkedHashSet','TreeSet'],'SequencedSet':['LinkedHashSet','TreeSet'],
  'SortedSet NavigableSet':['TreeSet'],'Queue':['ArrayDeque','LinkedList','PriorityQueue'],'Deque':['ArrayDeque','LinkedList'],
  'Map':['HashMap','LinkedHashMap','TreeMap'],'SequencedMap':['LinkedHashMap','TreeMap'],'SortedMap NavigableMap':['TreeMap'],
  'BlockingQueue':['concurrent.LinkedBlockingQueue'],'ConcurrentMap':['concurrent.ConcurrentHashMap']
}).flatMap(([names,classes])=>names.split(' ').map(name=>[(name==='Iterable'?'java.lang.':/^(?:Blocking|Concurrent)/u.test(name)?'java.util.concurrent.':'java.util.')+name,
  classes.map(one=>'java.util.'+one)])));

function proposalHole(text,offset) {
  if (typeof text!=='string' || !Number.isSafeInteger(offset) || offset<0 || offset>text.length ||
      /(?:^|[^\\])(?:\\\\)*\\u+[0-9a-f]{4}/iu.test(text)) return;
  const {tokens,issues}=lexJava(text);
  if (issues.length) return;
  const nameIndex=tokens.findIndex(token=>token.kind==='id'&&token.start<=offset&&token.end>=offset);
  const previous=nameIndex<0?tokens.findLastIndex(token=>token.end<=offset):nameIndex-1;
  const before=tokens[previous], name=tokens[nameIndex], next=tokens[previous+(name?2:1)];
  const qualified=before?.text==='new'||before?.text==='.';
  const typedCall=Boolean(name)&&next?.text==='('&&!qualified&&before?.text!=='::';
  if (!before || (!qualified&&!typedCall) || name&&!validIdentifier(name.text) ||
      !name&&next&&next.start<offset) return;
  if (!name && text.slice(before.end,offset).trim()) return;
  const kind=before.text==='new'?'new':typedCall?'unqualified-call':'member';
  const start=name?.start ?? offset, end=name?.end ?? offset;
  let appendParens=false;
  if (kind==='new' && next?.text!=='(' && next?.text!=='<') {
    if (next && !DELIMITERS.has(next.text)) return;
    appendParens=true;
  }
  const marker=name?.text || 'RocketbrainExpectedCompletionHole';
  const normalized=substitute(text,{start,end},marker+(appendParens?'()':''));
  return {kind,start,end,prefix:text.slice(start,offset),normalized,markerEnd:start+marker.length,
    delta:normalized.length-text.length,appendParens};
}

function readProposalSite(hole,proof) {
  if (!proof || proof.kind!==hole.kind || ![proof.start,proof.end,proof.argumentCount].every(Number.isSafeInteger) ||
      proof.start<0 || proof.start>hole.start || proof.end<hole.markerEnd || proof.end>hole.normalized.length ||
      proof.end-hole.delta<hole.end || proof.end-proof.start>3500 || proof.argumentCount<-1) {
    throw Error('Place the cursor after new or on the member or method name in a complete Java expression.');
  }
  return {...proof,end:proof.end-hole.delta};
}

function exactEdit(item,hole,offsetAt,cursorOffset,sharedRange) {
  const edit=item?.textEdit || (sharedRange && {
    ...(sharedRange.start ? {range:sharedRange} : sharedRange),newText:item.textEditText ?? item.insertText
  });
  const range=edit?.range || edit?.replace || edit?.insert;
  if (!range || typeof edit.newText!=='string' || edit.newText.length>2400) return;
  const start=offsetAt(range.start), end=offsetAt(range.end);
  if (start!==hole.start || end<hole.start || end>hole.end || end!==hole.end&&end!==cursorOffset) return;
  return edit.newText;
}

function constructorProposal(item,name,edit,site,hole) {
  if (!TYPE_KINDS.has(item.kind) || item.label.includes('Anonymous Inner Type')) return;
  const rawDetail=String(item.detail || '');
  const method=rawDetail.split('(')[0];
  const declared=method.endsWith('.'+name)?method.slice(0,-name.length-1):'';
  const fqn=declared.split('.').at(-1)===name?declared:new RegExp('\\bimport\\s+([\\p{ID_Continue}$_.]+)\\s*;', 'u')
    .exec((Array.isArray(item.additionalTextEdits)?item.additionalTextEdits:[])
      .find(change=>typeof change?.newText==='string'&&change.newText.includes('import '))?.newText || '')?.[1];
  if (fqn && (fqn.split('.').at(-1)!==name || !fqn.split('.').every(validIdentifier))) return;
  const base=fqn || name;
  if (!edit.startsWith(name) && !edit.startsWith(base)) return;
  const suffix=edit.slice(edit.startsWith(base)?base.length:name.length);
  if (suffix && !['<','('].includes(suffix[0])) return;
  const diamond=!site.explicitTypeArguments&&suffix.startsWith('<')?'<>':'';
  if (hole.appendParens && !item.label.startsWith(name+'()')) return;
  // A class of a closed package never compiles, and would only take the time and the place of one that does.
  if (isLeftOut({detail:fqn||rawDetail},'Constructor',{kind:'new'})) return;
  const insert=base+diamond+(hole.appendParens?'()':'');
  return {id:'constructor:'+base,name,label:name,kind:'constructor',fqn,insert};
}

function usualConstructors(expectedType,hole,site) {
  if (hole.kind!=='new' || hole.prefix || hole.end!==hole.start || typeof expectedType!=='string') return [];
  return (Object.hasOwn(USUAL,expectedType.split('<')[0])?USUAL[expectedType.split('<')[0]]:[]).map(fqn=>{
    const name=fqn.split('.').at(-1);
    return {id:'constructor:'+fqn,name,label:name,kind:'constructor',fqn,
      insert:fqn+(expectedType.includes('<')&&!site.explicitTypeArguments?'<>':'')+(hole.appendParens?'()':'')};
  });
}

/** The usual classes come first, and each of them once. */
function withUsualConstructors(found,expectedType,hole,site) {
  const usual=usualConstructors(expectedType,hole,site), ids=new Set(usual.map(item=>item.id));
  return [...usual,...found.filter(item=>!ids.has(item.id))].slice(0,MAX_OPTIONS);
}

function memberProposal(item,name,edit,site) {
  const kind=MEMBER_KINDS.get(item.kind);
  const existingCall=site.argumentCount>=0;
  if (!kind || kind==='field'&&existingCall || !edit.startsWith(name)) return;
  const suffix=edit.slice(name.length);
  if (suffix && suffix[0]!=='(') return;
  if (kind==='method'&&!existingCall&&!item.label.startsWith(name+'()')) return;
  if (item.additionalTextEdits?.length) return;
  const call=kind==='method';
  return {id:kind+':'+name,name,label:name+(call?'()':''),kind,insert:name+(call&&!existingCall?'()':'')};
}

function jdtProposalCandidates(response,hole,site,offsetAt,cursorOffset) {
  const items=Array.isArray(response)?response:response?.items;
  const values=new Map();
  if (!Array.isArray(items)) return [];
  for (const item of items.slice(0,240)) {
    if (typeof item?.label!=='string' || !validIdentifier(item.insertText) ||
        !item.insertText.toLowerCase().startsWith(hole.prefix.toLowerCase())) continue;
    const edit=exactEdit(item,hole,offsetAt,cursorOffset,response?.itemDefaults?.editRange);
    if (edit===undefined) continue;
    const candidate=hole.kind==='new'?constructorProposal(item,item.insertText,edit,site,hole):
      memberProposal(item,item.insertText,edit,site);
    if (!candidate || values.has(candidate.id)) continue;
    values.set(candidate.id,candidate);
    if (values.size>=MAX_OPTIONS) break;
  }
  return [...values.values()];
}

function proposalExpression(text,site,hole,proposal) {
  return text.slice(site.start,hole.start)+proposal.insert+text.slice(hole.end,site.end);
}

function verifyProposal(before,proposal,after) {
  const selected=after?.selected;
  if (!after || after.error || !['expectedType','context','call'].every(key=>before[key]===after[key]) ||
      selected?.kind!==proposal.kind || selected.name!==proposal.name || proposal.fqn&&selected.owner!==proposal.fqn ||
      proposal.declaredBinding&&selected.binding!==proposal.declaredBinding ||
      typeof selected.type!=='string' || typeof selected.binding!=='string' || typeof selected.owner!=='string') return;
  if (proposal.conversion && (selected.reads?.length!==1 ||
      !['name','type','kind','declarationStart'].every(key=>selected.reads[0]?.[key]===proposal.source[key]))) return;
  return selected;
}

function staticProposalCandidates(rows,prefix) {
  if (!Array.isArray(rows)||rows.length>160) return [];
  return rows.filter(item=>['method','field'].includes(item?.kind)&&validIdentifier(item.name)&&
    item.name.startsWith(prefix)&&typeof item.owner==='string'&&item.owner.split('.').every(validIdentifier)&&
    (!item.arguments||Array.isArray(item.arguments)&&item.arguments.length<=3&&item.arguments.every(validIdentifier)))
    .slice(0,MAX_OPTIONS).map(item=>{
      const member=item.name+(item.kind==='method'?'('+(item.arguments||[]).join(', ')+')':'');
      const identity=item.arguments?.length&&item.declaredBinding?item.declaredBinding:item.owner+'.'+member;
      return {id:'static:'+identity,name:item.name,label:item.owner.split('.').at(-1)+'.'+member,
        kind:item.kind,fqn:item.owner,insert:item.owner+'.'+member,declaredBinding:item.declaredBinding};
    });
}

function instanceProposalCandidates(rows,prefix) {
  if (!Array.isArray(rows)||rows.length>160) return [];
  return rows.filter(item=>['method','field'].includes(item?.kind)&&validIdentifier(item.name)&&
    item.name.startsWith(prefix)&&typeof item.owner==='string'&&item.owner.split('.').every(validIdentifier)&&
    typeof item.qualify==='boolean'&&(!item.qualify||item.kind==='field')&&
    item.declaredBinding===item.owner+'#'+item.name+(item.kind==='method'?'()':''))
    .slice(0,MAX_OPTIONS).map(item=>{
      const insert=(item.qualify?'this.':'')+item.name+(item.kind==='method'?'()':'');
      return {id:'instance:'+item.declaredBinding,name:item.name,label:insert,kind:item.kind,fqn:item.owner,insert,
        declaredBinding:item.declaredBinding};
    });
}

module.exports={proposalHole,readProposalSite,jdtProposalCandidates,withUsualConstructors,proposalExpression,verifyProposal,staticProposalCandidates,
  instanceProposalCandidates};
