'use strict';

const { randomBytes } = require('node:crypto');

const expressionLimit = 16 * 1024;
const memberLimit = 64;
const positiveId = value => Number.isSafeInteger(value) && value > 0;

function displayText(value, limit = 4096) {
  if (typeof value !== 'string') return '';
  return value.length > limit ? value.slice(0, limit) + '…' : value;
}

function createExpressionEvaluation(vscode, { getState, ensureTrusted, desktop = false }) {
  const targets = new WeakMap();
  const results = new WeakMap();
  const evaluations = new Set();
  let opened;
  let opening = false;

  function paused(session) {
    ensureTrusted();
    if (session?.type !== 'rocketbrain-java' || session.id !== vscode.debug.activeDebugSession?.id) {
      throw Error('Focus a paused Rocketbrain Java debug session.');
    }
    const state = getState(session.id);
    if (state?.state !== 'stopped' || state.resuming !== undefined || !positiveId(state.threadId)) {
      throw Error('Pause the Java debugger before evaluating an expression.');
    }
    const focused = vscode.debug.activeStackItem;
    if (focused?.session?.id === session.id && focused.threadId !== state.threadId) {
      throw Error('Select a frame on the thread that reported the current Java stop.');
    }
    const frameId = focused?.session?.id === session.id && positiveId(focused.frameId) ? focused.frameId : undefined;
    return { threadId: state.threadId, generation: state.stopVersion, frameId };
  }

  function verify({ session, stop, frameId }) {
    const current = paused(session);
    if (current.threadId !== stop.threadId || current.generation !== stop.generation ||
        (stop.frameId || current.frameId) && current.frameId !== frameId) {
      throw Error('The Java stack frame changed. Open Evaluate Expression again.');
    }
  }

  async function inspect(session = vscode.debug.activeDebugSession) {
    const stop = paused(session);
    let frameId = stop.frameId;
    let label = 'Selected stack frame';
    if (!frameId) {
      const response = await session.customRequest('stackTrace', { threadId: stop.threadId, startFrame: 0, levels: 1 });
      const frame = response?.stackFrames?.[0];
      if (!positiveId(frame?.id)) throw Error('The paused Java thread has no usable stack frame.');
      frameId = frame.id;
      label = displayText(frame.name, 256) || 'Top stack frame';
    }
    const target = { session, stop, frameId };
    verify(target);
    const review = Object.freeze({ label, threadId: stop.threadId });
    targets.set(review, target);
    return review;
  }

  async function evaluate(review, expression) {
    const target = targets.get(review);
    if (!target) throw Error('Open Evaluate Expression for the current Java stack frame.');
    if (typeof expression !== 'string' || !expression.trim() || expression.length > expressionLimit || expression.includes('\0')) {
      throw Error('Enter a Java expression or code fragment of up to 16 Ki characters.');
    }
    verify(target);
    const { session, frameId } = target;
    if (evaluations.has(session.id)) throw Error('An expression is already being evaluated in this Java session.');
    evaluations.add(session.id);
    try {
      const response = await session.customRequest('evaluate', { expression, frameId, context: 'repl' });
      verify(target);
      if (typeof response?.result !== 'string') throw Error('The Java debug adapter did not return an evaluation result.');
      const result = Object.freeze({ value: displayText(response.result), type: displayText(response.type, 256),
        hasMembers: positiveId(response.variablesReference) });
      const arraySize = /\[[^\]]*\]$/u.test(result.type) && positiveId(response.indexedVariables)
        ? response.indexedVariables : undefined;
      if (result.hasMembers) results.set(result, { target, reference: response.variablesReference, arraySize });
      return result;
    } finally {
      evaluations.delete(session.id);
    }
  }

  async function members(result) {
    const reference = results.get(result);
    if (!reference) throw Error('Evaluate an object before opening its members.');
    const { target } = reference;
    verify(target);
    const range = reference.arraySize ? { start: 0, count: Math.min(reference.arraySize, memberLimit) } : {};
    const response = await target.session.customRequest('variables', { variablesReference: reference.reference, ...range });
    verify(target);
    if (!Array.isArray(response?.variables)) throw Error('The Java debug adapter did not return object members.');
    return response.variables.slice(0, memberLimit).map(variable => ({
      name: displayText(variable?.name, 256), value: displayText(variable?.value, 512), type: displayText(variable?.type, 256)
    }));
  }

  function refresh() {
    if (!opened || opened.invalid) return;
    try { verify(targets.get(opened.review)); }
    catch (error) {
      opened.invalid = error.message;
      void opened.panel.webview.postMessage({ type: 'stale', message: opened.invalid });
    }
  }

  async function show() {
    if (opening) return;
    opening = true;
    try {
      const editor = vscode.window.activeTextEditor;
      const selection = editor?.document.languageId === 'java' && !editor.selection.isEmpty
        ? editor.document.getText(editor.selection) : '';
      const expression = selection.length <= expressionLimit ? selection : '';
      // The desktop app has the Evaluate window of its Debug tool window.
      if (desktop) return await vscode.commands.executeCommand('rocketbrain.desktop.debug.evaluate', expression);
      const review = await inspect();
      opened?.panel.dispose();
      const panel = vscode.window.createWebviewPanel('rocketbrain.java.evaluateExpression', 'Evaluate Expression',
        vscode.ViewColumn.Active, { enableScripts: true, localResourceRoots: [], retainContextWhenHidden: true });
      const view = { panel, review };
      opened = view;
      let busy = false;
      let latest;
      const subscription = panel.webview.onDidReceiveMessage(async message => {
        if (opened !== view) return;
        if (message?.type === 'ready') {
          await panel.webview.postMessage({ type: 'ready', expression, ...review, invalid: view.invalid });
          return;
        }
        if (busy || view.invalid || !['evaluate', 'members'].includes(message?.type)) return;
        busy = true;
        try {
          const isEvaluation = message.type === 'evaluate';
          if (isEvaluation) latest = undefined;
          const result = isEvaluation ? await evaluate(review, message.expression) : await members(latest);
          if (opened !== view || view.invalid) return;
          if (isEvaluation) latest = result;
          await panel.webview.postMessage({ type: isEvaluation ? 'result' : 'members', result });
        } catch (error) {
          if (opened === view && !view.invalid) await panel.webview.postMessage({ type: 'error', message: displayText(error.message, 1500) });
        } finally {
          busy = false;
        }
      });
      panel.onDidDispose(() => {
        subscription.dispose();
        if (opened === view) opened = undefined;
      });
      panel.webview.html = evaluationPage(randomBytes(20).toString('base64'));
      return panel;
    } finally {
      opening = false;
    }
  }

  async function quick() {
    const editor = vscode.window.activeTextEditor;
    if (editor?.document.languageId !== 'java' || editor.document.isClosed) throw Error('Focus the Java source to evaluate.');
    const session = vscode.debug.activeDebugSession;
    const selection = editor.selection;
    if (selection.isEmpty) {
      paused(session);
      return vscode.commands.executeCommand('editor.debug.action.showDebugHover');
    }
    const { document } = editor;
    const version = document.version;
    const expression = document.getText(selection);
    const review = await inspect(session);
    if (vscode.window.activeTextEditor !== editor || document.isClosed || document.version !== version ||
        !selection.isEqual(editor.selection)) throw Error('The Java selection changed. Select the expression again.');
    const result = await evaluate(review, expression);
    await vscode.window.showQuickPick([{ label: result.value || 'Empty value', description: result.type }], {
      title: 'Quick Evaluate Expression'
    });
    return result;
  }

  return { inspect, evaluate, members, show, quick, refresh, dispose() { opened?.panel.dispose(); } };
}

function evaluationPage(nonce) {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}';">
<title>Evaluate Expression</title><style nonce="${nonce}">
body { max-width: 52rem; margin: 2.5rem auto; padding: 0 1.25rem; color: var(--vscode-foreground); font: var(--vscode-font-size) var(--vscode-font-family); }
h1 { font-size: 1.65rem; margin: 0 0 .5rem; }
h2 { font-size: 1.1rem; margin: 1.5rem 0 .5rem; }
label { display: block; margin: 1rem 0 .4rem; }
textarea, pre { box-sizing: border-box; width: 100%; padding: .75rem; color: var(--vscode-input-foreground); background: var(--vscode-input-background); border: 1px solid var(--vscode-input-border, transparent); font: inherit; font-family: var(--vscode-editor-font-family); }
textarea { resize: vertical; }
pre, td { overflow-wrap: anywhere; white-space: pre-wrap; }
button { padding: .4rem .85rem; color: var(--vscode-button-foreground); background: var(--vscode-button-background); border: 1px solid var(--vscode-button-border, transparent); cursor: pointer; }
button:disabled { opacity: .65; cursor: default; }
:focus-visible { outline: 1px solid var(--vscode-focusBorder); }
table { margin-top: .5rem; border-collapse: collapse; width: 100%; text-align: left; }
th, td { padding: .35rem .5rem; border-bottom: 1px solid var(--vscode-panel-border); }
#evaluation-frame, #evaluation-type { color: var(--vscode-descriptionForeground); }
#evaluation-error { color: var(--vscode-errorForeground); }
</style></head><body>
<h1>Evaluate Expression</h1><p id="evaluation-frame"></p>
<form id="evaluate-form"><label for="expression">Expression</label>
<textarea id="expression" rows="4" maxlength="${expressionLimit}" aria-describedby="evaluation-hint" spellcheck="false" disabled></textarea>
<p id="evaluation-hint">Expressions run in the paused frame and may change program state. Use Shift+Enter for a new line.</p>
<button id="evaluate" type="submit" disabled>Evaluate</button></form>
<p id="evaluation-state" role="status"></p><p id="evaluation-error" role="alert"></p>
<section id="evaluation-output" hidden><h2>Result</h2>
<p id="evaluation-type"></p><pre id="evaluation-result" tabindex="0"></pre>
<button id="evaluation-members" type="button" hidden>Show members</button>
<table id="members" hidden><thead><tr><th scope="col">Member</th><th scope="col">Value</th><th scope="col">Type</th></tr></thead><tbody></tbody></table>
</section>
<script nonce="${nonce}">
const vscode = acquireVsCodeApi();
const element = id => document.getElementById(id);
const expression = element('expression'), evaluate = element('evaluate'), members = element('evaluation-members');
const form = element('evaluate-form'), output = element('evaluation-output'), table = element('members');
const status = element('evaluation-state'), error = element('evaluation-error');
let stale = false, busy = false;
function busyState(value, message = '') {
  busy = value;
  evaluate.disabled = stale || value;
  members.disabled = stale || value;
  status.textContent = message;
}
function rejectFrame(message) {
  stale = true;
  expression.disabled = true;
  output.hidden = true;
  error.textContent = message;
  busyState(false);
}
form.addEventListener('submit', event => {
  event.preventDefault();
  if (stale || busy || evaluate.disabled) return;
  error.textContent = '';
  output.hidden = true;
  busyState(true, 'Evaluating…');
  vscode.postMessage({ type: 'evaluate', expression: expression.value });
});
expression.addEventListener('keydown', event => {
  if (event.key !== 'Enter' || event.shiftKey || event.altKey || event.isComposing) return;
  event.preventDefault();
  form.requestSubmit();
});
members.addEventListener('click', () => {
  if (stale || busy || members.hidden) return;
  error.textContent = '';
  busyState(true, 'Reading members…');
  vscode.postMessage({ type: 'members' });
});
window.addEventListener('message', ({ data }) => {
  if (data.type === 'ready') {
    element('evaluation-frame').textContent = data.label + ' · Thread ' + data.threadId;
    expression.value = data.expression;
    if (data.invalid) { rejectFrame(data.invalid); return; }
    expression.disabled = false;
    busyState(false);
    expression.focus();
    expression.select();
    return;
  }
  if (data.type === 'stale') { rejectFrame(data.message); return; }
  if (stale) return;
  busyState(false);
  if (data.type === 'error') error.textContent = data.message;
  if (data.type === 'result') {
    element('evaluation-result').textContent = data.result.value;
    element('evaluation-type').textContent = data.result.type;
    output.hidden = false;
    members.hidden = !data.result.hasMembers;
    table.hidden = true;
  }
  if (data.type === 'members') {
    const content = document.createDocumentFragment();
    for (const member of data.result) {
      const row = document.createElement('tr');
      for (const value of [member.name, member.value, member.type]) row.insertCell().textContent = value;
      content.appendChild(row);
    }
    table.tBodies[0].replaceChildren(content);
    table.hidden = !data.result.length;
    if (!data.result.length) status.textContent = 'This result has no visible members.';
  }
});
vscode.postMessage({ type: 'ready' });
</script></body></html>`;
}

module.exports = { createExpressionEvaluation };
