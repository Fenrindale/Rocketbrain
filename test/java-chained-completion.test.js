'use strict';

// The rows that completion adds to those of the Java engine (docs/desktop-05540-java-chains.md): src/java/chained-completion.js and
// runtime/java-inspections/Chains.java. The tests that read Java use the engine of an installed app: ROCKETBRAIN_ENGINE_EXTENSION.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { readBundledEngine } = require('../src/java/bundled-engine');
const { LiveInspector } = require('../src/inspections/java-inspector');
const { CHAINS, chainedCompletions, chainedRows, fitsType, handedOn, parametersAround, wantedAt } = require('../src/java/chained-completion');
const { shapeCompletions } = require('../src/java/completion-list');
const { receiverAt, typedSource } = require('../src/java/postfix-templates');

const installed = process.env.ROCKETBRAIN_ENGINE_EXTENSION, engine = installed && readBundledEngine(path.resolve(installed)), withEngine = { skip: engine ? false : 'no engine in ROCKETBRAIN_ENGINE_EXTENSION', timeout: 300_000 };
const inRun = code => `package demo;\n\nimport java.util.List;\nimport java.util.Map;\nimport java.util.Optional;\nimport java.util.Set;\n\npublic class Chain {\n    void run(List<String> names, Set<Person> people, String[] words, Map<String, Integer> counts, Optional<Person> chosen, String text, List<? extends Person> some) {\n        ${code}\n    }\n\n    void send(String title, int amount, Person person) {\n    }\n}\n\nclass Person {\n    java.util.stream.IntStream stream() { return null; }\n}\n`;
/** What the compiler says of the value in front of the dot at |. */
function asker(t, level = 21) {
  const root = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'rb-chains-'))), live = new LiveInspector({ engine, storage: path.join(os.tmpdir(), 'rb-inspector-of-tests'), onError: error => { throw error; } });
  t.after(async () => { live.dispose(); await new Promise(resolve => { setTimeout(resolve, 200); }); fs.rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); });
  const modules = [{ level, system: engine.javaHome, sources: [root], classpath: [], roots: [root] }];
  return (text, at) => live.chains({ path: path.join(root, 'demo', 'Chain.java'), text, modules }, at);
}
const asked = async (ask, code) => { const marked = inRun(code), at = marked.indexOf('|'), text = marked.replace('|', ''), source = typedSource(text, receiverAt(text, at), at); return ask(source.text, source.at); };

test('the compiler tells what stands behind the stream() of a value', withEngine, async t => {
  const ask = asker(t), chains = async code => (await asked(ask, code)).filter(([what]) => what === 'chain').map(([, name, type, ...taken]) => `${name}(${taken.join(', ')}) ${type}`), names = await chains('names.|');
  for (const one of ['map(Function<? super String, ? extends R>) Stream<R>', 'filter(Predicate<? super String>) Stream<String>', 'sorted() Stream<String>', 'sorted(Comparator<? super String>) Stream<String>', 'count() long', 'toArray() Object[]', 'iterator() Iterator<String>', 'parallel() Stream<String>', 'toList() List<String>', 'mapToInt(ToIntFunction<? super String>) IntStream']) assert.ok(names.includes(one), `${one} in ${names.join('\n')}`);
  // What gives nothing and what is static is left out, and nothing stands there twice.
  assert.ok(!names.some(one => /^(?:forEach|forEachOrdered|close|of|builder|concat|empty|generate|iterate)\(/u.test(one))); assert.equal(new Set(names).size, names.length); assert.equal(names.filter(one => one.startsWith('reduce(')).length, 3);
  assert.deepEqual(await chains('int all = words.|'), names, 'an array of objects has the same'); assert.deepEqual((await asked(ask, 'words.|')).slice(0, 2), [['value', 'String[]'], ['array']]);
  assert.ok((await chains('counts.entrySet().|')).includes('filter(Predicate<? super Entry<String, Integer>>) Stream<Entry<String, Integer>>')); assert.ok((await chains('chosen.|')).includes('map(Function<? super Person, ? extends R>) Stream<R>'));
  assert.ok((await chains('some.|')).includes('filter(Predicate<? super Person>) Stream<Person>'), 'a wildcard has the name of its bound');
  const numbers = await chains('int[] a = {1}; a.|'); assert.ok(numbers.includes('map(IntUnaryOperator) IntStream') && numbers.includes('boxed() Stream<Integer>') && numbers.includes('summaryStatistics() IntSummaryStatistics')); assert.equal(numbers.filter(one => one.startsWith('iterator(')).length, 1);
  for (const code of ['counts.|', 'text.|', 'char[] a = {}; a.|', 'List.|', 'java.util.|']) assert.deepEqual(await chains(code), [], code);
  // One that nobody outside the package may call is none.
  assert.deepEqual(await chains('people.iterator().next().|'), []); assert.deepEqual(await asked(ask, 'text.|'), [['value', 'String']]);
});

test('the compiler tells which collectors end a stream', withEngine, async t => {
  const ask = asker(t), collectors = async code => (await asked(ask, code)).filter(([what]) => what === 'collector').map(([, name, type]) => `${name} ${type}`);
  assert.deepEqual(await collectors('names.stream().|'), ['joining String', 'toCollection Collection<String>', 'toSet Set<String>', 'toUnmodifiableList List<String>', 'toUnmodifiableSet Set<String>']);
  assert.deepEqual((await collectors('people.stream().|'))[0], 'toCollection Collection<Person>'); assert.deepEqual(await collectors('names.stream().mapToInt(String::length).|'), []); assert.deepEqual(await collectors('names.|'), []);
});

test('the rows of a value', () => {
  const rows = [['value', 'List<String>'], ['chain', 'map', 'Stream<R>', 'Function<? super String, ? extends R>'], ['chain', 'count', 'long'], ['chain', 'reduce', 'U', 'U', 'BiFunction<U, ? super String, U>', 'BinaryOperator<U>'], ['chain', 'allMatch', 'boolean', 'Predicate<? super String>']];
  const made = (code, given, rest = '') => { const marked = inRun(code), at = marked.indexOf('|'), text = marked.replace('|', ''); return chainedRows(text, receiverAt(text, at), given, rest); };
  assert.deepEqual(made('names.|', rows).map(row => [row.label + row.more, row.type, row.text, row.rank]), [['stream().map(Function<? super String, ? extends R> mapper)', 'Stream<R>', 'stream().map($0)', [3, 2, 'map']], ['stream().count()', 'long', 'stream().count()', [3, 2, 'count']],
    ['stream().reduce(U identity, BiFunction<U, ? super String, U> accumulator, BinaryOperator<U> combiner)', 'U', 'stream().reduce($0)', [3, 2, 'reduce']], ['stream().allMatch(Predicate<? super String> predicate)', 'boolean', 'stream().allMatch($0)', [3, 2, 'allmatch']]]);
  assert.deepEqual(made('long all = names.|', rows).map(row => row.rank[0]), [3, 1, 3, 3], 'what the declaration wants goes first'); assert.equal(made('names.|', rows, '(x -> x)')[0].text, 'stream().map', 'brackets that are there are used');
  const [array] = made('words.|', [['value', 'String[]'], ['array'], rows[1]]); assert.deepEqual([array.text, array.imports, inRun('words.').slice(array.start, array.start + 6)], ['Arrays.stream(words).map($0)', ['java.util.Arrays'], 'words.']);
  assert.deepEqual(made('text.|', [['value', 'String']]).map(row => [row.text, row.imports, row.like, row.isFirst]), [['getBytes(StandardCharsets.UTF_8)$0', ['java.nio.charset.StandardCharsets'], 'getBytes', true], ['toLowerCase(Locale.ROOT)$0', ['java.util.Locale'], 'toLowerCase', true], ['toUpperCase(Locale.ROOT)$0', ['java.util.Locale'], 'toUpperCase', true]]);
  const ends = [['value', 'Stream<String>'], ['collector', 'joining', 'String'], ['collector', 'toCollection', 'Collection<String>'], ['collector', 'toUnmodifiableList', 'List<String>']], shown = (code, rest) => made(code, ends, rest).map(row => [row.text, row.rank?.[0] ?? row.like]);
  assert.deepEqual(shown('names.stream().|'), [['collect(Collectors.joining())$0', 'collect'], ['collect(Collectors.toCollection($0))', 'collect'], ['collect(Collectors.toUnmodifiableList())$0', 'collect']]);
  assert.deepEqual(shown('List<String> all = names.stream().|'), [['collect(Collectors.joining())$0', 'collect'], ['collect(Collectors.toCollection($0))', 'collect'], ['collect(Collectors.toUnmodifiableList());$0', 1]]); assert.equal(shown('List<String> all = names.stream().|', ';')[2][0], 'collect(Collectors.toUnmodifiableList())$0');
  assert.deepEqual(shown('List<Integer> all = names.stream().|').map(row => row[1]), ['collect', 'collect', 'collect']);
});

test('the type that a declaration wants', () => {
  const at = marked => wantedAt(marked.replace('|', ''), marked.indexOf('|'));
  assert.equal(at('{ List<String> all = |'), 'List<String>'); assert.equal(at('{ final java.util.Map<String, List<Integer>> all = |'), 'java.util.Map<String, List<Integer>>'); assert.equal(at('; int[] a = |'), 'int[]'); assert.equal(at('{ // say\n  long n = |'), 'long');
  for (const none of ['{ all = |', '{ int a = 1 + |', '{ return |', '{ int a, b = |', '{ call(|']) assert.equal(at(none), undefined, none);
  assert.deepEqual([['List<String>', 'List<String>'], ['Collection<String>', 'List<String>'], ['java.util.List<String>', 'List<String>'], ['List', 'List<String>'], ['CharSequence', 'String']].map(pair => fitsType(...pair)), [true, true, true, true, true]);
  assert.deepEqual([['List<Integer>', 'List<String>'], ['Set<String>', 'List<String>'], ['String[]', 'String'], [undefined, 'String'], ['int', 'long']].map(pair => fitsType(...pair)), [false, false, false, false, false]);
});

test('the parameters of the method around are handed on together', () => {
  const text = inRun('').replace('    void send(', '    void again(final String title, @Deprecated java.util.List<Person> all, int amount) {\n        send();\n    }\n\n    void send('), own = parametersAround(text, text.indexOf('send()') + 5); assert.deepEqual(own.map(one => one.name), ['title', 'all', 'amount']);
  const signature = (label, ...parameters) => ({ label, parameters: parameters.map(one => ({ label: one })) }), full = 'send(String title, List<Person> all)';
  assert.equal(handedOn(own, [signature('send()'), signature('send(String title)', 'String title'), signature(full, [5, 17], [19, 35])]), 'title, all'); assert.equal(handedOn(own, [signature('x', 'int amount', 'String title')]), 'amount, title', 'in the order of the call');
  assert.equal(handedOn(own, [signature('x', 'String title', 'long amount')]), undefined); assert.equal(handedOn(own, [signature('x', 'String title', 'int other')]), undefined); assert.equal(handedOn(own.slice(0, 1), [signature('x', 'String title', 'int amount')]), undefined); assert.equal(handedOn(own, undefined), undefined);
});

// ----- In the list, with a small stand-in for the editor
class Position { constructor(line, character) { this.line = line; this.character = character; } }
class Range { constructor(start, end) { this.start = start; this.end = end; } }
class SnippetString { constructor(value) { this.value = value; } }
class CompletionItem { constructor(label, kind) { this.label = label; this.kind = kind; } }
class CompletionList { constructor(items, isIncomplete) { this.items = items; this.isIncomplete = isIncomplete; } }
class TextEdit { constructor(range, newText) { this.range = range; this.newText = newText; } }
const CompletionItemKind = {}; ['Text', 'Method', 'Function', 'Constructor', 'Field', 'Variable', 'Class', 'Interface', 'Module', 'Keyword', 'Snippet'].forEach((name, index) => { CompletionItemKind[name] = index; CompletionItemKind[index] = name; });
const documentOf = text => ({ version: 1, languageId: 'java', isClosed: false, uri: 'file:///A.java', getText: () => text, positionAt: at => { const lines = text.slice(0, at).split('\n'); return new Position(lines.length - 1, lines.at(-1).length); }, offsetAt: ({ line, character }) => text.split('\n').slice(0, line).reduce((sum, row) => sum + row.length + 1, 0) + character });
/** The list at |, with the proposals of an engine and the answers of the commands. */
async function listed(marked, proposals, answers, options = {}) {
  const at = marked.indexOf('|'), text = marked.replace('|', ''), document = documentOf(text), position = document.positionAt(at), told = [], vscode = { Position, Range, SnippetString, CompletionItem, CompletionList, CompletionItemKind, TextEdit, commands: { executeCommand: async (id, ...args) => { told.push([id, ...args.slice(1)]); return answers[id]; } } };
  const start = /[\p{L}\p{N}_$]*$/u.exec(text.slice(0, at)).index, range = { inserting: new Range(document.positionAt(start), position), replacing: new Range(document.positionAt(start), position) };
  const items = proposals.map(([name, number, owner, kind = 'Method']) => Object.assign(new CompletionItem({ label: name.split('(')[0], detail: kind === 'Method' ? `(${name.split('(')[1]}` : undefined }, CompletionItemKind[kind]), { sortText: `99999${number}`, detail: kind === 'Method' ? `${owner}.${name} : x` : undefined, insertText: new SnippetString(name), range, command: { arguments: [null] } }));
  const more = await chainedCompletions(vscode, document, position, {}), shaped = shapeCompletions(vscode, document, position, items, { more, ...options }), result = [...shaped.items ?? shaped].sort((a, b) => a.sortText < b.sortText ? -1 : 1), label = item => typeof item.label === 'string' ? item.label : item.label.label + (item.label.detail ?? '');
  /** The text after a row was taken, with | for the caret. */
  const taken = name => {
    const item = result.find(one => label(one).startsWith(name)); assert.ok(item, name); const edits = [{ range: item.range.inserting, newText: item.insertText.value.includes('$0') ? item.insertText.value.replace('$0', '|') : `${item.insertText.value}|` }, ...item.additionalTextEdits ?? []].map(edit => [document.offsetAt(edit.range.start), document.offsetAt(edit.range.end), edit.newText]);
    return edits.sort((a, b) => b[0] - a[0] || b[1] - a[1]).reduce((now, [from, to, words]) => now.slice(0, from) + words + now.slice(to), text);
  };
  return { names: result.map(label), result, told, taken };
}
const line = (text, part) => text.split('\n').find(one => one.includes(part))?.trim();

test('in the list the rows stand behind the members of the value and before those of every object', async () => {
  const answers = { [CHAINS]: [['value', 'List<String>'], ['chain', 'sorted', 'Stream<String>'], ['chain', 'sorted', 'Stream<String>', 'Comparator<? super String>'], ['chain', 'skip', 'Stream<String>', 'long']] };
  const engineRows = [['sort(Comparator c)', 9035, 'List'], ['size()', 9035, 'List'], ['getClass()', 9035, 'Object']], { names, told, taken, result } = await listed(inRun('names.|'), engineRows, answers);
  assert.deepEqual(names, ['size()', 'sort(Comparator c)', 'stream().skip(long n)', 'stream().sorted()', 'stream().sorted(Comparator<? super String> comparator)', 'getClass()']); assert.equal(line(taken('stream().skip'), 'skip'), 'names.stream().skip(|)'); assert.equal(line(taken('stream().sorted()'), 'sorted'), 'names.stream().sorted()|');
  // The compiler is asked about the value alone, as something that is kept.
  assert.equal(told.length, 1); assert.match(told[0][1], /\n {8}var rocketbrain\$ = names;\n/u); assert.equal(told[0][1].slice(0, told[0][2]).endsWith('= names'), true);
  // The letters are compared with the name of the method, and a row that was chosen comes first the next time.
  const skip = result.find(item => item.filterText === 'skip'), { key } = skip.command.arguments[1]; assert.equal(skip.command.arguments[1].call, true); assert.equal((await listed(inRun('names.|'), engineRows, answers, { recent: [key] })).names[0], 'stream().skip(long n)');
  assert.deepEqual((await listed(inRun('names.S|'), [], answers)).names, [], 'the first letter is as it is written'); assert.deepEqual((await listed(inRun('names.so|'), [], answers)).names.length, 3); assert.equal((await listed(inRun('names.|'), engineRows, {})).names.length, 3, 'nobody answers');
});

test('an array becomes a stream, and a filled call stands before the others of its name', async () => {
  const array = await listed(inRun('words.so|'), [], { [CHAINS]: [['value', 'String[]'], ['array'], ['chain', 'sorted', 'Stream<String>']] }), text = array.taken('stream().sorted'); assert.equal(line(text, 'sorted'), 'Arrays.stream(words).sorted()|'); assert.match(text, /\nimport java\.util\.Arrays;\n/u);
  const lower = await listed(inRun('text.to|'), [['toLowerCase()', 9035, 'String'], ['toLowerCase(Locale locale)', 9035, 'String'], ['toCharArray()', 9035, 'String']], { [CHAINS]: [['value', 'String']] });
  assert.deepEqual(lower.names, ['getBytes(StandardCharsets.UTF_8)', 'toCharArray()', 'toLowerCase(Locale.ROOT)', 'toLowerCase()', 'toLowerCase(Locale locale)', 'toUpperCase(Locale.ROOT)']); const made = lower.taken('toLowerCase(Locale.ROOT)'); assert.equal(line(made, 'ROOT'), 'text.toLowerCase(Locale.ROOT)|'); assert.match(made, /\nimport java\.util\.Locale;\n/u);
  const ends = await listed(inRun('Set<String> all = names.stream().|'), [['collect(Collector c)', 9035, 'Stream'], ['count()', 9035, 'Stream']], { [CHAINS]: [['value', 'Stream<String>'], ['collector', 'joining', 'String'], ['collector', 'toSet', 'Set<String>']] });
  assert.deepEqual(ends.names, ['collect(Collectors.toSet())', 'collect(Collector c)', 'collect(Collectors.joining())', 'count()']); assert.equal(line(ends.taken('collect(Collectors.toSet'), 'toSet'), 'Set<String> all = names.stream().collect(Collectors.toSet());|');
});

test('in the brackets of a call the parameters are one row behind the variables', async () => {
  const signatures = { signatures: [{ label: 'x', parameters: [{ label: 'String title' }, { label: 'int amount' }, { label: 'Person person' }] }] }, answers = { 'vscode.executeSignatureHelpProvider': signatures }, around = code => inRun('').replace('    void send(', `    void again(String title, int amount, Person person) {\n        ${code}\n    }\n\n    void send(`);
  const { names, taken, told } = await listed(around('send(|);'), [['title', 9161, '', 'Variable'], ['toString()', 9163, 'Object']], answers); assert.deepEqual(names.filter(name => /title|toString/u.test(name)), ['title', 'title, amount, person', 'toString()']); assert.equal(line(taken('title, '), 'send(t'), 'send(title, amount, person|);'); assert.equal(told.length, 1);
  for (const code of ['send(title, |);', 'send(|, 3);', 'int a = |;', '"send(|)";', 'names.|']) assert.ok(!(await listed(around(code), [], answers)).names.includes('title, amount, person'), code);
});
