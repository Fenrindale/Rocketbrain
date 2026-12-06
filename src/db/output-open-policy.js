'use strict';

const OPTIONS = Object.freeze([
  'allOutput',
  'queryOutputErrorsAndResultSets',
  'errorsAndResultSets',
  'resultSets',
  'never'
]);

function normalizeDatabaseOutputOption(option) {
  return OPTIONS.includes(option) ? option : 'allOutput';
}

function shouldOpenDatabaseOutput(option, { result, error } = {}) {
  const selected = normalizeDatabaseOutputOption(option);
  if (selected === 'never') return false;
  if (selected === 'allOutput') return true;
  const resultSet = Array.isArray(result?.columns) && result.columns.length > 0;
  if (selected === 'resultSets') return resultSet;
  return Boolean(error) || resultSet;
}

module.exports = { OPTIONS, normalizeDatabaseOutputOption, shouldOpenDatabaseOutput };
