'use strict';

// Code OSS looks at the selection for the keys only when the caret moves. A file that opens with its caret at the start moves none, so the
// keys went on as if the selection of the file before were still there: Ctrl+Alt+L laid out the first line alone.
module.exports = { files: [{
  sourcePath: 'src/vs/editor/browser/widget/codeEditor/codeEditorWidget.ts',
  sourceSha256: 'f22a291ce6c523a803833738feb1a5ded33104495f9fd677c568e92d3751ea62',
  edits: [
    ['\t\tthis._register(this._editor.onDidChangeModel(() => this._updateFromModel()));\n',
      '\t\tthis._register(this._editor.onDidChangeModel(() => { this._updateFromModel(); this._updateFromSelection(); }));\n'],
    // Only an editor of its own has signs where a line wraps (desktop/editor-settings.cjs), a field for a value or a message has none.
    ['\t\t\tMonospaceLineBreaksComputerFactory.create(this._configuration.options),\n',
      '\t\t\tMonospaceLineBreaksComputerFactory.create(this._configuration.options, !this.isSimpleWidget),\n'],
  ],
}] };
