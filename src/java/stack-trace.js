'use strict';

// A line of a stack trace that came from elsewhere (Code | Analyze Stack Trace or Thread Dump…): no run says which module it belongs to.
// So every file that fits the name of the class counts, and the window lets the reader choose where there are several.

const { isOutput } = require('./usage-target');

const COMMAND = 'rocketbrain.java.stackTrace.places', MOST = 20, LEFT_OUT = '**/{node_modules,.git,.gradle}/**';
const TYPE = /^(?:[$_\p{ID_Start}][$\p{ID_Continue}]*\.)*[$_\p{ID_Start}][$\p{ID_Continue}]*$/u, FILE = /^[$_\p{ID_Continue}-]+\.(?:java|kt|kts|groovy|scala)$/u;
const FILE_PACKAGE = /^[ \t]*package[ \t]+([$\p{ID_Continue}.`]+)/mu;

/** The files that a frame may mean: the one the Java engine knows, which may stand in a library, and those of the project. */
async function placesOf(vscode, java, { type, file } = {}) {
  if (typeof type !== 'string' || type.length > 500 || !TYPE.test(type) || typeof file !== 'string' || file.length > 200 || !FILE.test(file)) return [];
  const { workspace, Uri } = vscode, inside = type.slice(0, Math.max(0, type.lastIndexOf('.'))), folder = inside && inside.replaceAll('.', '/') + '/', places = new Map(), isMade = uri => isOutput(workspace.asRelativePath(uri, false), inside);
  if (file.endsWith('.java') && java?.getState?.().state === 'running') {
    const found = await java.executeWorkspaceCommand('vscode.java.resolveSourceUri', `${type}.call(${file}:1)`).catch(() => undefined);
    if (typeof found === 'string' && found) { const uri = /^[a-z][a-z\d+.-]+:/iu.test(found) ? Uri.parse(found) : Uri.file(found); places.set(uri.toString(), uri); }
  }
  const near = folder ? (await workspace.findFiles(`**/${folder}${file}`, LEFT_OUT, MOST)).filter(uri => !isMade(uri)) : [];
  for (const uri of near) places.set(uri.toString(), uri);
  // Kotlin, Groovy and Scala need no folders for a package, and a class without one may stand in any. There the text tells it.
  if (!near.length && !(folder && file.endsWith('.java'))) for (const uri of await workspace.findFiles(`**/${file}`, LEFT_OUT, MOST)) {
    const text = await workspace.fs.readFile(uri).then(bytes => new TextDecoder().decode(bytes), () => undefined);
    if (text !== undefined && (FILE_PACKAGE.exec(text)?.[1].replaceAll('`', '') ?? '') === inside && !isMade(uri)) places.set(uri.toString(), uri);
  }
  const at = type.lastIndexOf('.') + 1;
  return [...places.values()].map(uri => {
    const isLibrary = uri.scheme !== 'file';
    return { uri: uri.toString(), label: type.slice(at), detail: inside && `(${inside})`, where: isLibrary ? uri.path.split('/').find(part => /\.(?:jar|jmod)$/u.test(part)) ?? '' : workspace.asRelativePath(uri).replaceAll('\\', '/'), isLibrary };
  });
}

function registerStackTrace(vscode, { java }) {
  return vscode.commands.registerCommand(COMMAND, async target => {
    if (!vscode.workspace.isTrusted) throw Error('Trust this workspace before opening the source of a stack trace.');
    return placesOf(vscode, java, target ?? undefined);
  });
}

module.exports = { COMMAND, registerStackTrace };
