'use strict';

const { spawn } = require('node:child_process');
const path = require('node:path');
const { layoutSources } = require('../inspections/inspector-sources');
const { readCodeStyle } = require('./code-style');
const { clean, escaped, prepareClasses, program, unescaped } = require('./own-java');

// Lays out Java as IntelliJ IDEA does (runtime/java-layout). It is a process of its own beside the inspector: that one can be busy with a file for seconds, needs the
// compiler of the engine and gets another agent for Lombok, while a layout only needs the text, starts in a fifth of a second and must answer at once.

// Where the compiled layout stands in the engine's folder of the desktop app.
const LAYOUT_FOLDER = 'java-layout';
const FLAGS = ['-Dfile.encoding=UTF-8', '-Duser.language=en', '-Xmx2g', '-XX:+UseSerialGC'];
// So long the process may go on with a text that nobody waits for, when others stand behind it.
const GRACE = 300;

const prepareLayout = (engine, folder) => prepareClasses({ engine, folder, name: LAYOUT_FOLDER, main: 'JavaLayout', sources: layoutSources(), what: 'The layout of Java code' });

/** engine: { javaHome, root }, or a function that answers it; storage: a folder for the compiled classes; rest: the process ends when nobody asked for so long; limit: so long a text may take. */
class JavaLayout {
  #jobs = new Map(); #number = 0; #child; #starting; #timer; #waited; #edits = [];
  constructor({ engine, storage, rest = 15 * 60_000, limit = 20_000 }) { Object.assign(this, { engine, storage, rest, limit }); }

  /**
   * The edits [{ start, end, text }], from the front to the back, that lay out a text. style: the value of rocketbrain.java.codeStyle; level: of the language, 25 when it isn't known; ranges:
   * [[start, end]], the parts that may change, else all of it; keepsLines: none comes or goes, only their depth changes; signal: nobody waits any more.
   */
  layout(text, { style = {}, level = 25, ranges = [], keepsLines = false, signal } = {}) {
    if (this.isDisposed) return Promise.reject(Error('The layout was closed.')); if (signal?.aborted) return Promise.reject(signal.reason);
    const number = String(++this.#number), lines = [...Object.entries(readCodeStyle(style)).map(([field, value]) => `set\t${field}\t${escaped(String(value))}`), `level\t${level}`, ...keepsLines ? ['lines'] : [], ...ranges.map(([start, end]) => `range\t${start}\t${end}`), `text\t${escaped(text)}`, `go\t${number}`, ''];
    return new Promise((resolve, reject) => {
      const stop = () => { if (!this.#jobs.has(number)) return; job.isOver = true; if (job.isSent) { this.#child?.stdin.write(`stop\t${number}\n`); this.#leave(number); } else this.#jobs.delete(number); reject(signal.reason); };
      const over = then => value => { signal?.removeEventListener('abort', stop); if (!job.isOver) { job.isOver = true; then(value); } };
      const job = { request: lines.join('\n'), resolve: over(resolve), reject: over(reject) }; signal?.addEventListener('abort', stop, { once: true }); this.#jobs.set(number, job); this.#send();
    });
  }

  #send() {
    this.#starting ??= this.#start(); const starting = this.#starting;
    starting.then(() => { if (this.#starting !== starting || !this.#child) return; for (const job of this.#jobs.values()) if (!job.isSent) { job.isSent = true; this.#child.stdin.write(job.request); } this.#wait(); },
      error => { if (this.#starting !== starting) return; this.#starting = undefined; const jobs = [...this.#jobs.values()]; this.#jobs.clear(); for (const job of jobs) job.reject(error); });
  }
  async #start() {
    const engine = typeof this.engine === 'function' ? await this.engine() : this.engine; if (!engine) throw Error('The Java engine is needed to lay out Java code.');
    const classpath = await prepareLayout(engine, this.storage); if (this.isDisposed) throw Error('The layout was closed.');
    const child = this.#child = spawn(path.join(engine.javaHome, 'bin', program('java')), [...FLAGS, '-cp', classpath.join(path.delimiter), 'JavaLayout'], { env: clean(), windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
    let rest = '', errors = ''; child.stderr.setEncoding('utf8').on('data', part => { if (errors.length < 65536) errors += part; }); child.stdin.on('error', () => {}); this.#edits = [];
    child.stdout.setEncoding('utf8').on('data', part => { const lines = (rest + part).split(/\r?\n/u); rest = lines.pop(); if (this.#child === child) for (const line of lines) this.#line(line); });
    const ended = error => { if (this.#child === child) this.#ended(error ?? Error(errors.trim().split(/\r?\n/u).find(line => line && !/^WARNING/u.test(line)) || 'The layout of Java code ended.')); };
    child.on('error', ended); child.on('close', () => ended());
  }
  #line(line) {
    const [what, ...part] = line.split('\t'); if (what === 'edit') { this.#edits.push({ start: Number(part[0]), end: Number(part[1]), text: unescaped(part[2]) }); return; }
    const job = this.#jobs.get(part[0]), edits = this.#edits; this.#edits = []; if (!job) return; this.#jobs.delete(part[0]);
    if (what === 'done') job.resolve(edits); else job.reject(Error(`The code could not be laid out. ${unescaped(part[1] ?? '')}`.trim())); this.#wait();
  }
  /** The first one waits for its answer; without any the process may rest. */
  #wait() {
    if (!this.#child) return; const [first] = this.#jobs.keys(); if (first && first === this.#waited) return; const isBusy = first !== undefined; this.#waited = first; clearTimeout(this.#timer);
    this.#timer = setTimeout(() => { if (isBusy) this.#ended(Error('The layout of this file took too long.')); else this.#stop(); }, isBusy ? this.limit : this.rest); if (!isBusy) this.#timer.unref?.();
  }
  /** Somebody has given up a text: it asks between its steps whether it may stop, and when a step is long the process ends. */
  #leave(number) { setTimeout(() => { const [first] = this.#jobs.keys(); if (first === number && this.#child) this.#ended(Error('Nobody waits for the layout any more.')); }, GRACE).unref?.(); }
  /** What the process was busy with fails, the others are asked for anew. */
  #ended(error) {
    this.#stop(); const [first] = this.#jobs; if (first) { this.#jobs.delete(first[0]); first[1].reject(error); } for (const [number, job] of this.#jobs) if (job.isOver) this.#jobs.delete(number); else job.isSent = false; if (this.#jobs.size) this.#send();
  }
  #stop() { clearTimeout(this.#timer); this.#waited = undefined; const child = this.#child; this.#child = this.#starting = undefined; child?.kill(); }
  dispose() { this.isDisposed = true; this.#stop(); const jobs = [...this.#jobs.values()]; this.#jobs.clear(); for (const job of jobs) job.reject(Error('The layout was closed.')); }
}

/** The text with the edits in it. */
function applyEdits(text, edits) { let out = '', at = 0; for (const edit of edits) { out += text.slice(at, edit.start) + edit.text; at = edit.end; } return out + text.slice(at); }

module.exports = { JavaLayout, LAYOUT_FOLDER, applyEdits, prepareLayout };
