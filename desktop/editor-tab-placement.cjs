'use strict';

const crypto = require('node:crypto');

const sourcePath = 'src/vs/workbench/browser/parts/editor/editorGroupView.ts';
const sourceSha256 = '0f98ed44f978911f0ee6070b98a94ea6feeea049b80e8d8b415cb0d62a88fd90';
const settingKey = 'rocketbrain.workbench.editorTabPlacement';

function replaceUnique(source, before, after) {
  const first = source.indexOf(before);
  if (first < 0 || source.indexOf(before, first + before.length) >= 0) {
    throw new Error('Pinned editor tab placement anchor is missing or repeated.');
  }
  return source.slice(0, first) + after + source.slice(first + before.length);
}

function patchSource(source) {
  let result = source.replaceAll('\r\n', '\n');
  const received = crypto.createHash('sha256').update(result).digest('hex');
  if (received !== sourceSha256) throw new Error(`Unexpected original ${sourcePath} (SHA-256 ${received}).`);
  result = replaceUnique(result,
    "import { IContextKeyService } from '../../../../platform/contextkey/common/contextkey.js';",
    "import { IContextKeyService } from '../../../../platform/contextkey/common/contextkey.js';\nimport { IConfigurationService } from '../../../../platform/configuration/common/configuration.js';");
  result = replaceUnique(result,
    '\t\tthis._register(this.groupsView.onDidChangeEditorPartOptions(e => this.onDidChangeEditorPartOptions(e)));',
    `\t\tthis._register(this.groupsView.onDidChangeEditorPartOptions(e => this.onDidChangeEditorPartOptions(e)));\n\t\tthis._register(this.tabPlacementConfiguration.onDidChangeConfiguration(e => {\n\t\t\tif (e.affectsConfiguration('${settingKey}')) {\n\t\t\t\tthis.relayout();\n\t\t\t}\n\t\t}));`);
  result = replaceUnique(result,
    '\tget titleHeight(): IEditorGroupTitleHeight {\n\t\treturn this.titleControl.getHeight();\n\t}',
    `\tprivate get tabPlacementConfiguration(): IConfigurationService {\n\t\treturn (this.groupsView as unknown as { configurationService: IConfigurationService }).configurationService;\n\t}\n\n\tprivate get tabsAtBottom(): boolean {\n\t\treturn this.groupsView.partOptions.showTabs === 'multiple' &&\n\t\t\tthis.tabPlacementConfiguration.getValue<string>('${settingKey}') === 'bottom';\n\t}\n\n\tget titleHeight(): IEditorGroupTitleHeight {\n\t\tconst height = this.titleControl.getHeight();\n\t\treturn this.tabsAtBottom ? { total: height.total, offset: 0 } : height;\n\t}`);
  result = replaceUnique(result,
    "\t\tthis.element.classList.toggle('max-height-478px', height <= 478);",
    "\t\tthis.element.classList.toggle('max-height-478px', height <= 478);\n\t\tconst tabsAtBottom = this.tabsAtBottom;\n\t\tthis.element.classList.toggle('tabs-bottom', tabsAtBottom);\n\t\t// Move only the title: reparenting an editor pane would discard its keyboard focus.\n\t\tconst titleNeedsMove = tabsAtBottom\n\t\t\t? this.titleContainer.nextElementSibling !== null\n\t\t\t: this.titleContainer.nextElementSibling !== this.editorContainer;\n\t\tif (titleNeedsMove) {\n\t\t\tconst activeElement = this.titleContainer.ownerDocument.activeElement as HTMLElement | null;\n\t\t\tconst focusedTitleElement = this.titleContainer.contains(activeElement) ? activeElement : undefined;\n\t\t\tif (tabsAtBottom) {\n\t\t\t\tthis.element.appendChild(this.titleContainer);\n\t\t\t} else {\n\t\t\t\tthis.element.insertBefore(this.titleContainer, this.editorContainer);\n\t\t\t}\n\t\t\tfocusedTitleElement?.focus();\n\t\t}");
  result = replaceUnique(result,
    'this.editorPane.layout({ width: contentWidth, height: editorHeight, top: top + titleControlSize.height, left });',
    'this.editorPane.layout({ width: contentWidth, height: editorHeight, top: top + (tabsAtBottom ? 0 : titleControlSize.height), left });');
  return result;
}

function patchCompiled(source) {
  let result = source;
  result = replaceUnique(result,
    'this._register(this.groupsView.onDidChangeEditorPartOptions(e=>this.onDidChangeEditorPartOptions(e))),this._register(this.groupsView.onDidVisibilityChange',
    `this._register(this.groupsView.onDidChangeEditorPartOptions(e=>this.onDidChangeEditorPartOptions(e))),this._register(this.groupsView.configurationService.onDidChangeConfiguration(e=>{e.affectsConfiguration("${settingKey}")&&this.relayout()})),this._register(this.groupsView.onDidVisibilityChange`);
  result = replaceUnique(result,
    'get titleHeight(){return this.titleControl.getHeight()}',
    `get tabsAtBottom(){return this.groupsView.partOptions.showTabs==="multiple"&&this.groupsView.configurationService.getValue("${settingKey}")==="bottom"}get titleHeight(){let e=this.titleControl.getHeight();return this.tabsAtBottom?{total:e.total,offset:0}:e}`);
  result = replaceUnique(result,
    'this.element.classList.toggle("max-height-478px",t<=478);let r=Math.max(0,e-this._contentRightInset);',
    'this.element.classList.toggle("max-height-478px",t<=478);let b=this.tabsAtBottom;this.element.classList.toggle("tabs-bottom",b);let m=b?this.titleContainer.nextElementSibling!==null:this.titleContainer.nextElementSibling!==this.editorContainer;if(m){let f=this.titleContainer.ownerDocument.activeElement,u=this.titleContainer.contains(f)?f:void 0;b?this.element.appendChild(this.titleContainer):this.element.insertBefore(this.titleContainer,this.editorContainer),u?.focus()}let r=Math.max(0,e-this._contentRightInset);');
  result = replaceUnique(result,
    'this.editorPane.layout({width:r,height:c,top:i+a.height,left:n})}setContentRightInset',
    'this.editorPane.layout({width:r,height:c,top:i+(b?0:a.height),left:n})}setContentRightInset');
  return result;
}

module.exports = { sourcePath, sourceSha256, settingKey, patchSource, patchCompiled };
