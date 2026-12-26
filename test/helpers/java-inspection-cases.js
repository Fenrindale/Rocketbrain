'use strict';

// Cases for the Java inspector (runtime/java-inspections), run by the real compiler of the Java engine. It needs ROCKETBRAIN_ENGINE_EXTENSION,
// the folder of an installed Rocketbrain extension.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { CHECKS, problemTable } = require('../../src/inspections/checks');
const { engineOptions } = require('../../src/inspections/inspections-vscode');
const { waysOf } = require('../../src/inspections/inspection-run');
const { readBundledEngine } = require('../../src/java/bundled-engine');

const installed = process.env.ROCKETBRAIN_ENGINE_EXTENSION, engine = installed && readBundledEngine(path.resolve(installed));
const folder = path.join(__dirname, '..', '..', 'runtime', 'java-inspections');
const applied = (text, edits) => { for (const [from, to, words] of [...edits].sort((a, b) => b[0] - a[0] || b[1] - a[1])) text = text.slice(0, from) + words + text.slice(to); return text; };

/**
 * cases: [{ id, code, name?, offered?, fixes?, options? }]. In code the marks « » stand around every place the inspection reports; without a
 * mark it must report nothing. offered: the place shows nothing, Alt+Enter only offers the fixes. fixes: { 'Name of a fix': the whole text after
 * it } for the first place. options: names of options as the inspector gets them, such as 'SomeInspection.itsOption'. Every case is a file in a
 * package of its own, unless it names one or is bare: a file without a class can't be in a package. file: its path from there, without ".java". given: { 'org/some/Library.java': text } for all cases. level: of the language, 25 without one.
 */
function inspectionCases(title, cases, { given = {}, level = 25 } = {}) {
  test(title, { skip: engine ? false : 'no engine in ROCKETBRAIN_ENGINE_EXTENSION', timeout: 180_000 }, async t => {
    const { inspectJava } = require('../../src/inspections/java-inspector'), work = fs.mkdtempSync(path.join(os.tmpdir(), 'rb-java-cases-'));
    t.after(() => fs.rmSync(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));
    const root = path.join(work, 'src'), write = (file, text) => { fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true }); fs.writeFileSync(path.join(root, file), text); return path.join(root, file); };
    const others = Object.entries(given).map(([file, text]) => write(file, text)), run = cases.map((item, index) => {
      const own = item.bare ? '' : /^\s*package\s+([\w.]+)\s*;/mu.exec(item.code.replaceAll(/[«»]/gu, ''))?.[1], head = own === undefined ? `package c${index};\n` : '', places = []; let text = head;
      for (const part of item.code.split(/([«»])/u)) if (part === '«') places.push([text.length]); else if (part === '»') places.findLast(place => place.length === 1).push(text.length); else text += part;
      const type = item.file ?? /\b(?:class|interface|enum|record)\s+(\w+)/u.exec(text)?.[1] ?? `Case${index}`;
      return { ...item, head, text, places, path: write(`${(own ?? `c${index}`).replaceAll('.', '/')}/${type}.java`, text) };
    });
    const names = Object.entries(problemTable()).filter(([code]) => code.startsWith('java:')).map(([code, id]) => [code.slice(5), id]);
    for (const options of new Set(run.map(item => JSON.stringify(item.options ?? [])))) {
      const now = run.filter(item => JSON.stringify(item.options ?? []) === options), ids = [...new Set(now.map(item => item.id))];
      for (const id of ids) assert.ok(CHECKS[id], `${id} has no entry in src/inspections`);
      const tools = Object.fromEntries(ids.map(id => [id, { on: true, rest: true, scopes: [], level: 'WARNING', options: {} }])), files = [...now.map((item, number) => ({ number, path: item.path, wanted: true })), ...others.map((file, at) => ({ number: now.length + at, path: file, wanted: false }))];
      const answer = await inspectJava({ checks: [...ids, ...JSON.parse(options)], names, options: engineOptions({ tools }), modules: [{ level, system: engine.javaHome, sources: [root], classpath: [], files }] }, { engine, storage: path.join(os.tmpdir(), 'rb-java-cases-classes'), folder: work, progress() {} });
      for (const [number, item] of now.entries()) await t.test(`${item.id}: ${item.name ?? item.code.replaceAll(/\s+/gu, ' ').trim().slice(0, 90)}`, () => {
        const found = (answer.files.get(number) ?? []).filter(problem => problem.id === item.id).sort((a, b) => a.start - b.start || a.end - b.end);
        const shown = list => { let text = item.text; for (const [at, mark] of list.flatMap(([from, to]) => [[from, '«'], [to, '»']]).sort((a, b) => b[0] - a[0])) text = text.slice(0, at) + mark + text.slice(at); return text.slice(item.head.length); };
        assert.equal(shown(found.map(problem => [problem.start, problem.end])), item.code); assert.deepEqual(found.map(problem => problem.isOffered === true), found.map(() => item.offered === true));
        if (item.fixes) assert.deepEqual(Object.fromEntries(waysOf(found[0]).map(way => [way.fix, applied(item.text, way.edits).slice(item.head.length)])), item.fixes);
      });
    }
  });
}

module.exports = { inspectionCases };
