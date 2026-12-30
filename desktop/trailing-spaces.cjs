'use strict';

// Saving a file clears the trailing spaces of its changed lines alone, and leaves the line of the caret, as IntelliJ IDEA does. The rules
// are in desktop/workbench/rocketbrainTrailingSpaces.ts; the part of Code OSS that clears the spaces asks it which edits to make.
module.exports = { files: [{
  sourcePath: 'src/vs/workbench/contrib/codeEditor/browser/saveParticipants.ts',
  sourceSha256: '91f8469b394ade2069901ff33f661a4abe50664caf6c996101240c89152445ac',
  edits: [
    ["import { SaveReason } from '../../../common/editor.js';\n",
      "import { SaveReason } from '../../../common/editor.js';\nimport { TrailingSpaces, trailingSpacesOf } from '../../../browser/rocketbrainTrailingSpaces.js';\n"],
    ['export class TrimWhitespaceParticipant implements ITextFileSaveParticipant {\n\n\tconstructor(\n\t\t@IConfigurationService private readonly configurationService: IConfigurationService,\n\t\t@ICodeEditorService private readonly codeEditorService: ICodeEditorService\n\t) {\n\t\t// Nothing\n\t}\n',
      'export class TrimWhitespaceParticipant implements ITextFileSaveParticipant {\n\n\tprivate readonly trailingSpaces: TrailingSpaces;\n\n\tconstructor(\n\t\t@IConfigurationService private readonly configurationService: IConfigurationService,\n\t\t@ICodeEditorService private readonly codeEditorService: ICodeEditorService,\n\t\t@IInstantiationService instantiationService: IInstantiationService\n\t) {\n' +
      '\t\tthis.trailingSpaces = instantiationService.invokeFunction(trailingSpacesOf, (model: ITextFileEditorModel) => { void this.participate(model, { reason: SaveReason.EXPLICIT }); });\n\t}\n'],
    ['\t\tconst ops = trimTrailingWhitespace(model, cursors, trimInRegexesAndStrings);\n',
      '\t\tconst ops = this.trailingSpaces.chosen(model, trimTrailingWhitespace(model, [], trimInRegexesAndStrings), [...cursors, ...prevSelection.map(s => s.getPosition())], isAutoSaved);\n'],
    // One undo brings the spaces back together with what was typed before the save.
    ['\t\tmodel.pushEditOperations(prevSelection, ops, (_edits) => prevSelection);\n\t}\n}\n\nfunction findEditor(',
      '\t\tmodel.popStackElement();\n\t\tmodel.pushEditOperations(prevSelection, ops, (_edits) => prevSelection);\n\t\tmodel.pushStackElement();\n\t}\n}\n\nfunction findEditor('],
  ],
}] };
