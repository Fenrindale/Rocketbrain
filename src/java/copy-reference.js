'use strict';

const path = require('node:path');
const { lexJava } = require('../spring/java');
const { destination, localEvidence, requestLocations, samePoint } = require('./navigation-symbols');

const COMMAND = 'rocketbrain.java.copyReference';
const local = uri => uri?.scheme === 'file' && !uri.authority && !uri.query && !uri.fragment && path.isAbsolute(uri.fsPath);
const reference = (uri, position) => `${uri.fsPath}:${position.line + 1}`;

function symbolPoint(document, selection) {
  const text = document.getText();
  if (text.length > 2 * 1024 * 1024) return;
  const { tokens, issues } = lexJava(text);
  if (issues.length) return;
  const start = document.offsetAt(selection.start);
  const end = document.offsetAt(selection.end);
  const symbol = tokens.find(token => token.kind === 'id' && (start === end
    ? token.start <= start && start < token.end
    : token.start === start && token.end === end));
  if (symbol) return document.positionAt(symbol.start);
}

async function exactDeclaration(vscode, java, document, selection) {
  if (!vscode.workspace.isTrusted || document.languageId !== 'java' ||
      !vscode.workspace.getWorkspaceFolder(document.uri)) return;
  const runtime = java.getState();
  if (runtime.state !== 'running') return;
  const point = symbolPoint(document, selection);
  if (!point) return;
  const params = { textDocument: { uri: document.uri.toString() }, position: { line: point.line, character: point.character } };
  const raw = await requestLocations(vscode, token => java.navigationLocations('declaration', params, token), undefined, 2500);
  const returned = raw == null ? [] : Array.isArray(raw) ? raw : [raw];
  const locations = new Map();
  for (const item of returned) {
    const target = destination(vscode, item, false);
    if (!target) return;
    locations.set(target.uri.toString() + '|' + JSON.stringify(target.range), target);
  }
  if (locations.size !== 1) return;
  const { uri, range } = locations.values().next().value;
  const evidence = await localEvidence(vscode, uri);
  const source = await vscode.workspace.openTextDocument(uri);
  const live = await localEvidence(vscode, uri);
  const start = new vscode.Position(range.start.line, range.start.character);
  if (source.isClosed || evidence.disk !== live.disk || evidence.buffer !== live.buffer ||
      !samePoint(start, source.validatePosition(start)) || java.getState().runtimeIdentity !== runtime.runtimeIdentity) return;
  return reference(uri, start);
}

function createCopyReference(vscode, java) {
  return async () => {
    const editor = vscode.window.activeTextEditor;
    const document = editor?.document;
    if (!local(document?.uri) || document.isClosed || editor.selections.length !== 1) return;
    const { version } = document;
    const { selection } = editor;
    const symbol = await exactDeclaration(vscode, java, document, selection).catch(() => undefined);
    if (vscode.window.activeTextEditor !== editor || document.isClosed || version !== document.version ||
        editor.selections.length !== 1 || !samePoint(editor.selection.anchor, selection.anchor) ||
        !samePoint(editor.selection.active, selection.active)) return;
    const value = symbol ?? reference(document.uri, selection.start);
    await vscode.env.clipboard.writeText(value);
    return value;
  };
}

module.exports = { COMMAND, createCopyReference };
