'use strict';

// Saving a file clears the trailing spaces of its changed lines alone, and leaves the line of the caret, as IntelliJ IDEA does. The rules
// are in desktop/workbench/rocketbrainTrailingSpaces.ts; the part of Code OSS that clears the spaces asks it which edits to make.
module.exports = { files: [{
  sourcePath: 'src/vs/workbench/contrib/codeEditor/browser/saveParticipants.ts',
  sourceSha256: '91f8469b394ade2069901ff33f661a4abe50664caf6c996101240c89152445ac',
  edits: [
    ["import { SaveReason } from '../../../common/editor.js';\n",
      "import { SaveReason } from '../../../common/editor.js';\nimport { TrailingSpaces, trailingSpacesOf } from '../../../browser/rocketbrainTrailingSpaces.js';\n"],
    // The constructor stays as it is: the tests of Code OSS, which the build checks too, make a participant of their own with two arguments.
    ['export class TrimWhitespaceParticipant implements ITextFileSaveParticipant {\n\n\tconstructor(\n',
      'export class TrimWhitespaceParticipant implements ITextFileSaveParticipant {\n\n\ttrailingSpaces: TrailingSpaces | undefined;\n\n\tconstructor(\n'],
    ['\t\tconst ops = trimTrailingWhitespace(model, cursors, trimInRegexesAndStrings);\n',
      '\t\tconst ops = this.trailingSpaces ? this.trailingSpaces.chosen(model, trimTrailingWhitespace(model, [], trimInRegexesAndStrings), [...cursors, ...prevSelection.map(s => s.getPosition())], isAutoSaved)\n\t\t\t: trimTrailingWhitespace(model, cursors, trimInRegexesAndStrings);\n'],
    ['\t\tthis._register(this.textFileService.files.addSaveParticipant(this.instantiationService.createInstance(TrimWhitespaceParticipant)));\n',
      '\t\tconst trimWhitespace = this.instantiationService.createInstance(TrimWhitespaceParticipant);\n' +
      '\t\ttrimWhitespace.trailingSpaces = this.instantiationService.invokeFunction(trailingSpacesOf, (model: ITextFileEditorModel) => { void trimWhitespace.participate(model, { reason: SaveReason.EXPLICIT }); });\n' +
      '\t\tthis._register(this.textFileService.files.addSaveParticipant(trimWhitespace));\n'],
    // One undo brings the spaces back together with what was typed before the save.
    ['\t\tmodel.pushEditOperations(prevSelection, ops, (_edits) => prevSelection);\n\t}\n}\n\nfunction findEditor(',
      '\t\tmodel.popStackElement();\n\t\tmodel.pushEditOperations(prevSelection, ops, (_edits) => prevSelection);\n\t\tmodel.pushStackElement();\n\t}\n}\n\nfunction findEditor('],
  ],
}] };
