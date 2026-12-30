'use strict';

// The tools above a comparison tab, as IntelliJ IDEA and DataGrip have them, instead of the buttons of Code OSS in the tab strip. The tools
// are in desktop/workbench/rocketbrainCompareTab.ts and rocketbrainCompareTabConnect.ts; the diff editor of Code OSS gets the place below them.
module.exports = { files: [{
  sourcePath: 'src/vs/workbench/browser/parts/editor/textDiffEditor.ts',
  sourceSha256: '4cea2989521f08cb06dd173ff71508d34d6cafd992ca43362d805f17eec1af56',
  edits: [
    ["import { DiffEditorWidget } from '../../../../editor/browser/widget/diffEditor/diffEditorWidget.js';\n",
      "import { DiffEditorWidget } from '../../../../editor/browser/widget/diffEditor/diffEditorWidget.js';\nimport { comparisonSetting, withComparisonOptions } from '../../rocketbrainCompareTab.js';\nimport { CompareTab } from '../../rocketbrainCompareTabConnect.js';\n"],
    ['\tprivate diffEditorControl: IDiffEditor | undefined = undefined;\n', '\tprivate diffEditorControl: IDiffEditor | undefined = undefined;\n\tprivate compareTab: CompareTab | undefined = undefined;\n'],
    ['\t\tthis.diffEditorControl = this._register(this.instantiationService.createInstance(DiffEditorWidget, parent, configuration, {}));\n',
      '\t\tconst tab = this.compareTab = this._register(this.instantiationService.createInstance(CompareTab, parent, this));\n' +
      '\t\tthis.diffEditorControl = this._register(tab.services.createInstance(DiffEditorWidget, tab.content, configuration, {}));\n\t\ttab.connect(this.diffEditorControl);\n'],
    ['\t\t\tcontrol.setModel(vm);\n', '\t\t\tcontrol.setModel(vm);\n\t\t\tthis.compareTab?.open(input);\n'],
    ["\t\treturn e.affectsConfiguration(resource, 'diffEditor') || ", "\t\treturn e.affectsConfiguration(resource, comparisonSetting) || e.affectsConfiguration(resource, 'diffEditor') || "],
    ['\t\t(editorConfiguration as IDiffEditorOptions).accessibilityVerbose = verbose;\n\n\t\treturn editorConfiguration;\n', '\t\t(editorConfiguration as IDiffEditorOptions).accessibilityVerbose = verbose;\n\n\t\treturn withComparisonOptions(editorConfiguration, configuration);\n'],
    ['\t\t// Clear Model\n\t\tthis.diffEditorControl?.setModel(null);\n', '\t\t// Clear Model\n\t\tthis.diffEditorControl?.setModel(null);\n\t\tthis.compareTab?.open(undefined);\n'],
    ['\t\tthis.diffEditorControl?.layout(dimension);\n', '\t\tthis.diffEditorControl?.layout(this.compareTab?.inner(dimension) ?? dimension);\n'],
  ],
}] };
