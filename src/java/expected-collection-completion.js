'use strict';

const {validIdentifier}=require('./file-templates');

const COLLECTION='java.util.Collection';
const ARRAYS='java.util.Arrays';
const ARRAY_LIST='java.util.ArrayList';
const LINKED_SET='java.util.LinkedHashSet';
const STREAM='java.util.stream.Stream';
const localKinds=new Set(['LOCAL_VARIABLE','PARAMETER','EXCEPTION_PARAMETER']);
const primitives={
  int:{operation:'mapToInt',boxed:'java.lang.Integer',unbox:'intValue',owner:'java.util.stream.IntStream'},
  long:{operation:'mapToLong',boxed:'java.lang.Long',unbox:'longValue',owner:'java.util.stream.LongStream'},
  double:{operation:'mapToDouble',boxed:'java.lang.Double',unbox:'doubleValue',owner:'java.util.stream.DoubleStream'}
};

function constructor(owner,input,detail,labelInput=input) {
  const name=owner.split('.').at(-1);
  return {kind:'constructor',name,fqn:owner,insert:'new '+owner+'<>('+input+')',
    label:'new '+name+'<>('+labelInput+')',detail};
}

function componentArray(component) {
  if (typeof component!=='string'||component.length>512) return;
  const base=component.replace(/(?:\[\])+$/u,'');
  if (!base.split('.').every(validIdentifier)) return;
  return 'new '+base+'[0]'+component.slice(base.length);
}

function describe(row,name) {
  const arrayView=ARRAYS+'.asList('+name+')';
  const arrayLabel='Arrays.asList('+name+')';
  const receiver='(('+COLLECTION+'<?>) '+name+')';
  const boxedStream=ARRAYS+'.stream('+name+').boxed().collect(java.util.stream.Collectors.toList())';
  const streamLabel='Arrays.stream('+name+').boxed()';
  switch (row.conversion) {
    case 'collection-array': {
      const array=componentArray(row.component);
      if (!array) return;
      return {kind:'method',name:'toArray',fqn:COLLECTION,insert:receiver+'.toArray('+array+')',
        label:name+'.toArray(...)',detail:'Copy the collection into an array'};
    }
    case 'collection-primitive-array': {
      if (!Object.hasOwn(primitives,row.component)) return;
      const shape=primitives[row.component];
      return {kind:'method',name:'toArray',fqn:shape.owner,
        insert:name+'.stream().'+shape.operation+'('+shape.boxed+'::'+shape.unbox+').toArray()',
        label:name+'.stream().'+shape.operation+'(...).toArray()',detail:'Unbox the collection into a primitive array'};
    }
    case 'collection-list':
      return constructor(ARRAY_LIST,name,'Copy the collection into a mutable list');
    case 'collection-set':
      return constructor(LINKED_SET,name,'Copy unique elements in encounter order');
    case 'reference-array-list':
      return {kind:'method',name:'asList',fqn:ARRAYS,insert:arrayView,label:arrayLabel,detail:'Fixed-size list backed by the array'};
    case 'reference-array-list-copy':
      return constructor(ARRAY_LIST,arrayView,'Copy the array into a mutable list',arrayLabel);
    case 'reference-array-set':
      return constructor(LINKED_SET,arrayView,'Copy unique elements in array order',arrayLabel);
    case 'primitive-array-list':
      return {kind:'method',name:'collect',fqn:STREAM,insert:boxedStream,label:streamLabel+'.collect(...)',
        detail:'Box the primitive array into a list'};
    case 'primitive-array-list-copy':
      return constructor(ARRAY_LIST,boxedStream,'Box the primitive array into a mutable list',streamLabel);
    case 'primitive-array-set':
      return constructor(LINKED_SET,boxedStream,'Box unique elements in array order',streamLabel);
  }
}

function collectionProposalCandidates(rows,hole) {
  if (!Array.isArray(rows)||rows.length>160) return [];
  const choices=new Map();
  for (const row of rows) {
    const source=row?.source;
    if (!validIdentifier(source?.name)||!source.name.startsWith(hole.prefix)||!localKinds.has(source.kind)||
        typeof source.type!=='string'||!Number.isSafeInteger(source.declarationStart)||source.declarationStart<0||
        source.declarationStart>=hole.start) continue;
    const option=describe(row,source.name);
    if (!option) continue;
    const id='conversion:'+row.conversion+':'+source.name;
    if (!choices.has(id)) choices.set(id,{...option,id,conversion:row.conversion,source:Object.freeze({...source})});
    if (choices.size>=12) break;
  }
  return [...choices.values()];
}

module.exports={collectionProposalCandidates};
