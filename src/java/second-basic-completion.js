'use strict';

const path = require('node:path');
const { lexJava, parseJavaTokens } = require('../spring/java');
const { destination, samePoint, requestLocations } = require('./navigation-symbols');

const COMMAND = 'rocketbrain.java.secondBasicCompletion';
const BASIC_COMMAND = 'rocketbrain.java.invokeBasicCompletion';
const TYPE_SYMBOLS = new Set([5,10,11,23]);
const TYPE_KEYWORDS = new Set(['class','enum','interface','record']);
const TYPE_CONTEXTS = new Set(['extends','implements','instanceof','new']);
const NON_RECEIVERS = new Set(['this','super','new','null','true','false','class','interface','record','enum']);
const DECLARATION_ENDS = new Set(['=', ';', ',', ')', '[']);
const MAX_SOURCE = 2 * 1024 * 1024;
const MAX_RESULTS = 80;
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

function observedPrivateMembers(text, target, context) {
  const span = locatedSpan(text,target);
  const source = knownSourceTypes(text);
  if (!span || !source) return [];
  const matching = source.types.filter(({type}) => span.start <= type.start && span.end >= type.end);
  if (matching.length !== 1) return [];
  const {type} = matching[0];
  if (context.receiverKind === 'static' && context.receiverType !== type.fqn) return [];
  const receiverKind = context.receiverKind || 'instance';
  function visibility(member) {
    const flags = member.modifiers;
    if (flags.includes('static') !== (receiverKind === 'static') || !IDENTIFIER.test(member.name) ||
        !member.name.toLowerCase().startsWith(context.prefix.toLowerCase())) return;
    if (flags.includes('private')) return 'Private';
    if (!flags.includes('public') && !flags.includes('protected') && type.kind !== 'interface' &&
        context.packageName !== undefined && source.packageName !== context.packageName) return 'Package-private';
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

async function privateMemberCandidates(vscode, java, project, document, text, context, cancellation) {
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
  const receiver = observedReceiver(sameDocument ? text : receiverSource.getText(),declaration.range,context,sameDocument);
  if (!receiver) return [];
  return observedPrivateMembers(target.getText(),targetType.range,{...context,receiverKind:receiver.kind,receiverType:receiver.fqn})
    .map(member => ({...member,target,version:target.version,receiverSource,receiverVersion:receiverSource.version}));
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

function registerSecondBasicCompletion(vscode, { java, searchSymbols }) {
  if (typeof searchSymbols !== 'function') throw Error('A JDT language-server symbol request is required.');

  async function run() {
    const editor = vscode.window.activeTextEditor;
    const document = editor?.document;
    if (!vscode.workspace.isTrusted || document?.languageId !== 'java' || document.isClosed || !local(document.uri) ||
        !vscode.workspace.getWorkspaceFolder(document.uri) || editor.selections.length !== 1 || !editor.selection.isEmpty) return;
    const position = editor.selection.active;
    const version = document.version;
    const text = document.getText();
    const offset = document.offsetAt(position);
    const context = typeCompletionContext(text,offset) || memberCompletionContext(text,offset);
    if (!context) {
      void vscode.window.showInformationMessage('Type a Java type-name prefix or a member prefix on a Java receiver.');
      return;
    }
    const member = context.kind === 'member';
    await vscode.commands.executeCommand('hideSuggestWidget');
    const runtime = await java.start();
    if (runtime.state !== 'running') throw Error('Start the independent Java language server before expanding completion.');
    const unchanged = () => vscode.workspace.isTrusted && vscode.window.activeTextEditor === editor && !document.isClosed &&
      version === document.version && editor.selections.length === 1 && editor.selection.isEmpty &&
      samePoint(position,editor.selection.active) && runtime.runtimeIdentity === java.getState().runtimeIdentity;
    if (!unchanged()) return;
    return vscode.window.withProgress({
      title:member ? 'Find Additional Java Members' : 'Find Additional Java Types',
      location:vscode.ProgressLocation.Notification,cancellable:true
    }, async (_progress,cancellation) => {
      let project = findProject(java,document);
      if (!project && java.workbench?.refresh) {
        await java.workbench.refresh({cancellation});
        if (!unchanged() || cancellation.isCancellationRequested) return;
        project = findProject(java,document);
      }
      if (!project) throw Error('Open an imported Java project before expanding completion.');
      const matching = await (member ? privateMemberCandidates(vscode,java,project,document,text,context,cancellation) :
        privateTypeCandidates(vscode,searchSymbols,project,document,context,cancellation)).catch(error => {
        if (!cancellation.isCancellationRequested) throw error;
      });
      if (!unchanged() || cancellation.isCancellationRequested) return;
      if (!matching.length) {
        void vscode.window.showInformationMessage(member ? 'No additional inaccessible Java member matches that prefix.' :
          'No additional inaccessible Java type matches that prefix in the imported project.');
        return;
      }
      matching.sort((a,b) => a.fqn.localeCompare(b.fqn));
      const choice = await vscode.window.showQuickPick(matching.map(item => ({
        label:item.name,description:item.fqn,detail:item.visibility + ' · access must be changed separately',item
      })), {title:member ? 'Expanded Java Members' : 'Expanded Java Types',matchOnDescription:true},cancellation);
      const selected = choice?.item;
      if (!selected || !unchanged() || cancellation.isCancellationRequested || selected.target.isClosed ||
          selected.target.version !== selected.version || selected.receiverSource &&
          (selected.receiverSource.isClosed || selected.receiverSource.version !== selected.receiverVersion)) return;
      const range = new vscode.Range(document.positionAt(context.start),document.positionAt(context.end));
      const expected = text.slice(0,context.start) + selected.insert + text.slice(context.end);
      if (await editor.edit(edit => edit.replace(range,selected.insert),{undoStopBefore:true,undoStopAfter:true}) &&
          vscode.window.activeTextEditor === editor && document.getText() === expected) {
        const caret = document.positionAt(context.start + selected.cursorOffset);
        editor.selection = new vscode.Selection(caret,caret);
      }
    });
  }

  return vscode.commands.registerCommand(COMMAND, async () => {
    try { return await run(); }
    catch (error) { void vscode.window.showErrorMessage('Rocketbrain Java: ' + error.message); }
  });
}

function registerBasicCompletionCycle(vscode) {
  let previous;
  const command = vscode.commands.registerCommand(BASIC_COMMAND, ({suggestionsVisible = false} = {}) => {
    const editor = vscode.window.activeTextEditor;
    const ready = editor?.document.languageId === 'java' && editor.selections.length === 1 && editor.selection.isEmpty;
    const context = ready && {editor,version:editor.document.version,position:editor.selection.active};
    const repeat = suggestionsVisible && context && previous?.editor === editor && previous.version === context.version &&
      samePoint(previous.position,context.position);
    previous = !repeat && context;
    return vscode.commands.executeCommand(repeat ? COMMAND : 'editor.action.triggerSuggest');
  });
  const editorChanged = vscode.window.onDidChangeActiveTextEditor(() => { previous = undefined; });
  const selectionChanged = vscode.window.onDidChangeTextEditorSelection(({textEditor,selections}) => {
    if (previous?.editor === textEditor && (selections.length !== 1 || !selections[0].isEmpty ||
        !samePoint(selections[0].active,previous.position))) previous = undefined;
  });
  return {dispose() { command.dispose(); editorChanged.dispose(); selectionChanged.dispose(); }};
}

module.exports = { BASIC_COMMAND, COMMAND, memberCompletionContext, observedInstanceReceiver, observedPackagePrivateType,
  observedPrivateMembers, observedPrivateNestedType, registerBasicCompletionCycle, registerSecondBasicCompletion, typeCompletionContext };
