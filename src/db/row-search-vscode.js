'use strict';

const { availableObjects, limits, validateTerm } = require('./row-search');

const matchModes = [
  { value: 'contains', label: 'Contains', description: 'Literal text anywhere in the value' },
  { value: 'startsWith', label: 'Starts with', description: 'Literal text at the beginning' },
  { value: 'endsWith', label: 'Ends with', description: 'Literal text at the end' },
  { value: 'matches', label: 'Matches', description: 'Exact full value' },
  { value: 'likePattern', label: 'LIKE pattern', description: 'Use SQL % and _ wildcards' }
];
const columnScopes = [
  { value: 'supported', label: 'Supported columns', description: 'Current default: text, numeric, date and JSON values' },
  { value: 'text', label: 'Text columns', description: 'Character, text, ENUM and SET columns' },
  { value: 'numeric', label: 'Numeric columns', description: 'Integer, decimal and floating-point columns' },
  { value: 'all', label: 'All observed columns', description: 'Attempt every column; failed conversions are reported' },
  { value: 'fullTextIndex', label: 'Only FULLTEXT indexed columns',
    description: 'Single-column indexes; server natural-language matching only' }
];

function initialDraft(initial = {}) {
  const draft = { term: initial.term ?? '', matchMode: initial.matchMode ?? 'contains',
    columnScope: initial.columnScope ?? 'supported', caseSensitive: initial.caseSensitive ?? false,
    maxMatchesPerTable: initial.maxMatchesPerTable ?? undefined };
  if (typeof draft.term !== 'string' || !matchModes.some(item => item.value === draft.matchMode) ||
      !columnScopes.some(item => item.value === draft.columnScope) || typeof draft.caseSensitive !== 'boolean' ||
      draft.maxMatchesPerTable !== undefined && (!Number.isSafeInteger(draft.maxMatchesPerTable) ||
        draft.maxMatchesPerTable < 1 || draft.maxMatchesPerTable > limits.matches)) {
    throw Error('The initial full-text search options are invalid.');
  }
  return draft;
}

function searchIssue(draft, { catalog, tables } = {}) {
  const termIssue = validateTerm(draft.term);
  if (termIssue) return termIssue;
  if (draft.columnScope !== 'fullTextIndex') return;
  if (catalog?.coverage?.indexes !== 'loaded') {
    return 'FULLTEXT index metadata is unavailable. Refresh the database catalog before searching indexed columns.';
  }
  if (draft.caseSensitive || draft.matchMode !== 'contains') {
    return 'FULLTEXT indexes use server natural-language matching. Choose Contains and turn Match case off.';
  }
  const indexed = availableObjects(catalog, 'fullTextIndex');
  if (tables === undefined ? !indexed.length : !Array.isArray(tables) || !tables.length ||
      tables.some(name => !indexed.some(table => table.name === name))) {
    return 'No supported single-column FULLTEXT index exists in the selected tables or views.';
  }
}

async function pickRowSearchOptions(vscode, { catalog, tables, initial } = {}) {
  const draft = initialDraft(initial);
  for (;;) {
    const issue = searchIssue(draft, { catalog, tables });
    const selected = await vscode.window.showQuickPick([
      { action: 'search', label: 'Search', description: issue || 'Run full-text search with these options' },
      { action: 'term', label: 'Search for', description: draft.term || 'Enter search text' },
      { action: 'matchMode', label: 'Match mode', description: matchModes.find(item => item.value === draft.matchMode).label },
      { action: 'columnScope', label: 'Columns', description: columnScopes.find(item => item.value === draft.columnScope).label,
        detail: draft.columnScope === 'fullTextIndex' ? 'Uses server natural-language matching; Match case and other modes are unavailable.' : undefined },
      { action: 'caseSensitive', label: 'Match case', description: draft.caseSensitive ? 'On' : 'Off' },
      { action: 'maxMatchesPerTable', label: 'Show first N matches per table/view',
        description: draft.maxMatchesPerTable === undefined ? 'Default search limits' : String(draft.maxMatchesPerTable) },
      { action: 'cancel', label: 'Cancel' }
    ], { title: 'Full-Text Search', placeHolder: 'Set search options, then choose Search', ignoreFocusOut: true });
    if (!selected || selected.action === 'cancel') return;
    if (selected.action === 'search') {
      if (issue) { await vscode.window.showWarningMessage(issue); continue; }
      return { ...draft };
    }
    if (selected.action === 'term') {
      const value = await vscode.window.showInputBox({ title: 'Full-Text Search · Search for',
        value: draft.term, placeHolder: 'Text or SQL LIKE pattern', ignoreFocusOut: true,
        validateInput: text => text === '' ? undefined : validateTerm(text) });
      if (value !== undefined) draft.term = value;
    } else if (selected.action === 'matchMode') {
      const choice = await vscode.window.showQuickPick(matchModes, { title: 'Full-Text Search · Match mode',
        placeHolder: 'Choose how the text matches each value', ignoreFocusOut: true });
      if (choice) draft.matchMode = choice.value;
    } else if (selected.action === 'columnScope') {
      const choice = await vscode.window.showQuickPick(columnScopes, { title: 'Full-Text Search · Columns',
        placeHolder: 'Choose which columns to search', ignoreFocusOut: true });
      if (choice) draft.columnScope = choice.value;
    } else if (selected.action === 'caseSensitive') {
      draft.caseSensitive = !draft.caseSensitive;
    } else if (selected.action === 'maxMatchesPerTable') {
      const value = await vscode.window.showInputBox({ title: 'Full-Text Search · Show first N matches per table/view',
        value: draft.maxMatchesPerTable === undefined ? '' : String(draft.maxMatchesPerTable),
        placeHolder: `Leave blank for default, or enter 1–${limits.matches}`, ignoreFocusOut: true,
        validateInput: text => !text || /^\d+$/.test(text) && Number.isSafeInteger(Number(text)) &&
          Number(text) >= 1 && Number(text) <= limits.matches ? undefined : `Enter a whole number from 1 to ${limits.matches}.` });
      if (value !== undefined) {
        if (value && (!/^\d+$/.test(value) || !Number.isSafeInteger(Number(value)) ||
            Number(value) < 1 || Number(value) > limits.matches)) {
          await vscode.window.showWarningMessage(`Enter a whole number from 1 to ${limits.matches}.`);
        } else draft.maxMatchesPerTable = value ? Number(value) : undefined;
      }
    }
  }
}

module.exports = { pickRowSearchOptions, searchIssue };
