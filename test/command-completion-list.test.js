'use strict';

// The commands in the suggestion list of Code OSS (desktop/command-completion-list.cjs, docs/desktop-04930-command-completion.md). The second
// half runs the patched sources themselves: ROCKETBRAIN_CODEOSS_SOURCE names a checkout of the pinned Code OSS.

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { transformSync } = require('esbuild');
const { files, headHeight, helpers, patchSource, patchText } = require('../desktop/command-completion-list.cjs');
const acceptance = require('../desktop/java-completion-acceptance.cjs');
const { applyDesktopExtensionProfile } = require('../desktop/extension-profile.cjs');
const { commandEditor } = require('./helpers/java-command-editor.js');
const { ENGINE_SIGNS, javaSuggestEditor } = require('./helpers/java-suggest-editor.js');
const { heldClock, loadList, openEditor, openList, smallPage } = require('./helpers/suggest-list-page.js');
const { javaRows: engineRows, sqlRows, withKeys } = require('./helpers/asked-by-hand.js');
const { dotsAt } = require('../src/java/command-completion.js');
const manifest = require('../package.json');

const root = path.join(__dirname, '..'), read = name => fs.readFileSync(path.join(root, name), 'utf8');
const helper = { exports: {} }; Function('module', 'exports', transformSync(helpers, { loader: 'ts', format: 'cjs' }).code)(helper, helper.exports); const { rocketbrainCommand, rocketbrainCommandsBehind, rocketbrainFilter, rocketbrainHeadRow, rocketbrainSaid } = helper.exports;

test('the patch of the suggestion list refuses a changed file, and a missing or repeated place', () => {
  for (const file of files) {
    assert.throws(() => patchSource(file, 'changed'), /Unexpected original/); assert.match(file.sourceSha256, /^[0-9a-f]{64}$/);
    const source = file.edits.map(([before]) => before).join('\n// between\n'), patched = patchText(file, source); for (const [before, after] of file.edits) { assert.ok(patched.includes(after)); assert.notEqual(before, after); }
    assert.throws(() => patchText(file, source.replace(file.edits[0][0], '')), /missing or repeated/); assert.throws(() => patchText(file, source + file.edits[0][0]), /missing or repeated/);
  }
});

test('a row gets no private member that each row has', () => {
  // completionModel.ts has a copy of the type of a row, which leaves out what is private, and the build stops where that is not optional. Only the
  // compiler tells so: what runs these sources in the tests drops the types.
  const { edits } = files.find(file => file.sourcePath.endsWith('/suggest.ts')); for (const [, after] of edits) assert.doesNotMatch(after, /\tprivate (?!\w+\?:)/);
});

test('the source build patches the suggestion list and lists its files', () => {
  const patcher = read('desktop/patch-workbench.cjs'), manifest = read('scripts/source-patch-manifest.cjs'); assert.match(patcher, /patchCommandListSource\(file, fs\.readFileSync/); assert.match(patcher, /for \(const \{ name, text \} of commandLists\) fs\.writeFileSync\(name, text\);/);
  for (const file of files) assert.ok(manifest.includes(`'${file.sourcePath}'`), file.sourcePath);
  // The suggest controller is written twice, and only the text of this list has both patches: it has to be the later one.
  assert.ok(patcher.indexOf('for (const { name, text } of commandLists) fs.writeFileSync(name, text);') > patcher.indexOf('fs.writeFileSync(suggestControllerFile,'));
});

test('a file that another patch changes as well gets both changes', () => {
  const sha = text => crypto.createHash('sha256').update(text).digest('hex'), file = { sourcePath: 'a.ts', sourceSha256: sha('one\ntwo\n'), edits: [['one', '1']], also: text => text.replace('two', '2') };
  assert.equal(patchSource(file, 'one\r\ntwo\r\n'), '1\n2\n'); assert.equal(patchSource({ ...file, also: undefined }, 'one\ntwo\n'), '1\ntwo\n'); assert.throws(() => patchSource(file, 'one\ntwo\nthree\n'), /Unexpected original/);
  // The suggest controller is the only such file: Enter and Tab of the Java completion are patched into the same original.
  assert.deepEqual(files.filter(own => own.also).map(own => [own.sourcePath, own.sourceSha256, own.also]), [[acceptance.sourcePath, acceptance.sourceSha256, acceptance.patchJavaCompletionAcceptance]]);
});

test('the head of the commands is as high in the style as in the list, and every class has its rule', () => {
  const css = read('desktop/workbench/rocketbrainWorkbench.css'); assert.match(css, new RegExp(`\\.rocketbrain-first-command \\{ padding: ${headHeight}px 0 0; background-clip: content-box; \\}`)); assert.match(css, new RegExp(`\\.rocketbrain-command-head \\{[^}]* height: ${headHeight}px;`));
  const used = new Set(files.flatMap(file => file.edits.flatMap(([, after]) => after.match(/rocketbrain-[a-z-]+(?=')/gu) ?? []))); assert.equal(used.size, 8); for (const name of used) assert.ok(css.includes(`.${name}`), name);
});

/** Rows by their mark; the word is what was typed for them. */
const rowsOf = (...marks) => marks.map(mark => !Array.isArray(mark) ? { completion: { sortText: mark } } : { completion: { sortText: mark[0] }, word: mark[1] }), marksOf = rows => rows.map(row => row.completion.sortText);

test('only the mark makes a command', () => {
  const command = sortText => rocketbrainCommand({ completion: { sortText } }); assert.deepEqual([command('~~command:0012'), command('~~command:0003!')], [{ order: 12, isFix: false }, { order: 3, isFix: true }]);
  for (const other of [undefined, '', 'command:0001', '~~command:1', '~~command:00011', '~~command:0001?', '~~postfix:0001', '~001', '~~']) assert.equal(command(other), undefined, other); assert.equal(rocketbrainCommand(undefined), undefined);
});

test('the head stands below a command that was asked for by the whole of its other name', () => {
  const row = (order, label, filterText, word) => ({ completion: { sortText: `~~command:${order}`, label, filterText }, word }), tag = { label: 'Delete element', detail: " Tag: 'delete'" };
  const member = { completion: { sortText: 'a', label: 'delete' }, word: 'delete' }, named = row('0000', tag, 'delete', 'DELETE'), safe = row('0001', { label: "Safe delete 'weight'" }, 'safe delete', 'DELETE');
  assert.equal(rocketbrainHeadRow([member, named, safe]), safe); assert.equal(rocketbrainHeadRow([member, safe]), safe); assert.equal(rocketbrainHeadRow([member]), undefined);
  // Every row of the list is such a one: no head at all.
  assert.equal(rocketbrainHeadRow([named, row('0001', { label: "Surround with 'if'", detail: " Tag: 'delete'" }, 'delete', 'delete')]), undefined);
  // Part of the other name finds the command as any other filter does, and a list that was not filtered has no such row.
  const part = row('0000', { label: 'Introduce variable', detail: " Tag: 'Extract local variable'" }, 'extract local variable', 'extract'); assert.equal(rocketbrainHeadRow([member, part, safe]), part);
  // More of the name goes on with it: the row still shows its other name then.
  const longer = row('0000', tag, 'delete element', 'delete '); assert.equal(rocketbrainHeadRow([longer]), undefined); assert.equal(rocketbrainHeadRow([row('0000', tag, 'delete element', 'delete'), safe]), safe);
  assert.equal(rocketbrainHeadRow([row('0000', tag, 'delete', ''), safe]).completion.label, tag); assert.equal(rocketbrainHeadRow([row('0000', 'Delete element', 'delete', 'delete')]).completion.label, 'Delete element');
});

test('the text of a command is read without the marks it is written with', () => {
  // Words come with their blanks and signs escaped, code between two lines of backticks that are longer than any in the code.
  assert.equal(rocketbrainSaid('Takes&nbsp;\\(all\\)&nbsp;of&nbsp;a\\_b&nbsp;\\-&nbsp;a&nbsp;\\>&nbsp;b\\!'), 'Takes (all) of a_b - a > b!'); assert.equal(rocketbrainSaid('\n```java:12\nint size = 0;\n\tsize++;\n```\n'), 'int size = 0;\n\tsize++;');
  assert.equal(rocketbrainSaid('\n````java:+3\nString a = "\\"&nbsp;";\n```\n````\n'), 'String a = "\\"&nbsp;";\n```', 'code stays as it is'); assert.equal(rocketbrainSaid('Makes&nbsp;this:\n```java\nint a;\n```\nand&nbsp;more'), 'Makes this:\nint a;\nand more');
  for (const plain of ['', 'About it', 'a \\n b, c:\\dir']) assert.equal(rocketbrainSaid(plain), plain);
});

test('commands go behind the other rows in their own order, and their templates behind them', () => {
  const plain = rowsOf('b', 'a', '~002', undefined); assert.equal(rocketbrainCommandsBehind(plain), plain, 'a list without them is left alone');
  assert.deepEqual(marksOf(rocketbrainCommandsBehind(rowsOf('~~postfix:0001', '~~command:0007', 'b', '~~command:0002!', '~~postfix:0000', 'a', '~~command:0010'))), ['b', 'a', '~~command:0002!', '~~command:0007', '~~command:0010', '~~postfix:0001', '~~postfix:0000']);
  assert.deepEqual(marksOf(rocketbrainCommandsBehind(rowsOf('~~postfix:0001', 'a'))), ['a', '~~postfix:0001']); assert.deepEqual(marksOf(rocketbrainCommandsBehind(rowsOf('~~other', '~~command:0001', 'a'))), ['~~other', 'a', '~~command:0001']);
});

test('letters find a command only where a word of its names begins', () => {
  const found = (word, ...names) => rocketbrainCommandsBehind(names.map((filterText, order) => ({ completion: { sortText: `~~command:000${order}`, filterText }, word }))).map(row => row.completion.filterText), names = ['Go to members File Structure', "Surround with 'if / else'", 'Quick documentation', undefined];
  assert.deepEqual(found('', ...names), names); assert.deepEqual(found('if', ...names), [names[1], undefined]); assert.deepEqual(found('S', ...names), [names[0], names[1], undefined]); assert.deepEqual(found('with \'if /', ...names), [names[1], undefined]); assert.deepEqual(found('structure', ...names), [names[0], undefined]); assert.deepEqual(found("'", ...names), [names[1], undefined]);
  for (const loose of ['gtm', 'embers', 'rround', 'dn', ' ', ' to']) assert.deepEqual(found(loose, ...names), [undefined], loose);
  // Members are left to the editor, and a template has to begin with the letters.
  assert.deepEqual(marksOf(rocketbrainCommandsBehind([{ completion: { sortText: 'a', filterText: 'getName' }, word: 'nam' }, { completion: { sortText: '~~command:0001', filterText: 'Rename' }, word: 'nam' }, { completion: { sortText: '~~postfix:0001', filterText: 'sout' }, word: 'ou' }, { completion: { sortText: '~~postfix:0002', filterText: 'sout' }, word: 'so' }])), ['a', '~~postfix:0002']);
});

test('a filter of several words leaves out what fits its last word only', () => {
  const words = [['Method', 'me'], ['~~command:0002', '..extract me'], ['several words', 'extract me'], ['~~postfix:0001', 'me']]; assert.deepEqual(marksOf(rocketbrainCommandsBehind(rowsOf(...words))), ['several words', '~~command:0002']);
  assert.deepEqual(marksOf(rocketbrainCommandsBehind(rowsOf(['Method', 'me'], ['~~command:0002', '..me'], ['~~postfix:0001', 'me']))), ['Method', '~~command:0002', '~~postfix:0001']);
});

test('the list knows a filter of the commands where the Java provider does', () => {
  assert.deepEqual([['name..surround ', ';'], ["a();..surround with 'wh", "'"], ['..go to d', ''], ['..go', ' // so']].map(([before, after]) => rocketbrainFilter(before, after)), ['surround ', "surround with 'wh", 'go to d', 'go']);
  for (const [before, after] of [['name.surround ', ''], ['name.. go', ''], ['name..', ''], ['String...args ', ''], ['name..go ', 'to'], ['name..go ', '.length()'], ['a..if / ', ''], ['name..go; ', '']]) assert.equal(rocketbrainFilter(before, after), undefined, before);
  // Both read the same lines the same way.
  for (const dots of ['.', '..', '...']) for (const typed of ['', ' ', 'go', 'go ', 'go to', "'", "'wh", '{ }', '{ ', '1', 'a-b c', 'a/b', 'a; b']) for (const after of ['', ';', ' x', 'x', '.', "'", ')']) { const line = `        name${dots}${typed}${after}`, found = dotsAt(line, line.length - after.length); assert.equal(rocketbrainFilter(`        name${dots}${typed}`, after), found?.dots === 2 && found.filter ? found.filter : undefined, line); }
});

test('a row that was listed for the first letters stays at every blank and quote behind which it is still meant', async () => {
  // Only letters ask again. At a blank and a quote the list goes on with the rows it has, whichever letters they came with, and they have to know the rest of their names.
  const places = ['name.trim();|', 'int half = name|;', 'name|.trim();', 'if (ok) { name.trim(); }|'], offers = [{ title: 'Replace with a call of the other method', edits: [[0, 0, '']] }]; let count = 0;
  for (const place of places) {
    const known = new Map(), rowsAt = async filter => { if (!known.has(filter)) { const page = commandEditor(`class A {\n    void a(String name, boolean ok) {\n        ${place.replace('|', `..${filter}|`)}\n    }\n}\n`, { offers }); known.set(filter, (await page.list()).filter(item => item.sortText.startsWith('~~command:')).map(item => ({ name: page.name(item), completion: item }))); } return known.get(filter); };
    const names = (await rowsAt('')).flatMap(({ name, completion: { filterText } }) => [name, filterText.slice(name.length + 1)]), filters = new Set(names.flatMap(name => [...name.matchAll(/(?<!\p{L})[\p{L}{']/gu)].flatMap(({ index }) => Array.from({ length: name.length - index }, (_, more) => name.slice(index, index + more + 1).toLowerCase()))).filter(filter => rocketbrainFilter(`..${filter}`, '') === filter && !/\p{L}$/u.test(filter)));
    for (const filter of filters) for (let at = 0; at < filter.length; at++) {
      const kept = rocketbrainCommandsBehind((await rowsAt(filter.slice(0, at))).map(row => ({ ...row, word: filter }))), fresh = await rowsAt(filter); count++; assert.deepEqual(kept.map(row => row.name).toSorted(), fresh.map(row => row.name).toSorted(), `"${filter.slice(0, at)}" and then "${filter}" at ${place}`);
    }
  }
  assert.ok(count > 1000);
});

// ---- the sources themselves

const checkout = process.env.ROCKETBRAIN_CODEOSS_SOURCE, real = { skip: checkout ? false : 'set ROCKETBRAIN_CODEOSS_SOURCE to a checkout of the pinned Code OSS' };
let ready; const sources = () => ready ??= (async () => { const frame = smallPage(); return { frame, original: await loadList(checkout, false), patched: await loadList(checkout, true) }; })();
const open = async options => { const { frame, patched } = await sources(); return openList(patched, frame, options); };
const command = (order, name, more = {}) => ({ label: { label: name, description: more.key ?? '' }, sort: `~~command:${String(order).padStart(4, '0')}${more.isFix ? '!' : ''}`, filter: `..${name}`, kind: 9, docs: `About ${name}`, ...more });
const members = [{ label: 'trim', docs: 'Cuts blanks' }, { label: { label: 'replace', detail: '(char a, char b)', description: 'String' }, docs: 'Another text' }, { label: 'length' }, { label: 'recur', kind: 27 }, { label: 'red', kind: 19 }];
const names = page => page.rows().map(row => row.querySelectorAll('.left')[0].textContent), heads = page => page.rows().map(row => row.querySelectorAll('.rocketbrain-command-head').length);
/** What a page shows, as text. */
const picture = node => node.data ?? `<${node.tagName} ${[...node.attributes].map(([name, value]) => `${name}=${value}`).join(' ')} ${JSON.stringify(node.style)}>${node.childNodes.map(picture).join('')}</>`;

test('a list without commands is what it was', real, async () => {
  const { frame, original, patched } = await sources();
  for (const isWanted of [false, true]) for (const snippets of ['inline', 'top', 'bottom', 'none']) {
    const run = async list => {
      const page = openList(list, frame, { isWanted }), seen = [], see = () => seen.push(picture(page.widget.element.domNode).replace(/list_id_\d+/gu, 'id'), page.beside(), page.window()?.style, page.log.splice(0), page.writes.splice(0)); page.write('name.'); const items = page.items(members.map(row => ({ ...row, from: 6 })));
      await page.show(page.model(items, snippets)); see(); page.write('name.re'); const model = page.model(items, snippets); model.lineContext = { leadingLineContent: 'name.re', characterCountDelta: 2 }; await page.show(model); see();
      for (const step of ['selectNext', 'selectNext', 'selectPrevious', 'selectLast', 'selectFirst', 'toggleDetails', 'selectNext', 'toggleDetails']) { page.widget[step](); await page.rest(); see(); } page.hide(); see(); return seen;
    };
    assert.deepEqual(await run(patched), await run(original));
  }
});

test('commands stand behind the members under their head whatever is typed', real, async () => {
  const page = await open(); page.write('name.trim().'); const rows = [...members.map(row => ({ ...row, from: 13 })), command(2, 'Reformat code', { key: '(Ctrl+Alt+L)', from: 12 }), command(1, 'Safe delete', { isFix: true, from: 12 }), command(3, 'Rename', { key: '(Shift+F6)', from: 12 }), { label: 'red', sort: '~~postfix:0001', from: 13, kind: 27 }], items = page.items(rows.map(row => ({ ...row, filter: row.filter && row.filter.slice(1) })));
  for (const snippets of ['inline', 'top', 'bottom']) for (const filterGraceful of [true, false]) {
    const { frame, patched } = await sources(), own = openList(patched, frame, { options: { filterGraceful } }); own.write('name.trim().'); const model = own.model(items, snippets), ordered = (typed = '') => { model.lineContext = { leadingLineContent: `name.trim().${typed}`, characterCountDelta: typed.length }; return model.items.map(item => item.textLabel); };
    assert.deepEqual(ordered().slice(-4), ['Safe delete', 'Reformat code', 'Rename', 'red']); assert.equal(ordered().length, 9); assert.deepEqual(ordered('re').slice(-3), ['Reformat code', 'Rename', 'red']); assert.deepEqual(ordered('re').slice(0, 3).toSorted(), ['recur', 'red', 'replace']); assert.deepEqual(ordered('rena'), ['Rename']); assert.deepEqual(ordered('tri'), ['trim']); assert.equal(model.firstCommand, undefined);
  }
  const model = page.model(items); await page.show(model); assert.deepEqual(heads(page), [0, 0, 0, 0, 0, 1, 0, 0, 0]); const first = page.rows()[5]; assert.equal(first.style.height, '52px'); assert.equal(page.rows()[6].style.top, `${5 * 24 + 52}px`); assert.equal(first.querySelector('.rocketbrain-command-head').textContent, 'Commands');
  // The sizes of a screen reader count rows, and the head is none.
  assert.deepEqual([first.getAttribute('aria-setsize'), first.getAttribute('aria-posinset'), first.getAttribute('aria-label'), page.rows()[7].getAttribute('aria-label')], ['9', '6', 'Safe delete, Command, docs: About Safe delete', 'Rename, (Shift+F6), Command, docs: About Rename']);
  const icon = row => row.querySelectorAll('.suggest-icon')[0].className; assert.deepEqual([icon(first), icon(page.rows()[6]), icon(page.rows()[0])], ['suggest-icon rocketbrain-command-bulb codicon codicon-lightbulb rocketbrain-command-fix', 'suggest-icon rocketbrain-command-bulb codicon codicon-lightbulb', 'suggest-icon codicon codicon-symbol-method']);
  // Rows are used again: the head goes on to the next first command, and goes away with the last.
  const typed = async text => { page.write(`name.trim().${text}`); model.lineContext = { leadingLineContent: `name.trim().${text}`, characterCountDelta: text.length }; await page.show(model); };
  await typed('ren'); assert.deepEqual([names(page), heads(page)], [['Rename'], [1]]); assert.equal(page.widget.element.size.height, 52 + 24 + 2); await typed('tri'); assert.deepEqual([names(page), heads(page)], [['trim'], [0]]); assert.equal(page.rows()[0].className, 'monaco-list-row show-file-icons string-label focused'); assert.equal(page.rows()[0].style.height, '24px'); assert.equal(icon(page.rows()[0]), 'suggest-icon codicon codicon-symbol-method');
  page.hide(); assert.deepEqual(page.writes, []);
});

test('a filter of several words keeps the commands it fits', real, async () => {
  const page = await open(); page.write('name..'); const items = page.items([command(1, "Surround with 'if'", { from: 5 }), command(2, "Surround with 'if / else'", { from: 5 }), command(3, 'Show usages', { from: 5 })]), model = page.model(items);
  const typed = text => { model.lineContext = { leadingLineContent: `name..${text}`, characterCountDelta: text.length }; return model.items.map(item => item.textLabel); }; assert.equal(typed('s').length, 3); assert.equal(typed('surround').length, 2); assert.equal(typed('surround ').length, 2); assert.equal(typed("surround with 'if /").length, 1); assert.equal(typed('surround x').length, 0);
  // Code OSS asks the other providers again at the second word, and they know nothing of the first.
  page.write('name..surround wi'); const again = page.model([...items, ...page.items([{ label: 'wide', from: 16 }])]); assert.deepEqual(again.items.map(item => item.textLabel), ["Surround with 'if'", "Surround with 'if / else'"]);
});

test('the rows of the Java editor are the rows of the list', real, async () => {
  const known = { name: 'String' }, types = (before, at) => Object.entries(known).filter(([text]) => before.endsWith(text)).map(([text, type]) => ({ start: at - text.length, end: at, type })), offers = [{ title: 'Remove it', isProblem: true, edits: [[0, 0, '']] }];
  /** What the providers answer behind some code, as the list gets it from them. */
  const asked = async (code, more = [], around = `void a(String name) {\n        ${code}|\n    }`) => {
    const java = commandEditor(`class A {\n    ${around}\n}\n`, { offers, types }), page = await open(); page.write(`        ${code}`);
    const items = page.items([...more.map(row => ({ ...row, from: 14 })), ...(await java.list()).map(item => ({ label: item.label, sort: item.sortText, filter: item.filterText, from: item.range.start.character + 1, kind: item.kind === java.vscode.CompletionItemKind.Snippet ? 28 : 19, docs: item.documentation?.value }))]), model = page.model(items);
    // More letters are looked for among the rows that are left, so each filter begins with all of them.
    const typed = letters => ['', letters].map(text => { model.lineContext = { leadingLineContent: `        ${code}${text}`, characterCountDelta: text.length }; return model.items.map(item => item.textLabel); })[1]; return { page, model, typed };
  };
  const one = await asked('name.', [members[0], { label: 'regionMatches' }]); await one.page.show(one.model); assert.deepEqual(names(one.page).slice(0, 5), ['trim', 'regionMatches', 'Remove it', 'Add Logpoint', 'Comment with block comment']); assert.deepEqual(heads(one.page).slice(0, 5), [0, 0, 1, 0, 0]); assert.match(one.page.rows()[2].querySelectorAll('.suggest-icon')[0].className, /rocketbrain-command-fix$/u); assert.ok(one.page.rows()[4].textContent.endsWith('(Ctrl+Shift+/)'));
  assert.deepEqual(one.typed('re'), ['regionMatches', 'Remove it', 'Reformat code', 'Rename', 'reqnonnull', 'return']); assert.deepEqual(one.typed('ren'), ['regionMatches', 'Rename'], 'members are found by any of their letters'); assert.deepEqual(one.typed('gtm'), []); assert.deepEqual(one.typed('structure'), ['Go to members']); assert.deepEqual(one.typed('extract'), ['Extract method', 'Introduce variable']); assert.equal(one.typed('').at(-1), 'var');
  // The code a command works on has the numbers of its lines, and what has no code says a sentence.
  for (let step = 0; step < 4; step++) one.page.widget.selectNext(); await one.page.rest(); assert.equal(one.page.chosenRow(), 'Comment with block comment'); assert.deepEqual(['.rocketbrain-command-lines', '[data-code]'].map(part => one.page.window().querySelector(part).textContent), ['3', 'name']); one.page.widget.selectNext(); one.page.widget.selectNext(); await one.page.rest(); assert.deepEqual([one.page.chosenRow(), one.page.window().querySelector('.rocketbrain-command-code')], ['Rename', null]); assert.match(one.page.beside(), /^Gives this/u);
  const two = await asked('name..'); assert.equal(two.typed('')[0], 'Remove it'); assert.deepEqual(two.typed('ren'), ['Rename']); assert.deepEqual((await asked('name.trim()..if')).typed(''), ["Surround with 'if'", "Surround with 'if / else'", 'Go to members']);
  // The third dot of a last parameter is the first of the commands, and nothing stands beside the list for it.
  const last = await asked('String..', [], 'void a(\n        String..| name) {}'); await last.page.show(last.model); const [dot] = last.page.rows(); assert.deepEqual([names(last.page)[0], heads(last.page)[0], dot.textContent.includes('(varargs)'), last.page.beside()], ['.', 1, true, undefined]); last.page.widget.selectNext(); await last.page.rest(); assert.notEqual(last.page.beside(), undefined); last.page.widget.selectPrevious(); await last.page.rest(); assert.deepEqual([last.page.chosenRow(), last.page.beside()], ['.', undefined]);
});

test('the keys walk over the rows and never stop at the head', real, async () => {
  const page = await open(); page.write('a.'); const rows = [...Array.from({ length: 20 }, (_, index) => ({ label: `m${String(index).padStart(2, '0')}` })), ...Array.from({ length: 20 }, (_, index) => command(index, `Do ${String(index).padStart(2, '0')}`))]; await page.show(page.model(page.items(rows)));
  const go = async step => { page.widget[step](); await page.rest(); return page.chosenRow(); }, all = rows.map(({ label }) => label.label ?? label), visible = () => { const list = page.rows(), row = list.find(own => own.classList.contains('focused')), top = parseFloat(row.style.top) + parseFloat(page.widget.element.domNode.querySelector('.monaco-list-rows').style.top || 0); return top >= 0 && top + parseFloat(row.style.height) <= 288; };
  const walked = []; for (let index = 1; index < 40; index++) { walked.push(await go('selectNext')); assert.ok(visible(), walked.at(-1)); } assert.deepEqual(walked, all.slice(1)); assert.equal(await go('selectNext'), 'm00'); assert.equal(await go('selectPrevious'), 'Do 19'); assert.equal(await go('selectFirst'), 'm00');
  const pages = [page.chosenRow()]; while (pages.length < 12 && pages.at(-1) !== 'Do 19') pages.push(await go('selectNextPage')); assert.equal(pages.at(-1), 'Do 19'); assert.deepEqual(pages, [...new Set(pages)].toSorted((a, b) => all.indexOf(a) - all.indexOf(b)));
  const back = [page.chosenRow()]; while (back.length < 12 && back.at(-1) !== 'm00') back.push(await go('selectPreviousPage')); assert.equal(back.at(-1), 'm00'); assert.equal(await go('selectLast'), 'Do 19');
  // Between two pages no row is chosen, and the window that was about to open has nothing to show.
  const { frame } = await sources(), turn = () => new Promise(done => setImmediate(done)); await go('selectFirst'); await go('selectNextPage'); await go('selectNextPage'); assert.equal(page.beside(), 'About Do 01'); page.widget.selectNext(); await turn(); await turn(); page.widget.selectNextPage(); assert.equal(page.chosenRow(), undefined); frame(); await page.rest(); assert.equal(page.beside(), `About ${page.chosenRow()}`);
});

test('the mouse and a finger choose a command by its name and not by the head', real, async () => {
  const page = await open(); page.write('a..'); await page.show(page.model(page.items([command(1, 'Rename'), command(2, 'Inline')]))); const press = (target, type = 'mousedown', more = {}) => { let isPrevented = false; target.dispatchEvent({ type, button: 0, detail: 1, target, preventDefault() { isPrevented = true; }, stopPropagation() {}, ...more }); return isPrevented; };
  const [first, second] = page.rows(), head = first.querySelector('.rocketbrain-command-head'), view = page.widget.element.domNode.querySelector('.monaco-list-rows'); assert.equal(press(head), true, 'the editor keeps the focus'); assert.deepEqual(page.chosen, []); press(first.querySelector('.left')); press(second.querySelector('.left')); assert.deepEqual(page.chosen, ['Rename', 'Inline']);
  press(view, '-monaco-gesturetap', { initialTarget: head }); assert.equal(page.chosen.length, 2); press(view, '-monaco-gesturetap', { initialTarget: first.querySelector('.left') }); assert.equal(page.chosen.at(-1), 'Rename'); assert.equal(page.chosen.length, 3);
});

test('the window beside the list opens for a command and goes with it', real, async () => {
  const page = await open(); page.write('a.'); const rows = [members[0], command(1, 'Rename', { docs: 'Gives it a new name.' }), command(2, 'Reformat code', { docs: '```java\nint size;\n```' }), command(3, 'Reformat file', { docs: '```java\nint size;\n```' }), command(4, 'Copy', { docs: undefined })], go = async (step = 'selectNext') => { page.widget[step](); await page.rest(); return [page.chosenRow(), page.beside(), page.log.splice(0).join(' ')]; };
  await page.show(page.model(page.items(rows))); assert.equal(page.beside(), undefined, 'an ordinary row has none'); assert.deepEqual(await go(), ['Rename', 'Gives it a new name.', 'open']); assert.deepEqual(await go(), ['Reformat code', 'int size;', '']); const count = page.markdown.count; assert.deepEqual(await go(), ['Reformat file', 'int size;', '']); assert.equal(page.markdown.count, count, 'the same code is not drawn again');
  assert.deepEqual(await go(), ['Copy', undefined, 'close'], 'nothing to show'); assert.deepEqual(await go('selectPrevious'), ['Reformat file', 'int size;', 'open']); await go('selectFirst'); assert.deepEqual([page.beside(), page.widget.element.domNode.classList.contains('shows-details')], [undefined, false]); assert.deepEqual((await go('selectPrevious')).slice(0, 2), ['Copy', undefined]); page.log.splice(0);
  // Closed with its key it stays away for this list, and the next list has it again.
  await go('selectPrevious'); assert.deepEqual(await go('toggleDetails'), ['Reformat file', undefined, 'close']); assert.deepEqual(await go('selectPrevious'), ['Reformat code', undefined, '']); assert.deepEqual(await go('toggleDetails'), ['Reformat code', 'int size;', 'open']); await go('toggleDetails'); page.hide(); page.log.splice(0);
  await page.show(page.model(page.items(rows.slice(1)))); assert.deepEqual([page.chosenRow(), page.beside(), page.log.splice(0)], ['Rename', 'Gives it a new name.', ['open']]); page.hide(); assert.deepEqual([page.beside(), page.log.splice(0)], [undefined, ['close']]); assert.deepEqual(page.writes, [], 'what the user chose for the other rows is not touched');
});

test('typing leaves the window of a command as it is', real, async t => {
  const page = await open(); page.write('a..'); const list = () => page.model(page.items([command(1, 'Rename'), command(2, 'Reformat code')])); await page.show(list()); assert.deepEqual([page.log.splice(0), page.markdown.count], [['open'], 1]);
  await page.show(list()); await page.show(list()); assert.deepEqual([page.log, page.markdown.count, page.beside()], [[], 1, 'About Rename']); await page.show(list(), true); assert.deepEqual([page.log.splice(0), page.chosenRow()], [['close'], undefined], 'without a chosen row there is nothing to show');
  // Back from a command that is still being worked out, the text of the one before is there again. The list says that it waits a quarter of a
  // second after the row was chosen: the test holds the clock for that time and lets it pass, and it gives the answer when it wants to.
  let answer; const slow = () => new Promise(done => { answer = done; }); await page.show(page.model(page.items([command(1, 'Rename'), command(2, 'Move', { docs: 'Moves it', resolve: slow })]))); assert.equal(page.beside(), 'About Rename'); t.mock.timers.enable({ apis: ['setTimeout'] }); page.widget.selectNext(); t.mock.timers.tick(249); const before = page.beside(); t.mock.timers.tick(1); t.mock.timers.reset(); await page.rest(); assert.deepEqual([before, page.beside(), page.chosenRow()], ['About Rename', '', 'Move']);
  page.widget.selectPrevious(); await page.rest(); assert.equal(page.beside(), 'About Rename'); answer({ documentation: { value: 'Too late' } }); await page.rest(); assert.deepEqual([page.chosenRow(), page.beside()], ['Rename', 'About Rename'], 'an answer for a row that was left shows nowhere');
  // A command that is worked out only when it is chosen: the window waits for it, and shows nothing of the one before to an ordinary row.
  const late = () => new Promise(done => setTimeout(() => done({ documentation: { value: 'Worked out' } }), 3)); await page.show(page.model(page.items([command(1, 'Rename'), command(2, 'Move', { docs: undefined, resolve: late }), command(3, 'Copy')]))); page.log.splice(0); page.widget.selectNext(); for (let round = 0; round < 4; round++) await page.rest(); assert.deepEqual([page.beside(), page.log], ['Worked out', []]);
});

test('the window the user has open for every row stays that way', real, async () => {
  const page = await open({ isWanted: true }); page.write('a.'); await page.show(page.model(page.items([members[0], command(1, 'Rename'), command(2, 'Inline')]))); const go = async step => { page.widget[step](); await page.rest(); return [page.chosenRow(), page.beside()]; };
  assert.equal(page.beside(), 'Cuts blanks'); assert.deepEqual(await go('selectNext'), ['Rename', 'About Rename']); assert.deepEqual(await go('selectPrevious'), ['trim', 'Cuts blanks']); assert.deepEqual(page.log, ['open']); assert.deepEqual(page.writes, []);
  // Its key closes it for every row, on a command as well, and opens it for every row on an ordinary one.
  await go('selectNext'); assert.deepEqual(await go('toggleDetails'), ['Rename', undefined]); assert.deepEqual(page.writes.splice(0), [['expandSuggestionDocs', false]]); assert.deepEqual(await go('selectNext'), ['Inline', undefined]); assert.deepEqual(await go('selectNext'), ['trim', undefined]); assert.deepEqual(await go('toggleDetails'), ['trim', 'Cuts blanks']); assert.deepEqual(page.writes, [['expandSuggestionDocs', true]]); assert.deepEqual(await go('selectNext'), ['Rename', 'About Rename']);
  // Pressed twice on a command it is there for every row again, and so it is when the second press is on another command.
  const off = [['expandSuggestionDocs', false]], back = [...off, ['expandSuggestionDocs', true]]; page.writes.splice(0); await go('toggleDetails'); assert.deepEqual(await go('toggleDetails'), ['Rename', 'About Rename']); assert.deepEqual(page.writes.splice(0), back); assert.deepEqual(await go('selectPrevious'), ['trim', 'Cuts blanks']);
  await go('selectNext'); assert.deepEqual(await go('toggleDetails'), ['Rename', undefined]); assert.deepEqual(await go('selectNext'), ['Inline', undefined]); assert.deepEqual(await go('toggleDetails'), ['Inline', 'About Inline']); assert.deepEqual(page.writes.splice(0), back); assert.deepEqual(await go('selectNext'), ['trim', 'Cuts blanks']);
  page.hide(); await page.show(page.model(page.items(members))); assert.equal(page.beside(), 'Cuts blanks', 'the next list has it too');
  // Taken away on a command it stays away, and two presses on a command in the next list are about that command only.
  const short = () => page.model(page.items([members[0], command(1, 'Rename')])); page.hide(); await page.show(short()); await go('selectNext'); await go('toggleDetails'); assert.deepEqual(page.writes.splice(0), off); page.hide();
  await page.show(short()); assert.deepEqual(await go('selectNext'), ['Rename', 'About Rename']); await go('toggleDetails'); assert.deepEqual(await go('toggleDetails'), ['Rename', 'About Rename']); assert.deepEqual(await go('selectPrevious'), ['trim', undefined]); assert.deepEqual(page.writes, []);
});

test('a screen reader hears what the window of a command says', real, async () => {
  const { patched } = await sources(), labels = page => page.rows().map(row => row.getAttribute('aria-label')), label = (page, name) => labels(page).find(text => text.startsWith(`${name},`)), go = async (page, step) => { page.widget[step](); await page.rest(); };
  // The texts as the extension host hands them over: its MarkdownString writes into the one of Code OSS, which escapes words.
  class Host { constructor() { this.text = new patched.MarkdownString(); } get value() { return this.text.value; } appendText(words) { this.text.appendText(words); return this; } appendCodeblock(code, language) { this.text.appendCodeblock(language ?? '', code); return this; } }
  const listed = async (place, Markdown) => { const java = commandEditor(place); if (Markdown) java.vscode.MarkdownString = Markdown; return (await java.list()).filter(item => item.documentation).map(item => ({ label: item.label, sort: item.sortText, filter: item.filterText, from: item.range.start.character + 1, kind: 19, docs: item.documentation.value })); };
  const places = ['class A {\n    void a(String name) {\n        name..|\n    }\n}\n', 'class A {\n    int size;\n    ..|\n}\n'], written = [], plain = [], meant = text => /^\n```\S*\n([\s\S]*)\n```\n$/u.exec(text)?.[1] ?? text; for (const place of places) { written.push(await listed(place, Host)); plain.push(await listed(place)); }
  for (const [at, rows] of written.entries()) { assert.ok(rows.length > 5); for (const [index, row] of rows.entries()) assert.equal(rocketbrainSaid(row.docs), meant(plain[at][index].docs), row.label.label); } assert.ok(written.flat().filter(row => row.docs.includes('&nbsp;')).length > 5, 'words come escaped');
  const signs = 'Puts (this) in [that] - {so}: a > b,  a_b, *c*, #1, ~d, +e, `f`, g\\h!'; assert.notEqual(new Host().appendText(signs).value, signs); assert.equal(rocketbrainSaid(new Host().appendText(signs).value), signs);
  const page = await open(), about = name => plain[0].find(row => row.label.label === name).docs; page.write('        name..'); await page.show(page.model(page.items(written[0])));
  assert.equal(label(page, 'Rename'), `Rename, (Shift+F6), Command, docs: ${about('Rename')}`); assert.equal(label(page, 'Comment with block comment'), 'Comment with block comment, (Ctrl+Shift+/), Command, docs: name');
  for (let step = 0; step < written[0].length && page.chosenRow() !== 'Rename'; step++) await go(page, 'selectNext'); assert.deepEqual([page.chosenRow(), label(page, 'Rename')], ['Rename', `Rename, (Shift+F6), Command, docs: ${about('Rename')}`], 'a row is drawn again when it is chosen');
  // A member is read with its text only where the user has the window for every row, also when it is drawn while a command is chosen. A command that shows nothing has its name alone.
  const long = await open(); long.write('a.'); await long.show(long.model(long.items([...Array.from({ length: 20 }, (_, index) => ({ label: `m${index}`, docs: `Member ${index}` })), command(1, 'Rename', { key: '(Shift+F6)' }), command(2, 'Inline'), command(3, 'Copy', { docs: undefined })])));
  await go(long, 'selectLast'); assert.deepEqual(labels(long).slice(-4), ['m19, Method', 'Rename, (Shift+F6), Command, docs: About Rename', 'Inline, Command, docs: About Inline', 'Copy, Command']); for (const text of labels(long).slice(0, -3)) assert.match(text, /^m\d+, Method$/u);
  // Closed with its key the window says nothing for the commands of this list, and open again it does.
  await go(long, 'selectPrevious'); await go(long, 'toggleDetails'); await go(long, 'selectPrevious'); assert.deepEqual([long.chosenRow(), long.beside(), label(long, 'Rename')], ['Rename', undefined, 'Rename, (Shift+F6), Command']); await go(long, 'toggleDetails'); await go(long, 'selectNext'); assert.deepEqual([long.beside(), label(long, 'Inline')], ['About Inline', 'Inline, Command, docs: About Inline']);
  const wanted = await open({ isWanted: true }); wanted.write('        name..'); await wanted.show(wanted.model(wanted.items([members[0], ...written[0]]))); assert.deepEqual([label(wanted, 'trim'), label(wanted, 'Rename')], ['trim, Method, docs: Cuts blanks', `Rename, (Shift+F6), Command, docs: ${about('Rename')}`]);
});

test('the window of a command is as wide as its code', real, async () => {
  const page = await open({ isWanted: true }); page.write('a.'); const wide = `${'x'.repeat(50)}`; await page.show(page.model(page.items([members[0], command(1, 'One', { docs: `\`\`\`java\n${wide}\n\`\`\`` }), command(2, 'Two', { docs: '```java\nint a;\n```' }), command(3, 'Three', { docs: `\`\`\`java\n${wide}${wide}\n\`\`\`` }), command(4, 'Four', { docs: `\`\`\`java:7\n${wide}\n\`\`\`` }), command(5, 'Five', { docs: 'word '.repeat(11) }), command(6, 'Six', { docs: `\`\`\`java\n${'x'.repeat(37)}\n\`\`\`` })]))); const width = () => page.window().querySelector('.suggest-details').style.width, seen = [width()];
  for (let index = 0; index < 5; index++) { page.widget.selectNext(); await page.rest(); seen.push(width()); } assert.equal(page.window().querySelector('.suggest-details').style.height, '48px', 'words that go on in a second line'); for (let index = 0; index < 2; index++) { page.widget.selectNext(); await page.rest(); seen.push(width()); }
  // Short code has a narrower window than words, and code a little longer than that is not yet as wide as words.
  assert.deepEqual(seen, ['330px', '414px', '300px', '500px', '449px', '320px', '310px', '330px']); page.widget.selectNext(); page.widget.selectNext(); await page.rest(); assert.equal(page.window().querySelector('.suggest-details').style.height, '24px', 'one line of code needs one line');
});

test('the code of a command has the numbers of its lines', real, async () => {
  const page = await open(); page.write('a.'); const code = '\`\`\`java:9\nif (a) {\n\ta++;\n}\n\`\`\`', next = async () => { page.widget.selectNext(); await page.rest(); const block = page.window()?.querySelector('.rocketbrain-command-code'); return block && [block.querySelector('.rocketbrain-command-lines').textContent, block.querySelectorAll('[data-code]')[0].textContent, block.classList.contains('rocketbrain-command-made')]; };
  await page.show(page.model(page.items([members[0], command(1, 'On it', { docs: code }), command(2, 'Makes it', { docs: '\`\`\`java:+120\nint a() {\n}\n\`\`\`' }), command(3, 'Words', { docs: 'Says it: java:3' }), command(4, 'Plain', { docs: '\`\`\`java\nint a;\n\`\`\`' })])));
  assert.deepEqual(await next(), ['9\n10\n11', 'if (a) {\n\ta++;\n}', false]); assert.deepEqual(await next(), ['120\n121', 'int a() {\n}', true]); assert.equal(await next(), null); assert.equal(page.beside(), 'Says it: java:3'); assert.equal(await next(), null); assert.equal(page.beside(), 'int a;');
});

test('a list with commands is wide enough for their names and keys', real, async () => {
  const rows = [members[0], command(1, 'Rename')], width = async (options, own = rows) => { const page = await open(options); page.write('a.'); await page.show(page.model(page.items(own))); return page.widget.element.size.width; }; assert.equal(await width(), 542); assert.equal(await width({}, members), 430); assert.equal(await width({ size: { width: 300, height: 200 } }), 300, 'the size the user gave it counts');
});

test('the second of two dots inserts nothing where a list with commands is open', real, async () => {
  const { patched } = await sources(), typed = async (line, rows, sign) => { const page = await open(), taken = []; page.write(line); const never = () => ({ dispose() {} }); new patched.CommitCharacterController(page.editor, page.widget, { state: 2, onDidSuggest: never, onDidCancel: never }, ({ item }) => taken.push(item.textLabel)); await page.show(page.model(page.items(rows))); page.willType(sign); return taken; };
  const member = { label: 'trim', signs: ['.', ';'] }, rename = command(1, 'Rename'); assert.deepEqual(await typed('name.', [member, rename], '.'), []); assert.deepEqual(await typed('name.', [member, rename], ';'), ['trim']); assert.deepEqual(await typed('name.', [member], '.'), ['trim'], 'without commands as before'); assert.deepEqual(await typed('name.t', [{ ...member, from: 6 }, { ...rename, from: 5, filter: '.t' }], '.'), ['trim'], 'behind letters a dot takes the row');
});

// ---- the controller of the list, in an editor of Code OSS

test('the suggest controller of the build has this patch and the one of Enter and Tab', real, () => {
  const file = files.find(own => own.also), original = fs.readFileSync(path.join(checkout, file.sourcePath), 'utf8'), built = patchSource(file, original); assert.equal(built, acceptance.patchJavaCompletionAcceptance(patchText(file, original.replaceAll('\r\n', '\n'))));
  for (const part of ['this._requestSuffixes.get(', `id: '${acceptance.tabCommand}'`, 'InsertFlags.RocketbrainTab']) assert.ok(built.includes(part), part);
});

/** The Java providers behind a text of Code OSS, asked at the caret as the extension host asks them. seen: the line before the caret at each request, and how many requests are open. */
const javaRows = seen => ({ _debugDisplayName: 'java', triggerCharacters: ['.'], async provideCompletionItems(model, position) {
  const offset = model.getOffsetAt(position), text = model.getValue(), java = commandEditor(`${text.slice(0, offset)}|${text.slice(offset)}`), range = ({ start, end }) => ({ startLineNumber: start.line + 1, startColumn: start.character + 1, endLineNumber: end.line + 1, endColumn: end.character + 1 });
  seen.asked.push(model.getLineContent(position.lineNumber).slice(0, position.column - 1).trim()); seen.open++; const items = await java.list().finally(() => seen.open--);
  return { incomplete: java.lists.some(found => found?.isIncomplete), suggestions: items.map(item => ({ label: item.label, kind: item.kind === java.vscode.CompletionItemKind.Snippet ? 28 : 10, sortText: item.sortText, filterText: item.filterText, range: range(item.range), insertText: item.insertText.value ?? item.insertText, insertTextRules: item.insertText.value === undefined ? 0 : 4,
    additionalTextEdits: item.additionalTextEdits?.map(edit => ({ range: range(edit.range), text: edit.newText })), command: item.command && { id: item.command.command, title: item.command.title, arguments: item.command.arguments } })) };
} });

test('a command that stays in the list takes what the editor closed behind the caret since it was asked for', real, async t => {
  const { frame, original, patched } = await sources(), source = code => `class A {\n    void a(String name, boolean ok) {\n        ${code}\n    }\n}\n`;
  // The waits of the list and of the providers end when the test lets their time pass, however busy the machine is.
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] }); const tick = time => t.mock.timers.tick(time), quiet = 50;
  /** Signs typed behind some code, Enter or Tab on the first row, and one Undo. */
  const chosen = async (code, signs, list = patched, isTab = false) => {
    const seen = { asked: [], open: 0 }, page = openEditor(list, frame, source(code), [javaRows(seen)], tick); for (const sign of signs) { page.type(sign); await page.pass(quiet); await page.until(() => !seen.open); await page.pass(quiet); }
    const listed = [page.line().trim(), page.rows()], steps = page.steps.length; page.accept(isTab); const taken = [page.line().trim(), page.text() === source(code.replace('|', '')), page.steps.length - steps, page.ran.map(([id]) => id)], marks = page.model.getAllDecorations().filter(mark => mark.options.description === 'suggest-line-suffix').length; page.undo(); return { asked: seen.asked, listed, taken, marks, undone: [page.line().trim(), page.steps.length - steps] };
  };
  // The first letter of a new word asks nobody, so the rows are those of the two dots, and the quote was closed after them.
  const first = await chosen('name.trim();|', "..'i"); assert.equal(first.asked.at(-1), 'name.trim();..'); assert.deepEqual(first.listed, ["name.trim();..'i|'", ["Surround with 'if'", "Surround with 'if / else'"]]);
  assert.deepEqual(first.taken, ['name.trim();|', true, 1, ['rocketbrain.java.completionCommand']], 'the code is as it was before the dots when the command begins'); assert.deepEqual(first.undone, ["name.trim();..'i|'", 0], 'one step, and its Undo brings the quote back as well');
  const alone = await chosen('name.trim();|', "..'i", original); assert.equal(alone.taken[0], "name.trim();|'", 'Code OSS alone leaves the quote');
  // A request with something behind the caret puts a hidden mark there. Code OSS keeps the one of its newest request until the next list; ours go when the list closes.
  assert.deepEqual([first.marks, alone.marks], [1, 1]);
  // The second letter asks again and the row has the quote in its own range: it is not counted twice. What stood behind the caret before the dots stays.
  const again = await chosen('if (ok) {name.trim();|}', "..'if"); assert.equal(again.asked.at(-1), "if (ok) {name.trim();..'if"); assert.deepEqual([again.listed[0], again.taken, again.undone], ["if (ok) {name.trim();..'if|'}", ['if (ok) {name.trim();|}', true, 1, ['rocketbrain.java.completionCommand']], ["if (ok) {name.trim();..'if|'}", 0]]);
  for (const [code, signs, isTab] of [['if (ok) {name.trim();|}', "..'i"], ['if (ok) { name.trim();| }', "..'i", true], ['name.trim();|', "..'"], ['name.trim();|', '..{']]) { const { taken, undone } = await chosen(code, signs, patched, isTab); assert.deepEqual([taken.slice(0, 3), undone[1]], [[code, true, 1], 0], `${code} ${signs}`); }
  // Every other row counts as Code OSS does, also where that leaves the quote.
  const words = { _debugDisplayName: 'words', provideCompletionItems: (_, { lineNumber, column }) => ({ suggestions: ["'in'", "'out'"].map(label => ({ label, kind: 18, insertText: label, range: { startLineNumber: lineNumber, endLineNumber: lineNumber, startColumn: column, endColumn: column } })) }) };
  const ordinary = async list => { const page = openEditor(list, frame, source('String kind = |;'), [words], tick); page.controller.triggerSuggest(); await page.until(() => page.rows().length === 2); for (const sign of "'i") { page.type(sign); await page.pass(quiet); } const rows = page.rows(); page.accept(); return [rows, page.line().trim()]; };
  assert.deepEqual(await ordinary(patched), [["'in'"], "String kind = 'in'|';"]); assert.deepEqual(await ordinary(original), await ordinary(patched));
});

// ---- keys typed at any speed, and answers that come late

const java = code => `class A {\n    void a(String name, boolean ok) {\n        ${code}\n    }\n}\n`, SURROUND = ['do / while', 'for', 'if', 'if / else', 'Runnable', 'synchronized', 'try / catch', 'try / catch / finally', 'try / finally', 'while', '{ }'].map(name => `Surround with '${name}'`);
/** What Alt+Enter has whose names go on behind the whole of another name of a command. */
const NAMED_ALIKE = [{ title: "Safe delete 'size'", isProblem: true, edits: [[0, 0, '']] }, { title: 'Surround with try-with-resources', edits: [[0, 0, '']] }];
/** Alt+Enter that never answers: every question waits for it as long as it may. */
const never = () => new Promise(() => {});
/** One Java file per run, each with a clock of its own. */
async function typing(run, code, options, list) { const { frame, patched } = await sources(), clock = heldClock(); try { return await run(javaSuggestEditor(list ?? patched, frame, clock.tick, java(code), options)); } finally { clock.release(); } }
/** The filters at which a list that had been open for a filter was gone. */
const gone = states => { const all = states.map(state => /\.\.([^|]+)\|.* (\w+)$/u.exec(state)).filter(Boolean); return all.slice(all.findIndex(([, , state]) => state === 'open')).filter(([, , state]) => state !== 'open').map(([, filter]) => filter); };

test('a filter with blanks keeps the list open at any speed, and Enter runs what is left', real, async () => {
  const cases = [['name.trim();|', '..surround w', SURROUND], ['name.trim();|', '..surround with', SURROUND.map(name => `${name} Tag: 'surround with'`)], ['name.trim();|', "..surround with 'wh", ["Surround with 'while'"]], ['name.trim();|', "..surround with 'while'", ["Surround with 'while'"]], ['int half = name|;', '..go to d', ['Go to declaration']], ['name.trim();|', '..delete e', ['Delete element']]];
  for (const [code, signs, rows] of cases) for (const [options, waits] of [[{}, 'at once'], [{ offers: never }, 'without Alt+Enter'], [{ late: 200 }, '200 ms late'], [{ late: 1000 }, '1000 ms late']]) for (const gap of [30, 140, 900]) await typing(async page => {
    const about = `${signs} at ${gap} ms, answers ${waits}`; await page.keys(signs, gap); await page.watch(2200); assert.ok(page.states.some(state => state.endsWith(' open')), about); assert.deepEqual(gone(page.states), [], about); assert.deepEqual(page.rows(), rows, about);
    page.accept(); await page.pass(20); assert.deepEqual([page.text(), page.line().trim(), page.ran.map(([id]) => id)], [java(code.replace('|', '')), code, ['rocketbrain.java.completionCommand']], about);
  }, code, options);
});

test('the second dot begins a list of its own, also where a row of the first one has dots in it', real, async () => {
  const members = ['formatted(Object... args)', 'length()', 'trim()'], offers = [{ title: 'Split into declaration and assignment', edits: [[0, 0, '']] }];
  for (const [code, signs, row] of [['name.trim();|', "..surround with 'wh", "Surround with 'while'"], ['int size = name.length();|', '..surround with', "Surround with 'do / while' Tag: 'surround with'"], ['return;|', '..del', 'Delete element'], ['int half = name|;', '..ren', 'Rename']]) for (const late of [0, 40, 200]) for (const gap of [30, 140, 600]) await typing(async page => {
    const about = `${code} ${signs} at ${gap} ms, answers ${late} ms late`; await page.keys(signs, gap); await page.watch(1500); assert.equal(page.rows()[0], row, about);
    // Behind the two dots it opens once and stays, and nothing of the first dot is ever in it.
    const behind = page.states.filter(state => state.includes('..')).map(state => state.split(' ').at(-1)); assert.deepEqual(behind.slice(behind.indexOf('open')).filter(state => state !== 'open'), [], about);
  }, code, { late, members, offers });
  // Enter before the commands are there is a key of the editor, and takes no member.
  for (const wait of [0, 5, 30, 90]) for (const more of ['', 'r', 're']) await typing(async page => { await page.keys('.'); await page.watch(800); assert.equal(page.state(), 'open'); page.type(`.${more}`); await page.pass(wait); assert.equal(page.state(), 'hidden'); page.accept(); assert.equal(page.line().trim(), `int half = name..${more}|;`); }, 'int half = name|;', { late: 200, members });
});

test('a dot or a blank behind a word leaves no row of the word that fits them by chance', real, async () => {
  const members = before => before.endsWith('.') || before.endsWith('int') ? [] : ['com.sun.tools.attach', 'count', 'formatted(Object... args)', 'print(int value)', 'interval'];
  for (const late of [0, 60]) for (const [signs, first] of [['count.', 'count'], ['f.', 'formatted(Object... args)'], ['in ', 'interval']]) await typing(async page => {
    await page.keys(signs.slice(0, -1)); await page.watch(800); assert.deepEqual([page.state(), page.rows()[0]], ['open', first]); page.type(signs.at(-1)); assert.equal(page.state(), 'hidden', signs); page.accept(); assert.equal(page.line().trim(), `${signs}|`);
  }, '|', { late, members });
  // The name of a package has the dot itself, and its list goes on without a gap.
  for (const late of [0, 200]) await typing(async page => { await page.keys('jav'); await page.watch(800); await page.keys('a.ut'); await page.watch(800); assert.deepEqual(page.states.slice(page.states.findIndex(state => state.endsWith('open'))).filter(state => !state.endsWith('open')), []); assert.deepEqual(page.rows(), ['java.util']); }, '|', { late, members: () => ['java.io', 'java.util'] });
});

test('behind a blank the rows go with the letters while the answer is out, and Enter runs what the filter names', real, async () => {
  for (const [code, signs, name, row] of [['name.trim();|', "..surround with 'f", "Surround with 'for'", 'surround:for'], ['int half = name|;', '..go to m', 'Go to members', 'members']]) for (const late of [0, 200, 1000]) for (const wait of [1, 140]) await typing(async page => {
    const about = `${signs}, Enter after ${wait} ms, answers ${late} ms late`; await page.keys(signs.slice(0, -1)); await page.watch(2200); page.type(signs.at(-1)); await page.pass(wait); assert.deepEqual([page.state(), page.rows()], ['open', [name]], about);
    page.accept(); await page.pass(20); assert.deepEqual([page.ran.map(([, , id]) => id), page.line().trim()], [[row], code], about); await page.watch(2200); assert.deepEqual([page.ran.length, page.state()], [1, 'hidden'], about);
  }, code, { late });
  // What fits nothing leaves no row that Enter could run, a number as well, which begins no word for Code OSS. The letters before it bring the rows back.
  for (const late of [0, 1000]) for (const sign of ['x', '1']) await typing(async page => { await page.keys('..surround '); await page.watch(2200); assert.equal(page.state(), 'open'); page.type(sign); await page.pass(1); assert.equal(page.state(), 'hidden', sign); await page.watch(2200); assert.equal(page.state(), 'hidden', sign); await page.keys('<w'); await page.watch(3000); assert.deepEqual([page.state(), page.rows()], ['open', SURROUND]); }, 'name.trim();|', { late });
});

test('a filter with blanks asks for the commands at every letter and never the engine alone', real, async () => {
  await typing(async page => {
    await page.keys('..surround with'); await page.watch(500); const behind = page.asked.filter(({ at }) => /\.\.\w/u.test(at)); assert.deepEqual(behind.filter(({ how }) => how === 'at a sign  '), []); assert.deepEqual([...new Set(behind.filter(({ who }) => who === 'commands').map(({ at }) => at.split('..')[1]))], ['s', 'su', 'sur', 'surr', 'surro', 'surrou', 'surroun', 'surround', 'surround w', 'surround wi', 'surround wit', 'surround with']);
    // Rows that show the other name they were asked for by stand without the head, also behind the next blank.
    const heads = () => page.controller.widget.value.element.domNode.querySelectorAll('.rocketbrain-command-head').length; assert.equal(heads(), 0); await page.keys(' '); assert.equal(heads(), 0); assert.equal(page.rows()[0], "Surround with 'do / while' Tag: 'surround with'"); await page.keys("'wh"); assert.deepEqual([heads(), page.rows()], [1, ["Surround with 'while'"]]);
  }, 'name.trim();|');
});

test('Backspace goes back through a filter with blanks', real, async () => {
  for (const late of [0, 300]) await typing(async page => {
    await page.keys("..surround with 'wh"); await page.watch(2000); assert.deepEqual(page.rows(), ["Surround with 'while'"]); await page.keys('<<<'); await page.watch(1000); assert.deepEqual([page.line().trim(), page.rows()], ['name.trim();..surround with |', SURROUND]); await page.keys('<<<<<', 60); await page.watch(1000); assert.deepEqual([page.line().trim(), page.rows()], ['name.trim();..surround |', SURROUND]); await page.keys('d with', 60); await page.watch(1000);
    assert.deepEqual([page.line().trim(), page.state()], ['name.trim();..surround d with|', 'hidden'], 'words that no command has'); await page.keys('<<<<<<', 60); await page.keys('with'); await page.watch(1000); assert.deepEqual([page.line().trim(), page.rows()[0]], ['name.trim();..surround with|', "Surround with 'do / while' Tag: 'surround with'"]);
  }, 'name.trim();|', { late });
});

test('Backspace through the blanks of a filter never closes the list, also with rows that are not asked for again', real, async () => {
  for (const snippets of [[], ['#region', '#endregion', 'with']]) for (const late of [0, 40]) for (const gap of [140, 500]) await typing(async page => {
    await page.keys("..surround with 'f"); await page.watch(800); assert.equal(page.rows()[0], "Surround with 'for'"); page.states.length = 0; await page.keys('<<<<<<<<', gap); assert.equal(page.line().trim(), 'name.trim();..surround|'); assert.deepEqual(page.states.filter(state => !state.endsWith(' open')), [], `${snippets} ${late} ${gap}`);
  }, 'name.trim();|', { late, snippets, members: ['formatted(Object... args)'] });
});

test('a list that was closed comes back at the letters behind a blank, however late the engine answers', real, async () => {
  await typing(async page => { await page.keys('..surround'); await page.watch(3000); page.escape(); assert.equal(page.state(), 'hidden'); await page.keys(' wit'); await page.watch(3000); assert.deepEqual([page.state(), page.rows()], ['open', SURROUND]); }, 'name.trim();|', { late: 1000 });
});

test('Ctrl+Space opens a list that goes on through the blanks and closes when nothing fits', real, async () => {
  const { patched } = await sources(), none = { dispose() {} };
  for (const late of [0, 300]) for (const [first, more, left] of [['..surround', " with 'wh", ["Surround with 'while'"]], ['..surround ', "with 'wh", ["Surround with 'while'"]], ['..go', ' to m', ['Go to members']], ['..go', ' to x', undefined], ['..go t', 'x', undefined]]) await typing(async page => {
    patched.connectCompletionKeys({ editors: { listCodeEditors: () => [page.editor], onCodeEditorAdd: () => none }, setting: () => undefined, keep() {}, active: () => page.editor });
    await page.keys(first); await page.watch(2000); page.escape(); page.ask(); await page.watch(1000); assert.equal(page.state(), 'open'); await page.keys(more); await page.watch(1000); const line = `name${first}${more}|${more.includes("'") ? "'" : ''};`; assert.deepEqual([page.line().trim(), page.state(), page.state() === 'open' ? page.rows() : undefined], [line, left ? 'open' : 'hidden', left]);
  }, 'name|;', { late });
});

test('a blank anywhere else is asked and answered as before', real, async () => {
  const { original, patched } = await sources(); assert.ok(ENGINE_SIGNS.includes(' '));
  /** What was asked and shown while keys were typed. */
  const run = (list, code, keys, options) => typing(async page => { await page.keys(keys); await page.watch(1500); return { asked: page.asked.map(({ who, at, how }) => `${who} ${at} ${how}`), states: page.states, rows: page.state() === 'open' ? page.rows() : [] }; }, code, options, list);
  // Behind one dot the blank ends the name, in front of code it ends the filter, and without dots there is no filter.
  for (const [code, keys, at] of [['name|;', '.tr ', 'name.tr'], ['|', 'na ', 'na'], ['|name.trim();', '..go ', '..go'], ['name|;', '.. ', 'name..'], ['foo(name|);', '...ab ', 'foo(name...ab']]) for (const late of [0, 300]) { const { asked } = await run(patched, code, keys, { late, members: ['trim', 'name'] }); assert.equal(asked.at(-1), `engine ${at} at a sign  `, `${code} ${keys}`); }
  assert.equal((await run(patched, 'name|;', '..go ', { language: 'kotlin' })).asked.at(-1), 'engine name..go at a sign  ', 'only Java has commands');
  // With the commands switched off, and in a line that asks for none, the list of the build does what Code OSS does.
  const off = { 'rocketbrain.java.commandCompletion': false };
  for (const [code, keys, settings] of [['name|;', '..tr a<<b', off], ['name|;', '.tr a<<', off], ['|', 'name tr<<<', off], ['// name|', ' tr a<<', {}]]) for (const late of [0, 300]) {
    const options = { late, settings, members: ['trim', 'name', 'also'] }, own = await run(patched, code, keys, options), plain = await run(original, code, keys, options);
    // Where the answer is late and no row of it fits the letter that was typed meanwhile, the word is asked for once more (java-argument-typing.test.js).
    if (late) own.asked.splice(plain.asked.length, own.asked.slice(plain.asked.length).filter(line => line.endsWith('name..trb by hand')).length); assert.deepEqual(own, plain, `${code} ${keys}`);
  }
});

// ---- a filter of one word behind the dots

/** Letters that a word has and that somebody could type for it: one left out, two exchanged, one wrong. */
const typos = word => [...word].flatMap((sign, index) => [word.slice(0, index) + word.slice(index + 1), ...index + 1 < word.length ? [word.slice(0, index) + word[index + 1] + sign + word.slice(index + 2)] : [], word.slice(0, index) + (sign === 'x' ? 'q' : 'x') + word.slice(index + 1)]);

test('the rows of the two dots are left at every letter as a new answer would have them', real, async () => {
  const { frame, patched } = await sources(), page = openList(patched, frame), offers = [{ title: "Split 'if' into two", isProblem: true, edits: [[0, 0, '']] }, { title: 'Replace with a call', edits: [[0, 0, '']] }, ...NAMED_ALIKE], differ = [], others = []; let count = 0;
  for (const text of [java('name.trim();|'), java('int half = name|;'), java('if (ok) { name.trim(); }|'), 'class A {\n    int size;\n    |\n}\n']) {
    const answers = new Map(), answer = async typed => { if (!answers.has(typed)) { const place = commandEditor(text.replace('|', `..${typed}|`), { offers }); answers.set(typed, (await place.list()).map(item => ({ label: item.label, sort: item.sortText, filter: item.filterText, from: 8, kind: item.kind === place.vscode.CompletionItemKind.Snippet ? 28 : 19, isAsked: true }))); } return answers.get(typed); };
    /** What is listed for a filter of rows that were asked for at some letters of it. */
    const listed = (rows, asked, filter) => { page.write(`name;..${asked}`); const model = page.model(page.items(rows)); for (let at = asked.length; at <= filter.length; at++) { model.lineContext = { leadingLineContent: `name;..${filter.slice(0, at)}`, characterCountDelta: at - asked.length }; assert.ok(model.items); } return [model.commandHead?.textLabel, ...model.items.map(item => item.textLabel)]; };
    const all = await answer(''), names = all.filter(({ sort }) => sort.startsWith('~~command:')).flatMap(({ label: { label }, filter }) => [label, filter.slice(label.length + 1)]), words = new Set(names.flatMap(name => [...name.matchAll(/(?<!\p{L})\p{L}/gu)].map(({ index }) => name.slice(index).toLowerCase())));
    const filters = new Set([...words].flatMap(word => [...word].map((_, index) => word.slice(0, index + 1))).flatMap(typed => typed.length > 1 && typed.length < 5 ? [typed, ...typos(typed)] : [typed]));
    for (const filter of filters) {
      const line = `x..${filter}`; if (dotsAt(`class A { int ${line}`, 14 + line.length)?.filter !== filter) continue; count++; const fresh = listed(await answer(filter), filter, filter), kept = listed(all, '', filter);
      if (JSON.stringify(kept) !== JSON.stringify(fresh)) differ.push([filter, kept, fresh]);
      // The rows of fewer letters may lack one that the next letter brings, but Enter never runs another one than a new answer has first. An
      // answer to the whole of another name has its command first, and more letters may mean what stood behind it.
      for (let length = 1; length < filter.length; length++) { const asked = filter.slice(0, length), [, first] = listed(await answer(asked), asked, filter); if (first !== undefined && first !== fresh[1]) others.push([filter, asked, first, fresh[1]]); }
    }
  }
  assert.ok(count > 1500, `${count} filters`); assert.deepEqual(differ.slice(0, 5), []); assert.deepEqual(others.slice(0, 5), []);
});

/** The row that ran, and the code behind it. */
const ran = page => [page.ran.map(([, , id]) => id), page.line().trim(), page.text()];

test('Enter right behind a letter runs what the letters name, whatever the answers do', real, async () => {
  for (const [code, signs, row] of [['int half = name|;', '..ren', 'rename'], ['name.trim();|', '..del', 'delete'], ['name.trim();|', '..if', 'surround:if'], ['name.trim();|', '..sy', 'surround:synchronized'], ['int half = name|;', '..mem', 'members'], ['int half = name|;', '..tion', undefined], ['int half = name|;', '..renx', undefined]]) for (const options of [{}, { late: 100 }, { late: 400 }, { offers: never }]) for (const gap of [10, 200]) for (const wait of [1, 140]) await typing(async page => {
    const about = `${signs} at ${gap} ms, Enter after ${wait} ms, ${JSON.stringify(options)}`; await page.keys('..'); await page.watch(2200); assert.equal(page.state(), 'open', about); await page.keys(signs.slice(2, -1), gap); page.type(signs.at(-1)); await page.pass(wait);
    if (!row) { assert.equal(page.state(), 'hidden', about); await page.watch(2200); assert.deepEqual([page.state(), page.ran.length], ['hidden', 0], about); return; }
    assert.equal(page.state(), 'open', about); page.accept(); await page.pass(20); assert.deepEqual(ran(page), [[row], code, java(code.replace('|', ''))], about); await page.watch(2200); assert.deepEqual([page.ran.length, page.state()], [1, 'hidden'], about);
  }, code, options);
});

test('no key and no answer brings a wrong row to the front', real, async () => {
  // The answers come after the keys, so that each of them belongs to other letters than there are: with the list open, and before there is one.
  for (const [code, signs, first] of [['int half = name|;', '..ren', 'Rename'], ['int half = name|;', '..rfn<<en', 'Rename'], ['int half = name|;', '..go<<ren', 'Rename'], ['int half = name|;', '..mem', 'Go to members'], ['name.trim();|', '..us<<sy', "Surround with 'synchronized'"], ['name.trim();|', '..delete ', "Safe delete 'size'"], ['name.trim();|', '..surround with ', 'Surround with try-with-resources']]) for (const late of [100, 300, 700]) for (const gap of [5, 40, 120]) for (const wait of [gap, 1500]) await typing(async page => {
    await page.keys('..', gap); await page.watch(wait); await page.keys(signs.slice(2), gap); const about = `${signs} at ${gap} ms, ${wait} ms behind the dots, answers ${late} ms late`; for (let time = 0; time < 2400; time += 20) { if (page.state() === 'open') assert.equal(page.rows()[0], first, `${about}, ${time} ms later`); await page.pass(20); } assert.equal(page.state(), 'open', about);
  }, code, { late, offers: signs.endsWith(' ') ? NAMED_ALIKE : [] });
});

test('a list that was opened behind the whole of another name goes on with the row that more letters mean', real, async () => {
  // Ctrl+Space behind the whole name lists its command first. The next letter leaves what a new answer begins with, before that is there.
  for (const [name, own, first, row] of [['delete', "Delete element Tag: 'delete'", "Safe delete 'size'", 'offer:0'], ['surround with', "Surround with 'do / while' Tag: 'surround with'", 'Surround with try-with-resources', 'offer:1']]) for (const late of [0, 100, 400]) for (const wait of [1, 90, 1500]) await typing(async page => {
    const about = `${name}, answers ${late} ms late, Enter after ${wait} ms`, heads = () => page.controller.widget.value.element.domNode.querySelectorAll('.rocketbrain-command-head').length;
    await page.keys(`..${name}`); await page.watch(1500); page.escape(); page.ask(); await page.watch(1500); assert.equal(page.rows()[0], own, about); page.type(' '); await page.pass(wait); assert.deepEqual([page.state(), page.rows()[0], heads()], ['open', first, 1], about);
    if (name === 'delete') assert.match(page.rows()[1], /^Delete element/u, about); page.accept(); await page.pass(20); assert.deepEqual(ran(page)[0], [row], about);
  }, 'name.trim();|', { late, offers: NAMED_ALIKE });
});

test('Backspace shows the rows of the letters that are left, and waits for them where nobody has asked yet', real, async () => {
  for (const late of [0, 100, 400]) await typing(async page => {
    await page.keys('..ren'); await page.watch(1500); assert.deepEqual(page.rows(), ['Rename']); page.backspace(); await page.pass(1); assert.deepEqual([page.state(), page.rows().slice(0, 2)], ['open', ['Reformat code', 'Rename']], String(late)); page.accept(); await page.pass(20); assert.deepEqual(ran(page)[0], ['reformat']);
  }, 'int half = name|;', { late });
  // A list that was opened behind the letters has no other rows. In front of them it says nothing until it has.
  for (const late of [100, 400]) await typing(async page => {
    await page.keys('..ren'); await page.watch(1500); page.escape(); page.ask(); await page.watch(1500); assert.deepEqual([page.state(), page.rows()], ['open', ['Rename']]); page.backspace(); await page.pass(1); assert.equal(page.state(), 'hidden');
    await page.watch(1500); assert.deepEqual([page.state(), page.rows().slice(0, 2)], ['open', ['Reformat code', 'Rename']]);
  }, 'int half = name|;', { late });
});

test('the caret back among the letters closes the list at once, and behind them it is there again', real, async () => {
  // Nobody lists commands in the middle of a word, so none may run either while that is still being asked.
  for (const late of [0, 100, 400]) for (const count of [1, 2]) await typing(async page => {
    const about = `${count} to the left, answers ${late} ms late`; await page.keys('..ren'); await page.watch(1500); assert.deepEqual(page.rows(), ['Rename'], about); page.left(count); await page.pass(1); assert.equal(page.state(), 'hidden', about);
    // With the answer there the question is over. Before that the rows of the letters are still known.
    if (late) page.left(-count); else return; await page.pass(1); assert.deepEqual([page.state(), page.rows()], ['open', ['Rename']], about); page.left(count); await page.watch(1500); page.accept(); await page.pass(20); assert.deepEqual([page.state(), page.ran.length, page.text()], ['hidden', 0, java('int half = name..ren;')], about);
  }, 'int half = name|;', { late });
  // The members behind one dot are listed there as well, and go with the letters before the caret.
  for (const late of [0, 100, 400]) await typing(async page => { await page.keys('.tr'); await page.watch(1500); assert.equal(page.rows()[0], 'trim'); page.left(); await page.pass(1); assert.deepEqual([page.state(), page.rows().slice(0, 2)], ['open', ['toString', 'trim']], String(late)); }, 'int half = name|;', { members: ['toString', 'trim', 'length'], late });
});

test('nothing of the Java engine takes the place of the commands with the caret back among the letters', real, async () => {
  for (const late of [0, 100]) for (const count of [1, 2]) await typing(async page => {
    await page.keys('..ren'); await page.watch(1000); assert.deepEqual(page.rows(), ['Rename']); page.left(count); await page.watch(1000); assert.equal(page.state(), 'hidden'); page.left(-count); await page.watch(1000); assert.equal(page.state(), 'hidden'); page.accept(); assert.equal(page.line().trim(), 'int half = name..ren|;');
    // The next letter asks again, and Backspace over it finds the row as before.
    await page.keys('a'); await page.watch(1000); assert.equal(page.state(), 'open'); await page.keys('<'); await page.watch(1000); assert.deepEqual([page.state(), page.rows()], ['open', ['Rename']]);
  }, 'int half = name|;', { late, members: ['return', 'replaceAll(String one, String other)', 'reverseOrder(Comparator one)'] });
});

test('without suggestions as you type no letter and no dot opens the list, and Ctrl+Space does', real, async () => {
  for (const [isOn, options] of [[true, {}], [false, { settings: { 'editor.quickSuggestions': false }, editorOptions: { quickSuggestions: false } }]]) for (const keys of ['.tr', '..re', 'x']) await typing(async page => {
    await page.keys(keys); await page.watch(1000); assert.deepEqual([...new Set(page.states.map(state => state.split(' ').at(-1)))], isOn ? ['hidden', 'open'] : ['hidden'], keys); page.escape(); page.ask(); await page.watch(1000); assert.equal(page.state(), 'open', keys);
  }, 'int half = name|;', { members: ['trim', 'return', 'namex'], ...options });
});

test('without suggestions as you type the list of Ctrl+Space does not stay over a dot or a blank', real, async () => {
  // Both signs fit what stands in brackets behind the names, and Enter wrote such a name over what had been typed.
  const members = before => before.endsWith('.') ? ['format(Object... args)', 'trim'] : ['formatted(Object... args)', 'print(int value)', 'com.depot'], off = { members, settings: { 'editor.quickSuggestions': false }, editorOptions: { quickSuggestions: false } };
  for (const late of [0, 60]) for (const [code, word, sign] of [['|', 'f', '.'], ['|', 'p', ' '], ['int half = name|;', '.', '.']]) for (const wait of [1000, 20]) await typing(async page => {
    const about = JSON.stringify([code, word, sign, late, wait]); await page.keys(word); page.ask(); await page.watch(wait); page.type(sign); await page.pass(1); assert.equal(page.state(), 'hidden', about);
    await page.watch(1000); page.accept(); await page.pass(20); assert.deepEqual([page.state(), page.line().trim(), page.ran.length], ['hidden', code.replace('|', `${word}${sign}|`).trim(), 0], about);
  }, code, { ...off, late });
  // What has the dot in its own name stays, and so do the commands at a blank.
  await typing(async page => { await page.keys('com'); page.ask(); await page.watch(1000); page.type('.'); await page.watch(1000); assert.deepEqual([page.state(), page.rows()], ['open', ['com.depot']]); }, '|', off);
  await typing(async page => { await page.keys('..surround'); page.ask(); await page.watch(1000); page.type(' '); await page.watch(1000); assert.equal(page.state(), 'open'); assert.ok(page.rows().length && page.rows().every(row => row.startsWith('Surround with '))); }, 'name.trim();|', off);
});

test('the row that was chosen stays chosen when the answer comes', real, async () => {
  for (const late of [100, 400]) await typing(async page => {
    await page.keys('..'); await page.watch(1500); await page.keys('i', 20); await page.keys('f', 1); const before = page.rows(); page.controller.selectNextSuggestion(); const chosen = page.controller.widget.value.getFocusedItem().item.textLabel; assert.equal(chosen, before[1]); await page.watch(1500);
    assert.equal(page.state(), 'open'); assert.equal(page.controller.widget.value.getFocusedItem().item.textLabel, chosen); assert.equal(page.rows()[0], before[0]);
  }, 'name.trim();|', { late });
});

test('the members behind one dot go with the letters while Alt+Enter is still out', real, async () => {
  const members = ['toString', 'trim', 'length', 'strip']; for (const options of [{}, { offers: never }, { late: 200 }]) for (const wait of [1, 140]) await typing(async page => {
    const about = `Enter after ${wait} ms, ${JSON.stringify(options)}`; await page.keys('.'); await page.watch(1500); assert.equal(page.rows()[0], 'length', about); page.type('t'); await page.pass(1); page.type('r'); await page.pass(wait); assert.equal(page.rows()[0], 'trim', about); page.accept(); await page.pass(20); assert.deepEqual([page.line().trim(), page.ran.length], ['int half = name.trim|;', 0], about);
  }, 'int half = name|;', { members, ...options });
  // Where nothing has members, one dot asks for the commands as two do.
  for (const late of [0, 100, 400]) await typing(async page => { await page.keys('.'); await page.watch(1500); await page.keys('s', 20); page.type('y'); await page.pass(1); assert.deepEqual(page.rows(), ["Surround with 'synchronized'"], String(late)); }, 'name.trim();|', { late });
});

test('a list that was opened by hand closes behind letters that fit nothing', real, async () => {
  for (const [signs, more] of [['..', 'renx'], ['..re', 'x'], ['..', 'q']]) for (const late of [0, 100, 400]) await typing(async page => {
    await page.keys(signs); await page.watch(1500); page.escape(); page.ask(); await page.watch(1500); assert.equal(page.state(), 'open'); await page.keys(more, 20); await page.watch(1500); assert.equal(page.state(), 'hidden', `${signs}${more} ${late}`); page.accept(); assert.equal(page.ran.length, 0);
  }, 'int half = name|;', { late });
});

// ---- the list that opens by itself

test('the list opens while a word is typed, without a wait for a grey text and beside one', real, async t => {
  const { original, patched } = await sources(), own = applyDesktopExtensionProfile(manifest).contributes.configurationDefaults['editor.quickSuggestions']; t.after(() => { for (const list of [original, patched]) list.setInlineCompletionsControllerGetter(() => null); });
  /** How long the list takes to open behind two letters, with somebody who writes grey texts: nothing until it is said, or one that shows. */
  const opens = (list, quickSuggestions, grey) => typing(async page => {
    const shown = list.observableValue('state', grey === 'shows' ? { inlineSuggestion: {} } : undefined), status = list.observableValue('status', grey === 'shows' ? 'ghostText' : 'loading'); list.setInlineCompletionsControllerGetter(() => ({ model: list.observableValue('model', { state: shown, status, stop() {} }) }));
    page.type('n'); await page.pass(1); page.type('a'); for (let time = 0; time < 2000; time += 10) { if (page.state() === 'open') { assert.deepEqual(page.rows(), ['name', 'native']); return time; } await page.pass(10); } return 'never';
  }, 'int half = |;', { members: ['name', 'native'], editorOptions: { quickSuggestions }, inline: [{ provideInlineCompletions: () => new Promise(() => {}), disposeInlineCompletions() {} }] }, list);
  for (const grey of ['is asked', 'shows']) assert.ok(await opens(patched, own, grey) <= 60, grey);
  // The default of Code OSS, for which the setting of the application is there, waits for the grey text as long as it may, and shows no list beside it.
  assert.ok(await opens(original, undefined, 'is asked') >= 750); assert.equal(await opens(original, undefined, 'shows'), 'never');
});

// ---- Ctrl+Space, and letters that come before the answer to them

const TABLES = { customers: ['id'], products: ['id'], t: ['amount', 'account_id', 'name', 'note', 'order_id', 'status'] };
/** A file that Ctrl+Space is pressed in, with the keys of our completion over the list. */
async function byHand(run, code, provider, { settings = {}, language = 'sql', list } = {}) { const { frame, patched } = await sources(), clock = heldClock(), used = list ?? patched; try { const page = withKeys(used, openEditor(used, frame, code, [provider].flat(), clock.tick, { language, settings }), settings); await page.pass(20); return await run(page); } finally { clock.release(); } }
/** Keys with so much time behind each. */
const press = async (page, signs, gap) => { for (const sign of signs) { page.type(sign); await page.pass(gap); } };

test('the only row is written behind Ctrl+Space and never into letters that were typed since', real, async () => {
  // The list is asked for again at a letter: that is no new Ctrl+Space, and the row that was left was written between two letters.
  for (const late of [0, 40, 200, 700]) for (const gap of [0, 30, 90, 250]) for (const [code, letters, whole] of [['select * from |', 'customers', 'select * from customers|'], ['select * from |', 'products', 'select * from products|'], ['select | from t', 'status', 'select status| from t']]) await byHand(async page => { page.ask(); await press(page, letters, gap); await page.pass(1500); assert.equal(page.line(), whole, `answers ${late} ms late, a letter in ${gap} ms`); }, code, sqlRows(TABLES, { late }));
  // The members of a value have a whole list; Alt+Enter, whose commands stand behind them, comes late or never.
  for (const options of [{ late: 200 }, { offers: never }, { offers: never, late: 60 }]) for (const gap of [0, 40, 120]) for (const letters of ['length', 'strip']) await typing(async page => {
    withKeys((await sources()).patched, page); await page.keys('.'); await page.watch(1500); page.escape(); page.ask(); await page.keys(letters, gap); await page.watch(1500); assert.equal(page.line().trim(), `int half = name.${letters}|;`, `${gap} ms, ${JSON.stringify(options)}`);
  }, 'int half = name|;', { members: ['toString', 'trim', 'length', 'strip'], ...options });
  // A first and a second Ctrl+Space write it, however late the answer is.
  for (const late of [0, 200, 1500]) for (const isTwice of [false, true]) await byHand(async page => { page.ask(); if (isTwice) { await page.pass(50); page.ask(); } await page.pass(4000); assert.equal(page.line(), 'select * from customers|'); }, 'select * from cus|', sqlRows(TABLES, { late }));
});

test('letters behind a list of an empty place leave the rows that have them, before the answer to them comes', real, async () => {
  const asked = [], columns = [['na', 'name'], ['no', 'note'], ['or', 'order_id'], ['st', 'status']];
  for (const late of [0, 60, 400]) for (const wait of [0, 30, 100, 700]) for (const [letters, name] of columns) {
    const about = `${letters}, answer ${late} ms late, Enter after ${wait}`; await byHand(async page => { page.ask(); await page.pass(1500); assert.equal(page.state(), 'open'); page.type(letters); await page.pass(wait); page.accept(); await page.pass(10); assert.equal(page.line(), `select ${name}| from t;`, about); }, 'select | from t;', sqlRows(TABLES, { late, asked }));
    // A sign that takes the chosen row takes the same one.
    await byHand(async page => { page.ask(); await page.pass(1500); page.type(letters); await page.pass(wait); page.type(','); await page.pass(1500); assert.equal(page.line(), `select ${name},| from t;`, about); }, 'select | from t;', sqlRows(TABLES, { late }));
  }
  assert.ok(asked.includes('select n'), 'the first letter still asks again');
  const names = { variables: ['count', 'half', 'name', 'other'], classes: ['Number', 'NavigableMap', 'Naming'] }; for (const late of [0, 60, 400]) for (const wait of [0, 30, 100, 700]) await byHand(async page => { page.ask(); await page.pass(1500); assert.equal(page.state(), 'open'); page.type('n'); await page.pass(20); page.type('a'); await page.pass(wait); page.accept(); await page.pass(10); assert.equal(page.line().trim(), 'int all = name|;', `answer ${late} ms late, Enter after ${wait}`); }, java('int all = |;'), engineRows({ ...names, late }), { language: 'java' });
  // Another language has the rows as Code OSS leaves them.
  const { original, patched } = await sources(), seen = async list => { const states = []; await byHand(async page => { page.ask(); await page.pass(1500); page.type('na'); for (const wait of [0, 100, 700]) { await page.pass(wait); states.push([page.state(), page.rows()]); } }, 'select | from t;', sqlRows(TABLES, { late: 400 }), { language: 'plaintext', list }); return states; }; assert.deepEqual(await seen(patched), await seen(original));
});

test('the rows of an empty place show nothing that the answer to the letters leaves out', real, async () => {
  const names = { variables: ['count', 'half', 'name', 'other', 'maxName'], classes: ['Number', 'NavigableMap'] }, shown = async (letters, settings, wait) => { let found; await byHand(async page => { page.ask(); await page.pass(1500); page.type(letters); await page.pass(wait); found = [page.state(), page.state() === 'open' ? page.rows() : []]; }, java('int all = |;'), engineRows({ ...names, settings, late: 400 }), { language: 'java', settings }); return found; };
  // Match case is a rule of the extension over the answer of the engine: the first letter, every letter, or none.
  const match = 'rocketbrain.editor.completion.matchCase', letters = 'rocketbrain.editor.completion.matchCaseLetters';
  for (const [typed, settings, early] of [['n', {}, ['name', 'maxName']], ['N', {}, ['maxName']], ['N', { [match]: false }, ['name', 'maxName']], ['nA', {}, ['name', 'maxName']], ['nA', { [letters]: 'all' }, []], ['mN', { [letters]: 'all' }, ['maxName']], ['q', {}, []]]) {
    const [state, rows] = await shown(typed, settings, 5), [, later] = await shown(typed, settings, 1500), about = `${typed} ${JSON.stringify(settings)}`; assert.deepEqual([state, rows.filter(name => names.variables.includes(name)).toSorted()], [early.length ? 'open' : 'hidden', early.toSorted()], about); for (const row of rows) assert.ok(later.includes(row), `${row} at ${about}: ${later}`);
  }
  // Letters that fit nothing close the list, and Enter is a key of the editor again. Backspace brings back what the rest of them leaves.
  await byHand(async page => { page.ask(); await page.pass(1500); await press(page, 'xyq', 30); assert.equal(page.state(), 'hidden'); await page.pass(1500); assert.equal(page.state(), 'hidden'); page.accept(); assert.equal(page.line(), 'select xyq| from t;'); }, 'select | from t;', sqlRows(TABLES, { late: 400 }));
  await byHand(async page => { page.ask(); await page.pass(1500); page.type('no'); await page.pass(5); assert.equal(page.rows()[0], 'note (main.t)'); page.backspace(); await page.pass(1500); assert.deepEqual([page.state(), page.rows()[0]], ['open', 'name (main.t)']); }, 'select | from t;', sqlRows(TABLES, { late: 60 }));
});

test('the row of an empty place that the arrow keys chose stays chosen when the answer to a letter comes', real, async () => {
  const names = { variables: ['name', 'none', 'number'], classes: ['Number', 'NavigableMap'] };
  for (const [code, provider, language] of [['select | from t;', late => sqlRows(TABLES, { late }), 'sql'], [java('int all = |;'), late => engineRows({ ...names, late }), 'java']]) for (const late of [100, 400]) await byHand(async page => {
    page.ask(); await page.pass(1500); page.type('n'); await page.pass(5); const row = page.rows()[1]; page.controller.selectNextSuggestion(); const chosen = page.controller.widget.value.getFocusedItem().item.textLabel; assert.ok(row.startsWith(chosen)); await page.pass(1500); assert.equal(page.controller.widget.value.getFocusedItem().item.textLabel, chosen);
  }, code, provider(late), { language });
});
