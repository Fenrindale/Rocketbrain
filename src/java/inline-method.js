'use strict';

const {singleEdit} = require('./extract-value');
const {validIdentifier} = require('./file-templates');

const PRIMITIVES = new Set(['boolean','byte','short','char','int','long','float','double']);
const EVALUATED_RECEIVERS = new Set(['new','evaluated']);

function supportedType(type) {
  if (typeof type !== 'string' || type.length > 512) return false;
  const core=type.replace(/(?:\[\])+$/u,'');
  return PRIMITIVES.has(core) || core.split('.').every(validIdentifier);
}

function buildInlineDraft(before,proof,bodySource=before) {
  if (proof?.error) throw Error(proof.error);
  const {call,statement,body,arguments:args,references,usedNames,type,receiver} = proof || {};
  const valid = (range, source=before) => Number.isSafeInteger(range?.start) && Number.isSafeInteger(range?.end) &&
    range.start>=0 && range.end>range.start && range.end<=source.length;
  if (typeof bodySource!=='string' || !valid(call) || !valid(statement) || !valid(body,bodySource) || call.start<statement.start || call.end>statement.end ||
      !supportedType(type) || !Array.isArray(args) || !Array.isArray(references) || !Array.isArray(usedNames) ||
      !['static','this','new','evaluated'].includes(receiver?.kind)) {
    throw Error('Javac did not provide an exact inline call and expression.');
  }
  if (call.end-call.start>16384 || body.end-body.start>8192) throw Error('The selected call or return expression exceeds the inline review limit.');
  const names = new Set(usedNames);
  const temporaryNames = [];
  let receiverName, previous = call.start, ordinal = 1;
  const copied = [];
  if (EVALUATED_RECEIVERS.has(receiver.kind)) {
    if (!valid(receiver.range) || receiver.range.start!==call.start || receiver.range.end>=call.end ||
        typeof receiver.type!=='string' || !receiver.type.split('.').every(validIdentifier) || !receiver.expression) {
      throw Error('Javac did not provide an exact evaluated receiver.');
    }
    let index=1;
    while (names.has('rbInlineReceiver'+index)) index++;
    receiverName='rbInlineReceiver'+index;
    copied.push(receiver.range);
    previous=receiver.range.end;
  }
  for (const arg of args) {
    if (!supportedType(arg.type) || !valid(arg.range) || arg.range.start<previous || arg.range.end>call.end) {
      throw Error('Javac did not provide ordered Java argument spans.');
    }
    previous = arg.range.end;
    copied.push(arg.range);
    while (names.has('rbInlineArgument'+ordinal)) ordinal++;
    const name = 'rbInlineArgument'+ordinal++;
    names.add(name);
    temporaryNames.push(name);
  }
  if (receiver.kind!=='static') {
    let from=call.start;
    for (const range of [...copied,{start:call.end,end:call.end}]) {
      if (/\/[/*]/u.test(before.slice(from,range.start))) throw Error('Keep comments between invocation operands in the original call.');
      from=range.end;
    }
  }
  const chunks = [];
  let cursor = body.start;
  for (const ref of [...references].sort((a,b)=>a.start-b.start)) {
    const field=receiver.kind!=='static' && typeof ref.field==='string' && validIdentifier(ref.name);
    const name=field ? (receiverName||'this')+'.'+ref.name : temporaryNames[ref.index];
    if (!valid(ref,bodySource) || ref.start<cursor || ref.end>body.end || !name) throw Error('An inline operand lies outside its attributed expression.');
    chunks.push(bodySource.slice(cursor,ref.start),name);
    cursor = ref.end;
  }
  const expression = chunks.join('')+bodySource.slice(cursor,body.end);
  const replacement = '('+type+')('+expression+')';
  const eol = before.includes('\r\n')?'\r\n':'\n';
  const lineStart = before.lastIndexOf('\n',statement.start-1)+1;
  const prefix = before.slice(lineStart,statement.start), leading = /^[ \t]*/.exec(prefix)[0];
  const indentation = leading+(leading.length===prefix.length?'':'    ');
  const declaration = [
    ...(receiverName ? [receiver.type+' '+receiverName+' = '+before.slice(receiver.range.start,receiver.range.end)] : []),
    ...args.map(({type:argType,range},index)=>argType+' '+temporaryNames[index]+' = '+before.slice(range.start,range.end)),
    ...(receiver.kind==='evaluated' ? ['java.util.Objects.requireNonNull('+receiverName+')'] : [])
  ].map(local=>local+';'+eol+indentation).join('');
  const after = before.slice(0,statement.start)+declaration+before.slice(statement.start,call.start)+replacement+before.slice(call.end);
  const start = call.start+declaration.length;
  return {after,start,end:start+replacement.length,temporaries:temporaryNames,receiverName,edit:singleEdit(before,after)};
}

function verifyInlineDraft(proof,draft,verified) {
  if (verified?.error) throw Error(verified.error);
  const receiver=verified?.receiver, initial=proof.receiver;
  if (receiver?.kind!==initial.kind || EVALUATED_RECEIVERS.has(initial.kind) && (receiver.name!==draft.receiverName || receiver.type!==initial.type ||
      JSON.stringify(receiver.expression)!==JSON.stringify(initial.expression))) {
    throw Error('The proposed inline edit changed receiver evaluation or binding.');
  }
  if (!verified || ['type','siteType','caller'].some(name=>verified[name]!==proof[name]) ||
      JSON.stringify(verified.references)!==JSON.stringify(proof.references.map(item=>item.field??item.index)) ||
      verified.arguments?.length!==proof.arguments.length || verified.arguments.some((arg,index)=>{
        const original=proof.arguments[index];
        return arg.name!==draft.temporaries[index] || arg.type!==original.type ||
          JSON.stringify(arg.expression)!==JSON.stringify(original.expression);
      })) {
    throw Error('The proposed inline edit changed a Java argument binding, field read or return conversion.');
  }
}

module.exports={buildInlineDraft,verifyInlineDraft,supportedType};
