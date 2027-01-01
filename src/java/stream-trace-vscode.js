'use strict';

const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { independentJavaExecutable } = require('./debug-runtime');
const { streamPipeline, traceStream } = require('./stream-trace');

const scheme = 'rocketbrain-java-stream';
const traceCommand = 'rocketbrain.java.traceStream';
const navigateCommand = 'rocketbrain.java.navigateStreamStage';

/** Whether a path of the engine is a class of a package. It ends with the source of the class where the JDK has its sources. */
const isClassFile = (file, packageName, typeName) => [packageName, packageName.replaceAll('.', '/')].some(folder => ['class', 'java'].some(end => file.endsWith(`/${folder}/${typeName}.${end}`)));

function registerStreamTrace(vscode, java) {
  const reports = new Map();
  const running = new Set();
  let disposed = false;
  const trusted = () => {
    if (disposed || !vscode.workspace.isTrusted) throw Error('Open a trusted workspace before running a Java stream trace.');
  };
  const keyFor = uri => uri.path.split('/')[1];
  async function confirmJdkType(pipeline, document, offset) {
    if (pipeline.qualifier === pipeline.qualified) return;
    const definitions = await vscode.commands.executeCommand('vscode.executeDefinitionProvider', document.uri, document.positionAt(offset+pipeline.stages[0].start));
    const packageName = pipeline.qualified.split('.').slice(0, -1).join('.');
    if (!Array.isArray(definitions) || !definitions.length || definitions.some(location => {
      const uri = location.targetUri || location.uri;
      return uri?.scheme !== 'jdt' || !isClassFile(uri.path, packageName, pipeline.typeName);
    })) throw Error('Select a JDK stream factory. Use the fully qualified JDK class name when source resolution is unavailable.');
  }

  function sourceFrame(document, range) {
    trusted();
    if (!document || document.isClosed || document.languageId !== 'java' || document.uri.scheme !== 'file' ||
        !vscode.workspace.getWorkspaceFolder(document.uri) || !range || range.isEmpty) {
      throw Error('Select a complete stream expression in a local Java editor.');
    }
    return { document,range,version:document.version,text:document.getText(range),offset:document.offsetAt(range.start) };
  }

  function current(frame) {
    trusted();
    const { document,version,range,text } = frame;
    if (document.isClosed || document.version !== version || document.getText(range) !== text) {
      throw Error('The Java source changed. Run a trace on the current selection.');
    }
  }

  async function trace(document, range, { signal } = {}) {
    const frame = sourceFrame(document,range);
    const pipeline = streamPipeline(frame.text);
    const javaHome = java.getState().javaHome;
    if (!javaHome) throw Error('Configure the independent JDK before running a Java stream trace.');
    const executable = independentJavaExecutable(path.join(javaHome, 'bin', process.platform === 'win32' ? 'java.exe' : 'java'));
    await confirmJdkType(pipeline,document,frame.offset);
    current(frame);
    const controller = new AbortController();
    running.add(controller);
    let receipt;
    try {
      receipt = await traceStream(frame.text,executable,{signal:signal ? AbortSignal.any([controller.signal,signal]) : controller.signal});
    } finally { running.delete(controller); }
    current(frame);
    const id = randomUUID();
    while (reports.size >= 4) reports.delete(reports.keys().next().value);
    reports.set(id,{ frame,receipt });
    return { ...structuredClone(receipt), uri:vscode.Uri.from({scheme,path:`/${id}/Java Stream.txt`}) };
  }

  async function reveal(uri, index) {
    const report = uri?.scheme === scheme && reports.get(keyFor(uri));
    const stage = report?.receipt.stages[index];
    if (!stage) throw Error('Open an available Java stream trace and select a stage.');
    current(report.frame);
    const { document,offset } = report.frame;
    const selection = new vscode.Range(document.positionAt(offset+stage.start),document.positionAt(offset+stage.end));
    await vscode.window.showTextDocument(document,{ selection,preview:false });
    return { document,selection };
  }

  const subscriptions = [vscode.workspace.registerTextDocumentContentProvider(scheme,{
    provideTextDocumentContent(uri) {
      const report = !disposed && vscode.workspace.isTrusted && reports.get(keyFor(uri));
      return report ? renderStreamTrace(report.receipt) : '';
    }
  })];
  function command(name, action) {
    subscriptions.push(vscode.commands.registerCommand(name,async()=>{
      try { trusted();return await action(); }
      catch(error) { await vscode.window.showErrorMessage(error.message); }
    }));
  }
  command(traceCommand, async () => {
    const editor = vscode.window.activeTextEditor;
    const frame = sourceFrame(editor?.document,editor?.selection);
    if (await vscode.window.showInformationMessage('Run the selected Java stream with the configured JDK?',{modal:true},'Run Trace') !== 'Run Trace') return;
    current(frame);
    const receipt = await vscode.window.withProgress({location:vscode.ProgressLocation.Notification,title:'Running Java stream trace',cancellable:true},
      async(_,token)=>{
        const controller = new AbortController(), listener = token.onCancellationRequested(()=>controller.abort());
        if(token.isCancellationRequested)controller.abort();
        try {return await trace(frame.document,frame.range,{signal:controller.signal});}
        finally {listener.dispose();}
      });
    await vscode.window.showTextDocument(await vscode.workspace.openTextDocument(receipt.uri),{preview:false});
  });
  command(navigateCommand, async () => {
    const uri = vscode.window.activeTextEditor?.document.uri;
    const report = uri?.scheme === scheme && reports.get(keyFor(uri));
    if (!report) throw Error('Open a Java stream trace.');
    const stage = await vscode.window.showQuickPick(report.receipt.stages.map((item,index)=>({label:item.name,index})),
      {title:'Go to Java Stream Stage'});
    if (stage) await reveal(uri,stage.index);
  });
  return { trace,reveal,dispose(){
    disposed = true;
    for(const controller of running)controller.abort();
    reports.clear();
    for(const disposable of subscriptions)disposable.dispose();
  } };
}

function renderStreamTrace(receipt) {
  const show = value => value === null ? 'null' : JSON.stringify(value);
  const outcome = receipt.terminal;
  const terminal = outcome.kind === 'optional' && outcome.value === null ? 'empty'
    : ['list', 'array'].includes(outcome.kind) ? outcome.value + ' elements' : show(outcome.value);
  const demand = receipt.demand;
  const notes = {
    'count-without-traversal': 'The JDK returned the count without recording traversal.',
    'short-circuited': 'The terminal returned before the declared source was fully traversed.',
    'capture-limited': 'The timeline reached its 512-event limit.',
    'no-events': 'No values were requested or emitted.',
    'observed': 'Values were observed during the terminal operation.'
  };
  const lines = [
    outcome.name + ' → ' + terminal + (outcome.type ? ' [' + outcome.type + ']' : ''),
    demand.inputEvents + ' source events / ' + demand.sourceCount + ' declared source values',
    notes[demand.evaluation],
    '',
    'Evaluation order'
  ];
  for (const event of receipt.events) {
    const hasOutput = ['mapped', 'flat value', 'predicate'].includes(event.action);
    const types = [event.inputType, hasOutput ? event.outputType : null].filter(Boolean).join(' → ');
    lines.push(String(event.sequence).padStart(3) + '  ' + receipt.stages[event.stage].name + ' · ' + event.action + ' ' +
      show(event.input) + (hasOutput ? ' → ' + show(event.output) : '') + (types ? ' [' + types + ']' : ''));
  }
  if (!receipt.events.length) lines.push('  No recorded events');
  lines.push('', 'Pipeline stages');
  const counts = receipt.stages.map(() => 0);
  for (const event of receipt.events) counts[event.stage]++;
  for (const [index, stage] of receipt.stages.entries()) lines.push('  ' + stage.name + ' · ' + counts[index] + ' events');
  return lines.join('\n') + '\n';
}

module.exports = { isClassFile, registerStreamTrace, renderStreamTrace };
