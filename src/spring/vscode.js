'use strict';
const path = require('node:path');
const { analyzeSpring, springPlaces, placesAt, definitionsAt } = require('./model');
const { keepSources } = require('./kept-sources');
const { registerBeanGraph } = require('./bean-graph-vscode');
const { registerAutowiringFix } = require('./autowiring-fix-vscode');
const { isPlainQualifiedCall } = require('../java/definition-position');

function registerSemanticSpring(vscode, context, output) {
  const subscriptions = [], diagnosticCollection = vscode.languages.createDiagnosticCollection('rocketbrain-spring'), changes = new vscode.EventEmitter();
  subscriptions.push(diagnosticCollection, changes);
  let model = null, dirty = true, pending = null, revision = 0, timer, disposed = false;
  const analysisInputs = new WeakMap(), places = new WeakMap(), published = new Map(), edited = new Set();
  const sources = keepSources(vscode, certain => certain ? invalidate() : lookAgain());
  subscriptions.push(sources);
  const configuration = () => vscode.workspace.getConfiguration('rocketbrain.spring');
  const enabled = () => configuration().get('enabled', true);
  const range = value => new vscode.Range(value.start.line, value.start.character, value.end.line, value.end.character);
  /** Sets the problems of the files where they changed, and of an edited file: its marks moved with the text. */
  function publish(current) {
    const groups = new Map();
    if (configuration().get('diagnostics.enabled', true)) for (const item of current.diagnostics) {
      if (!groups.has(item.uri)) groups.set(item.uri, []); groups.get(item.uri).push(item);
    }
    for (const uri of [...published.keys()]) if (!groups.has(uri)) { diagnosticCollection.delete(vscode.Uri.parse(uri)); published.delete(uri); }
    for (const [uri, items] of groups) {
      const shown = JSON.stringify(items);
      if (published.get(uri) === shown && !edited.has(uri)) continue;
      diagnosticCollection.set(vscode.Uri.parse(uri), items.map(item => {
        const diagnostic = new vscode.Diagnostic(range(item.range), item.message, item.severity === 'information' ? vscode.DiagnosticSeverity.Information : vscode.DiagnosticSeverity.Warning);
        diagnostic.source = 'Rocketbrain Spring (local model)'; diagnostic.code = item.code;
        return diagnostic;
      }));
      published.set(uri, shown);
    }
    edited.clear();
  }
  const sameInputs = (left, right) => ['java', 'properties'].every(kind => left[kind].length === right[kind].length && left[kind].every((file, index) => file === right[kind][index])) &&
    JSON.stringify([left.options, left.messages]) === JSON.stringify([right.options, right.messages]);
  async function analyze() {
    // Of several that wait, the first one may already have begun the next analysis: the others wait for that one too.
    while (pending) await pending;
    // Where not every change is told, the files are looked at again after some seconds.
    if (disposed || !dirty && model && !(enabled() && sources.mayBeOld())) return model;
    let turn = revision; dirty = false;
    pending = (async () => {
      const kept = model && analysisInputs.get(model);
      if (!enabled()) { model = analyzeSpring([], [], {}); diagnosticCollection.clear(); published.clear(); if (kept) changes.fire(); return model; }
      const roots = configuration().get('configurationRoots', []).filter(value => typeof value === 'string' && value.trim());
      const { java, properties } = await sources.read(roots);
      const config = configuration(), truncated = java.issues.length || properties.issues.length;
      const options={ activeProfiles: config.get('activeProfiles', []), properties: config.get('properties', {}), basePackages: config.get('basePackages', []), closedWorld: !truncated && config.get('closedWorld', false), parameterNames: config.get('parameterNames', false) };
      const inputs = { java: java.files, properties: properties.files, options, messages: [...java.issues, ...properties.issues] };
      if (disposed) return model;
      const same = kept && sameInputs(kept, inputs);
      if (!same) {
        // The files can turn out to be others although no event was certain of it: what holds the former model must see that.
        if (model && model.revision === revision) turn = ++revision;
        model = analyzeSpring(java.files, properties.files,options);
        analysisInputs.set(model,inputs);
        model.issues.push(...inputs.messages.map(message => ({ message })));
        model.truncated = Boolean(truncated);
      }
      model.revision = turn;
      publish(model);
      if (!same) changes.fire();
      if (revision !== turn) dirty = true;
      return model;
    })();
    try { return await pending; } catch (error) { dirty = true; throw error; } finally { pending = null; }
  }
  function lookAgain() {
    dirty = true;
    if (!disposed) timer ??= setTimeout(() => { timer = undefined; void analyze().catch(error => output.appendLine(`Spring analysis: ${error.message}`)); }, 400);
  }
  function invalidate() { revision++; clearTimeout(timer); timer = undefined; lookAgain(); }
  /** What this file alone says about its injections and configuration fields. A place that is none of them needs no model. */
  function placesOf(document) {
    if (!sources.fits(document)) return { injections: [], bindings: [] };
    const file = sources.fileOf(document);
    if (!places.has(file)) places.set(file, springPlaces(file));
    return places.get(file);
  }
  const placeAt = (document, position) => placesAt(placesOf(document), document.uri.toString(), position);
  async function definitions(uri, position) { return definitionsAt(await analyze(), typeof uri === 'string' ? uri : uri.toString(), position); }
  subscriptions.push(vscode.languages.registerDefinitionProvider({ scheme: 'file', language: 'java' }, {
    async provideDefinition(document, position, token) {
      if (token.isCancellationRequested || isPlainQualifiedCall(document, position)) return [];
      const at = placeAt(document, position);
      if (!at.injections.length && !at.bindings.length) return [];
      const locations = await definitions(document.uri, position);
      return token.isCancellationRequested ? [] : locations.map(item => new vscode.Location(vscode.Uri.parse(item.uri), range(item.range)));
    }
  }));
  subscriptions.push(vscode.languages.registerHoverProvider({ scheme: 'file', language: 'java' }, {
    async provideHover(document, position, token) {
      if (!placeAt(document, position).injections.length) return null;
      const current = await analyze(); if (token.isCancellationRequested) return null;
      const contains = item => range(item).contains(position);
      const injection = current.injections.find(item => item.uri === document.uri.toString() && [item.range, item.valueRange, item.qualifierRange].filter(Boolean).some(contains));
      if (!injection) return null;
      const resolution = injection.resolution;
      const contents = new vscode.MarkdownString(); contents.isTrusted = false;
      contents.appendText(`Spring local model · ${resolution.state}\n`);
      if (resolution.kind === 'property' && resolution.state === 'resolved') contents.appendText(`Value: ${resolution.value}\n`);
      contents.appendText(resolution.reason || 'Resolved within the configured local model.');
      if (resolution.selected?.length) contents.appendText('\nBeans: ' + resolution.selected.map(id => current.beans.find(bean => bean.id === id)?.name).join(', '));
      return new vscode.Hover(contents, range(injection.valueRange || injection.qualifierRange || injection.range));
    }
  }));
  subscriptions.push(vscode.languages.registerWorkspaceSymbolProvider({
    async provideWorkspaceSymbols(query, token) { const current = await analyze(); if (token.isCancellationRequested) return []; const needle = query.replace(/^@?bean:?\s*/i, '').toLowerCase(); return current.beans.filter(bean => `${bean.name} ${bean.type}`.toLowerCase().includes(needle)).map(bean => new vscode.SymbolInformation(`Bean ${bean.name} · ${bean.state}`, vscode.SymbolKind.Object, bean.type, new vscode.Location(vscode.Uri.parse(bean.uri), range(bean.range)))); }
  }));
  subscriptions.push(vscode.commands.registerCommand('rocketbrain.spring.analyze', async () => { const current = await analyze(); vscode.window.showInformationMessage(`Spring local model: ${current.beans.filter(bean => bean.state === 'active').length} active Beans, ${current.beans.filter(bean => bean.state === 'unknown').length} conditional unknown, ${current.diagnostics.length} findings.`); return current; }));
  subscriptions.push(vscode.commands.registerCommand('rocketbrain.spring.refresh', () => refresh()));
  subscriptions.push(vscode.commands.registerCommand('rocketbrain.spring.beans', async () => {
    const current = await analyze();
    const selected = await vscode.window.showQuickPick(current.beans.map(bean => ({ label: bean.name, description: `${bean.state}${bean.primary ? ' · Primary' : ''}`, detail: `${bean.type} · ${vscode.workspace.asRelativePath(vscode.Uri.parse(bean.uri))}`, bean })), { title: 'Spring Beans · local source model', matchOnDescription: true, matchOnDetail: true });
    if (selected) await vscode.window.showTextDocument(vscode.Uri.parse(selected.bean.uri), { selection: range(selected.bean.range) });
  }));
  // A change without a change of the text tells only that the document was saved or marked as unsaved.
  subscriptions.push(vscode.workspace.onDidChangeTextDocument(({ document, contentChanges }) => { if (contentChanges.length && sources.concerns(document.uri)) { edited.add(document.uri.toString()); invalidate(); } }),
    vscode.workspace.onDidChangeConfiguration(event => { if (event.affectsConfiguration('rocketbrain.spring')) invalidate(); }));
  /** Asked for by the user: every file is searched and read again, also what no event told of. */
  const refresh = async () => { sources.forget(); invalidate(); return analyze(); };
  async function qualifierInputs(projectUri) {
    const folder=vscode.Uri.parse(projectUri), current=await analyze();
    const inputs=analysisInputs.get(current);
    if (!inputs||current.truncated||!enabled()||dirty||current.revision!==revision||
        folder.scheme!=='file'||!vscode.workspace.getWorkspaceFolder(folder)) return null;
    const scopedProperties=inputs.properties.filter(file=>{
      const absolute=vscode.Uri.parse(file.uri);
      const relative=path.relative(folder.fsPath,absolute.fsPath);
      return absolute.scheme==='file'&&relative!==''&&relative!=='..'&&!relative.startsWith('..'+path.sep)&&
        !path.isAbsolute(relative)&&!/(?:^|[\\/])src[\\/](?:test|testFixtures|integrationTest)[\\/]/iu.test(relative);
    });
    // VS Code returns configuration proxies. Materialize the JSON settings before attribution.
    return {scopedProperties,options:JSON.parse(JSON.stringify(inputs.options)),
      valid:()=>!disposed&&enabled()&&!dirty&&model===current&&revision===current.revision};
  }
  const beanGraph = registerBeanGraph(vscode,{analyze,refresh,enabled,revision:() => revision,
    matchesSource:(model,uri,text) => analysisInputs.get(model)?.java.find(file => file.uri === uri)?.text === text});
  const autowiring=registerAutowiringFix(vscode,{analyze,refresh,enabled,inputsFor:model=>analysisInputs.get(model),injectionsIn:document=>placesOf(document).injections,output});
  subscriptions.push(beanGraph,autowiring);
  invalidate();
  return { analyze, snapshot: () => model, onDidChange: changes.event, definitions, refresh, beanGraph,autowiring,qualifierInputs,
    dispose() { disposed = true; clearTimeout(timer); for (const item of subscriptions) item.dispose(); } };
}

module.exports = { registerSemanticSpring };
