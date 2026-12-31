'use strict';

// How the values of a debugged program are told (Settings > Debugger > Data Views > Java) and Step Out of Code Block. The engine has one
// set of these options for all programs of the window, and every message with settings replaces all of them.

const VIEWS = { statics: ['staticFields', false], qualified: ['qualifiedNames', false], collections: ['collectionView', true], strings: ['toStringView', true] };

// `told` is what the Debug window asked for last; before that the settings are read.
function createDebugViews(vscode) {
  let told;
  const read = () => {
    if (told) return told;
    const config = vscode.workspace.getConfiguration?.('rocketbrain.java.debugger'), saved = config?.get('dataViews');
    const views = Object.fromEntries(Object.entries(VIEWS).map(([name, [key, usual]]) => [name, typeof saved?.[key] === 'boolean' ? saved[key] : usual]));
    // The text of chosen classes only is asked for by the window itself.
    return { ...views, strings: views.strings && config?.get('toStringFor', 'all') !== 'listed' };
  };
  return {
    read,
    tell(value) { told = Object.fromEntries(Object.keys(VIEWS).map(name => [name, value?.[name] === true])); },
    // Full names always: the window needs them for its renderers, and the adapter shortens what is shown.
    engine() { const { statics, collections, strings } = read(); return { showStaticVariables: statics, showQualifiedNames: true, showHex: false, showLogicalStructure: collections, showToString: strings }; }
  };
}

const HEAD = /^[\p{L}_$][^\s"@]*(?=@\d)/u, TYPE_MARK = 'rocketbrain:';
const short = name => name.slice(name.lastIndexOf('.') + 1);
// The full name of a value's type goes along as a mark that nothing else shows.
function tellType(item, full, field) {
  if (!item || typeof item !== 'object') return item;
  const text = typeof item[field] === 'string' ? item[field] : '', head = HEAD.exec(text)?.[0], type = head ?? item.type, result = { ...item };
  // The fields of a collection that is shown without its view: `list[size]` is no Java.
  if (typeof item.name === 'string' && typeof item.evaluateName === 'string' && /^[\p{L}_$]/u.test(item.name) && item.evaluateName.endsWith(`[${item.name}]`)) result.evaluateName = `${item.evaluateName.slice(0, -item.name.length - 2)}.${item.name}`;
  if (typeof type !== 'string' || !type.includes('.')) return result;
  result.presentationHint = { ...item.presentationHint, attributes: [...item.presentationHint?.attributes ?? [], TYPE_MARK + type] };
  if (full) return result;
  if (head) result[field] = short(head) + text.slice(head.length);
  if (typeof item.type === 'string') result.type = short(item.type);
  if (typeof item.name === 'string') result.name = item.name.replace(/ \(([\p{L}\p{N}_$.]+)\)$/u, (_, owner) => ` (${short(owner)})`);
  return result;
}
function tellTypes(message, full) {
  const { command, body } = message;
  if (message.type !== 'response' || !message.success || !body) return message;
  if (command === 'variables' && Array.isArray(body.variables)) return { ...message, body: { ...body, variables: body.variables.map(item => tellType(item, full, 'value')) } };
  if (command === 'evaluate') return { ...message, body: tellType(body, full, 'result') };
  if (command === 'setVariable') return { ...message, body: tellType(body, full, 'value') };
  return message;
}

// The engine steps by lines. A block is left by stepping over its lines until the program stands outside of it; what stops the thread
// inside, also a breakpoint, does not count, as in IntelliJ IDEA 2026.3. A stop in a called method, by another thread, an exception or
// Pause ends it. The client sees one step.
const STEP_OUT_OF_BLOCK = 'rocketbrain/stepOutOfBlock';
class BlockStep {
  constructor({ write, send, deliver, stops }) { Object.assign(this, { write, send, deliver, stops }); this.asked = new Map(); this.sequence = 1_000_000_000; }
  ask(command, args, answer) { const seq = ++this.sequence; this.asked.set(seq, answer); this.write({ type: 'request', seq, command, arguments: args }); }
  start(message) {
    const { threadId, first, last } = message.arguments ?? {}, answer = (success, text) => this.send({ type: 'response', seq: 0, request_seq: message.seq, command: message.command, success, ...text ? { message: text } : {} });
    if (![threadId, first, last].every(value => Number.isSafeInteger(value) && value > 0) || last < first) return answer(false, 'The block to leave has no lines.');
    if (this.active) return answer(false, 'The program is leaving a block already.');
    const active = this.active = { threadId, first, last };
    this.ask('stackTrace', { threadId, startFrame: 0, levels: 1 }, ({ success, message: text, body }) => {
      const frame = body?.stackFrames?.[0];
      if (this.active !== active) return answer(false, 'The program went on.');
      if (!success || !frame) { this.active = undefined; return answer(false, text || 'The thread is not paused.'); }
      Object.assign(active, { frames: body.totalFrames, name: frame.name });
      answer(true); this.send({ type: 'event', seq: 0, event: 'continued', body: { threadId, allThreadsContinued: true } }); this.step();
    });
  }
  step() {
    const active = this.active;
    this.ask('next', { threadId: active.threadId, rocketbrainStops: this.stops() }, ({ success }) => {
      if (success || this.active !== active) return;
      // It could not go on: the program stands where it stood.
      this.active = undefined; this.deliver({ type: 'event', seq: 0, event: 'stopped', body: { reason: 'step', threadId: active.threadId, allThreadsStopped: true } });
    });
  }
  // True for what the client does not see.
  take(message) {
    if (message.type === 'response') { const answer = this.asked.get(message.request_seq); if (!answer) return false; this.asked.delete(message.request_seq); answer(message); return true; }
    const active = this.active; if (!active || message.type !== 'event') return false;
    if (message.event === 'continued') return true;
    if (message.event === 'terminated' || message.event === 'exited') { this.active = undefined; return false; }
    if (message.event !== 'stopped') return false;
    if (message.body?.threadId !== active.threadId || !/^(?:step|breakpoint)/u.test(message.body.reason ?? '')) { this.active = undefined; return false; }
    this.ask('stackTrace', { threadId: active.threadId, startFrame: 0, levels: 1 }, ({ success, body }) => {
      if (this.active !== active) return;
      const frame = body?.stackFrames?.[0], inside = success && frame && !active.paused && body.totalFrames === active.frames && frame.name === active.name && frame.line >= active.first && frame.line <= active.last;
      if (inside) return this.step();
      this.active = undefined; this.deliver(message);
    });
    return true;
  }
  // Pause can come between two steps.
  pause() { if (this.active) this.active.paused = true; }
  dispose() { this.active = undefined; this.asked.clear(); }
}

module.exports = { createDebugViews, tellTypes, BlockStep, STEP_OUT_OF_BLOCK };
