'use strict';

const { analyzeJPA, continueJPA, mayHoldQuery, completionsAt, definitionsAt, compareCatalog } = require('./model');
const { createSourceIndex } = require('./source-index');
const { isPlainQualifiedCall } = require('../java/definition-position');

function derivedQueryHover(query) {
  const {predicateGroups,order,parameters} = query.derivedAnalysis || {};
  const lines = ['Spring Data source analysis · '+query.status, query.reason];
  if (predicateGroups?.length) {
    const predicate = predicateGroups.map(group => group.map(part =>
      part.path+' '+part.operator.toLowerCase().replaceAll('_',' ')+(part.ignoreCase === 'ALWAYS' ? ' (ignore case)' : '')
    ).join(' AND '));
    const grouped = predicate.length > 1 ? predicate.map(group => '('+group+')').join(' OR ') : predicate[0];
    lines.push('Predicate '+grouped);
    if (predicateGroups.flat().some(part => part.ignoreCase === 'WHEN_POSSIBLE')) lines.push('Ignore case on supported properties.');
  }
  if (order?.length) lines.push('Static order '+order.map(item => item.path+' '+item.direction).join(', '));
  if (parameters) {
    lines.push('Bindable arguments '+parameters.bindable.length+' declared, '+parameters.expected+' expected.');
    if (parameters.special.length) lines.push('Special parameters '+parameters.special.map(item => item.name+' ('+item.kind+')').join(', '));
  }
  return lines.join('\n');
}

function registerJPAFeatures(context, vscode, { catalog, output } = {}) {
  const channel = output || vscode.window.createOutputChannel('Rocketbrain JPA');
  const diagnostics = vscode.languages.createDiagnosticCollection('rocketbrain-jpa');
  const catalogDiagnostics = vscode.languages.createDiagnosticCollection('rocketbrain-jpa-catalog');
  const events = new vscode.EventEmitter();
  const subscriptions = [diagnostics, catalogDiagnostics, events];
  if (!output) subscriptions.push(channel);
  let model, pending, comparison, dirty = true, revision = 0, catalogEpoch = 0, catalogRequest = 0, disposed = false, timer;
  const config = () => vscode.workspace.getConfiguration('rocketbrain.jpa');
  const observer = require('./observer-vscode').registerObserver(context,vscode,channel,{source:()=>snapshot()});
  let providerSnapshotKey='';
  subscriptions.push(observer,observer.onDidChange(value=>{const key=value.state+':'+value.fetchedAt;if(key!==providerSnapshotKey){providerSnapshotKey=key;invalidate();}events.fire();}));
  const relationshipDiagram=require('./relationship-diagram-vscode').registerRelationshipDiagram(vscode,context,{
    source:()=>snapshot(),revision:()=>revision,getObserver:observer.snapshot,refreshObserver:observer.refresh,onChange:events.event
  });
  subscriptions.push(relationshipDiagram);
  const range = value => new vscode.Range(value.start.line, value.start.character, value.end.line, value.end.character);
  const sources = createSourceIndex(vscode, { mappingFiles: () => config().get('mappingFiles', []), changed: invalidate });
  subscriptions.push(sources);
  const shown = new Map(), edited = new Set(), forgetProblems = collection => { if (shown.delete(collection)) collection.clear(); };
  /** Tells the editor only of the files whose problems are others than before, and of the edited ones: their marks moved with the text. */
  function publish(items, collection, source) {
    const groups = new Map(), before = shown.get(collection), now = new Map();
    if (config().get('diagnostics.enabled', true)) for (const issue of items || []) {
      if (!issue.uri || !issue.range) continue;
      const severity = issue.severity === 'error' ? vscode.DiagnosticSeverity.Error : issue.severity === 'information' ? vscode.DiagnosticSeverity.Information : vscode.DiagnosticSeverity.Warning;
      const item = new vscode.Diagnostic(range(issue.range), issue.message || issue.reason || issue.code || 'JPA analysis finding', severity);
      item.source = source; item.code = issue.code;
      if (!groups.has(issue.uri)) groups.set(issue.uri, []);
      groups.get(issue.uri).push(item); now.set(issue.uri, (now.get(issue.uri) || '') + JSON.stringify([issue.range, item.message, severity, issue.code]));
    }
    for (const uri of before?.keys() || []) if (!groups.has(uri)) collection.delete(vscode.Uri.parse(uri));
    for (const [uri, values] of groups) if (before?.get(uri) !== now.get(uri) || edited.has(uri)) collection.set(vscode.Uri.parse(uri), values);
    shown.set(collection, now);
  }
  function forgetComparison() { catalogEpoch++; comparison = undefined; forgetProblems(catalogDiagnostics); }
  function invalidateCatalog() { forgetComparison(); if (!disposed) events.fire(); }
  // What the model was made from. An edit that cannot change what is in it leaves it as it is, and only the texts are exchanged.
  let made;
  const issuesOf = source => JSON.stringify([source.issues, source.mappingFilesComplete]);
  const isMade = source => made?.issues === issuesOf(source) && ['files', 'mappingFiles'].every(kind => made[kind].length === source[kind].length && source[kind].every((file, index) => file === made[kind][index]));
  async function analyze(source, before) {
    const packages = config().get('basePackages', []);
    const namingStrategy=config().get('namingStrategy',{});
    const providerProfile=require('./provider').providerProfileFromSnapshot(observer.snapshot());
    const options = { physicalNaming: config().get('physicalNaming', 'unknown'), basePackages: Array.isArray(packages) ? packages.filter(value => typeof value === 'string' && value.trim()) : [],mappingFilesComplete:source.mappingFilesComplete,namingStrategy:namingStrategy&&typeof namingStrategy==='object'&&!Array.isArray(namingStrategy)?namingStrategy:{},providerProfile };
    const settings = JSON.stringify([options, config().get('diagnostics.enabled', true), source.issues]);
    const sameMappings = made?.mappingFiles.length === source.mappingFiles.length && source.mappingFiles.every((file, index) => file === made.mappingFiles[index]);
    let next = model && sameMappings && made.settings === settings ? continueJPA(model, made.files, source.files) : undefined;
    const fresh = !next;
    if (fresh) {
      next = analyzeJPA(source.files, { ...options, mappingFiles: source.mappingFiles });
      next.issues.push(...source.issues);
      next.sourceCoverage = { files: source.files.length, mappingFiles:source.mappingFiles.length,complete: source.issues.length === 0 };
      if (source.issues.length) next.diagnostics = next.diagnostics.map(issue => ({ ...issue, severity: 'information', message: issue.message + ' (Partial source index; verify the project scope.)' }));
    }
    next.revision = before; next.indexedAt = new Date().toISOString();
    if (disposed) return;
    model = next; made = { settings, issues: issuesOf(source), files: source.files, mappingFiles: source.mappingFiles };
    // The marks may have moved also where the text is the old one again: a line that was cut and pasted has lost its mark.
    if (fresh || [...edited].some(uri => shown.get(diagnostics)?.has(uri))) publish(model.diagnostics, diagnostics, 'Rocketbrain JPA (source model)');
    edited.clear();
  }
  async function snapshot() {
    if (disposed) return model || analyzeJPA([]);
    if (pending) { await pending; return snapshot(); }
    const checks = sources.pending(); if (checks) { await checks; return snapshot(); }
    // Where not every change is told, the files are looked at again after some seconds. The same files leave everything as it is.
    const isEnabled = config().get('enabled', true), isLook = Boolean(model) && !dirty;
    if (isLook && !(isEnabled && sources.mayBeOld())) return model;
    let before = revision; dirty = false;
    pending = (async () => {
      if (isEnabled) {
        const source = await sources.read(); if (isLook && isMade(source)) return;
        // What holds the former model must see that no event told of this one.
        if (isLook && before === revision) before = ++revision;
        await analyze(source, before);
      } else { model = analyzeJPA([]); made = undefined; forgetProblems(diagnostics); }
      if (!disposed) invalidateCatalog();
    })();
    try { await pending; } catch (error) { dirty = true; throw error; } finally { pending = undefined; if (before !== revision) dirty = true; }
    return dirty && !disposed ? snapshot() : model || analyzeJPA([]);
  }
  /** The model is made again when somebody asks for it or when it stayed quiet for a moment; only then its listeners are told. */
  function invalidate() {
    if (disposed) return;
    revision++; dirty = true; forgetComparison(); clearTimeout(timer);
    timer = setTimeout(() => { void snapshot().catch(() => channel.appendLine('JPA source refresh failed.')); }, 250);
  }
  async function refresh() { sources.renew(); revision++; dirty = true; return snapshot(); }
  async function compareConnectedCatalog() {
    if (!vscode.workspace.isTrusted) throw new Error('Trust the workspace before comparing JPA with database metadata.');
    if (typeof catalog !== 'function') throw new Error('Connect to MySQL or MariaDB before comparing JPA mappings.');
    const source = await snapshot(), epoch = catalogEpoch, requestId = ++catalogRequest;
    const observed = await catalog();
    if (!vscode.workspace.isTrusted || disposed) throw new Error('The analysis context closed or is no longer trusted.');
    if (source !== model || dirty || epoch !== catalogEpoch || requestId !== catalogRequest) throw new Error('The source, connection or comparison changed during metadata inspection. Compare again.');
    comparison = { ...compareCatalog(source, observed), observedAt: new Date().toISOString(), database: observed.database, sourceRevision: source.revision, mode: 'explicit-read-only-catalog-comparison' };
    publish(comparison.mismatches, catalogDiagnostics, 'Rocketbrain JPA (catalog comparison)'); events.fire();
    return comparison;
  }
  const selector = [{ scheme: 'file', language: 'java' },{scheme:'file',language:'xml'}];
  /** The model says nothing about any other document, so nobody has to wait for it there. */
  const inModel = document => sources.isJava(document.uri) || sources.isMapping(document.uri);
  function mayComplete(document, position) {
    if (!sources.isJava(document.uri)) return sources.isMapping(document.uri);
    const file = sources.javaFile(document);
    return Boolean(file && mayHoldQuery(file, position));
  }
  subscriptions.push(vscode.languages.registerCompletionItemProvider(selector, {
    async provideCompletionItems(document, position, token) {
      if (!config().get('enabled', true) || !mayComplete(document, position)) return [];
      const current = await snapshot(); if (token.isCancellationRequested) return [];
      return completionsAt(current, document.uri.toString(), position).map(value => {
        const item = new vscode.CompletionItem(value.label, value.kind === 'entity' ? vscode.CompletionItemKind.Class : vscode.CompletionItemKind.Field);
        item.detail = value.detail; item.insertText = value.insertText || value.label;
        if (value.range) item.range = range(value.range);
        return item;
      });
    }
  }, '.'));
  subscriptions.push(vscode.languages.registerDefinitionProvider(selector, {
    async provideDefinition(document, position, token) {
      if (token.isCancellationRequested || !config().get('enabled', true) || isPlainQualifiedCall(document, position) || !inModel(document)) return [];
      const current = await snapshot(); if (token.isCancellationRequested) return [];
      return definitionsAt(current, document.uri.toString(), position).filter(item => item.uri && item.range).map(item => new vscode.Location(vscode.Uri.parse(item.uri), range(item.range)));
    }
  }));
  if(vscode.languages.registerHoverProvider)subscriptions.push(vscode.languages.registerHoverProvider(selector,{
    async provideHover(document,position,token){
      if(!config().get('enabled',true)||!inModel(document))return;
      const current=await snapshot();if(token?.isCancellationRequested)return;
      const offset=document.offsetAt(position),uri=document.uri.toString();
      const query=current.queries.find(q=>q.uri===uri&&q.range&&offset>=document.offsetAt(new vscode.Position(q.range.start.line,q.range.start.character))&&offset<=document.offsetAt(new vscode.Position(q.range.end.line,q.range.end.character)));
      if (query?.source === 'spring-data-derived') {
        const markdown = new vscode.MarkdownString();
        markdown.appendText(derivedQueryHover(query));
        return new vscode.Hover(markdown);
      }
      if(!query?.typeAnalysis)return;
      const types=query.typeAnalysis,lines=['JPQL source types: '+types.state];
      if(query.dynamicResolution?.state==='finite')lines.push('Possible query branches: '+query.dynamicResolution.alternatives+'; no runtime branch was selected.');
      const selections=types.selectionTypes||[];if(selections.length)lines.push('Results: '+selections.map(value=>value.javaType||value.kind||'unknown').join(', '));
      for(const parameter of types.parameters||[]){const symbolic=query.symbolicParameters?.find(item=>item.name===parameter.name);lines.push((symbolic?'SpEL '+(symbolic.expression||'argument'):'Parameter '+(parameter.name||'?'+parameter.position))+': '+(parameter.expectedTypes||[]).map(type=>typeof type==='string'?type:type.javaType||type.kind||'unknown').join(' / '));}
      const unknown=types.coverage?.unknown||[];if(unknown.length)lines.push('Unresolved: '+unknown.map(value=>typeof value==='string'?value:value.reason||value.message||'unsupported component').slice(0,5).join('; '));
      lines.push('Source analysis; complete provider/runtime query validity is a separate observation.');
      const markdown=new vscode.MarkdownString();markdown.appendText(lines.join('\n'));return new vscode.Hover(markdown);
    }
  }));
  const command = (name, action) => subscriptions.push(vscode.commands.registerCommand(name, async () => {
    try { return await action(); } catch (error) { channel.appendLine(error.message); await vscode.window.showErrorMessage(`Rocketbrain JPA: ${error.message}`); }
  }));
  command('rocketbrain.jpa.refresh', refresh);
  command('rocketbrain.jpa.analyze', async () => {
    const current = await snapshot(); channel.appendLine(`JPA source model: ${current.entities.length} entities, ${current.queries.length} queries, ${current.diagnostics.length} diagnostics. Unknown mappings are not catalog absence proofs.`); channel.show(true); return current;
  });
  command('rocketbrain.jpa.queryTypes',async()=>{
    const current=await snapshot(),queries=current.queries.filter(query=>query.typeAnalysis);
    const summary={totalQueries:current.queries.length,checked:queries.length,unchecked:current.queries.length-queries.length,known:queries.filter(q=>q.typeAnalysis.state==='known').length,invalid:queries.filter(q=>q.typeAnalysis.state==='invalid').length,unknown:queries.filter(q=>q.typeAnalysis.state==='unknown').length};
    channel.appendLine('JPQL source type analysis: '+JSON.stringify(summary)+'. Runtime/provider validity remains a separate observation.');channel.show(true);return {summary,queries};
  });
  command('rocketbrain.jpa.compareCatalog', async () => {
    const report = await compareConnectedCatalog(); channel.appendLine(`JPA catalog comparison: ${JSON.stringify(report.summary)}. Read-only observation at ${report.observedAt}.`); channel.show(true); return report;
  });
  command('rocketbrain.jpa.entities', async () => {
    const current = await snapshot();
    const selected = await vscode.window.showQuickPick(current.entities.map(entity => ({ label: entity.name, description: entity.fqn, detail: entity.table.physicalName || 'Physical table name unresolved', entity })), { title: 'JPA entities · source mappings', matchOnDescription: true, matchOnDetail: true });
    if (selected) await vscode.window.showTextDocument(vscode.Uri.parse(selected.entity.uri), { selection: range(selected.entity.range) });
  });
  // An event without a change of the text only says that the document has or has no unsaved edits.
  subscriptions.push(vscode.workspace.onDidChangeTextDocument(event => { if (event.contentChanges?.length !== 0 && (event.document.languageId === 'java'||event.document.languageId==='xml')) { edited.add(event.document.uri.toString()); invalidate(); } }),
    vscode.workspace.onDidChangeConfiguration(event => {
      if (event.affectsConfiguration('files.exclude')) { sources.renew(); invalidate(); } else if (event.affectsConfiguration('rocketbrain.jpa')) invalidate();
    }));
  void snapshot().catch(() => channel.appendLine('JPA source index could not initialize.'));
  return { snapshot, refresh, observer, relationshipDiagram, compareCatalog: compareConnectedCatalog, catalogComparison: () => comparison, invalidateCatalog, onDidChange: events.event, dispose() { disposed = true; clearTimeout(timer); for (const item of subscriptions) item.dispose(); } };
}

module.exports = { registerJPAFeatures };
