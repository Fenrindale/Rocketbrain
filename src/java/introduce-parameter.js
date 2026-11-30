'use strict';

const path = require('node:path');
const { lexJava, parseJavaTokens, matching, rangeAt } = require('../spring/java');
const { scalar, selectedMethod } = require('./change-signature');
const { selectedExtraction } = require('./extraction-actions');
const { validIdentifier } = require('./file-templates');

const COMMAND = 'rocketbrain.java.introduceParameter';
const TITLE = 'Introduce Java Parameter';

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

function buildIntroduceParameter(text, uri, selection, name, indent) {
  if (!validIdentifier(name)) throw Error('Enter a Java parameter name.');
  if (!/^(\t| {1,16})$/u.test(indent)) throw Error('Use the current Java editor indentation.');
  const target = targetForLiteral(text,uri,selection);
  if (target.parameters.some(parameter => parameter.name === name) ||
      target.bodyTokens.some(token => token.kind === 'id' && token.text === name)) {
    throw Error('The Java parameter name conflicts with an existing name in this method.');
  }
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const base = target.prefix;
  const args = [...target.parameters.map(parameter => parameter.name),target.literal.text];
  const header = text.slice(target.from,target.brace);
  const forwarding = header + '{' + eol + base + indent + 'return ' + target.name + '(' + args.join(', ') + ');' +
    eol + base + '}';
  const expanded = text.slice(target.from,target.paramsEnd) + (target.parameters.length ? ', ' : '') + target.type + ' ' + name +
    text.slice(target.paramsEnd,target.literal.start) + name + text.slice(target.literal.end,target.to);
  const replacement = forwarding + eol + eol + base + expanded;
  return {
    target,name,uri,source:text.slice(0,target.from) + replacement + text.slice(target.to),
    edit:{range:rangeAt(text,target.from,target.to),newText:replacement}
  };
}

function verifyIntroducedParameter(before,draft,after) {
  const known = report => !report?.errors?.length && ['methods','calls','methodReferences','lambdas'].every(key => Array.isArray(report?.[key]));
  if (!known(before) || !known(after)) {
    throw Error('Javac could not attribute both the original and introduced parameter.');
  }
  const choose = report => report.methods.filter(method => method.uri === draft.uri && method.owner === draft.target.owner &&
    method.name === draft.target.name && !method.constructor);
  const existing = choose(before);
  const proposed = choose(after);
  const old = existing[0];
  const wrapper = proposed.find(method => method.key === old?.key);
  const expanded = proposed.find(method => method.key !== old?.key);
  const parameter = expanded?.parameters.at(-1);
  const formal = method => method.parameters.map(item => [item.name,item.type,item.erasure]);
  const same = (left,right) => JSON.stringify(left) === JSON.stringify(right);
  if (existing.length !== 1 || proposed.length !== 2 || !wrapper || !expanded || !parameter ||
      wrapper.returnType !== old.returnType || expanded.returnType !== old.returnType ||
      !same(wrapper.modifiers,old.modifiers) || !same(expanded.modifiers,old.modifiers) ||
      !same(formal(wrapper),formal(old)) || !same(formal(expanded).slice(0,-1),formal(old)) ||
      parameter.name !== draft.name || parameter.erasure !== draft.target.type || !parameter.used) {
    throw Error('Javac could not verify the original signature and the new trailing parameter.');
  }
  const isOldBody = item => item.uri === draft.uri && item.enclosingKey === old.key;
  const delegate = after.calls.filter(isOldBody);
  if (delegate.length !== 1 || delegate[0].methodKey !== expanded.key || delegate[0].resultType !== old.returnType) {
    throw Error('Javac did not bind the forwarding call to the introduced-parameter overload.');
  }
  function signatures(rows, translate) {
    return rows.map(item => JSON.stringify([
      item.uri,translate && isOldBody(item) ? expanded.key : item.enclosingKey,
      item.methodKey,item.resultType,item.targetType,item.constructor
    ])).sort();
  }
  if (!same(signatures(before.calls,true),signatures(after.calls.filter(item => !isOldBody(item)),false)) ||
      !same(signatures(before.methodReferences,true),signatures(after.methodReferences,false)) ||
      !same(signatures(before.lambdas,true),signatures(after.lambdas,false))) {
    throw Error('The new overload changes an existing Java call, method reference or lambda binding.');
  }
  return { original:old.key, expanded:expanded.key, parameter:parameter.name };
}

function registerIntroduceParameter(vscode,{
  java,assertReady,projects,findProject,classSources,classpaths,compile,assertUnchangedSourceSnapshots,operation
}) {
  const saved = document => document?.languageId === 'java' && !document.isClosed && !document.isDirty &&
    document.uri?.scheme === 'file' && vscode.workspace.getWorkspaceFolder(document.uri);
  const normalize = text => text.replace(/\r\n/g,'\n');
  let disposed = false;
  async function prepare(document,range,name,indent,cancellation) {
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
    const selection = { start:document.offsetAt(range.start),end:document.offsetAt(range.end) };
    const draft = buildIntroduceParameter(text,current.uri,selection,name,indent);
    const before = await compile(state,project,sources.map(file => file === current ? {...file,text} : file),undefined,
      cancellation,{errorTitle:'Compile the original Java source before introducing a parameter: '});
    anchored(cancellation);
    const after = await compile(state,project,sources.map(file => file === current ? {...file,text:draft.source} : file),undefined,
      cancellation,{errorTitle:'The introduced parameter would fail Java compiler analysis: '});
    if (before.classpathFingerprint !== after.classpathFingerprint) throw Error('The Java classpath changed during analysis.');
    const proof = verifyIntroducedParameter(before,draft,after);
    const originals = new Map(sources.map(file => [file.uri,file.sha]));
    anchored(cancellation);
    const reviewed = await java.refactoring.previewWorkspaceEdit({documentChanges:[{
      textDocument:{uri:current.uri,version},edits:[draft.edit]
    }]},{
      title:TITLE + ' · ' + name,kind:'refactor.extract.parameter',anchorDocument:document,cancellation,
      warnings:['The original method signature stays available and passes the selected literal to the private overload. The selected return is the only replacement.'],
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
    try {
      const { document,range } = await selectedExtraction(vscode,anchor);
      if (!saved(document) || !range) throw Error('Select a literal in a saved Java source file.');
      const version = document.version;
      const editor = vscode.window.activeTextEditor;
      const size = Number(editor?.options.tabSize);
      const indent = editor?.options.insertSpaces === false ? '\t' : ' '.repeat(Number.isInteger(size) && size >= 1 && size <= 16 ? size : 4);
      const name = await vscode.window.showInputBox({
        title:TITLE,prompt:'Name the parameter for the selected return literal.',value:'value',
        validateInput:value => validIdentifier(value) ? undefined : 'Enter a Java parameter name.'
      });
      if (name === undefined) return;
      if (disposed || document.version !== version) throw Error('The Java source changed while naming the parameter.');
      const plan = await operation('Verify Java Introduce Parameter',token => prepare(document,range,name,indent,token));
      return await java.refactoring.review(plan);
    } catch (error) {
      if (!disposed) void vscode.window.showErrorMessage('Rocketbrain Java: ' + error.message);
    }
  });
  return { prepare,dispose(){ disposed = true; subscription.dispose(); } };
}

module.exports = { COMMAND, buildIntroduceParameter, registerIntroduceParameter, verifyIntroducedParameter };
