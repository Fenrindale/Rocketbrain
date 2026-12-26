'use strict';

const { SaxesParser } = require('saxes');

// A finished test run as a file. The form is the XML that IntelliJ IDEA 2026.3 keeps for its Test History and writes with
// Export Test Results (_local/qa-0336/observed.md), so a file of either program opens in the other one.

const LIMIT = 64 * 1024 * 1024, MOST_NODES = 15000, STATES = { passed: 'passed', failed: 'failed', skipped: 'ignored', terminated: 'skipped' }, READ = { passed: 'passed', failed: 'failed', error: 'failed', ignored: 'skipped' };
const simple = name => String(name || '').split('.').at(-1), two = number => String(number).padStart(2, '0');

const plain = text => String(text ?? '').replace(/\0/gu, '\ufffd').toWellFormed().replace(/&/gu, '&amp;').replace(/</gu, '&lt;').replace(/>/gu, '&gt;')
  .replace(/[\u0001-\u0008\u000b-\u001f\u007f-\u0084\u0086-\u009f\ufffe\uffff]/gu, sign => sign >= '\ufffe' ? '\ufffd' : `&#${sign.charCodeAt(0)};`);
const inside = text => plain(text).replace(/"/gu, '&quot;').replace(/[\t\n\u0085\u2028]/gu, sign => `&#${sign.charCodeAt(0)};`);
const given = attributes => Object.entries(attributes).filter(([, value]) => value !== undefined && value !== null).map(([name, value]) => ` ${name}="${inside(value)}"`).join('');

/** The name of the root: the package, the class of a class or a method, or <default package> for all the tests of a module. */
function rootName(title) {
  return /^All in \S/u.test(title) ? '<default package>' : /^(.+) in \S.*$/u.exec(title)?.[1] ?? /^([\w$]+)\.[\w$]+$/u.exec(title)?.[1] ?? title;
}

/** What a run was started for, in the words of a run configuration: `{kind: method|class|package|pattern, …}`. */
function chosenOf(title, items) {
  const known = items.filter(item => item.className);
  if (items.length === 1 && known.length === 1) return known[0].methodName ? { kind: 'method', className: known[0].className, methodName: known[0].methodName } : { kind: 'class', className: known[0].className };
  if (/^All in \S/u.test(title) || items.length === 1) return { kind: 'package', packageName: '' };
  const named = /^([\w$.]+) in \S/u.exec(title)?.[1];
  if (named && known.length && known.every(item => item.className.startsWith(`${named}.`))) return { kind: 'package', packageName: named };
  return { kind: 'pattern', classes: known.map(({ className, methodName }) => ({ className, ...methodName ? { methodName } : {} })) };
}

// owner: the run configuration of Rocketbrain that started it.
function configuration(run, owner) {
  const chosen = run.chosen; if (!chosen) return [];
  const option = (name, value) => `<option${given({ name, value })}/>`, main = chosen.className ?? '', where = chosen.packageName ?? main.split('.').slice(0, -1).join('.');
  return [`    <config${given({ nameIsGenerated: run.owner ? undefined : 'true', configId: run.projects[0]?.framework === 'testng' ? 'TestNG' : 'JUnit', name: run.title, rocketbrainId: owner })}>`,
    ...[`<module${given({ name: run.projects[0]?.label ?? '' })}/>`, ...chosen.kind === 'pattern' ? ['<patterns>', ...chosen.classes.map(item => `    <pattern${given({ testClass: item.methodName ? `${item.className},${item.methodName}` : item.className })}/>`), '</patterns>'] : [],
      option('PACKAGE_NAME', where), ...main ? [option('MAIN_CLASS_NAME', main), option('METHOD_NAME', chosen.methodName ?? '')] : [], option('TEST_OBJECT', chosen.kind),
      '<method v="2">', '    <option name="Make" enabled="true"/>', '</method>'].map(line => `        ${line}`), '    </config>'];
}

/** The text of a run (`detail` of the result store). isKept: for this project, which knows the run configuration by its id. */
function writeTestRun(run, { by = 'Rocketbrain', when = new Date(run.startedAt), isKept = false } = {}) {
  const engine = node => /^\[engine:[^\]/]+\]$/u.test(node.testId ?? ''), below = new Map(), known = new Map(run.nodes.map(node => [node.id, node])), projects = run.nodes.filter(node => node.kind === 'project');
  for (const node of run.nodes) if (node.parentId) below.set(node.parentId, [...below.get(node.parentId) ?? [], node]);
  const under = id => (below.get(id) ?? []).sort((a, b) => a.order - b.order).flatMap(node => engine(node) ? under(node.id) : [node]);
  const time = node => node.durationMs ?? under(node.id).reduce((sum, item) => sum + time(item), 0);
  const output = (step, type, text) => text ? [`${step}<output type="${type}">${plain(text)}</output>`] : [];
  let top = projects.flatMap(node => under(node.id)), root = { name: rootName(run.title) };
  // A run of one class shows the class as its root, not again under it.
  if (top.length === 1 && top[0].kind === 'suite' && top[0].label === root.name) { root = { ...root, className: top[0].className, output: top[0].output }; top = under(top[0].id); }
  const place = node => node.className ? node.methodName ? `java:test://${node.className}/${node.methodName}` : `java:suite://${node.className}` : node.locationUrl;
  const lines = (node, step) => {
    const list = under(node.id), isTest = node.kind === 'test', failure = isTest ? node.failure : undefined, both = failure && typeof failure.expected === 'string' && typeof failure.actual === 'string';
    const name = isTest && node.methodName && node.label === node.methodName ? `${simple(node.className)}.${node.methodName}` : node.label, inner = `${step}    `;
    const content = [...both ? [`${inner}<diff${given({ actual: failure.actual, expected: failure.expected })}/>`] : [], ...output(inner, 'stdout', `${node.output ?? ''}${node.reason ? `${node.output && !node.output.endsWith('\n') ? '\n' : ''}${node.reason}\n` : ''}`),
      ...failure ? output(inner, 'stderr', (failure.stack || failure.message || '').replace(/\n?$/u, '\n')) : [], ...list.flatMap(child => lines(child, inner))];
    const head = `${step}<${isTest ? 'test' : 'suite'}${given({ duration: isTest && node.durationMs == null && node.status !== 'skipped' ? undefined : Math.round(time(node)), locationUrl: place(node), name, status: STATES[node.status] ?? 'skipped' })}`;
    return content.length ? [`${head}>`, ...content, `${step}</${isTest ? 'test' : 'suite'}>`] : [`${head}/>`];
  };
  const tests = run.nodes.filter(node => node.kind === 'test'), count = status => tests.filter(node => node.status === status).length;
  const counts = [['total', tests.length], ['failed', count('failed')], ['ignored', count('skipped')], ['passed', count('passed')]].filter(([name, value]) => name === 'total' || value);
  const said = `${projects.map(node => node.output ?? '').join('')}${root.output ?? ''}`, where = root.className ? `java:suite://${root.className}` : `java:suite://${run.chosen?.packageName ?? (root.name === '<default package>' ? '' : root.name)}`;
  return [`<?xml version="1.1" encoding="UTF-8"?><testrun${given({ duration: Math.max(0, (run.endedAt ?? run.startedAt) - run.startedAt), footerText: `Generated by ${by} on ${when.toLocaleString()}`, name: run.title })}>`,
    ...counts.map(([name, value]) => `    <count name="${name}" value="${value}"/>`), ...configuration(run, isKept && run.owner || undefined),
    ...said ? [`    <root${given({ name: root.name, location: where })}>`, ...output('        ', 'stdout', said), '    </root>'] : [`    <root${given({ name: root.name, location: where })}/>`],
    ...top.flatMap(node => lines(node, '    ')), '</testrun>', ''].join('\n');
}

// The error of a failed test within what it wrote: from the first line that names a class and has the lines of a stack behind it.
function failureIn(text) {
  const rows = text.split('\n'), stack = rows.findIndex(row => /^\s+at \S/u.test(row)); let from = -1;
  for (let at = 0; at < (stack < 0 ? rows.length : stack); at += 1) if (/^(?:[\p{L}\w$]+\.)+[\p{L}\w$]+(?::.*|\s*)$/u.test(rows[at])) { from = at; break; }
  if (from < 0) from = stack < 0 ? 0 : stack;
  const error = rows.slice(from).join('\n').trimEnd(), head = rows.slice(0, from).join('\n');
  return { before: head ? `${head}\n` : '', stack: error, message: /^[^:\n]*:[ \t]*([\s\S]*?)(?=\n\s+at \S|$(?![\s\S]))/u.exec(error)?.[1].trim() || error.split('\n')[0].trim() };
}

/** A run from its text: what `restore` of the result store takes. Throws when the text holds no test run. */
function readTestRun(text, { when = Date.now() } = {}) {
  const parser = new SaxesParser({ xmlns: false }), nodes = [], open = [], outputs = []; let problem, run, config, words, kind, order = 0;
  const number = value => { const found = Number(value); return Number.isFinite(found) && found >= 0 ? found : null; };
  const project = { id: 'saved', label: '', framework: 'junit' }, root = { id: 'saved root', projectId: project.id, testId: '@project', nativeId: null, parentId: null, kind: 'project', label: '', className: '', methodName: '', status: 'pending', durationMs: null, failure: null, output: '', order: order++ };
  nodes.push(root);
  parser.on('error', error => { problem ??= error; });
  parser.on('opentag', ({ name, attributes: has }) => {
    if (!run) { if (name !== 'testrun') throw Error('The file holds no test results.'); run = { title: has.name ?? '', duration: number(has.duration) ?? 0 }; return; }
    if (config && config.open) { if (name === 'module') config.module = has.name; else if (name === 'option' && config.depth === 0) config[has.name] = has.value; else if (name === 'pattern' && has.testClass) config.patterns.push(has.testClass); if (name !== 'module' && name !== 'option') config.depth += name === 'patterns' || name === 'pattern' ? 0 : 1; return; }
    if (name === 'config') { config = { open: true, depth: 0, patterns: [], id: has.configId, owner: has.rocketbrainId, named: has.nameIsGenerated !== 'true' }; return; }
    if (name === 'root') { root.label = has.name ?? ''; root.className = /^java:suite:\/\/((?:[\p{L}\w$]+\.)*[\p{Lu}][\p{L}\w$]*)$/u.exec(has.location ?? '')?.[1] ?? ''; open.push(root); return; }
    if (name === 'suite' || name === 'test') {
      if (nodes.length >= MOST_NODES) throw Error('The file holds too many test results.');
      const url = has.locationUrl ?? '', found = /^java:(test|suite):\/\/([^/[(]+)(?:\/([^[(]+))?/u.exec(url); let className = found?.[2] ?? '', methodName = found?.[3] ?? '';
      if (found?.[1] === 'test' && !methodName) { const at = className.lastIndexOf('.'); methodName = className.slice(at + 1); className = className.slice(0, Math.max(0, at)); }
      const label = name === 'test' && methodName && has.name === `${simple(className)}.${methodName}` ? methodName : has.name ?? '', parent = open.findLast(item => item.kind === 'suite') ?? root;
      const node = { id: `saved ${order}`, projectId: project.id, testId: `saved ${order}`, nativeId: null, parentId: parent.id, kind: name, label, className, methodName, uri: '', line: null, status: READ[has.status] ?? 'terminated', durationMs: number(has.duration), failure: null, output: '', order: order++, ...className ? {} : url ? { locationUrl: url } : {} };
      nodes.push(node); open.push(node); outputs.push([]); return;
    }
    if (name === 'diff') { const node = open.at(-1); if (node?.kind === 'test') node.diff = { expected: has.expected ?? '', actual: has.actual ?? '' }; return; }
    if (name === 'output') { words = ''; kind = has.type; }
  });
  parser.on('text', value => { if (words !== undefined) words += value; });
  parser.on('cdata', value => { if (words !== undefined) words += value; });
  parser.on('closetag', ({ name }) => {
    if (config?.open) { if (name === 'config') config.open = false; else if (!['module', 'option', 'patterns', 'pattern'].includes(name)) config.depth -= 1; return; }
    if (name === 'output') {
      const node = open.at(-1), said = (words ?? '').replace(/\r\n?/gu, '\n'); words = undefined; if (!node) return;
      if (kind === 'stderr' && node.kind === 'test' && node.status === 'failed') node.errors = `${node.errors ?? ''}${said}`; else node.output += said;
      return;
    }
    if (name === 'root') { open.pop(); return; }
    if (name !== 'suite' && name !== 'test') return;
    const node = open.pop(), { errors, diff } = node; delete node.errors; delete node.diff; if (node.kind !== 'test' || node.status !== 'failed') return;
    const error = failureIn(errors ?? ''); node.output += error.before; node.failure = { message: error.message || 'The test failed', stack: error.stack, expected: diff?.expected ?? null, actual: diff?.actual ?? null, frames: [] };
  });
  if (text.length > LIMIT) throw Error('The file is too large.');
  parser.write(text.replace(/^\ufeff/u, '')).close();
  if (problem) throw Error(`The file can't be read: ${problem.message}`);
  if (!run) throw Error('The file holds no test results.');
  project.label = config?.module ?? ''; project.framework = config?.id === 'TestNG' ? 'testng' : 'junit'; root.label ||= rootName(run.title);
  return { title: run.title || root.label, startedAt: when, endedAt: when + run.duration, projects: [project], nodes, chosen: chosenIn(config), ...config?.owner && { owner: config.owner } };
}
function chosenIn(config) {
  if (!config) return undefined; const kind = String(config.TEST_OBJECT ?? '').toLowerCase(), className = config.MAIN_CLASS_NAME ?? '', at = item => { const [name, methodName] = item.split(','); return { className: name, ...methodName ? { methodName } : {} }; };
  if (kind === 'package' || kind === 'directory') return { kind: 'package', packageName: config.PACKAGE_NAME ?? '' };
  if (kind === 'class' && className) return { kind, className };
  if (kind === 'method' && className && config.METHOD_NAME) return { kind, className, methodName: config.METHOD_NAME.replace(/\(.*$/su, '') };
  return config.patterns.length ? { kind: 'pattern', classes: config.patterns.map(at) } : undefined;
}

/** The discovered tests (`snapshot().tests`) that a choice means: the topmost ones, so that a class stands for its methods. */
function testsOf(chosen, tests) {
  const meant = chosen.kind === 'pattern' ? chosen.classes : [chosen];
  const fits = (item, want) => !item.className ? false : want.packageName !== undefined ? !want.packageName || item.className.startsWith(`${want.packageName}.`) : item.className === want.className && (!want.methodName || item.methodName === want.methodName);
  const found = tests.filter(item => meant.some(want => fits(item, want))), ids = new Map(tests.map(item => [`${item.projectId}\u0000${item.id}`, item])), taken = new Set(found);
  const inside = item => { for (let up = ids.get(`${item.projectId}\u0000${item.parentId}`), step = 0; up && step < 50; up = ids.get(`${up.projectId}\u0000${up.parentId}`), step += 1) if (taken.has(up)) return true; return false; };
  return found.filter(item => !inside(item));
}

const fileTitle = title => String(title).replace(/[^\p{L}\p{N}.\-]+/gu, '_').slice(0, 120) || 'Tests';
/** The name of a kept run, as the original writes it: `demo_in_shop - 2026.12.15 at 11h 19m 58s.xml`. */
const fileName = (title, when) => `${fileTitle(title)} - ${when.getFullYear()}.${two(when.getMonth() + 1)}.${two(when.getDate())} at ${two(when.getHours())}h ${two(when.getMinutes())}m ${two(when.getSeconds())}s.xml`;
const timeIn = name => { const found = / - (\d{4})\.(\d\d)\.(\d\d) at (\d\d)h (\d\d)m (\d\d)s(?: \d+)?\.xml$/u.exec(name); return found ? new Date(+found[1], found[2] - 1, +found[3], +found[4], +found[5], +found[6]).getTime() : undefined; };

module.exports = { writeTestRun, readTestRun, chosenOf, testsOf, rootName, fileTitle, fileName, timeIn };
