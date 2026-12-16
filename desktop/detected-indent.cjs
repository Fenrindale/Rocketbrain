'use strict';

const crypto = require('node:crypto');

// Detecting a file's indentation makes Code OSS use the tab size as the indent as well. A file without any indentation tells nothing, so it
// keeps the Indent of its language's Code Style page, as a new JSON file does in IntelliJ IDEA (tab size 4, indent 2).
const files = [
  {
    sourcePath: 'src/vs/editor/common/model/indentationGuesser.ts',
    sourceSha256: '0ada117e4994ccd45e8712fe8332544c5024c0b604f627135e44aea9e227ca3d',
    edits: [
      ['\tinsertSpaces: boolean;\n}',
        '\tinsertSpaces: boolean;\n\t/**\n\t * Rocketbrain: whether the content has an indentation the guess was made from.\n\t */\n\tfound: boolean;\n}'],
      ['\tlet tabSize = defaultTabSize;\n', '\tlet tabSize = defaultTabSize;\n\tlet found = !insertSpaces && linesIndentedWithTabsCount > 0;\n'],
      ['\t\t\t\ttabSize = possibleTabSize;\n', '\t\t\t\ttabSize = possibleTabSize;\n\t\t\t\tfound = true;\n'],
      ['\t\tinsertSpaces: insertSpaces,\n\t\ttabSize: tabSize\n', '\t\tinsertSpaces: insertSpaces,\n\t\ttabSize: tabSize,\n\t\tfound\n'],
    ],
  },
  {
    sourcePath: 'src/vs/editor/common/model/textModel.ts',
    sourceSha256: 'd7f8566e051dc75dd5d34023dc4aef23fe6f64191d235045edb698144ad4291f',
    edits: [
      ["\t\t\t\tindentSize: 'tabSize', // TODO@Alex: guess indentSize independent of tabSize\n",
        "\t\t\t\tindentSize: guessedIndentation.found ? 'tabSize' : options.indentSize,\n"],
      ['\tpublic detectIndentation(defaultInsertSpaces: boolean, defaultTabSize: number): void {\n',
        '\tpublic detectIndentation(defaultInsertSpaces: boolean, defaultTabSize: number, defaultIndentSize: number | \'tabSize\' = defaultTabSize): void {\n'],
      ['\t\t\tindentSize: guessedIndentation.tabSize, // TODO@Alex: guess indentSize independent of tabSize\n',
        '\t\t\tindentSize: guessedIndentation.found ? guessedIndentation.tabSize : defaultIndentSize,\n'],
    ],
  },
  {
    sourcePath: 'src/vs/editor/common/services/modelService.ts',
    sourceSha256: 'cc3ee03009a8e1246dd37013f703c3316be567517d207bf95dd9dccebf9b5080',
    edits: [
      ['\t\t\tmodel.detectIndentation(newOptions.insertSpaces, newOptions.tabSize);\n',
        '\t\t\t(model as TextModel).detectIndentation(newOptions.insertSpaces, newOptions.tabSize, newOptions.indentSize);\n'],
    ],
  },
  {
    // The status bar names the indentation as IntelliJ IDEA does: "2 spaces", "1 space" or "Tab". The caret's place is
    // "5:41", with a selection "5:41 (12 chars, 1 line break)", and several carets are counted: "2 carets".
    sourcePath: 'src/vs/workbench/browser/parts/editor/editorStatus.ts',
    sourceSha256: 'c49da634b3e6cf94eae8599b17d41a1c759e7dda1d8f326f843da4795f2caca5',
    edits: [
      ['localize(\'singleSelectionRange\', "Ln {0}, Col {1} ({2} selected)")', 'localize(\'rocketbrainSelectedRange\', "{0}:{1} ({2})")'],
      ['localize(\'singleSelection\', "Ln {0}, Col {1}")', 'localize(\'rocketbrainCaretPlace\', "{0}:{1}")'],
      ['localize(\'multiSelectionRange\', "{0} selections ({1} characters selected)")', 'localize(\'rocketbrainCarets\', "{0} carets")'],
      ['localize(\'multiSelection\', "{0} selections")', 'localize(\'rocketbrainCarets\', "{0} carets")'],
      ['\t\t\tif (info.charactersSelected) {\n\t\t\t\treturn format(nlsSingleSelectionRange, info.selections[0].positionLineNumber, info.selections[0].positionColumn, info.charactersSelected);\n',
        '\t\t\tif (info.charactersSelected) {\n\t\t\t\tconst count = (n: number, one: string) => `${n} ${one}${n === 1 ? \'\' : \'s\'}`, breaks = Math.abs(info.selections[0].positionLineNumber - info.selections[0].selectionStartLineNumber);\n' +
        '\t\t\t\treturn format(nlsSingleSelectionRange, info.selections[0].positionLineNumber, info.selections[0].positionColumn, count(info.charactersSelected, \'char\') + (breaks ? `, ${count(breaks, \'line break\')}` : \'\'));\n'],
      ['\t\t\t\t\t\t? modelOpts.tabSize === modelOpts.indentSize\n\t\t\t\t\t\t\t? localize(\'spacesSize\', "Spaces: {0}", modelOpts.indentSize)\n\t\t\t\t\t\t\t: localize(\'spacesAndTabsSize\', "Spaces: {0} (Tab Size: {1})", modelOpts.indentSize, modelOpts.tabSize)\n\t\t\t\t\t\t: localize({ key: \'tabSize\', comment: [\'Tab corresponds to the tab key\'] }, "Tab Size: {0}", modelOpts.tabSize)\n',
        '\t\t\t\t\t\t? modelOpts.indentSize === 1 ? localize(\'rocketbrainOneSpace\', "1 space") : localize(\'rocketbrainSpaces\', "{0} spaces", modelOpts.indentSize)\n\t\t\t\t\t\t: localize(\'rocketbrainTab\', "Tab")\n'],
    ],
  },
];

function patchText(file, source) {
  return file.edits.reduce((text, [before, after]) => {
    const first = text.indexOf(before);
    if (first < 0 || text.indexOf(before, first + before.length) >= 0) {
      throw new Error(`Pinned indentation anchor is missing or repeated in ${file.sourcePath}.`);
    }
    return text.slice(0, first) + after + text.slice(first + before.length);
  }, source);
}

function patchSource(file, source) {
  const normalized = source.replaceAll('\r\n', '\n');
  const received = crypto.createHash('sha256').update(normalized).digest('hex');
  if (received !== file.sourceSha256) throw new Error(`Unexpected original ${file.sourcePath} (SHA-256 ${received}).`);
  return patchText(file, normalized);
}

module.exports = { files, patchText, patchSource };
