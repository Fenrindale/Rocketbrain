'use strict';

// The folds of opening in an editor made of the sources of Code OSS (test/helpers/folds-editor.js): what stands on the screen, where the
// caret and the window are, and what commands and edits do to the text behind a fold. ROCKETBRAIN_CODEOSS_SOURCE names a checkout of the
// pinned Code OSS; the parts that need no sources are tested in code-folds.test.js and fold-edges.test.js.

const assert = require('node:assert/strict');
const test = require('node:test');
const { bookmarkBar, editorBar } = require('./helpers/bookmark-bar.js');

const checkout = process.env.ROCKETBRAIN_CODEOSS_SOURCE, real = { skip: checkout ? false : 'set ROCKETBRAIN_CODEOSS_SOURCE to a checkout of the pinned Code OSS' };
let loaded;
const open = async (text, options) => { const { loadFolds, openFolds } = require('./helpers/folds-editor.js'); return openFolds(await (loaded ??= loadFolds(checkout)), text, options); };

function moduleFolder(t, level) {
  const path = require('node:path'), fs = require('node:fs');
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'rb-folds-')));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.mkdirSync(path.join(dir, 'src'));
  fs.writeFileSync(path.join(dir, 'books.iml'), `<module><component name="NewModuleRootManager" LANGUAGE_LEVEL="JDK_1_${level}">
    <content url="file://$MODULE_DIR$"><sourceFolder url="file://$MODULE_DIR$/src"/></content></component></module>`);
  return dir;
}

const ACTION = `class Book {
    Runnable later = new Runnable() {
        @Override
        public void run() {
            first();
            second();
        }
    };
    void start() {
        new Thread(new Runnable() {
            public void run() {
                later.run();
            }
        }).start();
    }
}`;

test('a legacy closure keeps the two statements visible; both boxes open and collapse together', real, async t => {
  const page = await open(ACTION, { moduleFolder: moduleFolder(t, 7), settings: { 'rocketbrain.editor.folding.oneLineMethods': false } });
  t.after(() => page.close());
  const drawn = ['2     Runnable later = [() → {]', '5             first();', '6             second();', '7     [}];'];
  assert.deepEqual(page.screen(2, 8), drawn);
  assert.deepEqual(page.screen(10, 14), ['10         new Thread([(Runnable) () → { ]later.run();[ }]).start();']);
  assert.equal(page.code.folds.codeFoldLineOf(page.editor, 12), 10);
  await page.toggle(7);
  assert.equal(page.screen(2, 8).length, 7);
  await page.toggle(2);
  assert.deepEqual(page.screen(2, 8), drawn);
  await page.run('editor.unfoldAll');
  assert.equal(page.screen().length, 16);
  assert.equal(page.model.getValue(), ACTION);
});

test('Java 8, disabled closures and an opening caret within a wrapper leave the original class visible', real, async t => {
  for (const [level, closures, caret] of [[8, true, [1, 1]], [7, false, [1, 1]], [7, true, [3, 10]]]) {
    const page = await open(ACTION, { moduleFolder: moduleFolder(t, level), caret, settings: { 'rocketbrain.editor.folding.closures': closures } });
    t.after(() => page.close());
    assert.equal(page.screen(2, 8).length, 7);
    assert.equal(page.screen(2, 2)[0], '2     Runnable later = new Runnable() {');
    assert.equal(page.model.getValue(), ACTION);
  }
});

test('folded closure labels re-read edits and go away when disabled', real, async t => {
  const page = await open(ACTION, { moduleFolder: moduleFolder(t, 7) });
  t.after(() => page.close());
  page.model.applyEdits([{ range: page.place(12, 17, 12, 22), text: 'again' }]);
  await page.settle(290);
  assert.deepEqual(page.screen(10, 14), ['10         new Thread([(Runnable) () → { ]again.run();[ }]).start();']);
  await page.set('rocketbrain.editor.folding.closures', false);
  assert.equal(page.screen(2, 8).length, 7);
  assert.equal(page.screen(10, 14).length, 5);
  assert.equal(page.model.getValue(), ACTION.replace('later.run()', 'again.run()'));
});

test('a wrapper that no longer implements the method reopens without changing another closure', real, async t => {
  const page = await open(ACTION, { moduleFolder: moduleFolder(t, 7) });
  t.after(() => page.close());
  page.model.applyEdits([{ range: page.place(4, 21, 4, 24), text: 'other' }]);
  await page.settle(350);
  assert.equal(page.screen(2, 8).length, 7);
  assert.equal(page.screen(10, 14).length, 1);
  assert.equal(page.model.getValue(), ACTION.replace('void run()', 'void other()'));
});

test('simple accessors keep their declaration and collapse into a brace box', real, async t => {
  const text = 'class Stock {\n    int count;\n    int getCount() {\n        return count;\n    }\n    int getDouble() {\n        return count * 2;\n    }\n}';
  const page = await open(text, { settings: { 'rocketbrain.editor.folding.oneLineMethods': false, 'rocketbrain.editor.folding.propertyAccessors': true } });
  t.after(() => page.close());
  assert.deepEqual(page.screen(3, 8), ['3     int getCount() [{...}]', '6     int getDouble() {', '7         return count * 2;', '8     }']);
  await page.toggle(3);
  assert.equal(page.screen().length, 9);
  assert.equal(page.model.getValue(), text);
});

test('a Java header under the opening caret stays visible until collapsed manually', real, async t => {
  const source = '/*\n * Packages\n */\npackage p;\nclass C {}';
  const providers = [{ provideFoldingRanges: () => [{ start: 1, end: 3 }] }];
  const page = await open(source, { providers });
  t.after(() => page.close());
  assert.deepEqual(page.screen(1, 3), ['1 /*', '2  * Packages', '3  */']);
  await page.select([page.place(5, 1)]);
  await page.run('editor.foldAll');
  assert.deepEqual(page.screen(), ['1 [/.../]', '4 package p;', '5 class C {}']);
  await page.run('editor.unfoldAll');
  assert.equal(page.screen().length, 5);
  assert.equal(page.model.getValue(), source);
});

test('Java headers and multiline annotation boxes follow edits without closing an expanded range', real, async t => {
  const source = ['','// top', '// next', 'package p;', '@Deprecated(', '    since = "12")', 'class C {',
    '    @SuppressWarnings(', '        {"unused", "unchecked"}', '    )', '    int id;', '}'].join('\n');
  const providers = [{ provideFoldingRanges: () => [{ start: 2, end: 3 }, { start: 5, end: 6 }, { start: 8, end: 10 }] }];
  const settings = { 'rocketbrain.editor.folding.annotations': true };
  const page = await open(source, { providers, settings });
  t.after(() => page.close());
  assert.deepEqual(page.screen(), ['1 ', '2 [/.../]', '4 package p;', '5 @Deprecated[(...)]', '7 class C {', '8     [/unused, unchecked/]', '11     int id;', '12 }']);
  await page.toggle(5);
  await page.model.applyEdits([{ range: page.place(9, 11, 9, 17), text: 'serial' }]);
  await page.settle(280);
  assert.deepEqual(page.screen(5, 10), ['5 @Deprecated(', '6     since = "12")', '7 class C {', '8     [/serial, unchecked/]']);
  assert.equal(page.model.getValue(), source.replace('unused', 'serial'));
  await page.set('rocketbrain.editor.folding.suppressWarnings', false);
  await page.settle(260);
  assert.deepEqual(page.screen(8, 10), ['8     @SuppressWarnings[(...)]']);
  await page.select([page.place(8, 23)]);
  assert.equal(page.screen(8, 10).length, 3);
});

test('folded JSON counts direct keys and elements, includes the closing delimiter and leaves the comma outside', real, async t => {
  const source = ['{', '  "items": [', '    {', '      "id": 1, "id": 2,', '      "name": "a, ] }"', '    },', '    [', '      false', '    ]', '  ],', '  "box": {', '    "one": null', '  }', '}'].join('\n');
  const page = await open(source, { language: 'json', providers: [{ provideFoldingRanges: () => [{ start: 1, end: 13 }, { start: 2, end: 9 }, { start: 3, end: 5 }] }] });
  t.after(() => page.close());
  assert.equal(await page.regions(), '-1-14 -2-10 -3-6 -7-9 -11-13');
  for (const line of [3, 7, 11, 2, 1]) await page.toggle(line);
  assert.deepEqual(page.screen(), ['1 [{ 2 keys }]']);
  await page.toggle(1);
  assert.deepEqual(page.screen(), ['1 {', '2   "items": [[ 2 elements ]],', '11   "box": [{ 1 key }]', '14 }']);
  await page.toggle(2);
  assert.deepEqual(page.screen(3, 9), ['3     [{ 3 keys }],', '7     [[ 1 element ]]']);
  await page.set('rocketbrain.editor.folding.jsonKeyCount', false);
  assert.deepEqual(page.screen(3, 9), ['3     [{"id": 1...}],', '7     [[ 1 element ]]']);
  for (const line of [3, 7, 11]) await page.toggle(line);
  assert.equal(await page.regions(), '-1-14 -2-10 -3-6 -7-9 -11-13');
  assert.equal(page.model.getValue(), source);
});

test('folded object labels follow direct properties in source order, preserving string escapes', real, async t => {
  const source = '{\n  "nested": {"id": 17}, "title": "a\\n\\"b", "name": false, "id": 5\n}';
  const page = await open(source, { language: 'json' });
  t.after(() => page.close());
  await page.toggle(1);
  await page.set('rocketbrain.editor.folding.jsonKeyCount', false);
  assert.deepEqual(page.screen(), ['1 [{"name": false...}]']);
  await page.set('rocketbrain.editor.folding.jsonFirstKey', true);
  assert.deepEqual(page.screen(), ['1 [{"title": "a\\n\\"b"...}]']);
  await page.set('rocketbrain.editor.folding.jsonKeyCount', true);
  assert.deepEqual(page.screen(), ['1 [{ 4 keys }]']);
  assert.equal(page.model.getValue(), source);
});

test('JSONC ignores comments and trailing commas and drops stale counts after an edit', real, async t => {
  const page = await open('[\n  /* }, */ 1, // ]\n  {"x": 2},\n]\n', { language: 'jsonc' });
  t.after(() => page.close());
  await page.toggle(1);
  assert.deepEqual(page.screen(1, 4), ['1 [[ 2 elements ]]']);
  await page.reload(['[', '  1, 2, 3,', ']', '']); await page.settle();
  if (!(await page.regions()).includes('+1-3')) await page.toggle(1);
  assert.deepEqual(page.screen(1, 3), ['1 [[ 3 elements ]]']);
});

test('malformed or deeply nested JSON retains ordinary folding without a count', real, async t => {
  for (const source of ['{\n  "wrong": 1,\n}', '[\n  ' + '['.repeat(128) + '0' + ']'.repeat(128) + '\n]']) {
    const page = await open(source, { language: 'json', providers: [{ provideFoldingRanges: () => [{ start: 1, end: 3 }] }] });
    t.after(() => page.close());
    await page.toggle(1);
    assert.deepEqual(page.screen(), [`1 ${source[0]}...`]);
  }
});

test('XML folds expand at the caret and when disabled, leaving the source alone', real, async t => {
  const source = '<x>\n  A &lt; B &amp; C\n</x>';
  const page = await open(source, { language: 'xml' });
  t.after(() => page.close());
  assert.deepEqual(page.screen(2, 2), ['2   A [<] B [&] C']);
  await page.select([page.place(2, 6)]);
  assert.deepEqual(page.screen(2, 2), ['2   A &lt; B [&] C']);
  await page.set('rocketbrain.editor.folding.xmlEntities', false);
  assert.deepEqual(page.screen(2, 2), ['2   A &lt; B &amp; C']);
  await page.set('rocketbrain.editor.folding.xmlEntities', true);
  assert.deepEqual(page.screen(2, 2), ['2   A &lt; B [&] C']);
  assert.equal(page.model.getValue(), source);
});

test('opening XML tags by level keeps child tags folded and shows the last angle bracket', real, async t => {
  const source = '<?xml version="1.0"?>\n<books id="1">\n  <book>\n    A &amp; B\n  </book>\n</books>';
  const page = await open(source, { language: 'xml', settings: { 'rocketbrain.editor.folding.xmlTags': true },
    providers: [{ provideFoldingRanges: () => [{ start: 2, end: 6 }, { start: 3, end: 5 }] }] });
  t.after(() => page.close());
  assert.deepEqual(page.screen(2), ['2 <books id="1"[...]>']);
  await page.toggle(2);
  assert.deepEqual(page.screen(2), ['2 <books id="1">', '3   <book[...]>', '6 </books>']);
  await page.toggle(3);
  assert.deepEqual(page.screen(4, 4), ['4     A [&] B']);
  assert.equal(page.model.getValue(), source);
});

test('an XML entity moved into a comment or CDATA loses its mark even after restoring a tab', real, async t => {
  for (const [left, right] of [['<!--', '-->'], ['<![CDATA[', ']]>']]) {
    const page = await open('<x>\n           \n  &amp;\n   \n</x>', { language: 'xml' });
    t.after(() => page.close());
    const state = page.part.saveViewState();
    assert.deepEqual(page.screen(3, 3), ['3   [&]']);
    page.model.applyEdits([{ range: page.place(2, 1), text: left }, { range: page.place(4, 1), text: right }]);
    await page.settle(250);
    assert.deepEqual(page.screen(3, 3), ['3   &amp;']);
    page.part.restoreViewState(state);
    assert.deepEqual(page.screen(3, 3), ['3   &amp;']);
    await page.settle(250);
    assert.deepEqual(page.screen(3, 3), ['3   &amp;']);
  }
});

test('SQL tab state has coordinates only and cannot obscure a number that has become a string', real, async t => {
  const page = await open('select 1234567 , 2345678 ;', { language: 'sql', settings: { 'rocketbrain.editor.folding.numericUnderscores': true } });
  t.after(() => page.close());
  await page.select([page.place(1, 19)]);
  const state = JSON.parse(JSON.stringify(page.part.saveViewState()));
  assert.deepEqual(state, { language: 'sql', slots: [[1, 8, 15]] });
  await page.select([page.place(1, 1)]);
  page.part.restoreViewState(state);
  await page.settle();
  assert.deepEqual(page.screen(), ['1 select [1_234_567] , 2345678 ;']);
  page.model.applyEdits([{ range: page.place(1, 7, 1, 8), text: "'" }, { range: page.place(1, 15, 1, 16), text: "'" }]);
  page.part.restoreViewState(state);
  await page.settle(230);
  assert.deepEqual(page.screen(), ["1 select'1234567', 2345678 ;"]);
});

test('SQL grouping follows its setting and gives way to the caret and new quoting', real, async t => {
  const source = 'select 1234567, 123456.0,\n  000000, 987654321;';
  const page = await open(source, { language: 'sql' });
  t.after(() => page.close());
  assert.deepEqual(page.screen(1, 1), ['1 select 1234567, 123456.0,']);
  await page.set('rocketbrain.editor.folding.numericUnderscores', true);
  assert.deepEqual(page.screen(), ['1 select [1_234_567], 123456.0,', '2   [000_000], [987_654_321];']);
  await page.select([page.place(1, 10)]);
  assert.deepEqual(page.screen(1, 1), ['1 select 1234567, 123456.0,']);
  assert.equal(page.model.getValue(), source);
  page.model.applyEdits([{ range: page.place(2, 1), text: '--' }]);
  await page.settle(250);
  assert.deepEqual(page.screen(2), ['2 --  000000, 987654321;']);
  await page.set('rocketbrain.editor.folding.numericUnderscores', false);
  assert.deepEqual(page.screen(1, 1), ['1 select 1234567, 123456.0,']);
});

const SHELF = [
  'package depot;',            // 1
  '',                          // 2
  'class Shelf {',             // 3
  '    int rows;',             // 4
  '',                          // 5
  '    int rows() {',          // 6
  '        return rows;',      // 7
  '    }',                     // 8
  '',                          // 9
  '    int half() {',          // 10
  '        return rows / 2;',  // 11
  '    }',                     // 12
  '}',                         // 13
].join('\n');
const ROWS = '    int rows()[ { ]return rows;[ }]', HALF = '    int half()[ { ]return rows / 2;[ }]';
const HEAD = ['1 package depot;', '2 ', '3 class Shelf {', '4     int rows;', '5 '], OPENED = [...HEAD, `6 ${ROWS}`, '9 ', `10 ${HALF}`, '13 }'];

/** Ranges as the language server of Java names them: a block ends on the line of its brace, before "else" on the line above. */
const java = { async provideFoldingRanges(model) {
  const ranges = [], open = [], lines = model.getValue().split('\n'), imports = lines.flatMap((text, at) => text.startsWith('import ') ? [at + 1] : []);
  lines.forEach((text, at) => {
    const closes = /^\s*\}/.test(text), opens = /\{\s*$/.test(text);
    if (closes) { const start = open.pop(), end = opens ? at : at + 1; if (end > start) ranges.push({ start, end }); }
    if (opens) open.push(at + 1);
  });
  if (imports.length > 1) ranges.push({ start: imports[0], end: imports.at(-1), kind: { value: 'imports' } });
  return ranges.sort((left, right) => left.start - right.start);
} };

test('Comment with Line Comment takes the whole folded method, and Undo gives it back', real, async () => {
  const page = await open(SHELF, { caret: [6, 10] });
  assert.deepEqual(page.screen(), OPENED);
  await page.run('editor.action.commentLine');
  assert.deepEqual(page.model.getValue().split('\n').slice(5, 8), ['    // int rows() {', '    //     return rows;', '    // }']);
  assert.deepEqual([page.screen(6, 9), page.carets()], [['6     // int rows() {...', '9 '], '6:13:6:13']);
  // The next key types at the caret instead of replacing three lines.
  await page.type('x');
  assert.equal(page.model.getLineContent(6), '    // int rxows() {');
  await page.run('undo'); await page.run('undo');
  assert.deepEqual([page.screen(), page.carets()], [OPENED, '6:10:6:10']);
  await page.run('redo');
  assert.equal(page.carets(), '6:13:6:13');
  await page.run('editor.action.commentLine');
  assert.deepEqual([page.screen(), page.carets(), page.model.getValue()], [OPENED, '6:10:6:10', SHELF]);
  // Several carets and a selection that was made upwards.
  await page.select([page.place(4, 9), page.place(6, 10), page.place(10, 17, 10, 9)]);
  await page.run('editor.action.commentLine');
  assert.equal(page.model.getValue().split('\n').filter(line => line.startsWith('    // ')).length, 7);
  assert.equal(page.carets(), '4:12:4:12 6:13:6:13 10:20:10:12');
  await page.run('undo');
  assert.deepEqual([page.model.getValue(), page.carets()], [SHELF, '4:9:4:9 6:10:6:10 10:17:10:9']);
  page.close();
});

test('deleting, duplicating and copying a folded method leave a caret behind, not selected lines', real, async () => {
  const page = await open(SHELF, { caret: [6, 10] }); let copied;
  page.commands['editor.action.clipboardCopyAction'] = () => { copied = page.model.getValueInRange(page.editor.getSelection()); };
  await page.run('editor.action.clipboardCopyAction');
  assert.deepEqual([copied, page.carets(), page.screen()], [`${SHELF.split('\n').slice(5, 8).join('\n')}\n`, '6:10:6:10', OPENED]);
  await page.run('editor.action.duplicateSelection');
  assert.deepEqual([page.screen(6, 12), page.carets()], [[`6 ${ROWS}`, '9     int rows() {', '10         return rows;', '11     }', '12 '], '9:10:9:10']);
  await page.run('undo');
  assert.deepEqual([page.screen(), page.carets()], [OPENED, '6:10:6:10']);
  await page.run('editor.action.deleteLines');
  assert.deepEqual([page.screen(), page.carets()], [[...HEAD, '6 ', `7 ${HALF}`, '10 }'], '6:1:6:1']);
  await page.run('undo');
  assert.deepEqual([page.model.getValue(), page.carets()], [SHELF, '6:10:6:10']);
  page.close();
  // The last lines of a text have no line end to copy.
  const last = await open(SHELF.split('\n').slice(0, 12).join('\n'), { caret: [10, 9] });
  await last.run('editor.action.duplicateSelection');
  assert.deepEqual([last.screen(10), last.carets()], [[`10 ${HALF}`, '13     int half() {', '14         return rows / 2;', '15     }'], '13:9:13:9']);
  last.close();
});

test('Move Line takes the folded lines along and opens a fold it would move into', real, async () => {
  const page = await open(SHELF, { caret: [6, 10] });
  await page.run('editor.action.moveLinesUpAction');
  assert.deepEqual([page.screen(), page.carets()], [[...HEAD.slice(0, 4), `5 ${ROWS}`, '8 ', '9 ', `10 ${HALF}`, '13 }'], '5:10:5:10']);
  await page.run('undo');
  assert.deepEqual([page.screen(), page.carets()], [OPENED, '6:10:6:10']);
  for (let step = 0; step < 2; step++) await page.run('editor.action.moveLinesDownAction');
  assert.deepEqual([page.screen(), page.carets()], [[...HEAD, '6 ', '7     int half() {', `8 ${ROWS}`, '11         return rows / 2;', '12     }', '13 }'], '8:10:8:10']);
  await page.run('undo');
  assert.deepEqual(page.screen(6), ['6 ', `7 ${ROWS}`, '10     int half() {', '11         return rows / 2;', '12     }', '13 }']);
  // A plain line that moves up into a fold.
  await page.select([page.place(10, 5)]); await page.run('editor.action.moveLinesUpAction');
  assert.deepEqual(page.screen(6), ['6 ', '7     int rows() {', '8         return rows;', '9     int half() {', '10     }', '11         return rows / 2;', '12     }', '13 }']);
  page.close();
});

test('a folded method moves past another one in one piece, folded or opened, however fast the key repeats', real, async () => {
  const lines = SHELF.split('\n'), rows = lines.slice(5, 8), half = lines.slice(9, 12), quick = { providers: [java], delay: 250 };
  // The folding of the app asks the language 200 ms behind an edit at the earliest; the presses come sooner.
  for (const options of [quick, { providers: [java] }, {}]) {
    const up = await open(SHELF, { ...options, caret: [10, 9] }); await up.settle(400);
    for (let step = 0; step < 6; step++) await up.run('editor.action.moveLinesUpAction');
    assert.deepEqual([up.model.getValue().split('\n'), up.carets()], [[...lines.slice(0, 3), ...half, lines[3], '', ...rows, '', '}'], '4:9:4:9']);
    await up.settle(500);
    assert.deepEqual(up.screen(4, 7), [`4 ${HALF}`, '7     int rows;']);
    for (let step = 0; step < 6; step++) await up.run('undo');
    assert.deepEqual([up.model.getValue(), up.carets()], [SHELF, '10:9:10:9']);
    up.close();
    const down = await open(SHELF, { ...options, caret: [6, 9] }); await down.settle(400);
    for (let step = 0; step < 4; step++) await down.run('editor.action.moveLinesDownAction');
    assert.deepEqual([down.model.getValue().split('\n'), down.carets()], [[...lines.slice(0, 5), '', ...half, ...rows, '}'], '10:9:10:9']);
    await down.settle(500);
    assert.deepEqual(down.screen(10), [`10 ${ROWS}`, '13 }']);
    down.close();
  }
  // The other one was opened with a click before.
  const opened = await open(SHELF, quick); await opened.toggle(6); await opened.select([opened.place(10, 9)]);
  for (let step = 0; step < 4; step++) await opened.run('editor.action.moveLinesUpAction');
  assert.deepEqual(opened.model.getValue().split('\n').slice(5, 12), [...half, ...rows, '']);
  await opened.settle(500);
  // Its range is the one the language names, not one that begins where the moved method was.
  assert.deepEqual([opened.screen(6, 9), await opened.regions()], [[`6 ${HALF}`, '9     int rows() {'], '-3-13 +6-8 -9-11']);
  opened.close();
  // So does a plain line that is moved into an opened one.
  const plain = await open(SHELF, quick); await plain.toggle(6); await plain.select([plain.place(4, 9)]);
  for (let step = 0; step < 2; step++) await plain.run('editor.action.moveLinesDownAction');
  await plain.settle(500);
  assert.deepEqual([plain.screen(4, 9), await plain.regions()], [['4 ', '5     int rows() {', '6     int rows;', '7         return rows;', '8     }', '9 '], '-3-13 -5-8 +10-12']);
  plain.close();
});

test('a fold the language named stays closed when a method is written behind it', real, async () => {
  const text = [...SHELF.split('\n').slice(0, 5), '    void sort() {', '        begin();', '        finish();', '    }', '}'].join('\n');
  for (const delay of [0, 250]) {
    const page = await open(text, { providers: [java], delay }); await page.settle(400); await page.toggle(6);
    page.editor.executeEdits('generate', [{ range: new page.code.Range(9, 6, 9, 6), text: '\n\n    void more() {\n        rows++;\n    }' }], [page.place(12, 9)]);
    await page.settle(500);
    assert.deepEqual(page.screen(6), ['6     void sort() [{...}]', '10 ', '11     void more() {', '12         rows++;', '13     }', '14 }']);
    page.close();
  }
});

test('a file that changes on disk hides no other lines than the folded ones', real, async () => {
  const lines = ['package depot;', '', 'import java.util.List;', 'import java.util.Map;', '', ...SHELF.split('\n').slice(2, -1), '', '    Map<String, List<Long>> boxes = new TreeMap<String, List<Long>>();', '}'];
  const all = changed => changed.map((line, at) => `${at + 1} ${line}`);
  for (const [providers, delay] of [[[java], 250], [[java], 0], [[], 250]]) {
    // One line more at the top and one near the end: Code OSS replaces all that is between them as one piece.
    const page = await open(lines.join('\n'), { providers, delay }), changed = [...lines.slice(0, 5), '/* Boards. */', ...lines.slice(5, -2), '    int depth;', ...lines.slice(-2)]; await page.settle(400);
    assert.deepEqual(page.screen(17), ['17     Map<String, List<Long>> boxes = new TreeMap[<~>]();', '18 }']);
    await page.reload(changed); await page.settle(20);
    const shown = [...all(changed).slice(0, 2), '3 import [...]', ...all(changed).slice(4)];
    assert.deepEqual(page.screen(), shown.map(line => line.startsWith('19 ') ? '19     Map<String, List<Long>> boxes = new TreeMap[<~>]();' : line), 'at once');
    await page.settle(500);
    assert.equal(page.screen().length, shown.length);
    // A fold outside the replaced lines stays with its lines.
    await page.toggle(14); await page.reload([...changed.slice(0, 5), '/* Boards', ' * and rows. */', ...changed.slice(6)]); await page.settle(500);
    assert.deepEqual(page.screen(15, 18), providers.length ? [`15 ${HALF}`, '18 '] : ['15     int half() {...', '17     }', '18 ']);
    page.close();
  }
  // Another import becomes the first one: they are folded again when the language names them.
  const page = await open(lines.join('\n'), { providers: [java], delay: 250 }); await page.settle(400);
  await page.reload([...lines.slice(0, 2), 'import java.io.File;', 'import java.util.Set;', ...lines.slice(4)]); await page.settle(500);
  assert.deepEqual(page.screen(1, 6), ['1 package depot;', '2 ', '3 import [...]', '5 ', '6 class Shelf {']);
  page.close();
});

test('the lines a comparison hides are not taken along, and a box inside the line does not take the "..." away', real, async () => {
  const page = await open(SHELF, { isMain: false, caret: [4, 9] });
  page.editor.setHiddenAreas([new page.code.Range(5, 1, 12, 1)], 'unchanged');
  await page.run('editor.action.deleteLines');
  assert.equal(page.model.getLineCount(), 12);
  page.close();
  const inside = await open(['class Shelf {', '    @SuppressWarnings("unchecked") void spin() {', '        while (go()) {', '            rows++;', '        }', '    }', '}'].join('\n'));
  await inside.toggle(2);
  assert.deepEqual(inside.screen(2), ['2     [/unchecked/] void spin() {...', '6     }', '7 }']);
  inside.close();
});

test('a method written behind a folded one is not swallowed by its fold', real, async () => {
  const more = '\n\n    int more() {\n        int more = rows;\n        return more;\n    }';
  // With and without the arrows of the gutter, with the ranges of a language and those of the indentation.
  for (const [options, providers] of [[{}, []], [{}, [java]], [{ showFoldingControls: 'never' }, [java]]]) {
    const page = await open(SHELF, { providers, options });
    page.editor.executeEdits('generate', [{ range: new page.code.Range(12, 6, 12, 6), text: more }]);
    const wanted = [...OPENED.slice(0, -1), '13 ', '14     int more() {', '15         int more = rows;', '16         return more;', '17     }', '18 }'];
    assert.deepEqual(page.screen(), wanted, 'at once');
    await page.settle(300);
    assert.deepEqual(page.screen(), wanted);
    assert.ok((await page.regions()).split(' ').includes('+10-12'), await page.regions());
    // An open one keeps its range too.
    await page.toggle(6); await page.select([page.place(8, 6)]); await page.type('\n    // checked');
    await page.settle(300);
    await page.select([page.place(1, 1)]); await page.toggle(6);
    assert.deepEqual(page.screen(6, 10), [`6 ${ROWS}`, '9         // checked', '10 ']);
    page.close();
  }
});

test('a line put into a fold stays hidden, also in front of its only hidden line', real, async () => {
  const text = ['class Shelf {', '    void sort(boolean up) {', '        if (up) {', '            rows = 0;', '        } else {', '            rows = 1;', '        }', '    }', '}'].join('\n');
  const page = await open(text, { providers: [java] });
  await page.toggle(3);
  assert.deepEqual(page.screen(3, 5), ['3         if (up) {...', '5         } else {']);
  // One edit in front of the hidden line, then two at once, one of them above the fold. Nothing shows up, not even until the ranges come.
  page.editor.executeEdits('edit', [{ range: new page.code.Range(4, 1, 4, 1), text: '            check();\n' }]);
  assert.deepEqual(page.screen(3, 6), ['3         if (up) {...', '6         } else {']);
  await page.settle(300);
  assert.deepEqual(page.screen(3, 6), ['3         if (up) {...', '6         } else {']);
  page.editor.executeEdits('edit', [{ range: new page.code.Range(1, 14, 1, 14), text: '\n    int rows;\n' }, { range: new page.code.Range(5, 1, 5, 1), text: '            count();\n' }]);
  assert.deepEqual(page.screen(), ['1 class Shelf {', '2     int rows;', '3 ', '4     void sort(boolean up) {', '5         if (up) {...', '9         } else {', '10             rows = 1;', '11         }', '12     }', '13 }']);
  await page.settle(300);
  assert.equal(page.screen(5, 9).length, 2);
  page.close();
});

test('the line of the caret stays where it is in the window when the folds of opening come', real, async () => {
  const lines = ['package depot;', '', 'class Rows {'];
  for (let at = 0; at < 60; at++) lines.push(`    int row${at}() {`, `        return ${at};`, '    }', '');
  lines.push('}');
  for (const line of [84, 124, 127, 164, 204]) {
    const page = await open(lines.join('\n'), { caret: [line, 5], rows: 36 }), [first, last] = page.window();
    assert.ok(page.view.getHiddenAreas().length >= 59);
    assert.deepEqual([page.row(line), first < line && line < last], [18, true], `line ${line}`);
    page.close();
  }
});

test('imports with the caret in them stay open, whoever names the ranges', real, async () => {
  const text = ['package depot;', '', 'import java.util.List;', 'import java.util.Map;', 'import java.util.Set;', '', 'class Shelf {', '}'].join('\n');
  // Code OSS folds the imports of every other language by itself.
  for (const language of ['java', 'kotlin']) {
    const page = await open(text, { caret: [5, 8], providers: [java], language }), shown = ['3 import java.util.List;', '4 import java.util.Map;', '5 import java.util.Set;', '6 '];
    await page.settle(300);
    assert.deepEqual([page.screen(3, 6), page.carets()], [shown, '5:8:5:8'], language);
    // They are not folded later either, when the caret is somewhere else and the ranges are named anew.
    await page.select([page.place(7, 1)]); page.editor.executeEdits('edit', [{ range: new page.code.Range(6, 1, 6, 1), text: '\n' }]);
    await page.settle(300);
    assert.deepEqual(page.screen(3, 6), shown, language);
    page.close();
  }
  const above = await open(text, { providers: [java] });
  assert.deepEqual(above.screen(3, 6), ['3 import [...]', '6 ']);
  above.close();
});

test('a folded statement has its change and its breakpoint beside it, and a click on them opens it', real, async () => {
  const page = await open(SHELF), mark = (line, options) => page.model.deltaDecorations([], [{ range: new page.code.Range(line, 1, line, 1), options: { description: 'other', ...options } }], 0);
  const beside = line => (page.model.getLineDecorations(line, 1) ?? []).flatMap(({ options }) => [options.linesDecorationsClassName, options.glyphMarginClassName].filter(Boolean));
  const changes = mark(7, { isWholeLine: true, linesDecorationsClassName: 'dirty-diff-glyph dirty-diff-modified primary' }); mark(11, { glyphMarginClassName: 'codicon-debug-breakpoint', glyphMargin: { position: 3 }, zIndex: 9999 }); await page.settle();
  assert.deepEqual([beside(6), beside(10), page.screen()], [['dirty-diff-glyph dirty-diff-modified primary rocketbrain-fold-carried'], ['codicon-debug-breakpoint rocketbrain-fold-carried'], OPENED]);
  // They move with their method, and go when the change is taken back.
  page.editor.executeEdits('edit', [{ range: new page.code.Range(2, 1, 2, 1), text: '\n' }]); await page.settle(); assert.deepEqual([beside(6), beside(7).length, beside(11).length], [[], 1, 1]);
  page.model.deltaDecorations(changes, [], 0); await page.settle(); assert.deepEqual([beside(7), beside(11).length], [[], 1]);
  // Left of the arrow it is the mark that opens the fold, further to the right the arrow: each opens it once.
  for (const offset of [2, 7]) { await page.pressBeside(11, 'dirty-diff-glyph rocketbrain-fold-carried', offset); assert.equal(page.view.getHiddenAreas().length, 1, `${offset} pixels`); assert.deepEqual(beside(11), []); await page.toggle(11); assert.equal(page.view.getHiddenAreas().length, 2); }
  page.close();
});

test('a bookmark in a folded statement is seen at its line', real, async () => {
  // The bar is made by Code OSS here too; the other tests of the folds take the one of the helper, which has to be the same.
  const bar = await editorBar(checkout); assert.deepEqual(Object.fromEntries(Object.entries(bar).filter(([, value]) => value !== undefined)), Object.fromEntries(Object.entries(bookmarkBar()).filter(([, value]) => value !== undefined)));
  const page = await open(SHELF), [mark] = page.model.deltaDecorations([], [{ range: new page.code.Range(7, 1, 7, 1), options: bar }], 0); await page.settle();
  const beside = line => (page.model.getLineDecorations(line, 1) ?? []).filter(({ options }) => options.className === bar.className).length, drawn = () => page.view.getDecorationsInViewport(new page.code.Range(1, 1, page.view.getLineCount(), 1)).filter(({ options }) => options.className === bar.className).length;
  assert.deepEqual([beside(6), beside(10), drawn(), page.screen()], [1, 0, 1, OPENED]);
  // It moves with its method, stands at its own line alone when the method is open, and comes back with the fold.
  page.editor.executeEdits('edit', [{ range: new page.code.Range(2, 1, 2, 1), text: '\n' }]); await page.settle(); assert.deepEqual([beside(6), beside(7), drawn()], [0, 1, 1]);
  await page.toggle(7); assert.deepEqual([beside(7), beside(8), drawn()], [0, 1, 1]); await page.toggle(7); assert.deepEqual([beside(7), drawn()], [1, 1]);
  page.model.deltaDecorations([mark], [], 0); await page.settle(); assert.deepEqual([beside(7), drawn()], [0, 0]);
  page.close();
});

test('an error in a folded statement opens it, and it stays folded when the user wants it so', real, async () => {
  const page = await open(SHELF, { caret: [13, 1] }), error = line => page.model.deltaDecorations([], [{ range: new page.code.Range(line, 16, line, 20), options: { description: 'marker-decoration', className: 'squiggly-error', stickiness: 1, showIfCollapsed: true } }], 0);
  assert.deepEqual(page.screen(), OPENED); let marks = error(11); const row = page.row(13); await page.settle();
  assert.deepEqual(page.screen(9), ['9 ', '10     int half() {', '11         return rows / 2;', '12     }', '13 }']); assert.deepEqual([page.row(13), page.carets()], [Math.max(row, page.row(13)), '13:1:13:1']);
  await page.toggle(10); assert.deepEqual(page.screen(), OPENED);
  // The engine tells it anew with each edit, and lines above move the method.
  page.editor.executeEdits('edit', [{ range: new page.code.Range(2, 1, 2, 1), text: '\n' }]); page.model.deltaDecorations(marks, [], 0); marks = error(12); await page.settle();
  assert.equal(page.screen(11, 11)[0], `11 ${HALF}`);
  // Opened and with the error gone it is a method as any other.
  await page.toggle(11); page.model.deltaDecorations(marks, [], 0); await page.toggle(11); assert.equal(page.screen(11, 11)[0], `11 ${HALF}`);
  page.close();
});

test('a class that was closed and opened again shows an error in a folded statement, and what the user has folded in it stays', real, async () => {
  const page = await open(SHELF, { caret: [1, 1], providers: [java] }); await page.toggle(10); await page.toggle(10); await page.toggle(3); assert.equal(page.screen().length, 3);
  // Lines above move the closed class.
  page.editor.executeEdits('edit', [{ range: new page.code.Range(2, 1, 2, 1), text: '\n' }]); await page.settle(300);
  for (const line of [8, 12]) page.model.deltaDecorations([], [{ range: new page.code.Range(line, 16, line, 20), options: { description: 'marker-decoration', className: 'squiggly-error', stickiness: 1, showIfCollapsed: true } }], 0);
  await page.settle(); assert.equal(page.screen().length, 4);
  await page.toggle(4); assert.deepEqual(page.screen(7, 13), ['7     int rows() {', '8         return rows;', '9     }', '10 ', `11 ${HALF}`]);
  page.close();
});

test('an import that comes in front of the folded ones is folded with them, also by Undo and Redo', real, async () => {
  const names = ['List', 'Map', 'Set'].map(name => `import java.util.${name};`), text = ['package depot;', '', ...names, '', 'class Shelf {', '    int rows;', '}'].join('\n');
  for (const language of ['java', 'kotlin']) {
    // As completion does it: the caret is in the class, the import comes above the others.
    const page = await open(text, { caret: [8, 5], providers: [java], language }), add = async (line, code) => { page.editor.executeEdits('add', [{ range: new page.code.Range(line, 1, line, 1), text: code }]); await page.settle(300); };
    assert.deepEqual(page.screen(3, 7), ['3 import [...]', '6 ', '7 class Shelf {'], language);
    await add(3, 'import java.util.ArrayList;\n'); assert.deepEqual(page.screen(3, 8), ['3 import [...]', '7 ', '8 class Shelf {'], 'above the first one');
    assert.match(await page.regions(), /^\+3-6\b(?! \+4)/u);
    // Two at once, and one in the middle and one at the end, which was right before.
    await add(3, 'import java.io.File;\nimport java.io.Reader;\n'); assert.deepEqual(page.screen(3, 10), ['3 import [...]', '9 ', '10 class Shelf {']);
    await add(5, 'import java.net.URL;\n'); assert.deepEqual(page.screen(3, 11), ['3 import [...]', '10 ', '11 class Shelf {']);
    // An import is taken away, as Optimize Imports does, and Undo brings it back in front of the others.
    page.model.pushStackElement(); page.editor.executeEdits('optimize', [{ range: new page.code.Range(3, 1, 4, 1), text: '' }]); page.model.pushStackElement(); await page.settle(300);
    for (const [step, last] of [['undo', 10], ['redo', 9], ['undo', 10]]) { await page.run(step); await page.settle(300); assert.deepEqual(page.screen(3, last), ['3 import [...]', `${last} `], `${language}: ${step}`); }
    page.close();
  }
  // An import that is written by hand in front of them opens them: the caret would be among the hidden lines.
  const typed = await open(text, { caret: [2, 1], providers: [java] }); assert.deepEqual(typed.screen(3, 6), ['3 import [...]', '6 ']);
  await typed.select([typed.place(3, 1)]); await typed.type('import java.io.File;\n'); await typed.settle(300);
  assert.deepEqual([typed.screen(3, 7), typed.carets()], [['3 import java.io.File;', ...names.map((name, at) => `${at + 4} ${name}`), '7 '], '4:1:4:1']);
  typed.close();
  // Imports that are open stay open.
  const open3 = await open(text, { caret: [4, 1], providers: [java] }); open3.editor.executeEdits('add', [{ range: new open3.code.Range(3, 1, 3, 1), text: 'import java.io.File;\n' }]); await open3.settle(300);
  assert.equal(open3.screen(3, 7).length, 5); open3.close();
});

test('a fold shows the brace it hides, a brace on its own line, and no brace of a block inside', real, async () => {
  const text = ['class Shelf {', '    int rows()', '    {', '        return rows;', '    }', '', '    void go(String a,', '            String b) {', '        run(a, b);', '    }', '', '    void spin() {', '        while (rows-- > 0) {', '        }', '    }', '}'].join('\n');
  const page = await open(text);
  assert.deepEqual(page.screen(), ['1 class Shelf {', `2 ${ROWS}`, '6 ', '7     void go(String a,', '8             String b)[ { ]run(a, b);[ }]', '11 ', '12     void spin() {', '13         while (rows-- > 0) {', '14         }', '15     }', '16 }']);
  // The ranges of the indentation end above the brace: that of the loop is not the one of the method.
  await page.toggle(12);
  assert.deepEqual(page.screen(12), ['12     void spin() {...', '15     }', '16 }']);
  // A click on the box of the header opens it.
  page.press(2, 15, { options: { attachedData: 'rocketbrain.fold' } }); await page.settle();
  assert.deepEqual(page.screen(1, 6), text.split('\n').slice(0, 6).map((line, at) => `${at + 1} ${line}`));
  await page.toggle(2);
  // The row One-line methods and the right margin change what is on the screen.
  await page.set('rocketbrain.editor.folding.oneLineMethods', false);
  assert.deepEqual(page.screen(1, 11), ['1 class Shelf {', '2     int rows()[ {...}]', '6 ', '7     void go(String a,', '8             String b) [{...}]', '11 ']);
  await page.set('rocketbrain.editor.folding.oneLineMethods', true); await page.set('editor.wordWrapColumn', 34);
  assert.deepEqual([page.screen(2, 2), page.screen(8, 8)], [[`2 ${ROWS}`], ['8             String b) [{...}]']]);
  page.close();
});
