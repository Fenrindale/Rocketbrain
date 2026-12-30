'use strict';

// Editor > General > Editor Tabs: Show file extension, Show directory for non-unique file names, Mark modified and Show full path on
// mouse hover. The rules are in rocketbrainTabText.ts; this patch lets the Code OSS control of the tabs ask there. It runs after the
// other patches of the same file (editor-tab-side-placement.cjs, file-color-rows.cjs). Code OSS would put the whole paths behind files of
// one name, so its own shortening is left to the tabs that always have a text there.

function replaceUnique(source, before, after) {
  const first = source.indexOf(before);
  if (first < 0 || source.indexOf(before, first + before.length) >= 0) throw new Error(`The anchor of the tab text is missing or repeated: ${before.trim().slice(0, 60)}`);
  return source.slice(0, first) + after + source.slice(first + before.length);
}

const configuration = '(this.groupsView as unknown as { configurationService: IConfigurationService }).configurationService';

function patchTabText(source) {
  const configurationImport = "import { IConfigurationService } from '../../../../platform/configuration/common/configuration.js';";
  let result = replaceUnique(source, configurationImport,
    `${configurationImport}\nimport { affectsTabText, noTabTip, onTabTips, tabFileName, tabTextOptions, tabTip, writeTabTexts } from '../../rocketbrainTabText.js';\nimport type { TabTextOptions } from '../../rocketbrainTabText.js';`);
  result = replaceUnique(result, '\tprivate get tabsAreVertical(): boolean {',
    `\tprivate get rocketbrainTabOptions(): TabTextOptions {\n\t\treturn tabTextOptions(key => ${configuration}.getValue(key));\n\t}\n\n\tprivate get tabsAreVertical(): boolean {`);
  const orientation = "\t\tthis.tabsContainer.setAttribute('aria-orientation', this.tabsAreVertical ? 'vertical' : 'horizontal');\n";
  result = replaceUnique(result, orientation,
    `${orientation}\t\tthis._register(${configuration}.onDidChangeConfiguration(event => {\n\t\t\tif (affectsTabText(event)) {\n\t\t\t\tthis.computeTabLabels();\n\t\t\t\tthis.redraw();\n\t\t\t}\n\t\t}));\n\t\tthis._register(onTabTips(() => this.redraw()));\n`);
  result = replaceUnique(result, '\t\tif (shortenDuplicates) {\n\t\t\tthis.shortenTabLabels(labels);',
    '\t\tif (shortenDuplicates) {\n\t\t\twriteTabTexts(labels, labels.map(label => tabFileName(label.editor)), this.rocketbrainTabOptions);\n\t\t\tthis.shortenTabLabels(labels.filter(label => label.forceDescription));');
  result = replaceUnique(result, '\t\t\t\ttitle: this.getHoverTitle(editor),', "\t\t\t\ttitle: this.rocketbrainTabOptions.path ? tabTip(editor) ?? this.getHoverTitle(editor) : noTabTip,");
  return replaceUnique(result, "\t\t\ttabContainer.classList.add('dirty');", "\t\t\ttabContainer.classList.add('dirty');\n\t\t\ttabContainer.classList.toggle('rb-mark-modified', this.rocketbrainTabOptions.modified);");
}

module.exports = { patchTabText };
