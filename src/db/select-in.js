'use strict';

// The list of Select In as DataGrip has it, with the same numbers (docs/desktop-04920-explorer-row-keys.md). A row without a place is there but can't be chosen.

const ROWS = [['Files View', 'folder', 'files'], ['RFS pane'], ['Agent Sessions', 'comment-discussion'], ['File Structure', 'symbol-structure', 'structure'], ['Coverage', 'shield'], ['Database Explorer', 'database', 'explorer'],
  ['Navigation Bar', undefined, 'navigation'], ['Commit', 'git-commit', 'commit'], ['Web Browser'], ['Show in Explorer', undefined, 'system'], ['Terminal', 'terminal', 'terminal']];

/** Asks for a place, below the chosen row of a tree (Structure is one) or at the caret, and goes there. `places` has a function for each place that can be chosen. */
async function selectIn(execute, places, isRow) {
  const row = isRow || await execute('rocketbrain.desktop.structure.hasFocus') === true;
  const chosen = await execute('rocketbrain.desktop.refactoring.choose', { title: 'Select In', row, rows: ROWS.map(([label, icon, place], index) => ({ label, icon: icon ?? 'blank', off: !places[place], ...index === 10 && { sign: 'A', mnemonic: 'a' } })) });
  const place = ROWS[chosen]?.[2], go = place && places[place];
  return go ? go() : undefined;
}

module.exports = { ROWS, selectIn };
