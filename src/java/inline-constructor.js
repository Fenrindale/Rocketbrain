'use strict';

const {singleEdit}=require('./extract-value');
const {supportedType}=require('./inline-method');

function buildConstructorInline(before,proof) {
  if (proof?.error) throw Error(proof.error);
  const {start,end,typeEnd,arguments:args,forward}=proof||{};
  if (![start,end,typeEnd].every(Number.isSafeInteger)||start<0||start>=typeEnd||typeEnd>=end||end>before.length||
      before[end-1]!==')'||end-start>16384||!Array.isArray(args)||!Array.isArray(forward)||
      args.length>16||forward.length>16||typeof proof.key!=='string'||typeof proof.target!=='string'||
      proof.key===proof.target||typeof proof.owner!=='string') {
    throw Error('Javac did not provide an exact constructor and delegation.');
  }
  const opening=/^[ \t\r\n]*\(/u.exec(before.slice(typeEnd,end));
  if (!opening) throw Error('Keep comments outside the constructor argument list before inlining.');
  const begin=typeEnd+opening[0].length,close=end-1;
  let offset=begin;
  for (const [index,arg] of args.entries()) {
    if (!Number.isSafeInteger(arg?.start)||!Number.isSafeInteger(arg?.end)||arg.start<offset||arg.end<=arg.start||arg.end>close||
        !supportedType(arg.type)||before.slice(arg.start,arg.end)!==arg.expression?.text||
        !(index===0?/^\s*$/u:/^\s*,\s*$/u).test(before.slice(offset,arg.start))) {
      throw Error('Keep comments and other separators outside the copied constructor operands.');
    }
    offset=arg.end;
  }
  if (!/^\s*$/u.test(before.slice(offset,close))) throw Error('Keep comments outside the constructor argument list before inlining.');
  let count=0;
  const arguments_=forward.map(item=>{
    if (typeof item?.text==='string' && item.text.length>0 && item.text.length<=1024) return item.text;
    const source=args[count];
    if (!source||item?.index!==count) throw Error('The constructor must forward each original argument once in order.');
    count++;
    return '(('+source.type+')('+source.expression.text+'))';
  });
  if (count!==args.length) throw Error('The constructor must evaluate every original argument.');
  const replacement=arguments_.join(', ');
  const after=before.slice(0,begin)+replacement+before.slice(close);
  return {after,start,end:begin+replacement.length+1,edit:singleEdit(before,after)};
}

function verifyConstructorInline(proof,verified) {
  if (verified?.error) throw Error(verified.error);
  const expected=proof.forward.map(part=>typeof part.text==='string' ? {text:part.text} : {
    type:proof.arguments[part.index].type,expression:proof.arguments[part.index].expression
  });
  if (verified?.key!==proof.target||verified?.owner!==proof.owner||JSON.stringify(verified.arguments)!==JSON.stringify(expected)) {
    throw Error('The inlined construction changed its delegated overload or original argument bindings.');
  }
}

module.exports={buildConstructorInline,verifyConstructorInline};
