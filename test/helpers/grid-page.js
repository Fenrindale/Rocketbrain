'use strict';

const { consoleOf, pageOf, runtime } = require('./live-console');

/** A result in the page, with what a hand on the keyboard needs. */
async function gridOf(t, sql, options = {}) {
  const made = await consoleOf(t, [], options.service), { run, service, host } = made;
  for (const statement of options.before ?? []) await service.query(statement, { sessionId: 'a', allowUnboundedDml: true });
  const { page, errors, settled } = await pageOf(t, host);
  const record = await run(sql, options.maxRows);
  await settled();
  const client = await page.context().newCDPSession(page);
  const cell = (row, column) => page.locator(`#grid tbody tr:nth-child(${row}) td:nth-child(${column + 1})`);
  /** What an input method has under way, and what it hands over at its end. */
  const compose = async (text, at = text.length) => client.send('Input.imeSetComposition', { text, selectionStart: at, selectionEnd: at });
  const commit = text => client.send('Input.insertText', { text });
  const state = () => page.evaluate(() => {
    const active = document.activeElement, cell = active?.closest?.('td'), editor = document.querySelector('#grid .inline-cell-input');
    return { place: cell && `${cell.parentElement.sectionRowIndex + 1}:${cell.cellIndex}`, editor: editor?.value, isEditing: Boolean(editor) && editor === active, field: active?.className };
  });
  const at = async () => (await state()).place;
  return { ...made, client, page, errors, settled, record, cell, compose, commit, state, at, texts: column => page.locator(`#grid tbody td:nth-child(${column + 1})`).allTextContents() };
}

module.exports = { gridOf, runtime };
