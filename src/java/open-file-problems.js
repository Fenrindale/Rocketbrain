'use strict';

const LIMIT = 50, LONGEST = 10000;

/**
 * Has the engine look at the open Java files once more. What it said about them before classes were generated stays otherwise: it tells the
 * problems of an open file only when that file changes. The files that are seen come first. A build waits for this so that whoever reads the
 * problems after it finds the right ones, but it doesn't fail with it, and it doesn't wait for longer than `longest`.
 */
async function tellOpenFilesAnew(vscode, server, longest = LONGEST) {
  // It follows every build, so only the files are asked for that have something to lose: an error of the compiler.
  const isWrong = uri => { const told = vscode.languages?.getDiagnostics?.(uri); return !told || told.some(item => item.source === 'Java' && item.severity === vscode.DiagnosticSeverity.Error); };
  const isJava = document => !document.isClosed && document.languageId === 'java' && document.uri.scheme === 'file' && isWrong(document.uri);
  const seen = (vscode.window.visibleTextEditors ?? []).map(editor => editor.document), documents = [...new Set([...seen, ...vscode.workspace.textDocuments])].filter(isJava).slice(0, LIMIT);
  let timer, isOver = false;
  const all = (async () => { for (const { uri } of documents) { if (isOver) return; await server.sendRequest('workspace/executeCommand', { command: 'java.project.refreshDiagnostics', arguments: [uri.toString(), 'thisFile', false] }); } })();
  await Promise.race([all.catch(() => {}), new Promise(resolve => { timer = setTimeout(resolve, longest); })]);
  isOver = true; clearTimeout(timer);
}

module.exports = { tellOpenFilesAnew };
