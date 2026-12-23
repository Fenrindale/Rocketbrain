'use strict';

// Which names a new variable in Java code cannot have. The postfix templates, Surround with and Introduce Parameter ask the same question.

const { methodAround } = require('./introduce');
const { javaFile, partsAround } = require('./java-syntax');

/**
 * The names a new variable at a place of a text cannot have. The words of the method around it count as they do for Introduce Variable
 * (introduce-vscode.js): one that is called or stands behind a dot names no variable. A field around it counts in any case.
 * file: the text as it was read already, where somebody has it.
 */
function takenAt(text, offset, { parts, tokens } = javaFile(text)) {
  const around = partsAround(parts, offset), method = methodAround(parts, offset), isHere = ({ start, end }) => !method || start >= method.start && end <= method.end;
  // The parts of a record are fields as well. They stand in its head.
  const isPart = ({ start, end }) => around.some(node => node.word === 'record' && start >= node.name[1] && end <= node.body.start), fields = around.flatMap(node => node.members ?? []).filter(node => node.type === 'field').flatMap(node => node.names.map(name => text.slice(...name)));
  return new Set([...fields, ...tokens.filter((token, index) => (isHere(token) || isPart(token)) && tokens[index + 1]?.value !== '(' && !['.', '::'].includes(tokens[index - 1]?.value)).map(token => token.value)]);
}

/** The first of some names that none of the taken ones is. Where all of them are taken, the same names get a 1 behind them. */
const freeName = (taken, ...names) => names.find(name => !taken.has(name)) ?? freeName(taken, ...names.map(name => `${name}1`));
/** The name of what a new catch takes: Java refuses the one of a parameter or a variable around it. */
const caughtName = taken => freeName(taken, 'e', 'ex', 'exception');

module.exports = { caughtName, freeName, takenAt };
