'use strict';

// Which names Lombok makes (src/java/lombok-made.js). Every expected name was read from the classes that javac made with Lombok 1.18.48;
// java-lombok-rename.integration.test.js compares a class of each kind with a Lombok that is at hand.

const assert = require('node:assert/strict');
const path = require('node:path');
const { test } = require('node:test');
const { configFor, madeByMethods, madeWith, mentionsOf, namesFrom, singularOf, sourceOf, subjectAt } = require('../src/java/lombok-made');

const HEAD = 'import lombok.*; import lombok.experimental.*;\n', root = path.resolve('/moor'), PLAIN = configFor(path.join(root, 'A.java'), async () => undefined);
const settings = files => configFor(path.join(root, 'port/A.java'), async file => files[path.relative(root, file).split(path.sep).join('/')]);
/** What is made from the names of a class: { field: 'its words' }, those of a builder that nobody wrote by hand left out. */
async function made(text, config = PLAIN, all = HEAD + text) {
  const source = sourceOf(all), words = {}, now = await config;
  for (const { value, start } of source.tokens) { const subject = subjectAt(source, start); if (subject) words[subject.kind === 'type' ? `class ${value}` : value] = namesFrom(source, subject, value, now).filter(item => item.word && item.kind !== 'part').map(item => item.word).join(' '); }
  return words;
}
const one = async (...parts) => Object.values(await made(...parts)).slice(1).join(' | ');

test('accessors of plain fields', async () => {
  assert.deepEqual(await made('@Data @With @WithBy @AllArgsConstructor class A { int one; boolean isOpen; boolean wide; boolean issue; Boolean isBox; int aField; int uRL; boolean is1; static int no; final int fixed = 1; int $sign; }'), { 'class A': '', one: 'getOne setOne withOne withOneBy', isOpen: 'isOpen setOpen withOpen withOpenBy',
    wide: 'isWide setWide withWide withWideBy', issue: 'isIssue setIssue withIssue withIssueBy', isBox: 'getIsBox setIsBox withIsBox withIsBoxBy', aField: 'getAField setAField withAField withAFieldBy', uRL: 'getURL setURL withURL withURLBy', is1: 'is1 set1 with1 with1By', no: '', fixed: 'getFixed', $sign: '' });
  assert.equal(await one('class A { @Getter int one; @Setter @With int two, three; @Getter static int four; int five; }'), 'getOne | setTwo withTwo | setThree withThree | getFour | ');
  assert.equal(await one('@Data @With @Builder @FieldNameConstants class A { @Getter int $one; @Getter static int two; }'), 'get$one | getTwo');
  assert.equal(await one('@Value class A { int one; @NonFinal int two = 1; int three = 1; }'), 'getOne | getTwo | getThree'); assert.equal(await one('@Wither class A { int one; }'), 'withOne');
});

test('accessors with a prefix, without get and set, and what a class inherits from the one around it', async () => {
  assert.equal(await one('@Data @With @Builder @Accessors(prefix = {"m", "f_"}) class A { int mOne; int f_two; int f_Three; int m1; boolean mIsOpen; int mark; int m; int other; }'),
    'getOne setOne withOne one | getTwo setTwo withTwo two | getThree setThree withThree three | get1 set1 with1 1 | isOpen setOpen withOpen isOpen | mark | m | other');
  assert.equal(await one('@Data @With @Accessors(fluent = true) class A { boolean isOpen; int one; }'), 'isOpen isOpen withOpen | one one withOne');
  assert.deepEqual(await made('@Accessors(prefix = "m", fluent = true) class A { @Getter static class B { int mOne; int two; } @Getter @Accessors(chain = true) static class C { int mOne; @Accessors(prefix = "", fluent = false) int mTwo; } }'), { 'class A': '', 'class B': '', mOne: 'one', two: '', 'class C': '', mTwo: 'getMTwo' });
  assert.equal(await one('@Getter @Accessors(prefix = "_") class A { int __four; int five; }'), 'get_four | ');
});

test('builders: their methods, the ones for a single value, and their classes', async () => {
  assert.deepEqual(await made('@Builder(setterPrefix = "with") @Accessors(prefix = "_") class A { @Singular java.util.List<String> _eggBoxes; @Singular("way") java.util.Map<String, String> _paths; int one; static int two; final int three = 1; @Builder.Default final int four = 4; }'),
    { 'class A': 'ABuilder', _eggBoxes: 'withEggBoxes withEggBox clearEggBoxes', _paths: 'withPaths withWay clearPaths', one: 'withOne', two: '', three: '', four: 'withFour' });
  assert.deepEqual(await made('class A { int one; @Builder A(int uno, @Singular java.util.List<String> dogs) { } @Builder static int[] many(String two) { return null; } void none(int three) { } }'), { 'class A': 'ABuilder', one: '', uno: 'uno', dogs: 'dogs dog clearDogs', two: 'two', three: '' });
  assert.deepEqual(await made('@Builder @With record R(String mark, boolean isOpen) { }'), { 'class R': 'RBuilder', mark: 'withMark mark', isOpen: 'withOpen isOpen' });
  assert.deepEqual(await made('@SuperBuilder class A { int one; }'), { 'class A': 'ABuilder ABuilderImpl', one: 'one' });
  assert.deepEqual([await made('@Builder(builderClassName = "Maker") class A { }'), await made('@Builder(builderClassName = "My*") class B { }')], [{ 'class A': '' }, { 'class B': 'MyB' }]);
  assert.equal(await one('class A { Object a = new Object() { @Getter int one; }; void a() { @Getter int two = 1; } }'), '');
});

test('constants with the names of the fields', async () => {
  assert.deepEqual(await made('@FieldNameConstants record A(int one, int twoWords) { }'), { 'class A': '', one: 'one', twoWords: 'twoWords' });
  const word = async (text, config) => (await one(text, config)); assert.equal(await word('@FieldNameConstants class A { int mOne; static int two; @FieldNameConstants.Exclude int three; int $four; }'), 'mOne |  |  | ');
  assert.equal(await word('@FieldNameConstants(onlyExplicitlyIncluded = true) class A { int one; @FieldNameConstants.Include int two; }'), ' | two');
  assert.equal(await word('@FieldNameConstants class A { int twoWords; int aURLHere; int x2y; }', settings({ 'lombok.config': 'lombok.fieldNameConstants.uppercase = true' })), 'TWO_WORDS | A_U_R_L_HERE | X2Y');
});

test('lombok.config: the closest folder counts, lists are gathered, and what is imported comes first', async () => {
  const words = files => one('@Data @With @Builder class A { int aOne; boolean bIsTwo; int cThree; }', settings(files));
  assert.equal(await words({ 'lombok.config': 'lombok.accessors.prefix += a\nlombok.accessors.fluent = true\n', 'port/lombok.config': '# more\n  LOMBOK.accessors.prefix+=b\r\nclear lombok.accessors.fluent\n' }), 'getOne setOne withOne one | isTwo setTwo withTwo isTwo | cThree');
  assert.equal(await words({ 'lombok.config': 'lombok.accessors.prefix += a', 'port/lombok.config': 'config.stopBubbling = true\nimport ../other.config\nimport ~/no.config\nlombok.accessors.prefix -= c', 'other.config': 'import other.config\nlombok.accessors.prefix += b\nlombok.accessors.prefix += c' }), 'aOne | isTwo setTwo withTwo isTwo | cThree');
  assert.equal(await words({ 'port/lombok.config': 'lombok.accessors.capitalization = beanspec\nlombok.getter.noIsPrefix = TRUE' }), 'getaOne setaOne withaOne aOne | getbIsTwo setbIsTwo withbIsTwo bIsTwo | getcThree setcThree withcThree cThree');
  assert.deepEqual(await made('@Builder class A { } @SuperBuilder class B { }', settings({ 'lombok.config': 'lombok.builder.className = Make*' })), { 'class A': 'MakeA', 'class B': 'MakeB MakeBImpl' });
});

test('one of many, as Lombok finds it', () => {
  const pairs = 'quizzes quiz,eggQuizzes eggQuiz,bigMatrices bigMatrix,httpStatuses httpStatus,userAliases userAlias,taxes taxe,testes testis,mice mouse,police -,news -,renews renew,men man,omen -,women woman,hypotheses hypothesis,databases database,grandchildren grandchild,moves move,zombies zombie,focus -,basis -,series -,cities city,ties ty,foes fo,heroes hero,archives archive,natives native,classes class,churches church,boxes box,shelves shelf,curves curf,leaves leaf,cleaves -,knives -,lives -,grass -,s -,es e,is i,labels label,dogs dog,data -,owner -,items2 -,Labels Label,STATUSES Status,houses house,gases gase,IDs ID,caches cach,axes -,bigAxes -,slice -';
  for (const [many, single] of pairs.split(',').map(item => item.split(' '))) assert.equal(singularOf(many) ?? '-', single, many);
});

test('annotations of others with the same names, and Lombok with its package', async () => {
  const text = body => `class A { ${body} }`; assert.equal(await one('', PLAIN, `import lombok.Data;\nimport shop.Builder;\nimport lombok.experimental.*;\n@Data @Builder @With ${text('int one;')}`), 'getOne setOne');
  assert.equal(await one('', PLAIN, `import lombok.Builder.Default;\n@lombok.Builder @lombok.experimental.WithBy(access = lombok.AccessLevel.PUBLIC) ${text('@Default final int one = 1; @lombok.Getter(lazy = true) private final int two = 2; @Getter int three;')}`), 'one | getTwo | withThreeBy three');
  assert.equal(await one('', PLAIN, 'import lombok.With;\npublic @With(value = AccessLevel.NONE) final class A { int one; }'), 'withOne');
});

test('a rename in a class that somebody wrote members of', async () => {
  const config = await PLAIN, rows = (text, name, next) => { const source = sourceOf(HEAD + text), subject = subjectAt(source, source.tokens.find(token => token.value === name).start); return madeWith(source, subject, next, config).map(({ role, old, next: now, hand }) => [role, old, now, hand.length]); };
  assert.deepEqual(rows('@Data @Builder class A { int one; int getone(int two) { return two; } }', 'one', 'uno'), [['setter', 'setOne', 'setUno', 0], ['build', 'one', 'uno', 0]]);
  assert.deepEqual(rows('@Builder class A { int one; static class ABuilder { int one = 3; ABuilder one(int value) { one = value; return this; } } }', 'one', 'uno'), [['build', 'one', 'uno', 1], ['part', 'one', 'uno', 1], ['part$value', 'one$value', 'uno$value', 0], ['part$set', 'one$set', 'uno$set', 0], ['part$key', 'one$key', 'uno$key', 0]]);
  assert.deepEqual(rows('@Builder class A { @Singular("way") java.util.List<String> paths; }', 'paths', 'roads').map(([role]) => role), ['build', 'clear'], 'the name in the annotation stays');
  const methods = sourceOf(`${HEAD}class Yard { @Builder static List<A> many() { return null; } @Builder static A[] one() { return null; } @Builder <T> x.A<T> two() { return null; } @Builder(builderClassName = "Own") A own() { return null; } A plain() { return null; } }`);
  assert.deepEqual(madeByMethods(methods, 'A', 'B', config).map(({ old, next }) => `${old} ${next}`), ['ABuilder BBuilder', 'ABuilder BBuilder']); assert.deepEqual(madeByMethods(methods, 'List', 'Row', config).map(({ next }) => next), ['RowBuilder']);
  const source = sourceOf(`${HEAD}@EqualsAndHashCode(exclude = "one") class A { int one; @Locked.Read("one") void a() { } @lombok.Synchronized("on") void b() { } @Deprecated(since = "one") void c() { } }`); assert.deepEqual(mentionsOf(source, subjectAt(source, source.text.indexOf('one;'))).map(({ name }) => name), ['EqualsAndHashCode', 'Locked.Read']);
});

test('what a word means at a place: the variables of loops and of what is around it', () => {
  const { meaningAt } = require('../src/java/java-scope'), means = (body, name = 'left') => { const text = `class Box { int width; void all(int right) { ${body.replace('|', ' HERE ')} } }`; return meaningAt(sourceOf(text), text.indexOf('HERE'), name); };
  assert.deepEqual(['for (int at = 0, left = 3; at < left; at++) { | }', 'for (int left : all) { | }', 'try (Lid left = open()) { | }', 'try { } catch (Bad left) { | }', 'int left = 1; |', 'run(left -> { | });', 'if (one instanceof Lid left) { | }'].map(body => means(body)), Array(7).fill('variable'));
  assert.deepEqual(['for (int at = 0; at < 3; at++) { } |', 'for (int left : all) { } |', 'fits(at, left); |', '| int left = 1;', 'for (int at = max(1, left); at < 3; at++) { | }'].map(body => means(body)), Array(5).fill(undefined));
  assert.deepEqual([means('|', 'right'), means('|', 'width')], ['variable', 'field']);
});
