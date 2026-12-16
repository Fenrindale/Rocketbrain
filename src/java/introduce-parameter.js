'use strict';

const path = require('node:path');
const { lexJava, parseJavaTokens, matching, rangeAt } = require('../spring/java');
const { scalar, selectedMethod } = require('./change-signature');
const { selectedExtraction } = require('./extraction-actions');
const { validIdentifier } = require('./file-templates');
const { destination, requestLocations } = require('./navigation-symbols');

const COMMAND = 'rocketbrain.java.introduceParameter';
const TITLE = 'Introduce Java Parameter';
const primitives = new Set(['boolean','char','byte','short','int','long','float','double']);
const supportedTypes = new Set([...primitives,'java.lang.String']);

function literalType(token) {
  if (token.kind === 'string') return 'java.lang.String';
  if (token.kind === 'char') return 'char';
  if (token.text === 'true' || token.text === 'false') return 'boolean';
  if (token.kind !== 'number') return;
  if (/[lL]$/u.test(token.text)) return 'long';
  if (/[fF]$/u.test(token.text)) return 'float';
  if (/[.eEdD]/u.test(token.text)) return 'double';
  return 'int';
}

function targetForLiteral(text, uri, selection) {
  const lexed = lexJava(text);
  if (lexed.issues.length) throw Error(lexed.issues[0]);
  const parsed = parseJavaTokens({text,uri},lexed);
  if (parsed.issues.length) throw Error('This Java source needs a more complete Introduce Parameter analysis.');
  const { tokens } = lexed;
  let { start, end } = selection;
  if (![start,end].every(Number.isSafeInteger) || start < 0 || end < start || end > text.length) {
    throw Error('Choose an exact Java literal selection.');
  }
  if (start !== end) {
    const selected = text.slice(start,end);
    start += selected.length - selected.trimStart().length;
    end -= selected.length - selected.trimEnd().length;
  }
  const literalAt = tokens.findIndex(token => start === end
    ? start >= token.start && start <= token.end && Boolean(literalType(token))
    : token.start === start && token.end === end);
  const literal = tokens[literalAt];
  const type = literal && literalType(literal);
  if (!type || !scalar(literal.text,type) || tokens[literalAt-1]?.text !== 'return' || tokens[literalAt+1]?.text !== ';') {
    throw Error('Select one complete scalar literal directly returned by a Java method.');
  }
  const options = [];
  for (const owner of parsed.types) for (const method of owner.methods) {
    if (method.constructor || method.modifiers.length !== 2 ||
        !method.modifiers.includes('private') || !method.modifiers.includes('static')) continue;
    const name = tokens.findIndex(token => token.start === method.start);
    const params = matching(tokens,name+1);
    const body = params+1;
    if (name < 0 || params < 0 || tokens[body]?.text !== '{' || body >= literalAt) continue;
    const close = matching(tokens,body);
    if (close <= literalAt) continue;
    options.push({owner,method,name,params,body,close});
  }
  if (options.length !== 1) throw Error('Select a literal returned by a plain private static Java method.');
  const chosen = options[0];
  const supported = selectedMethod(text,uri,rangeAt(text,chosen.method.start,chosen.method.end));
  const bodies = supported.bodyTokens;
  const firstReturn = bodies.findIndex(token => token.start === literal.start) - 1;
  let depth = 0;
  for (const token of bodies.slice(0,firstReturn)) {
    if (token.kind === 'symbol' && token.text === '{') depth++;
    if (token.kind === 'symbol' && token.text === '}') depth--;
  }
  if (depth !== 0 || bodies.some((token,i) => token.text === chosen.method.name && bodies[i+1]?.text === '(')) {
    throw Error('Nested returns and recursive methods need a separate Introduce Parameter review.');
  }
  let preceding = chosen.name - 1;
  while (preceding >= 0 && !['{','}',';'].includes(tokens[preceding].text)) preceding--;
  const from = tokens[preceding+1].start;
  const to = tokens[chosen.close].end;
  const brace = tokens[chosen.body].start;
  const paramsEnd = tokens[chosen.params].start;
  const lineStart = text.lastIndexOf('\n',from-1)+1;
  const newline = text.indexOf('\n',to);
  const prefix = text.slice(lineStart,from);
  if (!/^[ \t]*$/u.test(prefix) || !/^[ \t\r]*$/u.test(text.slice(to,newline < 0 ? text.length : newline))) {
    throw Error('Use a Java method whose declaration and closing brace have their own lines.');
  }
  return { ...chosen.method, owner:chosen.owner.fqn,from,to,brace,paramsEnd,prefix,literal,type,bodyTokens:bodies };
}

function targetForExpression(text, proof) {
  if (proof?.error) throw Error(proof.error);
  if (!proof || ![proof.from,proof.returnTypeEnd,proof.bodyStart,proof.start,proof.end,proof.to].every(Number.isSafeInteger) ||
      !(0<=proof.from && proof.from<proof.returnTypeEnd && proof.returnTypeEnd<proof.bodyStart && proof.bodyStart<proof.start &&
        proof.start<proof.end && proof.end<proof.to && proof.to<=text.length) ||
      typeof proof.key!=='string' || !proof.key || typeof proof.owner!=='string' || !proof.owner || typeof proof.literal!=='boolean' ||
      (proof.finalClassInstance !== undefined && proof.finalClassInstance !== true) ||
      !supportedTypes.has(proof.type) || !validIdentifier(proof.name) || !Array.isArray(proof.parameters) ||
      !proof.parameters.every(validIdentifier) || typeof proof.argument!=='string' || !proof.argument || proof.argument.length>16000 ||
      text[proof.bodyStart]!=='{' || text[proof.to-1]!=='}') throw Error('Javac did not identify the exact declaration and expression.');
  if (proof.parameterReads && (!Array.isArray(proof.parameterReads) || !proof.parameterReads.length ||
      !Array.isArray(proof.parts) || !Array.isArray(proof.parameterTypes) ||
      proof.parameterTypes.length!==proof.parameters.length || !primitives.has(proof.type) ||
      !proof.parameterReads.every(index=>Number.isSafeInteger(index) && index>=0 && primitives.has(proof.parameterTypes[index]) &&
        proof.parts.includes(index)) ||
      !proof.parts.every(part=>typeof part==='string' || proof.parameterReads.includes(part)) ||
      proof.parts.map(part=>typeof part==='string'?part:proof.parameters[part]).join('')!==proof.argument)) {
    throw Error('Javac did not identify the argument reads needed by the introduced parameter.');
  }
  const localDelegate = proof.localDelegateReturnStart;
  if (localDelegate !== undefined && (proof.finalClassInstance || !Number.isSafeInteger(localDelegate) ||
      localDelegate < proof.from || localDelegate >= proof.returnTypeEnd)) {
    throw Error('Javac did not identify the exact return type of the private delegate.');
  }
  if (proof.overrideAnnotation !== undefined) {
    const annotation = proof.overrideAnnotation;
    if ((!proof.finalClassInstance && localDelegate === undefined) || !Number.isSafeInteger(annotation?.start) || !Number.isSafeInteger(annotation?.end) ||
        annotation.start<proof.from || annotation.end<=annotation.start || annotation.end>=proof.returnTypeEnd ||
        text[annotation.start]!=='@') throw Error('Javac did not identify the exact source Override annotation.');
  }
  const { tokens,issues }=lexJava(text.slice(proof.from,proof.bodyStart));
  const at=tokens.findIndex((token,index)=>proof.from+token.start>=proof.returnTypeEnd && token.text===proof.name && tokens[index+1]?.text==='(');
  const close=at>=0?matching(tokens,at+1):-1;
  const body=lexJava(text.slice(proof.bodyStart,proof.to));
  const lineStart=text.lastIndexOf('\n',proof.from-1)+1;
  const lineEnd=text.indexOf('\n',proof.to);
  const prefix=text.slice(lineStart,proof.from);
  if (issues.length || body.issues.length || close<0 || !/^[ \t]*$/u.test(prefix) ||
      !/^[ \t\r]*$/u.test(text.slice(proof.to,lineEnd<0?text.length:lineEnd))) {
    throw Error('Use a Java method with recognizable declaration and body boundaries.');
  }
  return {...proof,isLiteral:proof.literal,prefix,nameStart:proof.from+tokens[at].start,brace:proof.bodyStart,
    paramsEnd:proof.from+tokens[close].start,bodyTokens:body.tokens,
    parameters:proof.parameters.map(name=>({name})),literal:{start:proof.start,end:proof.end,text:text.slice(proof.start,proof.end)}};
}

function buildIntroduceParameter(text, uri, selection, name, indent, expression) {
  if (!validIdentifier(name)) throw Error('Enter a Java parameter name.');
  if (!/^(\t| {1,16})$/u.test(indent)) throw Error('Use the current Java editor indentation.');
  const target = expression ? targetForExpression(text,expression) : targetForLiteral(text,uri,selection);
  if (target.parameters.some(parameter => parameter.name === name) ||
      target.bodyTokens.some(token => token.kind === 'id' && token.text === name)) {
    throw Error('The Java parameter name conflicts with an existing name in this method.');
  }
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const base = target.prefix;
  const args = [...target.parameters.map(parameter => parameter.name),target.argument ?? target.literal.text];
  const header = text.slice(target.from,target.brace);
  const forwarding = header + '{' + eol + base + indent + 'return ' + target.name + '(' + args.join(', ') + ');' +
    eol + base + '}';
  const annotation = target.overrideAnnotation;
  const overloadHeader = target.localDelegateReturnStart !== undefined ?
    'private ' + text.slice(target.localDelegateReturnStart,target.paramsEnd) : annotation ?
    text.slice(target.from,annotation.start) + text.slice(annotation.end,target.paramsEnd).trimStart() :
    text.slice(target.from,target.paramsEnd);
  const expanded = overloadHeader + (target.parameters.length ? ', ' : '') + target.type + ' ' + name +
    text.slice(target.paramsEnd,target.literal.start) + name + text.slice(target.literal.end,target.to);
  const replacement = forwarding + eol + eol + base + expanded;
  return {
    target,name,uri,source:text.slice(0,target.from) + replacement + text.slice(target.to),
    edit:{range:rangeAt(text,target.from,target.to),newText:replacement}
  };
}

const callAnchor = item => JSON.stringify([item.uri,item.enclosingKey,item.ordinal]);

function stableCaptureType(type) {
  if (typeof type !== 'string') return type;
  const names = new Map();
  return type.replace(/\bcapture#(\d+)(?= of \?)/gu, (_, id) => {
    if (!names.has(id)) names.set(id, names.size + 1);
    return 'capture#' + names.get(id);
  });
}

function selectedCallers(before,draft) {
  const key=draft.target.key;
  const calls=before.calls.filter(item=>item.methodKey===key&&!item.constructor);
  if (calls.some(item=>item.enclosingKey===key)) throw Error('Recursive Java calls require a separate Introduce Parameter review.');
  if (draft.target.localDelegateReturnStart !== undefined) return [];
  return draft.target.parameterReads ? calls.filter(call=>draft.target.parameterReads.every(index=>call.introduceArgumentSources?.[index])) : calls;
}

async function indexedDirectCallers(vscode,java,draft,sources,candidates,cancellation) {
  if (!candidates.length || typeof java.navigationLocations!=='function') return [];
  const sourceByUri = new Map(sources.map(source => [source.uri,source.text]));
  const {nameStart,name} = draft.target;
  const {start} = rangeAt(sourceByUri.get(draft.uri),nameStart,nameStart+name.length);
  const response = await requestLocations(vscode,token => java.navigationLocations('references',{
    textDocument:{uri:draft.uri},position:start,context:{includeDeclaration:false}
  },token),cancellation).catch(error => {
    if (cancellation?.isCancellationRequested) throw error;
    return [];
  });
  if (!Array.isArray(response) || response.length>4096) return [];

  const locationKey = (uri,range) => {
    const file = process.platform === 'win32' ? uri.fsPath.toLowerCase() : uri.fsPath;
    return JSON.stringify([file,range.start.line,range.start.character,range.end.line,range.end.character]);
  };
  const indexed = new Set();
  for (const row of response) {
    const site = destination(vscode,row,false);
    if (site) indexed.add(locationKey(site.uri,site.range));
  }
  return candidates.filter(call => {
    const text = sourceByUri.get(call.uri);
    const start = call.introduceNameStart;
    const end = start+name.length;
    if (typeof text!=='string' || !Number.isSafeInteger(start) || start<call.start || end>=call.end ||
        text.slice(start,end)!==name) return false;
    const uri = vscode.Uri.parse(call.uri);
    // JDT may report the name or the invocation starting at that same name.
    return [end,call.end].some(offset=>indexed.has(locationKey(uri,rangeAt(text,start,offset))));
  });
}

function callerArgument(target,call,source,close) {
  if (!target.parameterReads) return target.argument;
  const values=new Map();
  for (const index of target.parameterReads) {
    const span=call.introduceArgumentSources?.[index];
    if (!Number.isSafeInteger(span?.start) || !Number.isSafeInteger(span?.end) || span.start<=call.start ||
        span.end>close || span.start>=span.end || span.end-span.start>2048) {
      throw Error('A Java caller argument cannot be copied without changing its evaluation.');
    }
    values.set(index,'(('+target.parameterTypes[index]+')('+source.slice(span.start,span.end)+'))');
  }
  const argument=target.parts.map(part=>typeof part==='string'?part:values.get(part)).join('');
  if (argument.length>16000) throw Error('The introduced caller argument exceeds the review limit.');
  return argument;
}

function expressionSelection(text,start,end) {
  if (start===end) return {start,end};
  const selected=text.slice(start,end);
  if (!selected.trim()) throw Error('Select a complete Java return expression.');
  return {start:start+selected.length-selected.trimStart().length,end:end-(selected.length-selected.trimEnd().length)};
}

function introduceParameterEdits(sources,draft,callers=[]) {
  const original=new Map(sources.map(source=>[source.uri,source.text]));
  const changes=new Map([[draft.uri,[{start:draft.target.from,end:draft.target.to,text:draft.edit.newText}]]]);
  const updated=new Set();
  for (const call of callers) {
    const source=original.get(call.uri), close=call.end-1, site=callAnchor(call);
    if (source===undefined || !Number.isSafeInteger(call.start) || !Number.isSafeInteger(close) || call.start<0 ||
        close<=call.start || source[close]!==')' || updated.has(site) || call.methodKey!==draft.target.key || call.constructor) {
      throw Error('Javac did not identify a unique direct Java call site to update.');
    }
    if (!changes.has(call.uri)) changes.set(call.uri,[]);
    const argument=(draft.target.parameters.length?', ':'')+'('+callerArgument(draft.target,call,source,close)+')';
    changes.get(call.uri).push({start:close,end:close,text:argument});
    updated.add(site);
  }
  const documents=new Map();
  for (const [uri,operations] of changes) {
    const base=original.get(uri);
    let source=base, end=base.length+1;
    for (const edit of operations.sort((a,b)=>b.start-a.start || b.end-a.end)) {
      if (edit.end>end || edit.start>=end) throw Error('The Java signature and call-site changes overlap.');
      source=source.slice(0,edit.start)+edit.text+source.slice(edit.end);
      end=edit.start;
    }
    documents.set(uri,{source,edits:operations.map(edit=>({range:rangeAt(base,edit.start,edit.end),newText:edit.text}))});
  }
  return {documents,updated};
}

function verifyIntroducedParameter(before,draft,after,updated=new Set()) {
  const known = report => !report?.errors?.length && ['methods','calls','methodReferences','lambdas'].every(key => Array.isArray(report?.[key]));
  if (!known(before) || !known(after)) {
    throw Error('Javac could not attribute both the original and introduced parameter.');
  }
  const choose = report => report.methods.filter(method => method.uri === draft.uri && method.owner === draft.target.owner &&
    method.name === draft.target.name && !method.constructor);
  const existing = choose(before);
  const proposed = choose(after);
  const old = draft.target.key ? existing.find(method=>method.key===draft.target.key) : existing.length===1 ? existing[0] : undefined;
  const wrapper = proposed.find(method => method.key === old?.key);
  const originalKeys=new Set(existing.map(method=>method.key));
  const added=proposed.filter(method=>!originalKeys.has(method.key));
  const expanded=added[0];
  const parameter = expanded?.parameters.at(-1);
  const formal = method => method.parameters.map(item => [item.name,item.type,item.erasure]);
  const same = (left,right) => JSON.stringify(left) === JSON.stringify(right);
  const localDelegate = draft.target.localDelegateReturnStart !== undefined;
  const contract = method => method && [method.returnType, method.modifiers, method.throwsTypes, method.annotations,
    method.varargs, method.typeParameters, formal(method)];
  if (!old || proposed.length!==existing.length+1 || added.length!==1 || !wrapper || !parameter ||
      wrapper.returnType !== old.returnType || expanded.returnType !== old.returnType ||
      !same(wrapper.modifiers,old.modifiers) || !same(expanded.modifiers,localDelegate ? ['private'] : old.modifiers) || !same(expanded.throwsTypes,old.throwsTypes) ||
      !same(formal(wrapper),formal(old)) || !same(formal(expanded).slice(0,-1),formal(old)) ||
      parameter.name !== draft.name || parameter.erasure !== draft.target.type || !parameter.used ||
      existing.some(original=>!same(contract(original),contract(proposed.find(method=>method.key===original.key))))) {
    throw Error('Javac could not verify the original signature and the new trailing parameter.');
  }
  if ((draft.target.finalClassInstance || localDelegate) && (expanded.annotations?.length !== 0 ||
      !Array.isArray(after.overrideEdges) || !Array.isArray(after.externalOverrides) ||
      after.overrideEdges.some(edge => edge.from===expanded.key || edge.to===expanded.key) ||
      after.externalOverrides.includes(expanded.key))) {
    throw Error('The new Java overload would change inherited method dispatch.');
  }
  const isOldBody = item => item.uri === draft.uri && item.enclosingKey === old.key;
  const delegate = after.calls.filter(isOldBody);
  if (delegate.length !== 1 || delegate[0].methodKey !== expanded.key || delegate[0].resultType !== old.returnType) {
    throw Error('Javac did not bind the forwarding call to the introduced-parameter overload.');
  }
  function signatures(rows, translate, calls=false) {
    return rows.map(item => JSON.stringify([
      item.uri,translate && isOldBody(item) ? expanded.key : item.enclosingKey,
      translate&&calls&&updated.has(callAnchor(item))?expanded.key:item.methodKey,
      stableCaptureType(item.resultType),stableCaptureType(item.targetType),item.constructor,
      calls?item.ordinal:undefined
    ])).sort();
  }
  if (!same(signatures(before.calls,true,true),signatures(after.calls.filter(item => !isOldBody(item)),false,true)) ||
      !same(signatures(before.methodReferences,true),signatures(after.methodReferences,false)) ||
      !same(signatures(before.lambdas,true),signatures(after.lambdas,false))) {
    throw Error('The new overload changes an existing Java call, method reference or lambda binding.');
  }
  return { original:old.key, expanded:expanded.key, parameter:parameter.name, updatedCalls:updated.size };
}

function registerIntroduceParameter(vscode,{
  java,assertReady,projects,findProject,classSources,classpaths,compile,assertUnchangedSourceSnapshots,operation
}) {
  const saved = document => document?.languageId === 'java' && !document.isClosed && !document.isDirty &&
    document.uri?.scheme === 'file' && vscode.workspace.getWorkspaceFolder(document.uri);
  const normalize = text => text.replace(/\r\n/g,'\n');
  let disposed = false;
  async function prepare(document,range,name,indent,cancellation,chooseScope) {
    assertReady(cancellation);
    const { uri, version } = document;
    const text = document.getText();
    const state = await projects(cancellation);
    const project = findProject(state.projects,uri);
    const sources = await classSources(project,cancellation);
    const current = sources.find(file => !path.relative(vscode.Uri.parse(file.uri).fsPath,uri.fsPath));
    if (!current || normalize(current.text) !== normalize(text)) throw Error('Open the exact saved Java production source.');
    function anchored(token) {
      assertReady(token);
      if (!saved(document) || version !== document.version || text !== document.getText() ||
          java.getState().runtimeIdentity !== state.runtimeIdentity) throw Error('The Java source or runtime changed.');
    }
    anchored(cancellation);
    const selection = expressionSelection(text,document.offsetAt(range.start),document.offsetAt(range.end));
    const inputs = sources.map(file=>file===current?{...file,text}:file);
    const before = await compile(state,project,inputs,{kind:'introduceParameter',uri:current.uri,...selection},
      cancellation,{errorTitle:'Compile the original Java source before introducing a parameter: '});
    anchored(cancellation);
    const expression=before.introduceParameter || {error:'Javac did not return a verified Java expression.'};
    const draft = buildIntroduceParameter(text,current.uri,selection,name,indent,expression);
    const compatible=selectedCallers(before,draft);
    const direct=draft.target.finalClassInstance ?
      await indexedDirectCallers(vscode,java,draft,inputs,compatible,cancellation) : compatible;
    anchored(cancellation);
    const retained=before.calls.filter(item=>item.methodKey===draft.target.key&&!item.constructor).length-direct.length;
    const decision = chooseScope && direct.length ? await chooseScope(direct,draft.target.isLiteral,retained) : 'delegate';
    if (decision===undefined) return;
    anchored(cancellation);
    const {documents,updated}=introduceParameterEdits(inputs,draft,decision==='update'?direct:[]);
    const after = await compile(state,project,inputs.map(file=>documents.has(file.uri)?{...file,text:documents.get(file.uri).source}:file),undefined,
      cancellation,{errorTitle:'The introduced parameter would fail Java compiler analysis: '});
    if (before.classpathFingerprint !== after.classpathFingerprint) throw Error('The Java classpath changed during analysis.');
    const proof = verifyIntroducedParameter(before,draft,after,updated);
    const originals = new Map(sources.map(file => [file.uri,file.sha]));
    anchored(cancellation);
    const reviewed = await java.refactoring.previewWorkspaceEdit({documentChanges:[...documents].map(([uri,result])=>({
      textDocument:{uri,version:uri===current.uri?version:null},edits:result.edits
    }))},{
      title:TITLE + ' · ' + name,kind:'refactor.extract.parameter',anchorDocument:document,cancellation,
      warnings:['The original declaration forwards the selected expression to the new overload.'+(updated.size?
        ' The '+updated.size+' reviewed direct workspace call(s) pass the new argument. Method references still use the original declaration.':''),
        ...(retained ? ['The original signature also serves '+retained+' call(s) that did not qualify for an update.'] : [])],
      validate:async token => {
        anchored(token);
        const live = await classSources(project,token);
        const entries = await classpaths(project,token);
        if (live.length !== originals.size || live.some(file => file.sha !== originals.get(file.uri)) ||
            entries.length !== after.classpathEntries.length || entries.some((item,i) => item !== after.classpathEntries[i])) {
          throw Error('The Java sources or classpath changed after Introduce Parameter review.');
        }
        after.validateClasspath();
      },
      preApply:token => { anchored(token); after.validateClasspath(); assertUnchangedSourceSnapshots(sources); }
    });
    return { ...reviewed, introduceParameter:proof };
  }

  const subscription = vscode.commands.registerCommand(COMMAND,async anchor => {
    if (java.refactoringWindows) return java.refactoringWindows.run('parameter');
    try {
      const { document,range } = await selectedExtraction(vscode,anchor);
      if (!saved(document) || !range) throw Error('Select a return expression in a saved Java source file.');
      const version = document.version;
      const editor = vscode.window.activeTextEditor;
      const size = Number(editor?.options.tabSize);
      const indent = editor?.options.insertSpaces === false ? '\t' : ' '.repeat(Number.isInteger(size) && size >= 1 && size <= 16 ? size : 4);
      const name = await vscode.window.showInputBox({
        title:TITLE,prompt:'Name the parameter for the selected return expression.',value:'value',
        validateInput:value => validIdentifier(value) ? undefined : 'Enter a Java parameter name.'
      });
      if (name === undefined) return;
      if (disposed || document.version !== version) throw Error('The Java source changed while naming the parameter.');
      const plan = await operation('Verify Java Introduce Parameter',token => prepare(document,range,name,indent,token,async (direct,isLiteral,retained)=>{
        const update={label:'Update Workspace Calls',description:direct.length+' verified direct call(s)'+(retained?' · '+retained+' keep the original signature':''),value:'update'};
        const keep={label:'Keep Original Calls',description:'Forward the expression through the original signature',value:'delegate'};
        const selected=await vscode.window.showQuickPick(isLiteral?[keep,update]:[update,keep],{title:'Choose Introduce Parameter Calls'},token);
        return selected?.value;
      }));
      if (plan) return await java.refactoring.review(plan);
    } catch (error) {
      if (!disposed) void vscode.window.showErrorMessage('Rocketbrain Java: ' + error.message);
    }
  });
  return { prepare,dispose(){ disposed = true; subscription.dispose(); } };
}

module.exports = { COMMAND, buildIntroduceParameter, introduceParameterEdits, registerIntroduceParameter, selectedCallers, verifyIntroducedParameter };
