'use strict';

const crypto = require('node:crypto');

// What a breakpoint does at a hit goes to the Java debugger in the field `mode` (rocketbrainBreakpointLook.ts). Code OSS sends that field
// with the breakpoints of lines only, so the method breakpoints and field watchpoints send it here as well. A condition or a count that is
// taken away from one of these two stayed in force: an update without a text was no change. The small editor for a condition, which shows
// no mode, forgot it, and Run to Cursor in a thread that stands alone stopped all the others.
const sourcePath = 'src/vs/workbench/contrib/debug/common/debugModel.ts';
const sourceSha256 = '56f1445388d4477f30c28832355e41423cda6176aa0fbff4708856575e788e78';

const update = (kind, type) => [
  `\tupdate${type}(id: string, update: { ${kind === 'functionBreakpoint' ? 'name?: string; ' : ''}hitCondition?: string; condition?: string }): void {`,
  `\tupdate${type}(id: string, update: { ${kind === 'functionBreakpoint' ? 'name?: string; ' : ''}hitCondition?: string; condition?: string; mode?: string }): void {`
];
const taken = kind => [
  `\t\t\tif (typeof update.condition === 'string') {\n\t\t\t\t${kind}.condition = update.condition;\n\t\t\t}\n\t\t\tif (typeof update.hitCondition === 'string') {\n\t\t\t\t${kind}.hitCondition = update.hitCondition;\n\t\t\t}`,
  `\t\t\tif ('condition' in update) {\n\t\t\t\t${kind}.condition = update.condition;\n\t\t\t}\n\t\t\tif ('hitCondition' in update) {\n\t\t\t\t${kind}.hitCondition = update.hitCondition;\n\t\t\t}\n\t\t\tif ('mode' in update) {\n\t\t\t\t${kind}.mode = update.mode;\n\t\t\t}`
];
const edits = [
  // Make a breakpoint for a single adapter request, outside the model's
  // de-duplicated, persisted list. The user's breakpoint keeps its identity.
  ['\taddBreakpoints(uri: uri, rawData: IBreakpointData[], fireEvent = true): IBreakpoint[] {',
    `\tcursorBreakpoint(uri: uri, lineNumber: number, column: number | undefined, mode: string | undefined): IBreakpoint {
\t\treturn new Breakpoint({ uri, lineNumber, column, mode, enabled: true, adapterData: undefined, triggeredBy: undefined },
\t\t\tthis.textFileService, this.uriIdentityService, this.logService);
\t}

\taddBreakpoints(uri: uri, rawData: IBreakpointData[], fireEvent = true): IBreakpoint[] {`],
  update('functionBreakpoint', 'FunctionBreakpoint'), taken('functionBreakpoint'), update('dataBreakpoint', 'DataBreakpoint'), taken('dataBreakpoint'),
  ['\t\t\tname: this.name,\n\t\t\tcondition: this.condition,\n\t\t\thitCondition: this.hitCondition,\n\t\t};',
    '\t\t\tname: this.name,\n\t\t\tcondition: this.condition,\n\t\t\thitCondition: this.hitCondition,\n\t\t\tmode: this.mode,\n\t\t} as DebugProtocol.FunctionBreakpoint;'],
  ['\t\t\taccessType: this.accessType,\n\t\t\tcondition: this.condition,\n\t\t\thitCondition: this.hitCondition,\n\t\t};',
    '\t\t\taccessType: this.accessType,\n\t\t\tcondition: this.condition,\n\t\t\thitCondition: this.hitCondition,\n\t\t\tmode: this.mode,\n\t\t} as DebugProtocol.DataBreakpoint;']
];

const widgetPath = 'src/vs/workbench/contrib/debug/browser/breakpointWidget.ts';
const widgetSha256 = '82632c522d9371b30c6cc34adc9ff6233ae1783eb119329214a400315a971f7e';
// A new log message is a new answer to the question whether the program goes on, so with it the old mode is over.
const widgetEdits = [[
  '\t\t\t\tmode = this.modeInput?.mode;\n\t\t\t\tmodeLabel = this.modeInput?.label;\n\t\t\t}\n',
  "\t\t\t\tmode = this.modeInput?.mode;\n\t\t\t\tmodeLabel = this.modeInput?.label;\n\t\t\t} else if (this.breakpoint && (logMessage || '') === (this.breakpoint.logMessage || '')) {\n\t\t\t\t({ mode, modeLabel } = this.breakpoint);\n\t\t\t}\n"
]];
const servicePath = 'src/vs/workbench/contrib/debug/browser/debugService.ts';
const serviceSha256 = 'e4eb18137ae656543ff1ab0f45a7952a9409505e3b8adb90f25259a28d373816';
const serviceEdits = [[
  '\tpublic async sendBreakpoints(modelUri: uri, sourceModified = false, session?: IDebugSession): Promise<void> {',
  `\tprivate readonly cursorStops = new Map<IDebugSession, IBreakpoint>();

\t// The saved line is disabled or only logs a message. Send the cursor stop
\t// to this session alone and restore the current list on the very next stop.
\tprivate async runToOccupiedLine(thread: IThread, uri: uri, lineNumber: number, column: number | undefined): Promise<void> {
\t\tconst session = thread.session;
\t\tif (this.cursorStops.has(session)) {
\t\t\treturn;
\t\t}
\t\tconst mode = thread.stoppedDetails?.allThreadsStopped === false ? 'rocketbrain:{"suspend":"thread"}' : undefined;
\t\tconst cursor = this.model.cursorBreakpoint(uri, lineNumber, column, mode);
\t\tthis.cursorStops.set(session, cursor);
\t\tlet listener: IDisposable | undefined;
\t\tconst restore = async () => {
\t\t\tif (this.cursorStops.get(session) !== cursor) {
\t\t\t\treturn;
\t\t\t}
\t\t\tlistener?.dispose();
\t\t\tthis.cursorStops.delete(session);
\t\t\tif (session.state !== State.Inactive) {
\t\t\t\tawait this.sendBreakpoints(uri, false, session);
\t\t\t}
\t\t};
\t\ttry {
\t\t\tawait this.sendBreakpoints(uri, false, session);
\t\t\tif (!thread.stopped || session.state === State.Inactive) {
\t\t\t\treturn await restore();
\t\t\t}
\t\t\tlistener = session.onDidChangeState(() => {
\t\t\t\tif (session.state === State.Stopped || session.state === State.Inactive) {
\t\t\t\t\tvoid restore().catch(error => this.notificationService.error(error));
\t\t\t\t}
\t\t\t});
\t\t\tawait thread.continue();
\t\t} catch (error) {
\t\t\tawait restore();
\t\t\tthrow error;
\t\t}
\t}

\tpublic async sendBreakpoints(modelUri: uri, sourceModified = false, session?: IDebugSession): Promise<void> {`
], [
  '\t\t\t\tawait s.sendBreakpoints(modelUri, sessionBps, sourceModified);',
  `\t\t\t\tconst cursor = this.cursorStops.get(s);
\t\t\t\tif (cursor && this.uriIdentityService.extUri.isEqual(cursor.originalUri, modelUri)) {
\t\t\t\t\tawait s.sendBreakpoints(modelUri, [...sessionBps.filter(bp => bp.lineNumber !== cursor.lineNumber), cursor], sourceModified);
\t\t\t\t} else {
\t\t\t\t\tawait s.sendBreakpoints(modelUri, sessionBps, sourceModified);
\t\t\t\t}`
], [
  '\t\tlet threadToContinue = this.getViewModel().focusedThread;\n\t\tconst addTempBreakPoint = async () => {',
  `\t\tlet threadToContinue = this.getViewModel().focusedThread;
\t\tif (threadToContinue?.stopped && this.getViewModel().focusedSession?.configuration.type === 'rocketbrain-java') {
\t\t\tconst here = this.getModel().getBreakpoints({ lineNumber, uri });
\t\t\tif (here.length && (!this.model.areBreakpointsActivated() || here.every(bp => !bp.enabled || bp.logMessage || bp.mode?.includes('"suspend":"none"')))) {
\t\t\t\treturn this.runToOccupiedLine(threadToContinue, uri, lineNumber, column);
\t\t\t}
\t\t}
\t\tconst addTempBreakPoint = async () => {`
], [
  '\t\tconst breakpoints = await this.addBreakpoints(uri, [{ lineNumber, column }], false);\n',
  `\t\t// The others run on, so they are not stopped at the cursor either.
\t\tconst alone = viewModel.focusedSession?.configuration.type === 'rocketbrain-java' && viewModel.focusedThread?.stoppedDetails?.allThreadsStopped === false;
\t\tconst breakpoints = await this.addBreakpoints(uri, [{ lineNumber, column, ...alone ? { mode: 'rocketbrain:{"suspend":"thread"}' } : {} }], false);\n`
]];

function patchText(source, changes = edits) {
  return changes.reduce((text, [from, to]) => {
    if (text.split(from).length !== 2) throw new Error('A pinned place of the breakpoints is missing or repeated.');
    return text.replace(from, () => to);
  }, source);
}

const patcher = (name, sha256, changes) => source => {
  const normalized = source.replaceAll('\r\n', '\n');
  const received = crypto.createHash('sha256').update(normalized).digest('hex');
  if (received !== sha256) throw new Error(`Unexpected original ${name} (SHA-256 ${received}).`);
  return patchText(normalized, changes);
};
const patchSource = patcher(sourcePath, sourceSha256, edits), patchWidget = patcher(widgetPath, widgetSha256, widgetEdits), patchService = patcher(servicePath, serviceSha256, serviceEdits);

module.exports = { sourcePath, sourceSha256, patchText, patchSource, widgetPath, patchWidget, servicePath, patchService };
