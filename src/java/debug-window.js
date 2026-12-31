'use strict';

const { exceptionPolicy } = require('./debug-exceptions');
const { OWNER } = require('./run-process');

const JAVA_TYPE = /^(?:[$_\p{ID_Start}][$\p{ID_Continue}]*\.)*[$_\p{ID_Start}][$\p{ID_Continue}]*$/u;
const JAVA_FILE = /^[$_\p{ID_Continue}-]+\.(?:java|kt|kts|groovy|scala)$/u;
const REMEMBERED = 100, TEXT_SCHEME = 'rocketbrain-debug-text';
const escaped = name => name.replace(/\$/gu, '\\$');

// What the Run and Debug tool windows need from the Java side: the configuration of a run, the source of a line of a stack
// trace or of a class, and the classes whose exceptions stop the program.
function registerJavaDebugWindow(vscode, { java, workbench, debugTools, output, runs = () => null }) {
  // `others` are the sessions without a configuration.
  const owners = new Map(), others = new Map(), texts = new Map();
  let compared = 0;
  const run = (name, action) => vscode.commands.registerCommand('rocketbrain.java.debugWindow.' + name, async value => {
    if (!vscode.workspace.isTrusted) throw Error('Trust this workspace before using its Java runs.');
    try { return await action(value); }
    catch (error) { output?.appendLine?.(`Run and Debug windows: ${error.message}`); throw error; }
  });

  // A run that has ended still belongs to its configuration.
  const remember = session => {
    const id = session.configuration?.[OWNER] ?? workbench.runConfigurationForSession(session);
    if (!id) { others.set(session.id, session); if (others.size > REMEMBERED) others.delete(others.keys().next().value); return; }
    owners.set(session.id, id);
    if (owners.size > REMEMBERED) owners.delete(owners.keys().next().value);
  };
  const configuration = sessionId => {
    const id = owners.get(sessionId);
    return id && (runs()?.store.get(id) ?? workbench.listRunConfigurations().find(item => item.id === id));
  };

  // `type` is the binary name of a class and `line` a line of its file.
  async function source({ type, file, line } = {}) {
    if (typeof type !== 'string' || type.length > 500 || !JAVA_TYPE.test(type)) return undefined;
    const outer = type.slice(type.lastIndexOf('.') + 1).split('$')[0], name = typeof file === 'string' && JAVA_FILE.test(file) ? file : outer + '.java';
    const row = Number.isSafeInteger(line) && line > 0 ? line : 1, folder = type.includes('.') ? type.slice(0, type.lastIndexOf('.')).replaceAll('.', '/') + '/' : '';
    let uri;
    if (name.endsWith('.java') && java.getState().state === 'running') {
      const found = await java.executeWorkspaceCommand('vscode.java.resolveSourceUri', `${type}.call(${name}:${row})`).catch(() => undefined);
      if (typeof found === 'string' && found) uri = /^[a-z][a-z\d+.-]+:/iu.test(found) ? vscode.Uri.parse(found) : vscode.Uri.file(found);
    }
    // Without the engine, or for another language, a file of the workspace at the place of the package is the one.
    uri ??= (await vscode.workspace.findFiles('**/' + folder + name, '**/{node_modules,out,build,target,.git}/**', 2))[0];
    return uri && { uri, line: row };
  }
  async function open(target) {
    const found = await source(target);
    if (!found) return false;
    const document = await vscode.workspace.openTextDocument(found.uri), at = new vscode.Position(Math.min(found.line, document.lineCount) - 1, 0);
    await vscode.window.showTextDocument(document, { preview: true, selection: new vscode.Range(at, at) });
    return true;
  }
  async function openType(value) {
    const type = typeof value === 'string' ? value.replace(/<.*$/su, '').replace(/(?:\[\d*\])+$/u, '').trim() : '';
    const found = await source({ type });
    if (!found) return false;
    const document = await vscode.workspace.openTextDocument(found.uri), name = type.slice(type.lastIndexOf('.') + 1).split('$').at(-1);
    const declared = new RegExp(`\\b(?:class|interface|enum|record)\\s+${escaped(name)}\\b`, 'u').exec(document.getText());
    const at = document.positionAt(declared ? declared.index + declared[0].length - name.length : 0);
    await vscode.window.showTextDocument(document, { preview: true, selection: new vscode.Range(at, at) });
    return true;
  }

  // The workbench fills these windows; their views only need to exist.
  const empty = { getTreeItem: item => item, getChildren: () => [] };
  const subscriptions = [
    ...['run', 'debug', 'cover', 'services'].flatMap(kind => vscode.window.registerTreeDataProvider?.(`rocketbrain.java.${kind}Tool`, empty) ?? []),
    vscode.debug.onDidStartDebugSession(remember),
    run('configuration', sessionId => { const found = configuration(sessionId); return found && { id: found.id, name: found.name }; }),
    run('rerun', async ({ session, debug, coverage } = {}) => {
      const found = configuration(session);
      if (!found) return await runs()?.processes.rerun(others.get(session)) ?? false;
      if (runs()) void runs().runner.run(found.id, { debug: debug === true, ...coverage === true && { coverage: true } }).catch(error => vscode.window.showErrorMessage(error.message));
      else await vscode.commands.executeCommand(`rocketbrain.java.workbench.${debug ? 'debug' : 'run'}`, { id: found.id });
      return true;
    }),
    run('openFrame', open),
    run('openType', openType),
    // The classes that stop the program and what their hits do; without an argument they are only told.
    run('exceptions', async ({ only, filter, actions } = {}) => {
      if (actions) await debugTools.exceptions.act(actions);
      const policy = exceptionPolicy(debugTools.exceptions.get()), next = { ...policy };
      if (Array.isArray(only)) next.exceptionTypes = only;
      // Classes that may throw, and after a minus those that may not.
      if (typeof filter === 'string') {
        const names = filter.split(/[\s,]+/u).filter(Boolean);
        next.allowClasses = names.filter(name => !name.startsWith('-'));
        next.skipClasses = names.filter(name => name.startsWith('-') && name.length > 1).map(name => name.slice(1));
      }
      if (JSON.stringify(exceptionPolicy(next)) !== JSON.stringify(policy)) await debugTools.exceptions.update(next);
      return next.exceptionTypes;
    }),
    // How the values are shown, as far as the engine has to know it.
    run('views', told => debugTools.showValues(told)),
    run('locate', async ({ class: type, member } = {}) => {
      const found = await source({ type });
      if (!found) return undefined;
      const document = await vscode.workspace.openTextDocument(found.uri), text = document.getText();
      const name = escaped(type.slice(type.lastIndexOf('.') + 1).split('$').at(-1)), place = (typeof member === 'string' && /^[\w$]+$/u.test(member)
        && new RegExp(`[\\w>\\]]\\s+${escaped(member)}\\s*[(=;,]`, 'u').exec(text)) || new RegExp(`\\b(?:class|interface|enum|record)\\s+${name}\\b`, 'u').exec(text);
      return { uri: found.uri.toString(), line: place ? document.positionAt(place.index).line + 1 : 1 };
    }),
    vscode.workspace.registerTextDocumentContentProvider(TEXT_SCHEME, { provideTextDocumentContent: uri => texts.get(uri.path) ?? '' }),
    run('compare', async text => {
      const clipboard = await vscode.env.clipboard.readText(), key = ++compared;
      const side = (name, value) => { const uri = vscode.Uri.from({ scheme: TEXT_SCHEME, path: `/${key}/${name}` }); texts.set(uri.path, value); return uri; };
      for (const old of [...texts.keys()].slice(0, Math.max(0, texts.size - 18))) texts.delete(old);
      return vscode.commands.executeCommand('vscode.diff', side('Clipboard', clipboard), side('Selection', String(text)), 'Clipboard vs Selection');
    })
  ];
  return { open, openType, source, dispose() { for (const item of subscriptions) item.dispose(); owners.clear(); } };
}

module.exports = { registerJavaDebugWindow };
