'use strict';

const path = require('node:path');
const { lexJava, parseJavaTokens } = require('../spring/java');
const { destination, samePoint, requestLocations } = require('./navigation-symbols');
const {binaryAncestorEvidence,binaryProtectedItems} = require('./binary-ancestor-completion');
const { closeSuggestions } = require('../close-suggestions');

const COMMAND = 'rocketbrain.java.secondBasicCompletion';
const BASIC_COMMAND = 'rocketbrain.java.invokeBasicCompletion';
const THIRD_COMMAND = 'rocketbrain.java.thirdBasicCompletion';
const ACCEPT_COMMAND = 'rocketbrain.java.acceptExpandedCompletion';
const SECOND_PICKER_CONTEXT = 'rocketbrain.java.secondCompletionPicker';
const TYPE_SYMBOLS = new Set([5,10,11,23]);
const TYPE_KEYWORDS = new Set(['class','enum','interface','record']);
const TYPE_CONTEXTS = new Set(['extends','implements','instanceof','new']);
const NON_RECEIVERS = new Set(['this','super','new','null','true','false','class','interface','record','enum']);
const DECLARATION_ENDS = new Set(['=', ';', ',', ')', '[']);
const METHOD_EXPRESSION_HEADS = new Set(['return','throw','=', '(', ',', '?', ':', '+', '-', '*', '/', '!', '~', '>', '<', '&', '|']);
const MAX_SOURCE = 2 * 1024 * 1024;
const MAX_RESULTS = 80;
const MAX_ANCESTORS = 12;
const IDENTIFIER = /^[$_\p{ID_Start}][$\p{ID_Continue}]*$/u;
const PACKAGE = /^[$_\p{ID_Start}][$\p{ID_Continue}]*(?:\.[$_\p{ID_Start}][$\p{ID_Continue}]*)*$/u;
const local = uri => uri?.scheme === 'file' && !uri.authority && !uri.query && !uri.fragment && path.isAbsolute(uri.fsPath);

function packageOf(tokens) {
  const start = tokens.findIndex(token => token.kind === 'id' && token.text === 'package');
  if (start < 0) return '';
  const end = tokens.findIndex((token, i) => i > start && token.text === ';');
  if (end <= start + 1) return;
  const name = tokens.slice(start + 1, end).map(token => token.text).join('');
  return PACKAGE.test(name) ? name : undefined;
}

function typeCompletionContext(text, offset) {
  if (typeof text !== 'string' || text.length > MAX_SOURCE || !Number.isSafeInteger(offset) || offset < 0 || offset > text.length) return;
  const { tokens, issues } = lexJava(text);
  if (issues.length) return;
  const index = tokens.findIndex(token => token.kind === 'id' && offset > token.start && offset <= token.end);
  const token = tokens[index];
  const kind = tokens[index - 1]?.text;
  if (!token || !TYPE_CONTEXTS.has(kind) || !IDENTIFIER.test(token.text)) return;
  const packageName = packageOf(tokens);
  if (packageName === undefined) return;
  const prefix = text.slice(token.start,offset);
  if (/^[\p{Lu}$_]/u.test(prefix)) return { start:token.start, end:token.end, prefix, kind, packageName };
}

function memberCompletionContext(text, offset) {
  if (typeof text !== 'string' || text.length > MAX_SOURCE || !Number.isSafeInteger(offset) || offset < 0 || offset > text.length) return;
  const { tokens, issues } = lexJava(text);
  if (issues.length) return;
  const index = tokens.findIndex(token => token.kind === 'id' && offset > token.start && offset <= token.end);
  const [prior, receiver, dot, item] = [tokens[index-3],tokens[index-2],tokens[index-1],tokens[index]];
  if (!item || !IDENTIFIER.test(item.text) || dot?.kind !== 'symbol' || dot.text !== '.' ||
      receiver?.kind !== 'id' || !IDENTIFIER.test(receiver.text) || NON_RECEIVERS.has(receiver.text) ||
      prior?.text === ':' || prior?.text === 'new') return;
  const packageName = packageOf(tokens);
  if (packageName === undefined) return;
  return { start:item.start,end:item.end,prefix:text.slice(item.start,offset),kind:'member',packageName,
    receiver:receiver.text,receiverStart:receiver.start,hasArguments:tokens[index+1]?.text === '(' };
}

function staticMethodContext(text, offset) {
  if (typeof text !== 'string' || text.length > MAX_SOURCE || !Number.isSafeInteger(offset) || offset < 0 || offset > text.length) return;
  const {tokens,issues} = lexJava(text);
  if (issues.length) return;
  const index = tokens.findIndex(token => token.kind === 'id' && offset > token.start && offset <= token.end);
  const token = tokens[index];
  if (!token || !IDENTIFIER.test(token.text) || tokens[index+1]?.text !== '(' ||
      !METHOD_EXPRESSION_HEADS.has(tokens[index-1]?.text)) return;
  const prefix = text.slice(token.start,offset);
  if (prefix.length < 3) return;
  const packageName = packageOf(tokens);
  if (packageName === undefined) return;
  const imports = new Set();
  let header = 0;
  for (let at = 0; at < index; at = header) {
    const kind = tokens[at].text;
    if (kind !== 'package' && kind !== 'import') break;
    const end = tokens.findIndex((item,i) => i > at && item.text === ';');
    if (end === -1) return;
    if (kind === 'import' && tokens[at+1]?.text === 'static') {
      imports.add(tokens.slice(at+2,end).map(item => item.text).join(''));
    }
    header = end + 1;
  }
  // A local variable or type can shadow the first segment of a qualified Java name.
  // Treat any such identifier after the header as uncertain.
  const identifiers = new Set(tokens.slice(header).filter(item => item.kind === 'id').map(item => item.text));
  return {kind:'staticMethod',start:token.start,end:token.end,prefix,packageName,imports,identifiers};
}

function inside(root, file) {
  const relative = path.relative(root,file);
  return relative && !relative.startsWith('..' + path.sep) && relative !== '..' && !path.isAbsolute(relative);
}

function findProject(java, document) {
  return (java.workbench?.getSnapshot()?.projects || [])
    .filter(project => project.sourceRoots?.some(root => root.path && !root.unavailable && inside(root.path,document.uri.fsPath)))
    .sort((a,b) => (b.root?.length || 0) - (a.root?.length || 0))[0];
}

function strictOffset(text, point) {
  if (!Number.isSafeInteger(point?.line) || !Number.isSafeInteger(point?.character) || point.line < 0 || point.character < 0) return;
  let start = 0;
  for (let line = 0; line < point.line; line++) {
    const newline = text.indexOf('\n',start);
    if (newline < 0) return;
    start = newline + 1;
  }
  const newline = text.indexOf('\n',start);
  const end = newline === -1 ? text.length : newline - Number(text[newline - 1] === '\r');
  if (start + point.character <= end) return start + point.character;
}

function locatedSpan(text, range) {
  if (typeof text !== 'string' || text.length > MAX_SOURCE) return;
  const start = strictOffset(text,range?.start), end = strictOffset(text,range?.end);
  return start === undefined || end === undefined || end <= start ? undefined : { start,end };
}

function knownSourceTypes(text) {
  if (typeof text !== 'string' || text.length > MAX_SOURCE) return;
  const lexed = lexJava(text);
  if (lexed.issues.length) return;
  const parsed = parseJavaTokens({text},lexed,{nestedTypes:true});
  if (parsed.issues.some(issue => !['Generic type specialization is not modeled',
    'Record constructor/property binding is not analyzed'].includes(issue))) return;
  function visit(types, owners) {
    return types.flatMap(type => [{type,owners},...visit(type.nested || [],[...owners,type])]);
  }
  return { tokens:lexed.tokens, packageName:parsed.packageName, types:visit(parsed.types,[]) };
}

function typeModifiers(tokens,type) {
  const name = tokens.findIndex(token => token.start === type.start && token.end === type.end);
  if (name < 1 || !TYPE_KEYWORDS.has(tokens[name-1].text)) return;
  const flags = new Set();
  let parens = 0;
  for (let i=name-2;i>=0;i--) {
    const token = tokens[i];
    if (token.kind === 'symbol') {
      if (token.text === ')') parens++;
      if (token.text === '(') parens--;
      if (parens === 0 && ['{','}',';'].includes(token.text)) break;
    } else if (parens === 0 && token.kind === 'id') flags.add(token.text);
  }
  return flags;
}

function fitsType(kind, modifiers, context) {
  if (context.kind === 'implements') return kind === 'interface';
  if (context.kind === 'new') return ['class','record'].includes(kind) && !modifiers.has('abstract');
  if (context.kind === 'extends') return ['class','interface'].includes(kind) && !modifiers.has('final');
  return true;
}

function observedPackagePrivateType(text, indexed, context) {
  if (typeof text !== 'string' || text.length > MAX_SOURCE || !TYPE_SYMBOLS.has(indexed?.kind) ||
      typeof indexed.name !== 'string' || !IDENTIFIER.test(indexed.name) ||
      !indexed.name.toLowerCase().startsWith(context.prefix.toLowerCase())) return;
  const start = strictOffset(text,indexed.location?.range?.start);
  const end = strictOffset(text,indexed.location?.range?.end);
  if (start === undefined || end === undefined || end <= start) return;
  const { tokens, issues } = lexJava(text);
  if (issues.length) return;
  const packageName = packageOf(tokens);
  if (!packageName || packageName === context.packageName || indexed.containerName !== packageName) return;
  let depth = 0, parens = 0, header = 0;
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    if (token.kind === 'symbol') {
      if (token.text === '(') parens++;
      if (token.text === ')') parens--;
      if (parens === 0 && token.text === '{') depth++;
      if (parens === 0 && token.text === '}') {
        depth--;
        if (depth === 0) header = i + 1;
      }
      if (parens === 0 && depth === 0 && token.text === ';') header = i + 1;
    }
    if (depth !== 0 || parens !== 0 || token.kind !== 'id' || !TYPE_KEYWORDS.has(token.text) ||
        tokens[i - 1]?.text === '@') continue;
    const name = tokens[i + 1];
    if (name?.text !== indexed.name || name.start < start || name.end > end) continue;
    const modifiers = new Set(tokens.slice(header,i).filter(part => part.kind === 'id').map(part => part.text));
    if (['public','protected','private'].some(flag => modifiers.has(flag)) || !fitsType(token.text,modifiers,context)) return;
    return { name:name.text, fqn:packageName + '.' + name.text, kind:token.text };
  }
}

function observedPrivateNestedType(text, indexed, context) {
  if (!TYPE_SYMBOLS.has(indexed?.kind) || typeof indexed.name !== 'string' || !IDENTIFIER.test(indexed.name) ||
      !indexed.name.toLowerCase().startsWith(context.prefix.toLowerCase())) return;
  const span = locatedSpan(text,indexed.location?.range);
  if (!span) return;
  const source = knownSourceTypes(text);
  if (!source?.packageName) return;
  const observed = source.types.filter(({type,owners}) => owners.length && indexed.containerName === owners.at(-1).fqn &&
    type.name === indexed.name && type.start >= span.start && type.end <= span.end);
  if (observed.length !== 1) return;
  const { type,owners } = observed[0];
  const modifiers = typeModifiers(source.tokens,type);
  if (!modifiers?.has('private') || !fitsType(type.kind,modifiers,context) ||
      type.kind === 'class' && !modifiers.has('static')) return;
  for (let i=0;i<owners.length;i++) {
    const owner = owners[i], flags = typeModifiers(source.tokens,owner);
    const implicitPublic = owners[i-1]?.kind === 'interface';
    if (!flags || flags.has('private') || flags.has('protected') ||
        (!flags.has('public') && !implicitPublic && source.packageName !== context.packageName)) return;
  }
  return { name:type.name,fqn:type.fqn,kind:type.kind,visibility:'Private nested type' };
}

function observedReceiver(text, declaration, context, sameDocument) {
  const span = locatedSpan(text,declaration);
  const source = knownSourceTypes(text);
  if (!span || !source) return;
  const at = source.tokens.findIndex(token => token.kind === 'id' && token.text === context.receiver &&
    token.start >= span.start && token.end <= span.end && (!sameDocument || token.start !== context.receiverStart));
  if (at < 1) return;
  const token = source.tokens[at];
  const receiverType = source.types.find(({type}) => type.start === token.start);
  if (receiverType) return {kind:'static',fqn:receiverType.type.fqn};
  const declared = source.types.some(({type}) => type.fields.some(field => field.start === token.start) ||
    type.methods.some(method => method.parameters.some(parameter => parameter.start === token.start)));
  if (declared) return {kind:'instance'};
  const previous = source.tokens[at-1], next = source.tokens[at+1];
  const typeEnd = previous.text === '>' || previous.text === ']' || previous.kind === 'id' &&
    !NON_RECEIVERS.has(previous.text) && previous.text !== 'return' && previous.text !== 'throw';
  if (sameDocument && typeEnd && DECLARATION_ENDS.has(next?.text)) return {kind:'instance'};
}

function observedInstanceReceiver(text, declaration, context) {
  return observedReceiver(text,declaration,context,true)?.kind === 'instance';
}

function observedMemberOwner(text, target) {
  const span = locatedSpan(text,target);
  const source = knownSourceTypes(text);
  if (!span || !source) return;
  const matching = source.types.filter(({type}) => span.start <= type.start && span.end >= type.end);
  if (matching.length === 1) return {source,...matching[0]};
}

function observedPrivateMembers(text, target, context) {
  const owner = observedMemberOwner(text,target);
  if (!owner) return [];
  const {source,type} = owner;
  if (!context.inherited && context.receiverKind === 'static' && context.receiverType !== type.fqn) return [];
  const receiverKind = context.receiverKind || 'instance';
  function visibility(member) {
    const flags = member.modifiers;
    if (flags.includes('static') !== (receiverKind === 'static') || !IDENTIFIER.test(member.name) ||
        !member.name.toLowerCase().startsWith(context.prefix.toLowerCase())) return;
    if (flags.includes('private')) return context.inherited ? undefined : 'Private';
    if (flags.includes('protected')) return context.inherited && context.protectedInaccessible ? 'Protected inherited' : undefined;
    if (!flags.includes('public') && type.kind !== 'interface' && context.packageName !== undefined &&
        source.packageName !== context.packageName) return context.inherited ? 'Package-private ancestor' : 'Package-private';
  }
  const results = new Map();
  for (const method of type.methods) {
    const access = visibility(method);
    if (method.constructor || !access) continue;
    const label = type.fqn + '#' + method.name;
    const call = context.hasArguments ? '' : '()';
    const key = 'method:' + method.name;
    const old = results.get(key);
    const cursorOffset = method.name.length + (context.hasArguments ? 0 : !old && !method.parameters.length ? 2 : 1);
    results.set(key,{ name:method.name,fqn:label,insert:method.name + call,cursorOffset,
      kind:'method',visibility:`${access} ${receiverKind} method` });
  }
  if (!context.hasArguments) for (const field of type.fields) {
    const access = visibility(field);
    if (!access) continue;
    results.set('field:' + field.name,{ name:field.name,fqn:type.fqn + '#' + field.name,insert:field.name,
      cursorOffset:field.name.length,kind:'field',visibility:`${access} ${receiverKind} field` });
  }
  return [...results.values()];
}

function declaredNames(type) {
  return new Set([
    ...type.methods.filter(method => !method.constructor).map(method => 'method:' + method.name),
    ...type.fields.map(field => 'field:' + field.name)
  ]);
}

function hierarchyName(item) {
  if (!TYPE_SYMBOLS.has(item?.kind) || !IDENTIFIER.test(item.name || '') || typeof item.data?.element !== 'string') return;
  if (!item.detail) return item.name;
  if (PACKAGE.test(item.detail)) return item.detail + '.' + item.name;
}

async function exactAncestors(vscode, request, origin, type, cancellation) {
  const point = origin.positionAt(type.start);
  const uri = origin.uri.toString();
  const ask = (method, params) => requestLocations(vscode, token => request(method,params,token),cancellation,6000);
  const prepared = await ask('textDocument/prepareTypeHierarchy',{textDocument:{uri},
    position:{line:point.line,character:point.character}});
  if (!Array.isArray(prepared) || prepared.length !== 1) return;
  const root = prepared[0];
  const anchor = destination(vscode,{uri:root.uri,range:root.selectionRange},false);
  if (hierarchyName(root) !== type.fqn || !anchor || path.relative(origin.uri.fsPath,anchor.uri.fsPath) ||
      !samePoint(anchor.range.start,point)) return;
  const ancestors = new Map();
  const seen = new Set([type.fqn]);
  let wave = [root];
  let complete = true;
  while (wave.length) {
    const next = [];
    const results = await Promise.all(wave.map(item => ask('typeHierarchy/supertypes',{item})));
    for (const parents of results) {
      if (!Array.isArray(parents)) return;
      for (const item of parents) {
        const name = hierarchyName(item);
        if (!name) { complete = false; continue; }
        if (seen.has(name)) continue;
        seen.add(name);
        if (ancestors.size >= MAX_ANCESTORS) return {ancestors,complete:false};
        ancestors.set(name,item);
        if (name !== 'java.lang.Object') next.push(item);
      }
    }
    wave = next;
  }
  return {ancestors,complete};
}

async function inheritedCandidates(vscode, request, project, document, text, target, targetRange, context, cancellation, java) {
  if (!request) return [];
  const targetVersion = target.version;
  const receiver = observedMemberOwner(target.getText(),targetRange);
  const source = knownSourceTypes(text);
  if (!receiver || !source || source.types.length !== 1) return [];
  const caller = source.types[0].type;
  const receiverTree = await exactAncestors(vscode,request,target,receiver.type,cancellation);
  if (!receiverTree) return [];
  const callerTree = caller.fqn === receiver.type.fqn ? receiverTree :
    await exactAncestors(vscode,request,document,caller,cancellation);
  const resolveBinary=java?.requestWorkspaceCommand ?
    (command,args)=>requestLocations(vscode,token=>java.requestWorkspaceCommand(command,args,token),cancellation,6000) : undefined;
  const binaries=await binaryAncestorEvidence({ancestors:receiverTree.ancestors,project,javaHome:java?.getState().javaHome,
    sourceUri:document.uri.toString(),request:resolveBinary,cancellation}).catch(error=>{
      if (cancellation.isCancellationRequested) throw error;
      return new Map();
    });
  const hidden = declaredNames(receiver.type);
  const evidence = [{document:target,version:targetVersion}];
  const results = [];
  let binaryChainExact=receiverTree.complete;
  for (const [name,item] of receiverTree.ancestors) {
    if (cancellation.isCancellationRequested) return [];
    if (name==='java.lang.Object') continue;
    const callerIsSubclass = caller.fqn === name || callerTree?.ancestors.has(name);
    const receiverQualifies = caller.fqn === receiver.type.fqn || receiverTree.ancestors.has(caller.fqn);
    const inaccessible = callerTree?.complete && !callerIsSubclass || callerIsSubclass && context.receiverKind !== 'static' &&
      !receiverQualifies && receiverTree.complete;
    const binary=binaries.get(name);
    if (binary) {
      const packageName=name.slice(0,name.lastIndexOf('.'));
      if (binaryChainExact && packageName!==context.packageName && inaccessible) {
        results.push(...binaryProtectedItems(name,binary.members,context).filter(member=>!hidden.has(member.kind+':'+member.name))
          .map(member=>({...member,target,version:targetVersion,evidence,validateBinary:binary.validate})));
      }
      for (const member of binary.members) hidden.add(member.kind+':'+member.name);
      continue;
    }
    if (typeof item.uri !== 'string' || !item.uri.startsWith('file:')) {
      binaryChainExact=false;
      continue;
    }
    const location = destination(vscode,{uri:item.uri,range:item.selectionRange},false);
    const parent = location && await projectSource(vscode,project,location.uri);
    if (!parent) { binaryChainExact=false; continue; }
    const parentText = parent.getText();
    const owner = observedMemberOwner(parentText,location.range);
    if (!owner || owner.type.fqn !== name) { binaryChainExact=false; continue; }
    evidence.push({document:parent,version:parent.version});
    const protectedInaccessible = owner.source.packageName !== context.packageName && inaccessible;
    const matches = observedPrivateMembers(parentText,location.range,{...context,inherited:true,protectedInaccessible});
    results.push(...matches.filter(member => !hidden.has(member.kind + ':' + member.name))
      .map(member => ({...member,target:parent,version:parent.version,evidence})));
    for (const member of declaredNames(owner.type)) hidden.add(member);
  }
  return results;
}

function observedUnimportedMethod(text, indexed, context) {
  if (indexed?.kind !== 6 || !IDENTIFIER.test(indexed.name || '') ||
      !indexed.name.toLowerCase().startsWith(context.prefix.toLowerCase())) return;
  const span = locatedSpan(text,indexed.location?.range);
  const source = knownSourceTypes(text);
  if (!span || !source?.packageName || context.identifiers.has(source.packageName.split('.')[0])) return;
  const entry = source.types.find(({type,owners}) => !owners.length && type.fqn === indexed.containerName);
  if (!entry) return;
  const {type} = entry;
  const methods = type.methods.filter(method => !method.constructor && method.name === indexed.name &&
    method.start >= span.start && method.end <= span.end);
  if (methods.length !== 1) return;
  const ownerModifiers = typeModifiers(source.tokens,type);
  const memberModifiers = methods[0].modifiers;
  const samePackage = source.packageName === context.packageName;
  if (!ownerModifiers || !memberModifiers.includes('static') || memberModifiers.includes('private') ||
      (!samePackage && (!ownerModifiers.has('public') ||
        !(memberModifiers.includes('public') || type.kind === 'interface' && !memberModifiers.includes('protected'))))) return;
  const qualified = type.fqn + '.' + indexed.name;
  if (context.imports.has(qualified) || context.imports.has(type.fqn + '.*')) return;
  return {name:indexed.name,fqn:qualified,insert:qualified,cursorOffset:qualified.length,
    kind:'method',visibility:'Unimported static method',unimported:true};
}

const testSource = file => /(?:^|[\\/])src[\\/](?:test|testFixtures|integrationTest)[\\/]/i.test(file);

async function unimportedStaticCandidates(vscode, searchSymbols, project, document, context, cancellation) {
  const symbols = await requestLocations(vscode,token => searchSymbols({
    query:context.prefix + '*',projectName:project.name,sourceOnly:true,maxResults:MAX_RESULTS
  },token),cancellation);
  if (!Array.isArray(symbols)) return [];
  const names = new Map();
  const ambiguous = new Set();
  const isTest = testSource(document.uri.fsPath);
  for (const symbol of symbols.slice(0,MAX_RESULTS)) {
    if (cancellation.isCancellationRequested) return [];
    if (symbol.kind !== 6 || typeof symbol.location?.uri !== 'string') continue;
    const uri = vscode.Uri.parse(symbol.location.uri);
    if (!local(uri) || !path.relative(document.uri.fsPath,uri.fsPath) || !isTest && testSource(uri.fsPath)) continue;
    const target = await projectSource(vscode,project,uri);
    if (!target) continue;
    const candidate = observedUnimportedMethod(target.getText(),symbol,context);
    if (!candidate) continue;
    const previous = names.get(candidate.fqn);
    if (previous && path.relative(previous.target.uri.fsPath,target.uri.fsPath)) ambiguous.add(candidate.fqn);
    else names.set(candidate.fqn,{...candidate,target,version:target.version});
  }
  return [...names.values()].filter(item => !ambiguous.has(item.fqn));
}

async function projectSource(vscode, project, uri) {
  if (!local(uri) || !/\.java$/i.test(uri.fsPath) || !vscode.workspace.getWorkspaceFolder(uri) ||
      !project.sourceRoots.some(root => root.path && !root.unavailable && inside(root.path,uri.fsPath))) return;
  const target = await vscode.workspace.openTextDocument(uri).catch(() => undefined);
  if (target && !target.isClosed && target.languageId === 'java') return target;
}

function singleLocation(vscode, reply) {
  const rows = Array.isArray(reply) ? reply : reply ? [reply] : [];
  const locations = new Map();
  for (const row of rows) {
    const found = destination(vscode,row,false);
    if (!found) return;
    const key = path.normalize(found.uri.fsPath) + JSON.stringify(found.range);
    locations.set(key,found);
  }
  if (locations.size === 1) return locations.values().next().value;
}

async function privateMemberCandidates(vscode, java, requestHierarchy, project, document, text, context, cancellation) {
  const point = document.positionAt(context.receiverStart);
  const params = {textDocument:{uri:document.uri.toString()},position:{line:point.line,character:point.character}};
  const [declarationReply,typeReply] = await Promise.all(['declaration','type'].map(relation =>
    requestLocations(vscode,token => java.navigationLocations(relation,params,token),cancellation)));
  const declaration = singleLocation(vscode,declarationReply);
  const targetType = singleLocation(vscode,typeReply);
  if (!declaration || !targetType ||
      !path.relative(document.uri.fsPath,targetType.uri.fsPath) || cancellation.isCancellationRequested) return [];
  const sameDocument = !path.relative(document.uri.fsPath,declaration.uri.fsPath);
  const [target,receiverSource] = await Promise.all([
    projectSource(vscode,project,targetType.uri),sameDocument ? document : projectSource(vscode,project,declaration.uri)
  ]);
  if (!target || !receiverSource || cancellation.isCancellationRequested) return [];
  const receiverVersion = receiverSource.version;
  const receiver = observedReceiver(sameDocument ? text : receiverSource.getText(),declaration.range,context,sameDocument);
  if (!receiver) return [];
  const memberContext = {...context,receiverKind:receiver.kind,receiverType:receiver.fqn};
  const direct = observedPrivateMembers(target.getText(),targetType.range,memberContext)
    .map(member => ({...member,target,version:target.version}));
  const inherited = await inheritedCandidates(vscode,requestHierarchy,project,document,text,
    target,targetType.range,memberContext,cancellation,java).catch(error => {
    if (cancellation.isCancellationRequested) throw error;
    return [];
  });
  return [...direct,...inherited].map(member => ({...member,receiverSource,receiverVersion}));
}

async function privateTypeCandidates(vscode, searchSymbols, project, document, context, cancellation) {
  const variants = await requestLocations(vscode,token => searchSymbols({
    query:context.prefix + '*', projectName:project.name, sourceOnly:true, maxResults:MAX_RESULTS
  },token),cancellation);
  if (!Array.isArray(variants)) throw Error('JDT did not return an indexed Java type list.');
  const hits = new Map(), ambiguous = new Set();
  for (const indexed of variants.slice(0,MAX_RESULTS)) {
    if (cancellation.isCancellationRequested) return [];
    if (!TYPE_SYMBOLS.has(indexed?.kind) || typeof indexed.location?.uri !== 'string') continue;
    const target = await projectSource(vscode,project,vscode.Uri.parse(indexed.location.uri));
    if (!target) continue;
    const targetText = target.getText();
    const candidate = observedPackagePrivateType(targetText,indexed,context) ||
      (path.relative(document.uri.fsPath,target.uri.fsPath) && observedPrivateNestedType(targetText,indexed,context));
    if (!candidate) continue;
    const previous = hits.get(candidate.fqn);
    if (previous && path.relative(previous.target.uri.fsPath,target.uri.fsPath)) ambiguous.add(candidate.fqn);
    else hits.set(candidate.fqn,{...candidate,target,version:target.version,visibility:candidate.visibility || 'Package-private type',
      insert:candidate.fqn,cursorOffset:candidate.fqn.length});
  }
  return [...hits.values()].filter(item => !ambiguous.has(item.fqn));
}

function observedProjectType(text, indexed, context) {
  if (!TYPE_SYMBOLS.has(indexed?.kind) || typeof indexed.name !== 'string' ||
      !IDENTIFIER.test(indexed.name) || !indexed.name.toLowerCase().startsWith(context.prefix.toLowerCase())) return;
  const span = locatedSpan(text,indexed.location?.range);
  const source = knownSourceTypes(text);
  if (!span || !source?.packageName) return;
  const matching = source.types.filter(({type,owners}) => type.name === indexed.name &&
    type.start >= span.start && type.end <= span.end &&
    indexed.containerName === (owners.at(-1)?.fqn || source.packageName));
  if (matching.length !== 1) return;
  const {type,owners} = matching[0];
  const flags = typeModifiers(source.tokens,type);
  if (!flags || !fitsType(type.kind,flags,context) || flags.has('private') || flags.has('protected')) return;
  if (!flags.has('public') && source.packageName !== context.packageName && owners.length === 0) return;
  for (let i=0;i<owners.length;i++) {
    const owner = owners[i], ownerFlags = typeModifiers(source.tokens,owner);
    if (!ownerFlags || ownerFlags.has('private') || ownerFlags.has('protected') ||
        (!ownerFlags.has('public') && source.packageName !== context.packageName)) return;
  }
  const insert = type.fqn;
  return {name:type.name,fqn:type.fqn,kind:type.kind,visibility:'Project source',
    insert,cursorOffset:insert.length};
}

async function projectTypeCandidates(vscode, searchSymbols, project, document, context, cancellation) {
  const variants = await requestLocations(vscode,token => searchSymbols({
    query:context.prefix + '*',projectName:project.name,sourceOnly:true,maxResults:MAX_RESULTS
  },token),cancellation);
  if (!Array.isArray(variants)) throw Error('JDT did not return an indexed Java type list.');
  const hits = new Map(), ambiguous = new Set();
  for (const indexed of variants.slice(0,MAX_RESULTS)) {
    if (cancellation.isCancellationRequested) return [];
    if (!TYPE_SYMBOLS.has(indexed?.kind) || typeof indexed.location?.uri !== 'string') continue;
    const target = await projectSource(vscode,project,vscode.Uri.parse(indexed.location.uri));
    if (!target) continue;
    const candidate = observedProjectType(target.getText(),indexed,context);
    if (!candidate) continue;
    const previous = hits.get(candidate.fqn);
    if (previous && path.relative(previous.target.uri.fsPath,target.uri.fsPath)) ambiguous.add(candidate.fqn);
    else hits.set(candidate.fqn,{...candidate,target,version:target.version});
  }
  return [...hits.values()].filter(item => !ambiguous.has(item.fqn));
}

function registerSecondBasicCompletion(vscode, { java, searchSymbols, requestHierarchy }) {
  if (typeof searchSymbols !== 'function') throw Error('A JDT language-server symbol request is required.');

  let inlineRequest;
  // The choices of the shown list by their qualified names: Tab names one by what its row shows.
  const inlineChoices = new Map();
  const hasInlineProvider = typeof vscode.languages?.registerCompletionItemProvider === 'function';
  const clearInline = () => { inlineRequest = undefined; inlineChoices.clear(); };
  const currentInline = request => inlineRequest === request && vscode.workspace.isTrusted &&
    vscode.window.activeTextEditor === request.editor && !request.document.isClosed &&
    request.editor.document === request.document && request.document.version === request.version &&
    request.editor.selections.length === 1 && request.editor.selection.isEmpty &&
    samePoint(request.position, request.editor.selection.active);

  async function beginInline(stage) {
    const editor = vscode.window.activeTextEditor;
    const document = editor?.document;
    clearInline();
    if (!vscode.workspace.isTrusted || document?.languageId !== 'java' || document.isClosed ||
        !local(document.uri) || !vscode.workspace.getWorkspaceFolder(document.uri) ||
        editor.selections.length !== 1 || !editor.selection.isEmpty) return;
    const position = editor.selection.active;
    const text = document.getText();
    const offset = document.offsetAt(position);
    const type = typeCompletionContext(text,offset);
    const context = type || memberCompletionContext(text,offset) || staticMethodContext(text,offset);
    inlineRequest = { editor, document, position, version:document.version, text, context, stage };
    // The additional candidates come in the editor's own list. It opens only where none is open, and the one of the press before
    // is, or it says that there is nothing.
    await closeSuggestions(vscode);
    return vscode.commands.executeCommand('editor.action.triggerSuggest');
  }

  async function inlineCandidates(document, position, cancellation) {
    const request = inlineRequest;
    if (!request || request.document !== document || !samePoint(request.position,position) ||
        !request.context || !currentInline(request) || cancellation.isCancellationRequested) return [];
    const runtime = await java.start();
    if (runtime.state !== 'running' || !currentInline(request) || cancellation.isCancellationRequested) return [];
    let project = findProject(java,document);
    if (!project && java.workbench?.refresh) {
      await java.workbench.refresh({cancellation});
      if (!currentInline(request) || cancellation.isCancellationRequested) return [];
      project = findProject(java,document);
    }
    if (!project) return [];
    const context = request.context;
    const type = typeCompletionContext(request.text,document.offsetAt(position));
    const additional = context.kind === 'member' ?
      privateMemberCandidates(vscode,java,requestHierarchy,project,document,request.text,context,cancellation) :
      context.kind === 'staticMethod' ?
        unimportedStaticCandidates(vscode,searchSymbols,project,document,context,cancellation) :
        privateTypeCandidates(vscode,searchSymbols,project,document,context,cancellation);
    const candidates = await additional;
    if (request.stage >= 3 && type && !cancellation.isCancellationRequested) {
      candidates.push(...await projectTypeCandidates(vscode,searchSymbols,project,document,type,cancellation));
    }
    if (!currentInline(request) || cancellation.isCancellationRequested ||
        runtime.runtimeIdentity !== java.getState().runtimeIdentity) return [];
    const seen = new Set();
    inlineChoices.clear();
    return candidates.filter(item => {
      if (seen.has(item.fqn)) return false;
      seen.add(item.fqn);
      return true;
    }).slice(0,MAX_RESULTS).sort((a,b) => a.fqn.localeCompare(b.fqn)).map(item => {
      inlineChoices.set(item.fqn,{request,runtime,item});
      const kind = item.kind === 'method' ? vscode.CompletionItemKind?.Method :
        item.kind === 'field' ? vscode.CompletionItemKind?.Field : vscode.CompletionItemKind?.Class;
      const suggestion = new vscode.CompletionItem(item.name,kind);
      suggestion.detail = item.fqn;
      suggestion.documentation = item.visibility + (item.unimported || request.stage >= 3 && item.visibility === 'Project source' ?
        ' · inserts qualified name' : ' · access must be changed separately');
      suggestion.filterText = item.name;
      suggestion.sortText = 'zz_' + item.name;
      // Acceptance invokes a guarded edit. The list itself must not edit a stale
      // Java file before its command can recheck the source and binary index.
      suggestion.insertText = '';
      suggestion.range = new vscode.Range(position,position);
      suggestion.command = {command:ACCEPT_COMMAND,title:'Insert reviewed Java completion',arguments:[item.fqn]};
      return suggestion;
    });
  }

  async function acceptInline(name, mode) {
    const choice = inlineChoices.get(name);
    if (!choice) return;
    const {request,runtime,item:selected} = choice;
    const {editor,document,text,context,position} = request;
    const current = () => inlineRequest === request && vscode.workspace.isTrusted &&
      vscode.window.activeTextEditor === editor && editor.document === document && !document.isClosed &&
      document.getText() === text && editor.selections.length === 1 && editor.selection.isEmpty &&
      samePoint(position,editor.selection.active) && java.getState().runtimeIdentity === runtime.runtimeIdentity &&
      !selected.target.isClosed && (selected.target === document ? selected.target.getText() === text :
        selected.target.version === selected.version) &&
      !selected.evidence?.some(row => row.document.isClosed || row.document.version !== row.version) &&
      (!selected.receiverSource || (!selected.receiverSource.isClosed &&
        (selected.receiverSource === document ? selected.receiverSource.getText() === text :
          selected.receiverSource.version === selected.receiverVersion)));
    if (!current()) return;
    if (selected.validateBinary) {
      const indexCurrent = () => java.getState().indexGeneration === runtime.indexGeneration;
      if (!indexCurrent() || !await selected.validateBinary(findProject(java,document)).catch(() => false) ||
          !current() || !indexCurrent()) return;
    }
    // The editor names Tab only for this provider's focused item (desktop/java-completion-acceptance.cjs).
    // Enter inserts at the caret; Tab replaces the remainder of the identifier.
    const end = mode === 'tab' ? context.end : document.offsetAt(position);
    const range = new vscode.Range(document.positionAt(context.start),document.positionAt(end));
    const expected = text.slice(0,context.start) + selected.insert + text.slice(end);
    if (await editor.edit(edit => edit.replace(range,selected.insert),{undoStopBefore:true,undoStopAfter:true}) &&
        vscode.window.activeTextEditor === editor && document.getText() === expected) {
      const caret = document.positionAt(context.start + selected.cursorOffset);
      editor.selection = new vscode.Selection(caret,caret);
    }
    clearInline();
  }

  const inlineProvider = hasInlineProvider && vscode.languages.registerCompletionItemProvider(
    {scheme:'file',language:'java'}, {async provideCompletionItems(document,position,token) {
      try { return await inlineCandidates(document,position,token); }
      catch (error) {
        if (!token.isCancellationRequested && inlineRequest?.document === document)
          void vscode.window.showErrorMessage('Rocketbrain Java: ' + error.message);
        return [];
      }
    }});
  const accept = hasInlineProvider && vscode.commands.registerCommand(ACCEPT_COMMAND,acceptInline);

  async function run(projectWide = false) {
    const editor = vscode.window.activeTextEditor;
    const document = editor?.document;
    if (!vscode.workspace.isTrusted || document?.languageId !== 'java' || document.isClosed || !local(document.uri) ||
        !vscode.workspace.getWorkspaceFolder(document.uri) || editor.selections.length !== 1 || !editor.selection.isEmpty) return;
    const position = editor.selection.active;
    const version = document.version;
    const text = document.getText();
    const offset = document.offsetAt(position);
    const context = typeCompletionContext(text,offset) ||
      (!projectWide && (memberCompletionContext(text,offset) || staticMethodContext(text,offset)));
    if (!context) {
      void vscode.window.showInformationMessage(projectWide ?
        'Project-wide class completion is available after a Java type prefix in new, extends, implements or instanceof.' :
        'Type a Java type name, a qualified member or a static method call prefix.');
      return;
    }
    const member = context.kind === 'member', staticMethod = context.kind === 'staticMethod';
    await closeSuggestions(vscode);
    const runtime = await java.start();
    if (runtime.state !== 'running') throw Error('Start the independent Java language server before expanding completion.');
    const unchanged = () => vscode.workspace.isTrusted && vscode.window.activeTextEditor === editor && !document.isClosed &&
      version === document.version && editor.selections.length === 1 && editor.selection.isEmpty &&
      samePoint(position,editor.selection.active) && runtime.runtimeIdentity === java.getState().runtimeIdentity;
    if (!unchanged()) return;
    return vscode.window.withProgress({
      title:projectWide ? 'Find Project Java Types' : staticMethod ? 'Find Unimported Java Static Methods' :
        member ? 'Find Additional Java Members' : 'Find Additional Java Types',
      location:vscode.ProgressLocation.Notification,cancellable:true
    }, async (_progress,cancellation) => {
      let project = findProject(java,document);
      if (!project && java.workbench?.refresh) {
        await java.workbench.refresh({cancellation});
        if (!unchanged() || cancellation.isCancellationRequested) return;
        project = findProject(java,document);
      }
      if (!project) throw Error('Open an imported Java project before expanding completion.');
      const candidates = projectWide ? projectTypeCandidates(vscode,searchSymbols,project,document,context,cancellation) :
        staticMethod ? unimportedStaticCandidates(vscode,searchSymbols,project,document,context,cancellation) :
        member ? privateMemberCandidates(vscode,java,requestHierarchy,project,document,text,context,cancellation) :
          privateTypeCandidates(vscode,searchSymbols,project,document,context,cancellation);
      const matching = await candidates.catch(error => {
        if (!cancellation.isCancellationRequested) throw error;
      });
      if (!unchanged() || cancellation.isCancellationRequested) return;
      if (!matching.length) {
        void vscode.window.showInformationMessage(projectWide ? 'No indexed project source type matches that prefix.' :
          staticMethod ? 'No accessible unimported static method matches that prefix in this project.' :
          member ? 'No additional inaccessible Java member matches that prefix.' :
            'No additional inaccessible Java type matches that prefix in the imported project.');
        return;
      }
      matching.sort((a,b) => a.fqn.localeCompare(b.fqn));
      if (!projectWide && !member && !staticMethod) await vscode.commands.executeCommand('setContext',SECOND_PICKER_CONTEXT,true);
      let choice;
      try { choice = await vscode.window.showQuickPick(matching.map(item => ({
        label:item.name,description:item.fqn,
        detail:item.visibility + (projectWide || item.unimported ? ' · insert qualified name' :
          ' · access must be changed separately'),item
      })), {title:projectWide ? 'Project Java Types' : staticMethod ? 'Unimported Java Static Methods' :
        member ? 'Expanded Java Members' : 'Expanded Java Types',matchOnDescription:true},cancellation); }
      finally {
        if (!projectWide && !member && !staticMethod) await vscode.commands.executeCommand('setContext',SECOND_PICKER_CONTEXT,false);
      }
      const selected = choice?.item;
      const selectionIsCurrent=()=>selected && unchanged() && !cancellation.isCancellationRequested &&
        !selected.target.isClosed && selected.target.version === selected.version &&
        !selected.evidence?.some(item => item.document.isClosed || item.document.version !== item.version) &&
        (!selected.receiverSource || (!selected.receiverSource.isClosed && selected.receiverSource.version === selected.receiverVersion));
      if (!selectionIsCurrent()) return;
      if (selected.validateBinary) {
        const indexIsCurrent=()=>java.getState().indexGeneration===runtime.indexGeneration;
        if (!indexIsCurrent() || !await selected.validateBinary(findProject(java,document)).catch(()=>false) ||
          !selectionIsCurrent() || !indexIsCurrent()) return;
      }
      const range = new vscode.Range(document.positionAt(context.start),document.positionAt(context.end));
      const expected = text.slice(0,context.start) + selected.insert + text.slice(context.end);
      if (await editor.edit(edit => edit.replace(range,selected.insert),{undoStopBefore:true,undoStopAfter:true}) &&
          vscode.window.activeTextEditor === editor && document.getText() === expected) {
        const caret = document.positionAt(context.start + selected.cursorOffset);
        editor.selection = new vscode.Selection(caret,caret);
      }
    });
  }

  const second = vscode.commands.registerCommand(COMMAND, async () => {
    try { return hasInlineProvider ? await beginInline(2) : await run(); }
    catch (error) { void vscode.window.showErrorMessage('Rocketbrain Java: ' + error.message); }
  });
  const third = vscode.commands.registerCommand(THIRD_COMMAND, async () => {
    try {
      if (hasInlineProvider) return await beginInline(3);
      await vscode.commands.executeCommand('workbench.action.closeQuickOpen');
      return await run(true);
    } catch (error) { void vscode.window.showErrorMessage('Rocketbrain Java: ' + error.message); }
  });
  return {clearInline,dispose() { clearInline(); second?.dispose?.(); third?.dispose?.();
    accept?.dispose?.(); inlineProvider?.dispose?.(); }};
}

function registerBasicCompletionCycle(vscode, expanded) {
  let previous;
  const command = vscode.commands.registerCommand(BASIC_COMMAND, ({suggestionsVisible = false} = {}) => {
    const editor = vscode.window.activeTextEditor;
    const ready = editor?.document.languageId === 'java' && editor.selections.length === 1 && editor.selection.isEmpty;
    const context = ready && {editor,version:editor.document.version,position:editor.selection.active};
    const repeat = suggestionsVisible && context && previous?.editor === editor && previous.version === context.version &&
      samePoint(previous.position,context.position);
    const stage = repeat ? Math.min(previous.stage + 1,3) : 1;
    previous = context && {...context,stage};
    if (!repeat) expanded?.clearInline?.();
    return vscode.commands.executeCommand(stage === 1 ? 'editor.action.triggerSuggest' :
      stage === 2 ? COMMAND : THIRD_COMMAND);
  });
  const editorChanged = vscode.window.onDidChangeActiveTextEditor(() => { previous = undefined; expanded?.clearInline?.(); });
  const selectionChanged = vscode.window.onDidChangeTextEditorSelection(({textEditor,selections}) => {
    if (previous?.editor === textEditor && (selections.length !== 1 || !selections[0].isEmpty ||
        !samePoint(selections[0].active,previous.position))) previous = undefined;
  });
  return {dispose() { command.dispose(); editorChanged.dispose(); selectionChanged.dispose(); }};
}

module.exports = { BASIC_COMMAND, COMMAND, THIRD_COMMAND, ACCEPT_COMMAND, SECOND_PICKER_CONTEXT,
  memberCompletionContext, observedInstanceReceiver, observedPackagePrivateType, observedProjectType,
  observedPrivateMembers, observedPrivateNestedType, registerBasicCompletionCycle, registerSecondBasicCompletion, typeCompletionContext,
  exactAncestors, inheritedCandidates, staticMethodContext, observedUnimportedMethod };
