'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { TextDecoder } = require('node:util');
const { lexJava, parseJavaFile, matching, rangeAt } = require('../spring/java');
const { isPlainQualifiedCall } = require('./definition-position');

const MAX_BYTES = 256 * 1024;
const IDENTIFIER = /^[$_\p{ID_Start}][$\p{ID_Continue}]*$/u;
const decoder = new TextDecoder('utf-8', { fatal: true });

function pathKey(file) {
  const ordinary = file.replace(/^\\\\\?\\/u, '');
  const normalized = path.normalize(ordinary);
  return process.platform === 'win32' ? normalized.toLowerCase() : normalized;
}

function noLinkedComponent(file) {
  const root = path.parse(file).root;
  let cursor = root;
  for (const part of file.slice(root.length).split(path.sep).filter(Boolean)) {
    cursor = path.join(cursor, part);
    if (fs.lstatSync(cursor).isSymbolicLink()) return false;
  }
  return true;
}

function physicalPathKey(file) {
  try { return pathKey(fs.realpathSync.native(file)); }
  catch { return pathKey(file); }
}

function physical(root, file, directory = false) {
  if (!path.isAbsolute(root) || !path.isAbsolute(file) ||
      /^(?:\\\\|\/\/)/u.test(root) || /^(?:\\\\|\/\/)/u.test(file)) return false;
  const resolvedRoot = path.resolve(root), resolvedFile = path.resolve(file);
  try {
    if (!noLinkedComponent(resolvedRoot) || !noLinkedComponent(resolvedFile)) return false;
    const stat = fs.lstatSync(resolvedFile, { bigint: true });
    if (stat.isSymbolicLink() || (directory ? !stat.isDirectory() : !stat.isFile())) return false;
    // Windows realpath expands 8.3 aliases such as RUNNER~1. Compare canonical
    // physical paths, after rejecting every link in the spelling we opened.
    const canonicalRoot = pathKey(fs.realpathSync.native(resolvedRoot));
    const canonicalFile = pathKey(fs.realpathSync.native(resolvedFile));
    const relative = path.relative(canonicalRoot, canonicalFile);
    if (relative === '..' || relative.startsWith('..' + path.sep) || path.isAbsolute(relative)) return false;
    const after = fs.lstatSync(resolvedFile, { bigint: true });
    return !after.isSymbolicLink() &&
      ['dev', 'ino', 'size', 'mtimeNs', 'ctimeNs'].every(field => after[field] === stat[field]);
  } catch { return false; }
}

function blockScope(tokens, before) {
  const blocks = [];
  for (let index = 0; index < before; index++) {
    if (tokens[index].text === '{') blocks.push(index);
    else if (tokens[index].text === '}') {
      if (!blocks.length) return;
      blocks.pop();
    }
  }
  return blocks;
}

function arity(tokens, open, close) {
  if (close === open + 1) return 0;
  let depth = 0, count = 1;
  for (let index = open + 1; index < close; index++) {
    const value = tokens[index].text;
    if (['(', '[', '{'].includes(value)) depth++;
    else if ([')', ']', '}'].includes(value)) { if (--depth < 0) return; }
    else if (['<', '>', ';'].includes(value)) return;
    else if (value === ',' && depth === 0) count++;
  }
  return depth === 0 ? count : undefined;
}

function provableArguments(tokens, open, close, parameters) {
  if (close === open + 1) return parameters.length === 0;
  const argumentsByComma = [];
  let first = open + 1;
  for (let index = first; index <= close; index++) {
    if (index === close || tokens[index].text === ',') {
      argumentsByComma.push(tokens.slice(first, index));
      first = index + 1;
    }
  }
  if (argumentsByComma.length !== parameters.length) return false;
  return argumentsByComma.every((argument, index) =>
    argument.length === 1 && argument[0].kind === 'string' &&
    parameters[index].type.name === 'java.lang.String');
}

function signature(text, method) {
  const start = text.lastIndexOf('\n', method.start - 1) + 1;
  let end = text.indexOf('\n', method.end);
  if (end < 0) end = text.length;
  const line = text.slice(start, end).trim();
  const head = line.slice(0, line.indexOf('{') < 0 ? line.length : line.indexOf('{')).trim();
  if (head.length > 240 || /[{};]/u.test(head) || !head.includes(method.name + '(')) return;
  return head;
}

function readPhysicalSource(root, file) {
  if (!physical(root, file) || path.extname(file).toLowerCase() !== '.java') return;
  try {
    const before = fs.statSync(file, { bigint: true });
    if (before.size > BigInt(MAX_BYTES)) return;
    const bytes = fs.readFileSync(file);
    const after = fs.statSync(file, { bigint: true });
    if (bytes.length !== Number(before.size) ||
        ['dev', 'ino', 'size', 'mtimeNs', 'ctimeNs'].some(field => before[field] !== after[field])) return;
    return decoder.decode(bytes);
  } catch { return; }
}

function localTarget(document, workspaceRoot, name, packageName, openDocuments) {
  const file = path.join(path.dirname(document.uri.fsPath), name + '.java');
  if (openDocuments.some(open => !open.isClosed && open.isDirty &&
      open.uri?.scheme === 'file' && physicalPathKey(open.uri.fsPath) === physicalPathKey(file))) return;
  const text = readPhysicalSource(workspaceRoot, file);
  if (!text) return;
  if (/\bimport\s+static\b/u.test(text)) return;
  const parsed = parseJavaFile({ text, uri: file });
  if (parsed.issues.length || parsed.imports[name] || parsed.wildcards.length ||
      parsed.packageName !== packageName || parsed.types.length !== 1 ||
      parsed.types[0].name !== name || parsed.types[0].kind !== 'class' ||
      parsed.types[0].superTypes.length) return;
  return { file, text, type: parsed.types[0] };
}

function declaresSourceType(tokens, name) {
  return tokens.some((token, index) =>
    ['class', 'interface', 'record', 'enum'].includes(token.text) &&
    tokens[index + 1]?.text === name);
}

function localClassDefinition(document, tokens, index, workspaceRoot, packageName, openDocuments) {
  const name = tokens[index];
  if (name?.kind !== 'id' || !IDENTIFIER.test(name.text) ||
      tokens[index - 1]?.text !== 'new' || tokens[index + 1]?.text !== '(' ||
      tokens[index + 2]?.text !== ')' || tokens[index + 3]?.text === '{') return;
  const target = localTarget(document, workspaceRoot, name.text, packageName, openDocuments);
  if (!target) return;
  const declarationPrefix = target.text.slice(target.text.lastIndexOf('\n', target.type.start - 1) + 1,
    target.type.start);
  const constructors = target.type.methods.filter(method => method.constructor);
  if (/\babstract\b/u.test(declarationPrefix) || constructors.length > 1 ||
      constructors.length === 1 && (constructors[0].parameters.length !== 0 ||
        constructors[0].modifiers.includes('private'))) return;
  return {
    file: target.file, owner: name.text, signature: 'class ' + name.text,
    range: rangeAt(target.text, target.type.start, target.type.end),
    sourceRange: rangeAt(document.getText(), name.start, name.end)
  };
}

function inspectLocalDefinition(document, position, workspaceRoot, cancellation, openDocuments = []) {
  if (cancellation?.isCancellationRequested || document?.isClosed ||
      document?.languageId !== 'java' || document?.uri?.scheme !== 'file' ||
      document.uri.authority || document.uri.query || document.uri.fragment ||
      !physical(workspaceRoot, workspaceRoot, true) ||
      !physical(workspaceRoot, document.uri.fsPath)) return;
  const version = document.version;
  const sourceText = document.getText();
  if (Buffer.byteLength(sourceText) > MAX_BYTES) return;
  const parsedSource = parseJavaFile({ text: sourceText, uri: document.uri.toString() });
  if (parsedSource.issues.length || parsedSource.types.length !== 1 ||
      parsedSource.wildcards.length) return;
  const { tokens, issues } = lexJava(sourceText);
  if (issues.length || tokens.some((part, index) =>
    part.text === 'import' && tokens[index + 1]?.text === 'static')) return;
  const offset = document.offsetAt(position);
  const methodIndex = tokens.findIndex(token => token.kind === 'id' && token.start <= offset && offset < token.end);
  const methodToken = tokens[methodIndex];
  if (!methodToken) return;
  if (tokens[methodIndex - 1]?.text === 'new') {
    if (parsedSource.imports[methodToken.text] || declaresSourceType(tokens, methodToken.text)) return;
    const result = localClassDefinition(document, tokens, methodIndex, workspaceRoot,
      parsedSource.packageName, openDocuments);
    if (!result || cancellation?.isCancellationRequested || document.isClosed ||
        document.version !== version) return;
    return result;
  }
  if (!isPlainQualifiedCall(document, position)) return;
  const receiver = tokens[methodIndex - 2];
  if (!methodToken || !receiver || tokens[methodIndex - 1]?.text !== '.' ||
      tokens[methodIndex + 1]?.text !== '(' || tokens[methodIndex - 3]?.text === '.' ||
      receiver.kind !== 'id' || !IDENTIFIER.test(receiver.text)) return;
  const occurrences = tokens.slice(0, methodIndex - 2)
    .flatMap((token, index) => token.kind === 'id' && token.text === receiver.text ? [index] : []);
  if (occurrences.length !== 1) return;
  const declaration = occurrences[0], type = tokens[declaration - 1];
  if (!type || type.kind !== 'id' || !IDENTIFIER.test(type.text) ||
      parsedSource.imports[type.text] || declaresSourceType(tokens, type.text) ||
      tokens[declaration + 1]?.text !== '=' || tokens[declaration + 2]?.text !== 'new' ||
      tokens[declaration + 3]?.text !== type.text || tokens[declaration + 4]?.text !== '(' ||
      tokens[declaration + 5]?.text !== ')' || tokens[declaration + 6]?.text !== ';') return;
  const declaredScope = blockScope(tokens, declaration), callScope = blockScope(tokens, methodIndex);
  if (!declaredScope || !callScope || declaredScope.length > callScope.length ||
      declaredScope.some((block, index) => callScope[index] !== block)) return;
  const close = matching(tokens, methodIndex + 1);
  const argumentCount = close < 0 ? undefined : arity(tokens, methodIndex + 1, close);
  if (argumentCount === undefined) return;
  const target = localTarget(document, workspaceRoot, type.text,
    parsedSource.packageName, openDocuments);
  if (!target) return;
  const methods = target.type.methods.filter(method => method.name === methodToken.text);
  if (methods.length !== 1 || methods[0].parameters.length !== argumentCount ||
      methods[0].parameters.some(parameter => parameter.type.name === 'java.lang.String') &&
        fs.existsSync(path.join(path.dirname(target.file), 'String.java')) ||
      !provableArguments(tokens, methodIndex + 1, close, methods[0].parameters) ||
      methods[0].constructor || methods[0].modifiers.includes('private') ||
      methods[0].parameters.some(parameter => parameter.type.raw.includes('...'))) return;
  const declarationSignature = signature(target.text, methods[0]);
  if (!declarationSignature || cancellation?.isCancellationRequested || document.isClosed ||
      document.version !== version) return;
  return {
    file: target.file, owner: type.text, signature: declarationSignature,
    range: rangeAt(target.text, methods[0].start, methods[0].end),
    sourceRange: rangeAt(sourceText, methodToken.start, methodToken.end)
  };
}

function registerLocalDefinitionHover(vscode, eligible) {
  if (typeof vscode.languages.registerHoverProvider !== 'function') return { dispose() {} };
  return vscode.languages.registerHoverProvider({ scheme: 'file', language: 'java' }, {
    provideHover(document, position, cancellation) {
      if (!eligible(document) ||
          cancellation?.isCancellationRequested || !vscode.workspace.isTrusted) return;
      const folder = vscode.workspace.getWorkspaceFolder(document.uri);
      const target = folder && inspectLocalDefinition(document, position, folder.uri.fsPath,
        cancellation, vscode.workspace.textDocuments);
      if (!target) return;
      const content = new vscode.MarkdownString();
      content.appendText(target.owner).appendMarkdown('\n').appendCodeblock(target.signature, 'java');
      const { start, end } = target.sourceRange;
      return new vscode.Hover([content], new vscode.Range(start.line, start.character, end.line, end.character));
    }
  });
}

module.exports = { inspectLocalDefinition, registerLocalDefinitionHover };
