'use strict';

// Settings > Debugger > Stepping: Step Into goes past simple getters and class loaders. The engine leaves out classes by their names and does not
// know what a method does, so the method that was entered is looked at here. One that is not meant is left again, and Step Into goes on from
// there: to the next call of the line, or to the next line. The client sees one step.

const fs = require('node:fs/promises');
const { fileURLToPath } = require('node:url');

const ROUNDS = 60, NAME = '[\\p{L}_$][\\p{L}\\p{N}_$]*';
const FIELD = new RegExp(`^(?:.*\\{)?\\s*return\\s+(?:(?:this|${NAME})\\.)?${NAME}\\s*;\\s*\\}?\\s*(?://.*)?$`, 'u'), MADE = /^\s*@(?:\w+\.)*(?:Getter|Data|Value)\b/u;
// What a class loader is asked by the virtual machine and by programs.
const LOADS = new Set(['loadClass', 'findClass', 'getResource', 'getResources', 'getResourceAsStream', 'findResource', 'findResources', 'findLibrary', 'getClassLoadingLock', 'resources', 'getPermissions', 'loadClassInternal', 'checkPackageAccess']);

/** Whether the program, which has just come into a method, stands in one that does nothing but give a field: `name` is that of the frame, as Shelf.getName(). */
function isSimpleGetter(text, line, name) {
  const method = /(?:^|[.$])([\p{L}_$][\p{L}\p{N}_$]*)\(\)$/u.exec(name)?.[1], code = text.split(/\r?\n/u)[line - 1]; if (!method || code === undefined) return false;
  if (FIELD.test(code)) return true;
  // Lombok makes its methods at the annotation, and a record those of its parts at its head.
  if (MADE.test(code)) return /^(?:get|is)\P{Ll}/u.test(method);
  return new RegExp(`\\brecord\\s+${NAME}[^(]*\\((?:[^)]*[\\s>\\].])?${method.replace(/[$]/gu, '\\$&')}\\s*[,)]`, 'u').test(text.split(/\r?\n/u).slice(line - 1).join('\n').slice(0, 4000)) && /\brecord\s/u.test(code);
}

/** Whether the frame is a method of a class loader that is written in this file. */
function isClassLoader(text, name) {
  const [, type, method] = /^(?:.*[.$])?([\p{L}_$][\p{L}\p{N}_$]*)\.([\p{L}_$][\p{L}\p{N}_$]*)\(/u.exec(name) ?? []; if (!type || !LOADS.has(method)) return false;
  return new RegExp(`\\bclass\\s+${type.replace(/[$]/gu, '\\$&')}\\b[^{]*\\bextends\\s+[\\p{L}\\p{N}_$.]*ClassLoader\\b`, 'u').test(text);
}

const readFile = async raw => { const file = raw.startsWith('file:') ? fileURLToPath(raw) : raw; return /\.java$/iu.test(file) && !/^[a-z]{2,}:/iu.test(file) ? fs.readFile(file, 'utf8') : undefined; };

class StepInto {
  constructor({ write, deliver, stops, wants, read = readFile }) { Object.assign(this, { write, deliver, stops, wants, read }); this.asked = new Map(); this.sequence = 1_500_000_000; }
  ask(command, args, answer) { const seq = ++this.sequence; this.asked.set(seq, answer); this.write({ type: 'request', seq, command, arguments: args }); }
  /** A request of the client is on its way. One that names its call means that very method. */
  request(message) {
    const { threadId, targetId } = message.arguments ?? {}, wants = message.command === 'stepIn' && targetId === undefined ? this.wants() : undefined;
    const active = this.active = wants && (wants.getters || wants.loaders) ? { threadId, wants, rounds: 0 } : undefined;
    // How deep the program stands now tells later whether the step went into a method.
    if (active) this.ask('stackTrace', { threadId, startFrame: 0, levels: 1 }, ({ success, body }) => { if (success) active.depth = body?.totalFrames; });
  }
  go(active, command, message) {
    active.leaves = command === 'stepOut';
    this.ask(command, { threadId: active.threadId, rocketbrainStops: this.stops() }, ({ success }) => { if (success || this.active !== active) return; this.active = undefined; this.deliver(message); });
  }
  async passes(frame, { getters, loaders }) {
    const source = frame?.source?.path; if (typeof source !== 'string' || typeof frame.name !== 'string' || !(frame.line > 0)) return false;
    const text = await this.read(source); return typeof text === 'string' && (getters && isSimpleGetter(text, frame.line, frame.name) || loaders && isClassLoader(text, frame.name));
  }
  /** True for what the client does not see. */
  take(message) {
    if (message.type === 'response') { const answer = this.asked.get(message.request_seq); if (!answer) return false; this.asked.delete(message.request_seq); answer(message); return true; }
    const active = this.active; if (!active || message.type !== 'event') return false;
    if (message.event === 'terminated' || message.event === 'exited') { this.active = undefined; return false; }
    if (message.event === 'continued') return active.rounds > 0;
    if (message.event !== 'stopped') return false;
    if (message.body?.threadId !== active.threadId || message.body.reason !== 'step' || active.paused || active.rounds >= ROUNDS) { this.active = undefined; return false; }
    if (active.leaves) { this.go(active, 'stepIn', message); return true; }
    const done = passes => {
      if (this.active !== active) return; if (!passes || active.paused) { this.active = undefined; this.deliver(message); return; }
      active.rounds++; this.go(active, 'stepOut', message);
    };
    this.ask('stackTrace', { threadId: active.threadId, startFrame: 0, levels: 1 }, ({ success, body }) => { if (success && body?.totalFrames > active.depth) this.passes(body.stackFrames?.[0], active.wants).then(done, () => done(false)); else done(false); });
    return true;
  }
  // Pause can come between two steps.
  pause() { if (this.active) this.active.paused = true; }
  dispose() { this.active = undefined; this.asked.clear(); }
}

module.exports = { StepInto, isClassLoader, isSimpleGetter };
