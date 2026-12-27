'use strict';

const {lexJava,rangeAt}=require('../spring/java');
const {validIdentifier}=require('./file-templates');
const {editedText}=require('./refactoring');
const {importEdits}=require('./import-layout');

const UNDEFINED_TYPE='16777218';
const NOT_RESOLVED=new Set(['compiler.err.cant.resolve.location','compiler.err.cant.resolve']);
const qualified=value=>typeof value==='string'&&value.length<1024&&value.includes('.')&&value.split('.').every(validIdentifier);

function typeImportCandidates(actions,simpleName) {
  const candidates=new Set();
  for(const action of (Array.isArray(actions)?actions:[]).slice(0,100)) {
    if(action?.disabled||action?.kind!=='quickfix'||typeof action.title!=='string')continue;
    const match=/^Import ['‘]([^'’]+)['’] \(([^)]+)\)$/.exec(action.title);
    if(match?.[1]===simpleName&&qualified(match[2]+'.'+simpleName))candidates.add(match[2]+'.'+simpleName);
  }
  return [...candidates];
}

function typeImportSelection(text,start,end) {
  const {tokens,issues}=lexJava(text);
  if(issues.length)throw Error('Resolve ambiguous Java source tokens before adding an import.');
  const matches=tokens.filter(token=>token.kind==='id'&&start>=token.start&&end<=token.end&&start<=end&&
    (start<token.end||end>start));
  const selected=matches.length===1?matches[0]:undefined;
  if(!selected||!validIdentifier(selected.text))throw Error('Select an unresolved Java type name.');
  return {name:selected.text,start:selected.start,end:selected.end};
}

function confirmUnresolvedType(text,selection,uri,errors) {
  const {tokens,issues}=lexJava(text);
  const occurrences=tokens.filter(token=>token.kind==='id'&&token.text===selection.name);
  const key=({start,end})=>start+':'+end;
  const observed=new Set(errors.filter(error=>error.uri===uri&&NOT_RESOLVED.has(error.code)).map(key));
  if(issues.length||!errors.length||observed.size!==errors.length||occurrences.length!==observed.size||
      !observed.has(key(selection))||!occurrences.every(token=>observed.has(key(token)))) {
    throw Error('Javac could not confirm that only the selected unresolved type uses will change.');
  }
  return occurrences;
}

function typeImportDraft(text,selection,fqn,occurrences,{staticMember=false}={}) {
  if(!qualified(fqn)||fqn.split('.').at(-1)!==selection.name)throw Error(staticMember?'Select a matching qualified Java static member.':'Select a matching qualified Java type.');
  const {tokens,issues}=lexJava(text);
  if(issues.length||!tokens.length)throw Error('Resolve ambiguous Java source tokens before adding an import.');
  let at=0,previous;
  while(['package','import'].includes(tokens[at]?.text)) {
    const start=at++;
    while(at<tokens.length&&tokens[at].text!==';')at++;
    if(at===tokens.length)throw Error('Complete the Java package and import declarations first.');
    const declaration=tokens.slice(start,at+1);
    if(declaration[0].text==='import'&&declaration.slice(1,-1).map(token=>token.text).join('')===(staticMember?'static':'')+fqn) {
      throw Error(staticMember?'The selected static member is already imported.':'The selected Java type is already imported.');
    }
    previous=tokens[at++];
  }
  if((previous?.end??tokens[0].start)>selection.start)throw Error('Select an unresolved type outside the package and import declarations.');
  const [made]=importEdits(text,[{name:fqn,isStatic:staticMember}]);
  if(!made)throw Error(staticMember?'The selected static member is already imported.':'The selected Java type is already imported.');
  const {start,end,text:replacement}=made;
  if(end>selection.start)throw Error('Select an unresolved type outside the package and import declarations.');
  const edit={range:rangeAt(text,start,end),newText:replacement},moved=replacement.length-(end-start);
  const map=span=>({start:span.start+moved,end:span.end+moved});
  return {edit,text:editedText(text,[edit]),selection:map(selection),occurrences:occurrences.map(map)};
}

function verifyTypeImport(proof,fqn,draft) {
  const key=({start,end})=>start+':'+end;
  const expected=new Set(draft.occurrences.map(key));
  if(proof?.target!==fqn||proof.bindings?.length!==expected.size||
      proof.bindings.some(binding=>binding.type!==fqn||!expected.delete(key(binding)))||expected.size) {
    throw Error('Javac could not verify the selected Java import resolves every reviewed type use.');
  }
}

module.exports={UNDEFINED_TYPE,qualified,typeImportCandidates,typeImportSelection,confirmUnresolvedType,typeImportDraft,verifyTypeImport};
