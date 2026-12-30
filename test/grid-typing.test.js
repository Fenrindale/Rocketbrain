'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { gridOf, runtime } = require('./helpers/grid-page');

const options = { skip: runtime.skip, timeout: 60000 };

test('the first letter of an input method opens the chosen cell and stands in it', options, async t => {
  const { page, errors, cell, compose, commit, state, settled, texts, read } = await gridOf(t, 'select * from crate order by id');
  await cell(1, 2).click();
  assert.deepEqual(await state(), { place: '1:2', editor: undefined, isEditing: false, field: 'cell-typing-field' });
  // One syllable grows from its letters, as the keyboard of Windows sends it.
  await compose('ㅎ');
  assert.deepEqual(await state(), { place: '1:2', editor: 'ㅎ', isEditing: true, field: 'inline-cell-input' });
  assert.equal(await cell(1, 2).textContent(), '');
  await compose('하');
  await compose('한');
  assert.equal((await state()).editor, '한');
  await commit('한');
  await compose('ㄱ');
  await compose('글');
  await commit('글');
  assert.equal((await state()).editor, '한글');
  await page.keyboard.press('Enter');
  assert.deepEqual(await state(), { place: '2:2', editor: undefined, isEditing: false, field: 'cell-typing-field' });
  assert.deepEqual(await texts(2), ['한글', 'plums', 'figs']);
  // The next cell is ready for the next word.
  await compose('배');
  await commit('배');
  await page.keyboard.press('Tab');
  assert.deepEqual(await texts(2), ['한글', '배', 'figs']);
  await page.keyboard.press('Control+Enter');
  await settled();
  assert.deepEqual(await read('select label from crate order by id'), ['한글', '배', 'figs']);
  assert.deepEqual(errors, []);
});

test('a word of an input method takes the place of an SQL expression as a letter does, and Escape brings the expression back', options, async t => {
  const { page, errors, cell, compose, commit, state, settled } = await gridOf(t, 'select * from crate order by id');
  const look = async () => [await cell(1, 2).textContent(), await cell(1, 2).evaluate(element => element.classList.contains('sql-expression'))];
  await cell(1, 2).click({ button: 'right' });
  await page.getByRole('menuitem', { name: /^Set SQL Expression/u }).click();
  await page.getByRole('menuitem', { name: /^DEFAULT/u }).click(); await settled();
  await cell(1, 2).click();
  assert.deepEqual(await look(), ['DEFAULT', true]);
  for (const write of [() => page.keyboard.press('a'), async () => { await compose('가'); await commit('가'); }]) {
    await write();
    assert.equal((await state()).isEditing, true);
    await page.keyboard.press('Escape');
    assert.deepEqual(await look(), ['DEFAULT', true]);
  }
  await compose('가'); await commit('가');
  await page.keyboard.press('Enter');
  assert.deepEqual([await look(), errors], [['가', false], []]);
});

test('Escape gives up what an input method wrote, and a drawing of the grid waits for the end of the word', options, async t => {
  const { page, errors, cell, compose, commit, state, settled, host, texts } = await gridOf(t, 'select * from crate order by id');
  await cell(2, 2).click();
  await compose('ㄱ');
  // A message of the window draws the grid anew: the word goes on in the same field.
  await page.evaluate(() => { document.activeElement.sameField = true; });
  host.send();
  await settled();
  await compose('가');
  assert.deepEqual([await state(), await page.evaluate(() => document.activeElement.sameField)], [{ place: '2:2', editor: '가', isEditing: true, field: 'inline-cell-input' }, true]);
  await commit('가');
  await page.waitForTimeout(400);
  assert.deepEqual(await state(), { place: '2:2', editor: '가', isEditing: true, field: 'inline-cell-input' });
  await page.keyboard.type('b');
  assert.equal((await state()).editor, '가b');
  await page.keyboard.press('Escape');
  assert.deepEqual(await state(), { place: '2:2', editor: undefined, isEditing: false, field: 'cell-typing-field' });
  assert.deepEqual(await texts(2), ['pears', 'plums', 'figs']);
  assert.deepEqual(errors, []);
});

test('text that comes without a key, as from the panel of signs, opens the cell too', options, async t => {
  const { page, errors, cell, commit, state, texts, host, settled } = await gridOf(t, 'select * from crate order by id');
  await cell(3, 2).click();
  await commit('é');
  assert.deepEqual(await state(), { place: '3:2', editor: 'é', isEditing: true, field: 'inline-cell-input' });
  // Nothing is being composed, so the grid may be drawn at once.
  host.send();
  await settled();
  assert.deepEqual(await state(), { place: '3:2', editor: 'é', isEditing: true, field: 'inline-cell-input' });
  await page.keyboard.type('t');
  await page.keyboard.press('ArrowUp');
  assert.deepEqual([(await state()).place, await texts(2)], ['2:2', ['pears', 'plums', 'ét']]);
  assert.deepEqual(errors, []);
});

test('several chosen cells take the word of an input method together', options, async t => {
  const { page, errors, cell, compose, commit, texts } = await gridOf(t, 'select * from crate order by id');
  await cell(1, 2).click();
  await page.keyboard.press('Shift+ArrowDown');
  await compose('나');
  assert.deepEqual(await texts(2), ['나', '', 'figs']);
  await compose('난');
  assert.deepEqual(await texts(2), ['난', '', 'figs']);
  await commit('난');
  await page.keyboard.press('Enter');
  assert.deepEqual(await texts(2), ['난', '난', 'figs']);
  assert.deepEqual(errors, []);
});

test('a result that cannot be changed takes no text, and its cell keeps the focus itself', options, async t => {
  const { page, errors, cell, compose, commit, state, texts } = await gridOf(t, 'select label, count(*) from crate group by label order by label');
  await cell(1, 1).click();
  assert.equal(await page.evaluate(() => document.activeElement.localName), 'td');
  await commit('é');
  await compose('가').catch(() => {});
  await page.keyboard.type('x');
  assert.deepEqual([(await state()).editor, await texts(1)], [undefined, ['figs', 'pears', 'plums']]);
  await page.keyboard.press('ArrowDown');
  assert.equal((await state()).place, '2:1');
  assert.deepEqual(errors, []);
});

test('the keys of an input method belong to it, and a press elsewhere keeps the word', options, async t => {
  const { page, errors, cell, compose, commit, state, texts, client } = await gridOf(t, 'select * from crate order by id');
  // Windows tells such a key as "Process", first to the cell and later to the word that is being written.
  const process = async code => { await client.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', windowsVirtualKeyCode: 229, code, key: 'Process' }); };
  await cell(1, 2).click();
  await process('KeyR');
  assert.equal((await state()).editor, undefined);
  await compose('ㄱ');
  for (const code of ['KeyK', 'Enter', 'ArrowDown', 'Tab', 'Escape']) { await process(code); assert.deepEqual(await state(), { place: '1:2', editor: 'ㄱ', isEditing: true, field: 'inline-cell-input' }, code); }
  await compose('가');
  await cell(3, 2).click();
  assert.deepEqual([await state(), await texts(2)], [{ place: '3:2', editor: undefined, isEditing: false, field: 'cell-typing-field' }, ['가', 'plums', 'figs']]);
  // What does not fit keeps the cell open, as with letters.
  await cell(2, 3).click();
  await compose('나');
  await commit('나');
  await page.keyboard.press('Enter');
  assert.deepEqual([(await state()).editor, await page.locator('.inline-cell-input').getAttribute('aria-invalid')], ['나', 'true']);
  await page.keyboard.press('Escape');
  assert.equal(await cell(2, 3).textContent(), '3.0');
  assert.deepEqual(errors, []);
});

test('a cell that is drawn anew by itself keeps the focus and takes the next word', options, async t => {
  const { page, errors, cell, compose, commit, state, settled } = await gridOf(t, 'select * from crate order by id');
  await cell(1, 2).click();
  await page.keyboard.press('Control+Alt+N');
  await settled();
  assert.deepEqual([await cell(1, 2).textContent(), await state()], ['<null>', { place: '1:2', editor: undefined, isEditing: false, field: 'cell-typing-field' }]);
  // The value panel writes into the chosen cell while the caret stays in the panel.
  await page.keyboard.press('Shift+Enter');
  await settled();
  await page.keyboard.type('ab');
  assert.deepEqual([await cell(1, 2).textContent(), await page.evaluate(() => document.activeElement.id)], ['ab', 'side-panel-value']);
  await page.keyboard.press('Escape');
  await compose('감');
  await commit('감');
  await page.keyboard.press('Enter');
  assert.equal(await cell(1, 2).textContent(), '감');
  assert.deepEqual(errors, []);
});

test('a reader of the screen hears the cell and its value', options, async t => {
  const { page, errors, cell } = await gridOf(t, 'select * from crate order by id');
  await cell(2, 2).click();
  const heard = () => page.evaluate(() => [document.activeElement.getAttribute('aria-label'), document.activeElement.type]);
  assert.deepEqual(await heard(), ['Row 2, column label: plums', 'text']);
  await page.keyboard.press('ArrowRight');
  assert.deepEqual(await heard(), ['Row 2, column weight: 3.0', 'text']);
  // The number of a changed row is no more beside it, but it is still said.
  await cell(2, 2).click();
  await page.keyboard.type('nuts');
  await page.keyboard.press('Enter');
  await page.keyboard.press('ArrowUp');
  assert.deepEqual([await heard(), await cell(2, 0).textContent()], [['Row 2, column label: nuts', 'text'], '']);
  // One field for the whole grid, however many cells had it.
  assert.equal(await page.locator('.cell-typing-field').count(), 1);
  assert.deepEqual(errors, []);
});

test('what comes after a cell without the field never goes to the cell before', options, async t => {
  const { page, errors, cell, compose, commit, state, settled } = await gridOf(t, 'select * from mixed order by id', { before: [
    "create table mixed(id integer primary key, name text, doc json, loud text generated always as (name || '!') stored)", "insert into mixed(id, name, doc) values (1, 'one', '{}'), (2, 'two', '{}')"] });
  const row = () => page.locator('#grid tbody tr').first().locator('td').allTextContents();
  // A cell of JSON has an editor of its own, and one that is made by the server takes nothing.
  for (const column of [3, 4]) {
    await cell(1, 2).click();
    assert.equal((await state()).field, 'cell-typing-field');
    await cell(1, column).click();
    await compose('가').catch(() => {}); await commit('é');
    assert.deepEqual([(await state()).place, (await state()).editor, await page.locator('.cell-typing-field').count(), await row()], [`1:${column}`, undefined, 0, ['1', '1', 'one', '{}', 'one!']], String(column));
  }
  // The browser names the place of the caret for a paste: the page itself, or the cell where the caret was last.
  const paste = (place, text) => page.evaluate(([place, text]) => {
    const data = new DataTransfer(), target = place ? document.querySelector(`#grid tbody tr:nth-child(1) td:nth-child(${place})`) : document.body; data.setData('text/plain', text);
    return target.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
  }, [place, text]);
  for (const [place, text] of [[0, '[1]'], [3, '[2]']]) {
    await cell(1, 3).click();
    assert.equal(await paste(place, text), false);
    await settled();
    assert.deepEqual((await row()).slice(1), ['1', 'one', text, 'one!']);
  }
  // Nothing goes into the cell that takes nothing.
  await cell(1, 4).click();
  await paste(3, 'no'); await settled();
  assert.deepEqual((await row()).slice(1), ['1', 'one', '[2]', 'one!']);
  assert.deepEqual(errors, []);
});

test('a cell that an input method opened takes a paste as any open cell does', options, async t => {
  const { page, errors, cell, compose, commit, state } = await gridOf(t, 'select * from crate order by id');
  const isLeftToTheField = () => page.evaluate(() => { const data = new DataTransfer(); data.setData('text/plain', 'x'); return document.activeElement.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true })); });
  await cell(1, 2).click();
  assert.equal(await isLeftToTheField(), false, 'the chosen cell takes it as a value');
  await page.keyboard.press('F2');
  assert.equal(await isLeftToTheField(), true);
  await page.keyboard.press('Escape');
  await compose('가'); await commit('가');
  assert.deepEqual([(await state()).editor, await isLeftToTheField()], ['가', true]);
  assert.deepEqual(errors, []);
});

test('the letter of a shortcut of two strokes is none for the input method', options, async t => {
  const { page, errors, cell, compose, commit, state } = await gridOf(t, 'select * from crate order by id'), place = async () => { const { field, editor } = await state(); return [field === 'cell-typing-field' ? 'field' : 'cell', editor]; };
  // All first strokes that this product knows, where a letter alone ends the shortcut.
  const known = JSON.parse(fs.readFileSync(path.join(__dirname, '../package.json'), 'utf8')).contributes.keybindings.map(({ key }) => key);
  known.push(...[...fs.readFileSync(path.join(__dirname, '../desktop/keyboard-defaults.cjs'), 'utf8').matchAll(/^\s*\['([^']+)', '/gmu)].map(([, key]) => key));
  const strokes = new Set(known.map(key => /^(\S+\+\S+) [a-z]$/u.exec(key)?.[1]).filter(Boolean));
  assert.ok(strokes.has('ctrl+alt+x') && strokes.size > 3, [...strokes].join());
  for (const stroke of strokes) {
    await cell(1, 2).click();
    assert.deepEqual(await place(), ['field', undefined], stroke);
    await page.keyboard.press(stroke.split('+').map(part => ({ ctrl: 'Control', alt: 'Alt', shift: 'Shift' })[part] ?? (part.length > 1 ? part.toUpperCase() : part)).join('+'));
    // The cell itself has the focus, so that Windows hands over the plain letter.
    assert.deepEqual([await place(), await page.locator('.cell-typing-field').count()], [['cell', undefined], 0], stroke);
    await compose('가').catch(() => {});
    assert.deepEqual(await place(), ['cell', undefined]);
    // It ends no shortcut here and goes into the cell a moment later, as before; the next cell is ready for the input method again.
    await page.keyboard.press('f');
    await page.waitForSelector('.inline-cell-input');
    assert.equal((await state()).editor, 'f');
    // The letter brings the values that have it. The first Escape takes the list away.
    await page.waitForSelector('.cell-help');
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => document.activeElement.className === 'cell-typing-field', undefined, { timeout: 2000 });
  }
  // A command that takes the focus ends the wait. Any other key with Ctrl leaves the field where it is, and nothing gets lost behind it.
  await page.keyboard.press('Control+Alt+x');
  await page.evaluate(() => { window.dispatchEvent(new Event('blur')); });
  await cell(2, 2).click();
  assert.deepEqual(await place(), ['field', undefined]);
  await page.keyboard.press('Control+s');
  await compose('나'); await commit('나');
  assert.equal((await state()).editor, '나');
  assert.deepEqual(errors, []);
});

test('in a long result the field is in every cell that a held arrow and a drawn selection come to', options, async t => {
  const columns = Array.from({ length: 44 }, (_, at) => `c${at}`);
  const { page, errors, cell, compose, state, client } = await gridOf(t, 'select * from long', { before: [`create table long(id integer primary key, ${columns.map(name => `${name} text`).join(', ')})`,
    `insert into long with recursive n(i) as (select 1 union all select i + 1 from n where i < 480) select i, ${columns.map(() => "'v'").join(', ')} from n`] });
  await cell(1, 2).click();
  const down = isRepeat => client.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', windowsVirtualKeyCode: 40, code: 'ArrowDown', key: 'ArrowDown', autoRepeat: isRepeat });
  await down(false);
  assert.equal((await state()).field, 'cell-typing-field');
  await down(true);
  assert.deepEqual(await state(), { place: '3:2', editor: undefined, isEditing: false, field: 'cell-typing-field' });
  await client.send('Input.dispatchKeyEvent', { type: 'keyUp', windowsVirtualKeyCode: 40, code: 'ArrowDown', key: 'ArrowDown' });
  assert.deepEqual(await state(), { place: '3:2', editor: undefined, isEditing: false, field: 'cell-typing-field' });
  await compose('ㅂ');
  assert.equal((await state()).editor, 'ㅂ');
  await client.send('Input.insertText', { text: 'ㅂ' });
  await page.keyboard.press('Escape');
  const middle = async (row, column) => { const { x, y, width, height } = await cell(row, column).boundingBox(); return [x + width / 2, y + height / 2]; }, focus = () => page.evaluate(() => document.activeElement.localName);
  await page.mouse.move(...await middle(2, 2));
  await page.mouse.down();
  await page.mouse.move(...await middle(4, 3), { steps: 4 });
  assert.deepEqual([(await state()).place, await focus()], ['4:3', 'input']);
  await page.mouse.up();
  assert.deepEqual([(await state()).place, await focus(), await page.locator('#grid td.result-cell-range-selected').count()], ['4:3', 'input', 6]);
  await compose('ㅈ');
  assert.equal((await state()).editor, 'ㅈ');
  assert.deepEqual(errors, []);
});

test('an arrow that is held down in a common result leaves the field in every cell it comes to', options, async t => {
  const { page, errors, cell, state, client } = await gridOf(t, 'select * from crate order by id');
  await cell(1, 2).click();
  for (const isRepeat of [false, true]) await client.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', windowsVirtualKeyCode: 40, code: 'ArrowDown', key: 'ArrowDown', autoRepeat: isRepeat });
  assert.deepEqual([await state(), await page.locator('.cell-typing-field').count()], [{ place: '3:2', editor: undefined, isEditing: false, field: 'cell-typing-field' }, 1]);
  assert.deepEqual(errors, []);
});
