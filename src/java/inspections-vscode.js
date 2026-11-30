'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { inspectionProfiles,inspectionProfile,namedInspectionProfile,RULES } = require('./inspection-profiles');
const { inspectSources } = require('./inspection-analysis');
const { compilerRules, inspectCompilerRule } = require('./named-compiler-inspection');
const { registerQualityReport } = require('./quality-gate-vscode');
const { inside } = require('./workbench-model');

const COMMANDS = Object.freeze({
  inspect:'rocketbrain.java.inspectProject',
  byName:'rocketbrain.java.runInspectionByName',
  duplicates:'rocketbrain.java.findJavaDuplicates',
  clear:'rocketbrain.java.clearProjectInspections'
});
const LIMIT_FILES = 500;
const LIMIT_BYTES = 16 * 1024 * 1024;
const LIMIT_FILE = 512 * 1024;
const EXCLUDE = '**/{.git,.idea,.gradle,.metadata,build,target,out,bin,dist,node_modules}/**';
const standardLabel = 'Rocketbrain Java Inspections';
const hash = input => createHash('sha256').update(input).digest('hex');
const key = uri => process.platform === 'win32' ? uri.fsPath.toLowerCase() : uri.fsPath;

function local(uri) {
  return uri?.scheme === 'file' && !uri.authority && !uri.query && !uri.fragment && path.isAbsolute(uri.fsPath);
}

function maskIncludes(fileMasks) {
  if (typeof fileMasks !== 'string' || !fileMasks.trim() || fileMasks.length > 1200) {
    throw Error('Enter up to 12 comma-separated Java file masks.');
  }
  const patterns = fileMasks.split(',').map(value => value.trim());
  if (patterns.some(value => !value)) throw Error('Enter a file mask between each comma.');
  const include=patterns.map(value => value.includes('/') ? value : '**/' + value);
  return inspectionProfile({ name:'Java file masks',include }).include;
}

async function readSource(uri) {
  const file = uri.fsPath;
  const stat = await fs.lstat(file);
  if (!stat.isFile() || stat.isSymbolicLink() || path.relative(file,await fs.realpath(file))) {
    throw Error('Linked or unavailable Java source');
  }
  if (stat.size > LIMIT_FILE) throw Error('Java source exceeds 512 KiB');
  const bytes = await fs.readFile(file);
  if (bytes.length > LIMIT_FILE) throw Error('Java source grew beyond 512 KiB');
  const text = new TextDecoder('utf-8',{ fatal:true }).decode(bytes);
  return { uri:uri.toString(),text,bytes:bytes.length,sha:hash(bytes) };
}

function registerJavaInspections(context,vscode,{ java } = {}) {
  const quality=registerQualityReport(vscode);
  const diagnostics = vscode.languages.createDiagnosticCollection('rocketbrain-java-inspections');
  const active = new Set();
  const compiledReports = new WeakMap();
  const validation = new WeakMap();
  let serial = 0, disposed = false, disposal;
  const severity = name => vscode.DiagnosticSeverity[
    { error:'Error',warning:'Warning',information:'Information',hint:'Hint' }[name]];

  function assertReady(cancellation) {
    if (!vscode.workspace.isTrusted || disposed) throw Error('Trust the workspace before inspecting its Java sources.');
    if (cancellation?.isCancellationRequested) throw Error('Java inspection cancelled.');
  }

  function profiles(uri) {
    return inspectionProfiles(vscode.workspace.getConfiguration('rocketbrain.java',uri).get('inspectionProfiles',[]));
  }

  function foldersFor(uri) {
    const folders = (vscode.workspace.workspaceFolders || []).filter(folder => local(folder.uri));
    const selected = uri ? folders.filter(folder => !path.relative(folder.uri.fsPath,uri.fsPath)) : folders;
    if (!selected.length) throw Error('Open a local workspace folder to inspect saved Java source.');
    return selected;
  }

  function dirty(uri) {
    return (vscode.workspace.textDocuments || []).some(document => local(document.uri) &&
      key(document.uri) === key(uri) && document.isDirty);
  }

  async function collect(folders,profile,cancellation,fileUri) {
    const uris = new Map();
    if (fileUri) {
      if (!local(fileUri) || !fileUri.fsPath.toLowerCase().endsWith('.java') ||
          !folders.some(folder => inside(folder.uri.fsPath,fileUri.fsPath) &&
            profile.matches(path.relative(folder.uri.fsPath,fileUri.fsPath)))) {
        throw Error('Choose a Java file in the selected inspection scope.');
      }
      uris.set(key(fileUri),fileUri);
    }
    for (const folder of fileUri ? [] : folders) {
      for (const pattern of profile.include) {
        assertReady(cancellation);
        const matches = await vscode.workspace.findFiles(new vscode.RelativePattern(folder,pattern),EXCLUDE,LIMIT_FILES + 1,cancellation);
        if (matches.length > LIMIT_FILES) throw Error('This Java include scope has more than 500 files. Choose a narrower profile.');
        for (const uri of matches) {
          if (!local(uri) || !uri.fsPath.toLowerCase().endsWith('.java') ||
              !inside(folder.uri.fsPath,uri.fsPath) || !profile.matches(path.relative(folder.uri.fsPath,uri.fsPath))) continue;
          uris.set(key(uri),uri);
        }
        if (uris.size > LIMIT_FILES) throw Error('Inspect at most 500 saved Java files in one scope.');
      }
    }
    let total = 0;
    const files = [], skipped = [];
    for (const uri of [...uris.values()].sort((a,b) => a.fsPath.localeCompare(b.fsPath))) {
      assertReady(cancellation);
      if (dirty(uri)) {
        skipped.push({ uri:uri.toString(),reason:'Save this Java editor to inspect it.' });
        continue;
      }
      let file;
      try { file = await readSource(uri); }
      catch (error) {
        const reason = error.message.startsWith('Java source') ? error.message : 'Unavailable or non-UTF-8 Java source';
        skipped.push({ uri:uri.toString(),reason });
        continue;
      }
      total += file.bytes;
      if (total > LIMIT_BYTES) throw Error('This Java scope exceeds 16 MiB. Choose a narrower profile.');
      files.push(file);
    }
    return { files,skipped };
  }

  async function validateReadback(files,cancellation) {
    for (const file of files) {
      assertReady(cancellation);
      const uri = vscode.Uri.parse(file.uri);
      const latest = await readSource(uri).catch(() => null);
      if (!latest || latest.sha !== file.sha || dirty(uri) || !vscode.workspace.getWorkspaceFolder(uri)) {
        throw Error('A selected Java source changed during inspection. Run the profile again.');
      }
    }
  }

  function toRange(value) {
    return new vscode.Range(value.start.line,value.start.character,value.end.line,value.end.character);
  }

  function publish(result,ruleId,files) {
    const byUri = new Map();
    for (const finding of result.findings) {
      const item = new vscode.Diagnostic(toRange(finding.range),finding.message,severity(finding.severity));
      item.source = standardLabel;
      item.code = finding.id;
      if (!byUri.has(finding.uri)) byUri.set(finding.uri,[]);
      byUri.get(finding.uri).push(item);
    }
    if (ruleId === undefined) {
      diagnostics.clear();
      diagnostics.set([...byUri].map(([uri,items]) => [vscode.Uri.parse(uri),items]));
      return;
    }
    diagnostics.set(files.map(file => {
      const uri = vscode.Uri.parse(file.uri);
      const retained = (diagnostics.get(uri) || []).filter(item => item.code !== ruleId);
      return [uri,[...retained,...(byUri.get(file.uri) || [])]];
    }));
  }

  async function scan({ profileName = 'Java workspace',folderUri,duplicates = true,publishDiagnostics = true,
    mode,cancellation,ruleId,fileUri,fileMasks } = {}) {
    assertReady(cancellation);
    if (folderUri && !local(folderUri)) throw Error('Choose an open local Java workspace folder.');
    const folders = foldersFor(folderUri);
    const compilerRule = java && Object.hasOwn(compilerRules,ruleId) ? compilerRules[ruleId] : undefined;
    const chosen = compilerRule ? inspectionProfile({ name:compilerRule.label }) :
      ruleId === undefined ? profiles(folderUri).find(profile => profile.name === profileName) : namedInspectionProfile(ruleId);
    if (!chosen) throw Error('The selected Java inspection profile no longer exists.');
    if (fileMasks !== undefined && (fileUri || ruleId === undefined)) {
      throw Error('File masks apply when running a named Java inspection across a workspace scope.');
    }
    const include=fileMasks===undefined?chosen.include:maskIncludes(fileMasks);
    const profile = mode || fileMasks!==undefined ?
      inspectionProfile({ ...chosen,include,duplicateMode:mode??chosen.duplicateMode }) : chosen;
    const ticket = ++serial;
    const { files,skipped } = await collect(folders,profile,cancellation,fileUri);
    assertReady(cancellation);
    const compiler = compilerRule && await inspectCompilerRule({ files,ruleId,java,uriFromString:value => vscode.Uri.parse(value),
      storagePath:context.globalStorageUri?.fsPath,cancellation,assertReady });
    const inspected = compiler ? { findings:compiler.findings,skipped:compiler.skipped,scannedFiles:compiler.analyzed.length } :
      inspectSources(files,profile,{ duplicates:duplicates && ruleId === undefined });
    await validateReadback(files,cancellation);
    assertReady(cancellation);
    if (ticket !== serial) throw Error('Java inspection results were superseded. Run the profile again.');
    const result = { ...inspected,profile:profile.name,scope:fileUri ? [path.basename(fileUri.fsPath)] : folders.map(folder => folder.name),
      ...(fileMasks===undefined?{}:{fileMasks:include}),
      skipped:[...skipped,...inspected.skipped] };
    compiledReports.set(result,new Map(files.map(file => [file.uri,file.sha])));
    if (compiler) validation.set(result,async () => { await validateReadback(files); compiler.validate(); });
    if (publishDiagnostics) publish(result,ruleId,files);
    return result;
  }

  async function reveal(report,item) {
    assertReady();
    await validation.get(report)?.();
    const snapshots = compiledReports.get(report);
    const uri = vscode.Uri.parse(item.uri);
    if (!snapshots?.has(item.uri) || !local(uri) || !vscode.workspace.getWorkspaceFolder(uri)) {
      throw Error('Run Java inspection again to reveal this location.');
    }
    const current = await readSource(uri).catch(() => null);
    if (!current || current.sha !== snapshots.get(item.uri) || dirty(uri)) {
      throw Error('The Java source changed after inspection. Run the profile again.');
    }
    const document = await vscode.workspace.openTextDocument(uri);
    const normalized = text => text.replace(/\r\n/g,'\n');
    if (document.isDirty || hash(normalized(document.getText())) !== hash(normalized(current.text))) {
      throw Error('The Java editor changed after inspection.');
    }
    return vscode.window.showTextDocument(document,{ preview:true,selection:toRange(item.range) });
  }

  function clear() {
    serial++;
    diagnostics.clear();
  }

  function schedule(options) {
    const operation = scan(options);
    active.add(operation);
    void operation.finally(() => active.delete(operation)).catch(() => {});
    return operation;
  }

  async function chooseScope() {
    const folders = foldersFor();
    if (folders.length === 1) return { uri:folders[0].uri };
    return vscode.window.showQuickPick([
      { label:'All Workspace Folders' },
      ...folders.map(folder => ({ label:folder.name,uri:folder.uri }))
    ],{ title:'Java Inspection Scope' });
  }

  async function chooseProfile() {
    const scope = await chooseScope();
    if (!scope) return;
    const profilesInScope = profiles(scope.uri);
    const choice = await vscode.window.showQuickPick([
      ...profilesInScope.map(profile => ({ label:profile.name,description:profile.include.join(', '),profile })),
      { label:'Edit Inspection Profiles',settings:true }
    ],{ title:'Java Inspection Profile' });
    if (choice?.settings) {
      await vscode.commands.executeCommand('workbench.action.openSettings','@id:rocketbrain.java.inspectionProfiles');
      return;
    }
    if (choice?.profile) return { folderUri:scope.uri,profileName:choice.profile.name,defaultMode:choice.profile.duplicateMode };
  }

  function runProgress(options,title) {
    return vscode.window.withProgress({ title,cancellable:true,location:vscode.ProgressLocation.Notification },
      (_progress,cancellation) => schedule({ ...options,cancellation }));
  }

  async function showFindings(report) {
    const detail = report.findings.length + ' findings in ' + report.scannedFiles + ' saved Java files' +
      (report.skipped.length ? ' · ' + report.skipped.length + ' skipped' : '');
    const selected = await vscode.window.showQuickPick([
      { label:'Open VS Code Problems',detail,problems:true },
      ...report.findings.map(finding => ({
        label:finding.message,description:finding.severity,
        detail:path.basename(vscode.Uri.parse(finding.uri).fsPath) + ':' + (finding.range.start.line + 1),finding
      })),
      ...report.skipped.map(item => ({ label:item.reason,detail:path.basename(vscode.Uri.parse(item.uri).fsPath) }))
    ],{ title:report.profile + ' · ' + detail });
    if (selected?.problems) await vscode.commands.executeCommand('workbench.actions.view.problems');
    if (selected?.finding) await reveal(report,selected.finding);
  }

  async function inspect() {
    const selected = await chooseProfile();
    if (!selected) return;
    const report = await runProgress({ ...selected,duplicates:false },'Inspect Saved Java Source');
    await showFindings(report);
    return report;
  }

  async function inspectByName() {
    const rules = [
      ...Object.entries(RULES).map(([ruleId,rule]) => ({ label:rule.label,description:ruleId,ruleId })),
      ...(java ? Object.entries(compilerRules).map(([ruleId,rule]) => ({ label:rule.label,description:'Java compiler',ruleId })) : [])
    ];
    const selected = await vscode.window.showQuickPick(rules,
      { title:'Run Inspection by Name', placeHolder:'Type the name of a Java inspection', matchOnDescription:true });
    if (!rules.includes(selected)) return;
    const current = vscode.window.activeTextEditor?.document;
    const fileUri = current?.languageId === 'java' && !current.isClosed && local(current.uri) ? current.uri : undefined;
    const currentFolder = fileUri && vscode.workspace.getWorkspaceFolder(fileUri);
    const folders = foldersFor();
    const scope = await vscode.window.showQuickPick([
      ...(currentFolder ? [{ label:'Current File',detail:path.basename(fileUri.fsPath),fileUri,folderUri:currentFolder.uri }] : []),
      ...folders.map(folder => ({ label:folder.name,description:'Workspace Folder',folderUri:folder.uri })),
      ...(folders.length > 1 ? [{ label:'All Workspace Folders' }] : []),
      { label:'File Masks…',description:'Match Java file names or relative paths',chooseMasks:true }
    ], { title:'Java Inspection Scope' });
    if (!scope) return;
    let fileMasks,folderUri=scope.folderUri;
    if (scope.chooseMasks) {
      const folder=await chooseScope();
      if (!folder) return;
      folderUri=folder.uri;
      fileMasks=await vscode.window.showInputBox({title:'Java Inspection File Masks',
        prompt:'Enter comma-separated file names or workspace-relative globs.',
        placeHolder:'*Service.java, src/main/java/**/Price*.java',
        validateInput:value=>{ try { maskIncludes(value); } catch (error) { return error.message; } }});
      if (fileMasks===undefined) return;
    }
    const report = await runProgress({ ruleId:selected.ruleId,folderUri,fileUri:scope.fileUri,fileMasks },selected.label);
    await showFindings(report);
    return report;
  }

  async function findDuplicates() {
    const selected = await chooseProfile();
    if (!selected) return;
    const modes = [
      { label:'Exact Tokens',description:'Ignore whitespace and comments',mode:'exact' },
      { label:'Ignore Literal Values',description:'Keep identifiers, operators and literal kinds',mode:'ignore-literals' }
    ].sort((left,right) => Number(right.mode === selected.defaultMode) - Number(left.mode === selected.defaultMode));
    const policy = await vscode.window.showQuickPick(modes,{ title:'Java Duplicate Matching Policy' });
    if (!policy) return;
    const report = await runProgress({ ...selected,duplicates:true,publishDiagnostics:false,mode:policy.mode },'Find Java Duplicate Code');
    const limited = report.duplicateSearchTruncated || report.oversizedMethods > 0 ? ' · Some candidates exceeded the search limits' : '';
    if (!report.duplicateGroups.length) {
      await vscode.window.showInformationMessage('No duplicate Java spans found in ' + report.scannedFiles + ' saved files' + limited + '.');
      return report;
    }
    const match = (await vscode.window.showQuickPick(report.duplicateGroups.map(group => ({
      label:group.occurrences[0].method,description:group.occurrences.length + ' occurrences · ' + group.tokens + ' tokens',group
    })),{ title:policy.label + ' · Java Duplicate Groups' + limited }))?.group;
    if (!match) return report;
    const location = (await vscode.window.showQuickPick(match.occurrences.map(place => ({
      label:place.method,detail:path.basename(vscode.Uri.parse(place.uri).fsPath) + ':' + (place.range.start.line + 1),place
    })),{ title:'Open Duplicate Java Source' }))?.place;
    if (location) await reveal(report,location);
    return report;
  }

  const commands = Object.entries({ inspect,byName:inspectByName,duplicates:findDuplicates,clear }).map(([name,handler]) =>
    vscode.commands.registerCommand(COMMANDS[name],async () => {
      try { assertReady(); return await handler(); }
      catch (error) { if (!disposed) await vscode.window.showErrorMessage('Rocketbrain Java: ' + error.message); return null; }
    }));
  function invalidate(uri) {
    if (local(uri) && uri.fsPath.toLowerCase().endsWith('.java')) diagnostics.delete(uri);
  }
  const watcher = vscode.workspace.createFileSystemWatcher('**/*.java',true,false,false);
  const listeners = [
    watcher,watcher.onDidChange(invalidate),watcher.onDidDelete(invalidate),
    vscode.workspace.onDidChangeTextDocument(event => invalidate(event.document.uri)),
    vscode.workspace.onDidChangeWorkspaceFolders(clear),
    vscode.workspace.onDidChangeConfiguration(event => {
      if (event.affectsConfiguration('rocketbrain.java.inspectionProfiles')) clear();
    })
  ];
  return {
    scan:schedule,reveal,clear,quality,
    dispose() {
      if (disposal) return disposal;
      disposed = true;
      quality.dispose();
      for (const item of [...commands,...listeners]) item.dispose();
      diagnostics.dispose();
      disposal = Promise.allSettled(active).then(() => {});
      return disposal;
    }
  };
}

module.exports = { registerJavaInspections, COMMANDS };
