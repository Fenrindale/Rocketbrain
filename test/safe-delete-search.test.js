'use strict';

// What the texts of a project tell a Safe Delete about the uses of a file, a folder or a package (src/safe-delete-search.js).

const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { configuredUses, createPathFinder, createWordFinder, declaredTypes, isLinked, javaUses, keyOf, listFiles, otherUses, readFile } = require('../src/safe-delete-search');

async function folder(t, files) {
  const parent = await fs.realpath(os.tmpdir()), root = await fs.mkdtemp(path.join(parent, 'rb-safe-delete-'));
  t.after(async () => { assert.equal(path.dirname(await fs.realpath(root)), parent); await fs.rm(root, { recursive: true, force: true }); });
  for (const [name, text] of Object.entries(files)) { await fs.mkdir(path.dirname(path.join(root, name)), { recursive: true }); await fs.writeFile(path.join(root, name), text); }
  return root;
}
const shown = (root, list) => list.map(file => path.relative(root, file).split(path.sep).join('/')).sort();

test('the files of a project are listed without build output, and links are met but never followed', async t => {
  const root = await folder(t, { 'src/demo/A.java': '', 'src/build/B.java': '', 'build/out.txt': '', 'build/classes/A.class': '', 'bin/A.class': '', 'bin/a.txt': '', 'tools/bin/run.sh': '', 'node_modules/x/a.js': '', '.git/config': '', 'docs/a.md': '' }), away = await folder(t, { 'inside.txt': 'a' });
  await fs.symlink(away, path.join(root, 'docs', 'away'), 'junction');
  const found = await listFiles([root], [path.join(root, 'src')]);
  assert.deepEqual(shown(root, [...found.files.values()]), ['docs/a.md', 'src/build/B.java', 'src/demo/A.java', 'tools/bin/run.sh'], 'a package may be named build, and scripts of the project stand in a folder bin');
  assert.deepEqual([shown(root, found.links), found.isCut, found.unread], [['docs/away'], false, []]);
  assert.deepEqual([await isLinked(path.join(root, 'docs', 'away', 'inside.txt'), root), await isLinked(path.join(root, 'docs', 'away'), root), await isLinked(path.join(root, 'docs', 'a.md'), root)], [true, true, false]);
  assert.equal((await listFiles([root], [], { limit: 1 })).isCut, true);
  await assert.rejects(listFiles([root], [], { check() { throw Error('stopped'); } }), /stopped/u);
});

test('a text is read in its encoding, and a file that is no text gives nothing', async t => {
  const root = await folder(t, { 'a.txt': '\ufeffone', 'b.txt': Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from('two', 'utf16le')]), 'c.dat': Buffer.from([1, 0, 2]) });
  const read = async name => { const { text, isLarge, size } = await readFile(path.join(root, name)); return [text, isLarge, size]; };
  assert.deepEqual(await Promise.all(['a.txt', 'b.txt', 'c.dat'].map(read)), [['one', undefined, 6], ['two', undefined, 8], [undefined, undefined, 3]]);
  // Another encoding is known to the editor only.
  await fs.writeFile(path.join(root, 'k.txt'), Buffer.from([0xc0, 0xd0, 0xb1, 0xe2])); const asked = [], decode = async (file, data) => { asked.push(path.basename(file)); return new TextDecoder('euc-kr').decode(data); };
  assert.deepEqual([(await readFile(path.join(root, 'k.txt'), decode)).text, (await readFile(path.join(root, 'a.txt'), decode)).text, asked], ['읽기', 'one', ['k.txt']]);
  await fs.writeFile(path.join(root, 'large.log'), Buffer.alloc(17 << 20, 'a')); await fs.writeFile(path.join(root, 'large.bin'), Buffer.alloc(17 << 20));
  assert.deepEqual([(await read('large.log')).slice(0, 2), (await read('large.bin')).slice(0, 2)], [[undefined, true], [undefined, undefined]]);
});

test('the types a source declares for other files are found with their package', () => {
  const names = (file, text) => declaredTypes(file, text).map(type => `${type.fullName}@${text.slice(type.at, type.at + type.name.length)}`);
  assert.deepEqual(names('A.java', 'package demo;\n// class No\npublic class A { class Inner {} }\ninterface B {}\n'), ['demo.A@A', 'demo.B@B']);
  assert.deepEqual(names('A.kt', 'package demo.kt\n\ndata class A(val x: Int) {\n  class Inner\n}\nfun String.shorten() = this\nobject B\n'), ['demo.kt.A@A', 'demo.kt.shorten@shorten', 'demo.kt.B@B', 'demo.kt.AKt@sho']);
  assert.deepEqual(names('limits.kt', '@file:JvmName("Limits")\npackage demo\nconst val MOST = 3\nprivate val own = 1\nval String.half: Int get() = 1\n'), ['demo.MOST@MOST', 'demo.half@half', 'demo.Limits@MOST ='], 'Java finds values in a class for the file');
  assert.deepEqual([names('A.scala', 'package a\ncase class C(x: Int)\n'), names('A.groovy', 'class G {}\n'), names('build.gradle', 'class G {}\n')], [['a.C@C'], ['G@G'], []]);
});

const type = (name, own = 'demo') => ({ name, package: own, fullName: own ? `${own}.${name}` : name }), wanted = (...types) => new Map(types.map(item => [item.name, [item]]));
test('a Java file uses a type by its package, its imports or the whole name, and not by the same word alone', () => {
  const uses = (text, packages = ['demo']) => { const found = javaUses(text, wanted(type('Calc')), new Set(packages)); return [found.named.size, found.places.map(([, start]) => text.slice(0, start).split('\n').length), found.imports.map(([name, start, end]) => `${name}:${text.slice(start, end)}`)]; };
  assert.deepEqual(uses('package demo;\nclass A {\n  Calc one = new Calc();\n}\n'), [1, [3, 3], []]);
  assert.deepEqual(uses('import demo.Calc;\nclass A {\n  int x = Calc.add();\n}\n'), [1, [1, 3], []]);
  assert.deepEqual(uses('import demo.*;\nclass A {\n  Calc c;\n}\n'), [1, [3], ['demo:demo.*']]);
  assert.deepEqual(uses('import static demo.Calc.add;\nclass A { }\n'), [1, [1], []]);
  assert.deepEqual(uses('class A {\n  demo.Calc c;\n}\n'), [1, [2], []]);
  assert.deepEqual(uses('import other.Calc;\nclass A { Calc c; }\n'), [1, [], []], 'another class with that name');
  assert.deepEqual(uses('package other;\nclass A { Calc c; }\n'), [1, [], []], 'the word is there, so the engine is asked');
  assert.deepEqual(uses('package demo;\nclass A { class Calc {} Calc c; }\n'), [1, [], []], 'a class of its own hides the other');
  assert.deepEqual(uses('package demo;\nclass A { String s = "Calc"; } // Calc\n'), [0, [], []]);
  assert.deepEqual(uses('package demo;\nclass A { int Calc() { return Calc(); } }\n'), [1, [], []], 'a method');
  assert.deepEqual(uses('package demo;\n/** {@link Calc} and {@link other.Calc}, Calc */\nclass A {\n  /** @see demo.Calc#add */ int x;\n}\n'), [1, [2, 4], []], 'a link of the documentation is a use, a word in it is none');
  assert.deepEqual(uses('open module app {\n  exports demo;\n  opens demo.more to x;\n}\n', ['demo', 'demo.more']), [0, [], ['demo:demo', 'demo.more:demo.more']]);
});
test('Kotlin, Groovy and Scala files use a type by the same names', () => {
  const uses = text => { const found = otherUses(text, wanted(type('Calc')), new Set(['demo']), ''); return [found.places.map(([, start]) => text.slice(0, start).split('\n').length), found.imports.length]; };
  assert.deepEqual(uses('import demo.Calc\n// Calc\nval x = Calc.add()\n'), [[1, 3], 0]);
  assert.deepEqual(uses('import demo.*\nval x = Calc.add()\n'), [[2], 1]);
  assert.deepEqual(uses('val x = demo.Calc.add()\n'), [[1], 0]);
  assert.deepEqual(uses('import other.Calc\nval x = Calc.add()\n'), [[], 0]);
  const most = text => otherUses(text, wanted({ ...type('most'), isMember: true }), new Set(), 'demo').places.length;
  assert.deepEqual([most('val x = most + 1\n'), most('fun max(most: Int) = most\n'), most('import demo.most\nfun f(a: Int) = most\n'), most('val x = a.most\n')], [1, 0, 2, 0], 'a value has no other sign than its name');
  assert.equal(javaUses('package demo;\nclass A { int most; }\n', wanted({ ...type('most'), isMember: true }), new Set()).named.size, 0, 'Java does not see it by that name');
});

test('a configuration that names a class or a package uses it, a sentence in it does not', () => {
  const uses = (file, text) => configuredUses(file, text, [type('Calc'), type('Low', 'demo.deep')], new Set(['demo', 'demo.deep'])).map(item => `${text.slice(0, item.start).split('\n').length}:${text.slice(item.start, item.end)}`);
  assert.deepEqual(uses('beans.xml', '<!-- <bean class="demo.Calc"/> -->\n<bean class="demo.Calc"/> <!-- > demo.Calc < -->\n<servlet-class>\n demo.Calc\n</servlet-class>\n<a list="demo.deep.Low, demo.Calc$Inner" text="uses demo.Calc here">about demo.Calc</a>\n'), ['2:demo.Calc', '4:demo.Calc', '6:demo.deep.Low', '6:demo.Calc']);
  assert.deepEqual(uses('beans.xml', '<scan base-package="demo"/>\n<scan of="demo.deep"/>\n<name>demo</name> <a x="xdemo.Calc" y="demo.Calcs" z="/demo.Calc"/>\n'), ['1:demo', '2:demo.deep'], 'a package of one word needs to be asked for as one');
  assert.deepEqual(uses('beans.xml', '<a b="' + 'a,a'.repeat(30_000) + ' b" c="demo.Calc"/><!-- <a b="demo.Calc"/>'), ['1:demo.Calc'], 'a long value and a comment without an end');
  assert.deepEqual([uses('META-INF/services/demo.Shape', '# demo.Calc\ndemo.Calc\n'), uses('META-INF/spring.factories', 'x.Y=\\\ndemo.Calc,demo.deep.Low\n'), uses('notes.txt', '')], [['2:demo.Calc'], ['2:demo.Calc', '2:demo.deep.Low'], []]);
});

const isWindows = process.platform === 'win32';
/** A finder over a project that is only a list of names: what it answers for one text, as `word path` or `word name`. */
function paths(gone, files, text, { file = 'docs/index.html', bases = ['', 'src', 'web'] } = {}) {
  const root = path.resolve('/work/p'), at = name => path.join(root, name), all = new Map(), folders = new Set([keyOf(root)]);
  for (const name of files) { all.set(keyOf(at(name)), at(name)); for (let up = path.dirname(at(name)); up !== root; up = path.dirname(up)) folders.add(keyOf(up)); }
  const find = createPathFinder([{ file: at(gone.replace(/\/$/u, '')), directory: gone.endsWith('/') }], { bases: bases.map(at), files: all, folders });
  return find(at(file), text.replaceAll('$ROOT', root)).map(({ start, end, isPath }) => `${text.replaceAll('$ROOT', root).slice(start, end)} ${isPath ? 'path' : 'name'}`);
}
test('a path that leads to the file is told from its name alone and from a path to another file', () => {
  const files = ['docs/index.html', 'docs/a b.png', 'web/img/logo.svg', 'other/img/logo.svg', 'docs/notes.txt'], logo = text => paths('web/img/logo.svg', files, text);
  assert.deepEqual(logo('<img src="../web/img/logo.svg">'), ['logo.svg path']);
  assert.deepEqual(logo('<img src="/img/logo.svg?v=2">'), ['logo.svg path'], 'below a folder that paths begin in');
  assert.deepEqual(logo('url(../other/img/logo.svg)'), [], 'a file that stays');
  assert.deepEqual(logo('see logo.svg, and my-logo.svg or logo.svg.bak'), ['logo.svg name']);
  assert.deepEqual(paths('web/img/logo.svg', files, 'img/logo.svg', { bases: [''] }), ['logo.svg path'], 'two names in a row say enough');
  assert.deepEqual(logo('elsewhere/web/img/logo.svg'), ['logo.svg name'], 'a path that leads nowhere');
  assert.deepEqual(logo('"web\\\\img\\\\logo.svg"'), ['logo.svg path'], 'a Windows path in a string');
  assert.deepEqual(logo('path=$ROOT/web/img/logo.svg.'), ['logo.svg path']);
  assert.deepEqual(paths('docs/a b.png', files, '![x](a%20b.png) and "a b.png"'), ['a%20b.png path', 'a b.png path']);
  assert.deepEqual(paths('docs/notes.txt', files, 'read notes.txt. <a href="notes.txt#top"> @notes.txt'), ['notes.txt name', 'notes.txt path', 'notes.txt path'], 'beside the file');
  assert.deepEqual(paths('docs/a-b+(1).txt', files, 'docs/a-b+(1).txt'), ['a-b+(1).txt path'], 'signs that mean something in a pattern');
  if (isWindows) assert.deepEqual(logo('../WEB/img/Logo.SVG'), ['Logo.SVG path']);
  assert.deepEqual(logo('Logo.svg LOGO.SVG'), [], 'a word with other capital letters is another word');
  assert.deepEqual(logo('https://cdn.example.com/web/img/logo.svg "https://example.com/img/logo.svg"'), ['logo.svg name', 'logo.svg name'], 'an address of the web leads somewhere else');
});
test('what Korean writes behind a name does not hide it', () => {
  const files = ['docs/index.html', 'docs/notes.txt', 'docs/읽기 전용.txt'], notes = text => paths('docs/notes.txt', files, text);
  assert.deepEqual(notes('docs/notes.txt를 연다. notes.txt에서는. “docs/notes.txt”와 「notes.txt」'), ['notes.txt path', 'notes.txt name', 'notes.txt path', 'notes.txt name']);
  assert.deepEqual(notes('notes.txt결과 notes.txt-를'), [], 'a longer word');
  assert.deepEqual(paths('docs/읽기 전용.txt', files, '[x](읽기%20전용.txt)는 [y](%EC%9D%BD%EA%B8%B0%20%EC%A0%84%EC%9A%A9.txt) 읽기 전용.txt를'), ['읽기%20전용.txt path', '%EC%9D%BD%EA%B8%B0%20%EC%A0%84%EC%9A%A9.txt path', '읽기 전용.txt name']);
  const words = (terms, text) => createWordFinder(terms)('a.md', text).map(({ start, end }) => text.slice(start, end));
  assert.deepEqual(words([{ text: 'Calc', in: 'all' }, { text: 'demo.Calc', in: 'all', isDotted: true }], 'Calc를 demo.Calc에서는 Calc결과 Calculator는'), ['Calc', 'Calc', 'demo.Calc']);
  assert.deepEqual(words([{ text: '가로', in: 'all' }], '가로 가로를 가'), ['가로', '가로'], 'a name that ends like one of these words');
});
test('a large file with the name in every line is read in a moment', () => {
  const start = Date.now(), text = '2026-12-25 10:00:00 INFO reading docs from the store and writing docs again\n'.repeat(10_000);
  assert.deepEqual(paths('docs/', ['docs/index.html'], text, { file: 'app.log' }), []); assert.equal(paths('docs/a.md', ['docs/a.md'], 'docs/a.md/'.repeat(5000) + ' docs/a.md'.repeat(5000), { file: 'x.json' }).length, 2000); assert.ok(Date.now() - start < 8000);
});
test('a folder is used by the paths into it, and by its name when nothing else stands there', () => {
  const files = ['docs/index.html', 'web/img/logo.svg', 'web/img/icons/a.svg', 'pom.xml', 'core/pom.xml'], img = (text, more) => paths('web/img/', files, text, more);
  assert.deepEqual(img('<img src="../web/img/icons/a.svg">'), ['img path']);
  assert.deepEqual(img('<img src="/img/logo.svg"> an img of it'), ['img path']);
  assert.deepEqual(img('the img folder, <img>, img.x'), []);
  assert.deepEqual(paths('core/', files, '<module>core</module><name>score</name> the core'), ['core name']);
  assert.deepEqual(paths('core/', files, "include(':core', 'other')", { file: 'settings.gradle' }), ['core name']);
  assert.deepEqual(paths('web/', files, '<a href="/img/logo.svg">', { file: 'pom.xml' }), ['img path'], 'the folder that paths begin in is not named');
});
test('a script is imported without its ending', () => {
  const files = ['app/util.ts', 'app/main.ts', 'app/lib/index.js', 'app/other/util.ts'], read = (gone, text) => paths(gone, files, text, { file: 'app/main.ts', bases: [''] });
  assert.deepEqual(read('app/util.ts', "import a from './util';"), ['util path']);
  assert.deepEqual(read('app/util.ts', "import a from './other/util'; const util = 1;"), []);
  assert.deepEqual(read('app/lib/index.js', "require('./lib')"), ['lib path']);
  assert.deepEqual([read('app/util.ts', "import a from './util.js';"), paths('app/util.ts', [...files, 'app/util.js'], "import a from './util.js';", { file: 'app/main.ts', bases: [''] })], [['util path'], []], 'the script that is made of it, unless that is a file of its own');
});
test('a script is found behind an alias and below another folder, and as the index of one', () => {
  const files = ['web/src/components/Button.tsx', 'web/src/components/index.ts', 'web/src/Card.tsx', 'web/src/pages/Card.tsx', 'web/src/App.tsx', 'web/index.ts'], read = (gone, text, file = 'web/src/App.tsx') => paths(gone, files, text, { file, bases: [''] });
  const button = text => read('web/src/components/Button.tsx', text);
  assert.deepEqual([button("from '@/components/Button'"), button("from '~/components/Button.tsx'"), button("from 'src/components/Button'"), button("from '@components/Button'"), button("from '@web/components/Button'"), button("from '$components/Button'"), button("from '$lib/components/Button'")], [['Button path'], ['Button.tsx path'], ['Button path'], ['Button path'], ['Button path'], ['Button path'], ['Button path']]);
  assert.deepEqual([button("from '@/other/Button'"), button("from '@acme/Button'"), button('const Button = 1; a.Button; https://a.example/components/Button')], [[], [], []], 'another file, a package and names in code');
  assert.deepEqual([read('web/src/Card.tsx', "from '@/Card'"), read('web/src/pages/Card.tsx', "from '@/Card'"), read('web/src/components/Button.tsx', "from '@/Button'")], [['Card path'], [], ['Button path']], 'one name behind an alias means the file that is further up');
  assert.deepEqual([read('web/src/components/index.ts', "from '@/components'"), read('web/src/components/', "from '@/components'; from '@/components/Button'")], [['components path'], ['components path', 'components path']]);
  const index = (text, file) => read('web/index.ts', text, file);
  assert.deepEqual([index("from '..'"), index("require('.')", 'web/b.ts'), index("import('./')", 'web/b.ts'), index("from '../..'", 'web/src/pages/Card.tsx')], [['.. path'], ['. path'], ['. path'], ['../.. path']]);
  assert.deepEqual([index("'a.b'.split('.'); path.join(a, '..')"), index("from '.'")], [[], []], 'a text of points, and the index of another folder');
});
test('a page and a bundle of texts are named without their ending', () => {
  const files = ['src/templates/orders/list.html', 'src/templates/part/head.html', 'src/i18n/messages.properties', 'src/texts.properties'], read = (gone, text, file = 'src/app/F.java') => paths(gone, files, text, { file });
  const list = text => read('src/templates/orders/list.html', text); assert.deepEqual([list('return "orders/list";'), list('return "other/list"; int list = a.list;'), read('src/templates/part/head.html', '<div th:replace="~{part/head :: x}">', 'src/templates/a.html')], [['list path'], [], ['head path']]);
  const messages = (text, file) => read('src/i18n/messages.properties', text, file);
  assert.deepEqual([messages('getBundle("i18n.messages")'), messages('basename=classpath:i18n/messages', 'src/app.properties'), messages('spring.messages.basename=i18n.messages', 'src/app.properties')], [['messages path'], ['messages path'], ['messages path']]);
  assert.deepEqual([messages('import i18n.messages; "/i18n/messages"'), messages('x = i18n.messages', 'src/a.js'), messages('getBundle("messages")')], [[], [], []], 'a class, a value and an address have such names too');
  assert.deepEqual([read('src/texts.properties', 'ResourceBundle.getBundle("texts"); "texts"'), read('src/i18n/', 'getBundle("i18n.messages")'), read('src/templates/orders/', 'return "orders/list";')], [['texts path'], ['messages path'], ['orders path']]);
});

test('names are found in comments, strings and other files, and never in code', () => {
  const words = (terms, file, text) => createWordFinder(terms)(file, text).map(({ start, end }) => `${text.slice(0, start).split('\n').length}:${text.slice(start, end)}`);
  const java = 'package app; // Calc\nclass A { Calc c; String s = "a Calc"; }\n/** demo.Calc */\n';
  assert.deepEqual(words([{ text: 'Calc', in: 'java' }], 'A.java', java), ['1:Calc', '2:Calc', '3:Calc']);
  assert.deepEqual([words([{ text: 'Calc', in: 'other' }], 'A.java', java), words([{ text: 'Calc', in: 'other' }], 'a.md', 'Calc Calculator\nxCalc')], [[], ['1:Calc']]);
  const own = [{ text: 'demo', in: 'all', isDotted: true, package: 'demo' }, { text: 'demo.Calc', in: 'all', isDotted: true }];
  assert.deepEqual(words(own, 'a.xml', 'a demo of <bean class="demo.Calc.Inner"/>\n<scan base="demo"/> demo.*'), ['1:demo.Calc', '2:demo', '2:demo']);
  assert.deepEqual(words([{ text: 'com.acme', in: 'all', isDotted: true, package: 'com.acme' }], 'a.xml', 'com.acme com.acme.Gone x.com.acme com.acmes'), ['1:com.acme', '1:com.acme']);
});
