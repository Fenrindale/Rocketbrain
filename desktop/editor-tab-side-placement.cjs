'use strict';

const crypto = require('node:crypto');

const groupPath = 'src/vs/workbench/browser/parts/editor/editorGroupView.ts';
const groupSha256 = '45cbb382cffffa7e72f95d7b84118bb1d35cf57ff8d24aad425e80bfd8c3da21';
const tabsPath = 'src/vs/workbench/browser/parts/editor/multiEditorTabsControl.ts';
const tabsSha256 = '809fd239226d14a0605fc47f75ebc36971e32893d32d46ca3add4a2dec01ba93';
const titlePath = 'src/vs/workbench/browser/parts/editor/editorTitleControl.ts';
const titleSha256 = '5b53b9e249fa2b2bf5c4bbd42e47fcc0b6d74565bf2815fff4e432111aedf5f5';
const placementKey = 'rocketbrain.workbench.editorTabPlacement';
const widthKey = 'rocketbrain.workbench.editorSideTabWidth';

function replaceUnique(source, before, after) {
  const first = source.indexOf(before);
  if (first < 0 || source.indexOf(before, first + before.length) >= 0) {
    throw new Error('Pinned side-tab placement anchor is missing or repeated.');
  }
  return source.slice(0, first) + after + source.slice(first + before.length);
}

function verify(source, path, expected) {
  const normalized = source.replaceAll('\r\n', '\n');
  const received = crypto.createHash('sha256').update(normalized).digest('hex');
  if (received !== expected) throw new Error(`Unexpected original ${path} (SHA-256 ${received}).`);
  return normalized;
}

function patchSourceGroup(source) {
  let result = verify(source, groupPath, groupSha256);
  result = replaceUnique(result,
    `if (e.affectsConfiguration('${placementKey}')) {`,
    `if (e.affectsConfiguration('${placementKey}') || e.affectsConfiguration('${widthKey}')) {`);
  result = replaceUnique(result,
    `\tprivate get tabsAtBottom(): boolean {\n\t\treturn this.groupsView.partOptions.showTabs === 'multiple' &&\n\t\t\tthis.tabPlacementConfiguration.getValue<string>('${placementKey}') === 'bottom';\n\t}`,
    `\tprivate get tabsAtBottom(): boolean {\n\t\treturn this.groupsView.partOptions.showTabs === 'multiple' &&\n\t\t\tthis.tabPlacementConfiguration.getValue<string>('${placementKey}') === 'bottom';\n\t}\n\n\tprivate get tabsAtSide(): 'left' | 'right' | undefined {\n\t\tif (this.groupsView.partOptions.showTabs !== 'multiple') {\n\t\t\treturn undefined;\n\t\t}\n\t\tconst placement = this.tabPlacementConfiguration.getValue<string>('${placementKey}');\n\t\treturn placement === 'left' || placement === 'right' ? placement : undefined;\n\t}`);
  result = replaceUnique(result,
    '\t\treturn this.tabsAtBottom ? { total: height.total, offset: 0 } : height;',
    '\t\treturn this.tabsAtSide ? { total: 0, offset: 0 } : this.tabsAtBottom ? { total: height.total, offset: 0 } : height;');
  result = replaceUnique(result,
    "\t\tthis.element.classList.toggle('tabs-bottom', tabsAtBottom);",
    "\t\tthis.element.classList.toggle('tabs-bottom', tabsAtBottom);\n\t\tconst tabsAtSide = this.tabsAtSide;\n\t\tthis.element.classList.toggle('tabs-left', tabsAtSide === 'left');\n\t\tthis.element.classList.toggle('tabs-right', tabsAtSide === 'right');");
  result = replaceUnique(result,
    '\t\tconst contentWidth = Math.max(0, width - this._contentRightInset);',
    `\t\tif (tabsAtSide) {\n\t\t\tconst rawWidth = this.tabPlacementConfiguration.getValue<number>('${widthKey}');\n\t\t\tconst preferredWidth = Math.min(480, Math.max(120, Number(rawWidth) || 220));\n\t\t\tconst titleWidth = Math.min(preferredWidth, Math.max(0, width - this.editorPane.minimumWidth));\n\t\t\tconst editorWidth = Math.max(0, width - this._contentRightInset - titleWidth);\n\t\t\tthis.titleContainer.style.width = \`\${titleWidth}px\`;\n\t\t\tthis.titleContainer.style.height = \`\${height}px\`;\n\t\t\tthis.editorContainer.style.marginLeft = tabsAtSide === 'left' ? \`\${titleWidth}px\` : '';\n\t\t\tthis.titleControl.layout({\n\t\t\t\tcontainer: new Dimension(titleWidth, height),\n\t\t\t\tavailable: new Dimension(titleWidth, height)\n\t\t\t}, titleWidth);\n\t\t\tthis.progressBar.getContainer().style.top = '0px';\n\t\t\tthis.editorContainer.style.width = \`\${editorWidth}px\`;\n\t\t\tthis.editorContainer.style.height = \`\${height}px\`;\n\t\t\tthis.editorPane.layout({ width: editorWidth, height, top, left: left + (tabsAtSide === 'left' ? titleWidth : 0) });\n\t\t\treturn;\n\t\t}\n\t\tthis.titleContainer.style.removeProperty('width');\n\t\tthis.titleContainer.style.removeProperty('height');\n\t\tthis.editorContainer.style.removeProperty('margin-left');\n\n\t\tconst contentWidth = Math.max(0, width - this._contentRightInset);`);
  result = replaceUnique(result,
    '\trelayout(): void {\n\t\tif (this.lastLayout) {',
    `\trelayout(): void {\n\t\tif (this.lastLayout) {\n\t\t\tconst side = this.tabsAtSide;\n\t\t\tconst wasSide = this.element.classList.contains('tabs-left') || this.element.classList.contains('tabs-right');\n\t\t\tif (Boolean(side) !== wasSide) {\n\t\t\t\t// A new scrollbar axis requires a new native tab control, not a rotated list.\n\t\t\t\tconst focus = this.captureTabPlacementFocus();\n\t\t\t\tthis.element.classList.toggle('tabs-left', side === 'left');\n\t\t\t\tthis.element.classList.toggle('tabs-right', side === 'right');\n\t\t\t\tconst options = this.groupsView.partOptions;\n\t\t\t\tthis.titleControl.updateOptions({ ...options, showTabs: options.showTabs === 'multiple' ? 'none' : 'multiple' }, options);\n\t\t\t\tthis.titleControl.openEditors(this.model.getEditors(EditorsOrder.SEQUENTIAL));\n\t\t\t\tthis.restoreTabPlacementFocus(focus);\n\t\t\t}\n`);
  result = replaceUnique(result, '\trelayout(): void {', `\tprivate captureTabPlacementFocus(): { selector: string; regionIndex: number; itemIndex: number; aria: string | null; title: string | null } | undefined {\n\t\tconst active = this.titleContainer.ownerDocument.activeElement as HTMLElement | null;\n\t\tif (!active || !this.titleContainer.contains(active)) { return undefined; }\n\t\tconst region = active.closest<HTMLElement>('[role="tab"], .breadcrumbs-below-tabs, .editor-group-header-actions');\n\t\tif (!region) { return undefined; }\n\t\tconst selector = region.matches('[role="tab"]') ? '[role="tab"]'\n\t\t\t: region.matches('.breadcrumbs-below-tabs') ? '.breadcrumbs-below-tabs' : '.editor-group-header-actions';\n\t\tconst regionIndex = Array.from(this.titleContainer.querySelectorAll<HTMLElement>(selector)).indexOf(region);\n\t\tif (regionIndex < 0) { return undefined; }\n\t\tconst items = Array.from(region.querySelectorAll<HTMLElement>('[tabindex], button, [role="button"], a[href]'));\n\t\treturn { selector, regionIndex, itemIndex: active === region ? -1 : items.indexOf(active),\n\t\t\taria: active.getAttribute('aria-label'), title: active.getAttribute('title') };\n\t}\n\n\tprivate restoreTabPlacementFocus(snapshot: { selector: string; regionIndex: number; itemIndex: number; aria: string | null; title: string | null } | undefined): void {\n\t\tif (!snapshot) { return; }\n\t\tconst regions = this.titleContainer.querySelectorAll<HTMLElement>(snapshot.selector);\n\t\tconst region = regions[snapshot.regionIndex] ?? regions[0];\n\t\tif (!region) { return; }\n\t\tconst items = Array.from(region.querySelectorAll<HTMLElement>('[tabindex], button, [role="button"], a[href]'));\n\t\tconst labelled = items.find(item => snapshot.aria && item.getAttribute('aria-label') === snapshot.aria)\n\t\t\t?? items.find(item => snapshot.title && item.getAttribute('title') === snapshot.title);\n\t\tconst target = snapshot.itemIndex < 0 ? region : labelled ?? items[snapshot.itemIndex] ?? items[0] ?? region;\n\t\ttarget.focus();\n\t\tif (this.titleContainer.ownerDocument.activeElement !== target && snapshot.selector === '[role="tab"]') {\n\t\t\tthis.titleContainer.querySelector<HTMLElement>('[role="tab"][tabindex="0"]')?.focus();\n\t\t}\n\t}\n\n\trelayout(): void {`);
  result = replaceUnique(result,
    `active.closest<HTMLElement>('[role="tab"], .breadcrumbs-below-tabs, .editor-group-header-actions')`,
    `active.closest<HTMLElement>('[role="tab"], .breadcrumbs-below-tabs, .editor-group-header-actions, .editor-toolbars')`);
  result = replaceUnique(result,
    `: region.matches('.breadcrumbs-below-tabs') ? '.breadcrumbs-below-tabs' : '.editor-group-header-actions';`,
    `: region.matches('.breadcrumbs-below-tabs') ? '.breadcrumbs-below-tabs'\n\t\t\t: region.matches('.editor-toolbars') ? '.editor-toolbars' : '.editor-group-header-actions';`);
  return result;
}

function patchSourceTitle(source) {
  let result = verify(source, titlePath, titleSha256);
  result = replaceUnique(result,
    'tabsControlType = this.groupsView.partOptions.pinnedTabsOnSeparateRow ? MultiRowEditorControl : MultiEditorTabsControl;',
    `tabsControlType = this.groupsView.partOptions.pinnedTabsOnSeparateRow &&\n\t\t\t\t\t!['left', 'right'].includes((this.groupsView as unknown as { configurationService: { getValue<T>(key: string): T } }).configurationService.getValue<string>('${placementKey}'))\n\t\t\t\t\t? MultiRowEditorControl : MultiEditorTabsControl;`);
  return result;
}

/** Code OSS tells tabs of one name apart by their folders. The folder of a query console is the id of its data source, which says nothing to the user: only a folder made inside it counts. */
const tabFolder = `// Rocketbrain: the folder that tells tabs of one name apart. That of a query console bears the id of its data source and is left out.
function rocketbrainTabFolder(editor: EditorInput, verbosity?: Verbosity): string | undefined {
	const own = /\\/query-consoles\\/[\\da-f]{8}(?:-[\\da-f]{4}){3}-[\\da-f]{12}\\/(?:(.*)\\/)?[^/]*$/i.exec(editor.resource?.path ?? '');
	return own ? own[1] : editor.getDescription(verbosity);
}

`;

function patchTabFolders(source) {
  let result = replaceUnique(source, 'interface IEditorInputLabel {\n', tabFolder + 'interface IEditorInputLabel {\n');
  result = replaceUnique(result, 'description: editor.getDescription(verbosity),', 'description: rocketbrainTabFolder(editor, verbosity),');
  result = replaceUnique(result, 'duplicateLabels.map(({ editor }) => editor.getDescription(Verbosity.LONG));', 'duplicateLabels.map(({ editor }) => rocketbrainTabFolder(editor, Verbosity.LONG));');
  return replaceUnique(result, 'duplicateLabel.description = duplicateLabel.editor.getDescription(Verbosity.LONG);', 'duplicateLabel.description = rocketbrainTabFolder(duplicateLabel.editor, Verbosity.LONG);');
}

function patchSourceTabs(source) {
  let result = patchTabFolders(verify(source, tabsPath, tabsSha256));
  result = replaceUnique(result,
    "import { ScrollbarVisibility } from '../../../../base/common/scrollable.js';",
    "import { ScrollbarVisibility } from '../../../../base/common/scrollable.js';\nimport { IConfigurationService } from '../../../../platform/configuration/common/configuration.js';");
  result = replaceUnique(result,
    "\t\tthis._register(Gesture.addTarget(this.tabsContainer));",
    "\t\tthis.tabsContainer.setAttribute('aria-orientation', this.tabsAreVertical ? 'vertical' : 'horizontal');\n\t\tthis._register(Gesture.addTarget(this.tabsContainer));");
  result = replaceUnique(result,
    '\tprivate get tabCount(): number {',
    `\tprivate get tabsAreVertical(): boolean {\n\t\tconst placement = (this.groupsView as unknown as { configurationService: IConfigurationService }).configurationService.getValue<string>('${placementKey}');\n\t\treturn this.groupsView.partOptions.showTabs === 'multiple' && (placement === 'left' || placement === 'right');\n\t}\n\n\tprivate get tabCount(): number {`);
  result = replaceUnique(result,
    `\t\t\thorizontal: this.getTabsScrollbarVisibility(),\n\t\t\thorizontalScrollbarSize: this.getTabsScrollbarSizing(),\n\t\t\tvertical: ScrollbarVisibility.Hidden,\n\t\t\tscrollYToX: true,`,
    `\t\t\thorizontal: this.tabsAreVertical ? ScrollbarVisibility.Hidden : this.getTabsScrollbarVisibility(),\n\t\t\thorizontalScrollbarSize: this.getTabsScrollbarSizing(),\n\t\t\tvertical: this.tabsAreVertical ? this.getTabsScrollbarVisibility() : ScrollbarVisibility.Hidden,\n\t\t\tverticalScrollbarSize: this.getTabsScrollbarSizing(),\n\t\t\tscrollYToX: !this.tabsAreVertical,`);
  result = replaceUnique(result,
    `\t\t\tif (e.scrollLeftChanged) {\n\t\t\t\tscrollable.scrollLeft = e.scrollLeft;\n\t\t\t\tthis.updateConnectedTabClipping(e.scrollLeft);\n\t\t\t}`,
    `\t\t\tif (this.tabsAreVertical) {\n\t\t\t\tif (e.scrollTopChanged) { scrollable.scrollTop = e.scrollTop; }\n\t\t\t} else if (e.scrollLeftChanged) {\n\t\t\t\tscrollable.scrollLeft = e.scrollLeft;\n\t\t\t\tthis.updateConnectedTabClipping(e.scrollLeft);\n\t\t\t}`);
  result = replaceUnique(result,
    `\t\t\thorizontalScrollbarSize: this.getTabsScrollbarSizing()\n\t\t});`,
    `\t\t\t...(this.tabsAreVertical ? { verticalScrollbarSize: this.getTabsScrollbarSizing() } : { horizontalScrollbarSize: this.getTabsScrollbarSizing() })\n\t\t});`);
  result = replaceUnique(result,
    `\t\t\thorizontal: this.getTabsScrollbarVisibility()\n\t\t});`,
    `\t\t\t...(this.tabsAreVertical ? { vertical: this.getTabsScrollbarVisibility() } : { horizontal: this.getTabsScrollbarVisibility() })\n\t\t});`);
  result = replaceUnique(result,
    `\t\t\t\t\tscrollLeft: tabsContainer.scrollLeft // during DND the container gets scrolled so we need to update the custom scrollbar\n\t\t\t\t});\n\t\t\t\tthis.updateConnectedTabClipping(tabsContainer.scrollLeft);`,
    `\t\t\t\t\t...(this.tabsAreVertical ? { scrollTop: tabsContainer.scrollTop } : { scrollLeft: tabsContainer.scrollLeft })\n\t\t\t\t});\n\t\t\t\tif (!this.tabsAreVertical) { this.updateConnectedTabClipping(tabsContainer.scrollLeft); }`);
  result = replaceUnique(result,
    `\t\t\ttabsScrollbar.setScrollPosition({ scrollLeft: tabsScrollbar.getScrollPosition().scrollLeft - e.translationX });`,
    `\t\t\ttabsScrollbar.setScrollPosition(this.tabsAreVertical\n\t\t\t\t? { scrollTop: tabsScrollbar.getScrollPosition().scrollTop - e.translationY }\n\t\t\t\t: { scrollLeft: tabsScrollbar.getScrollPosition().scrollLeft - e.translationX });`);
  result = replaceUnique(result,
    `\t\t\telse if ([KeyCode.LeftArrow, KeyCode.RightArrow, KeyCode.UpArrow, KeyCode.DownArrow, KeyCode.Home, KeyCode.End].some(kb => event.equals(kb))) {`,
    `\t\t\telse if ((this.tabsAreVertical ? [KeyCode.UpArrow, KeyCode.DownArrow, KeyCode.Home, KeyCode.End]\n\t\t\t\t: [KeyCode.LeftArrow, KeyCode.RightArrow, KeyCode.UpArrow, KeyCode.DownArrow, KeyCode.Home, KeyCode.End]).some(kb => event.equals(kb))) {`);
  result = replaceUnique(result,
    `\t\t\ttabsScrollbar.setScrollPosition({\n\t\t\t\tscrollLeft: tabsContainer.scrollLeft\n\t\t\t});`,
    `\t\t\ttabsScrollbar.setScrollPosition(this.tabsAreVertical\n\t\t\t\t? { scrollTop: tabsContainer.scrollTop } : { scrollLeft: tabsContainer.scrollLeft });`);
  result = replaceUnique(result,
    `\t\tconst offsetXRelativeToParent = e.clientX - rect.left;\n\n\t\treturn offsetXRelativeToParent <= rect.width / 2 ? 'left' : 'right';`,
    `\t\tconst offset = this.tabsAreVertical ? e.clientY - rect.top : e.clientX - rect.left;\n\t\tconst size = this.tabsAreVertical ? rect.height : rect.width;\n\n\t\treturn offset <= size / 2 ? 'left' : 'right';`);
  result = replaceUnique(result,
    `\t\tconst connected = Boolean(this.parent.closest(CONNECTED_EDITOR_TABS_SELECTOR));`,
    `\t\tif (this.tabsAreVertical) {\n\t\t\tthis.doLayoutVerticalTabs(options);\n\t\t\treturn;\n\t\t}\n\t\tconst connected = Boolean(this.parent.closest(CONNECTED_EDITOR_TABS_SELECTOR));`);
  result = replaceUnique(result,
    '\tprivate doLayoutTabsWrapping(dimensions: IEditorTitleControlDimensions, forceTabsWrapMultiLine?: boolean): boolean {',
    `\tprivate doLayoutVerticalTabs(options?: IMultiEditorTabsControlLayoutOptions): void {\n\t\tconst [tabsContainer, tabsScrollbar] = assertReturnsAllDefined(this.tabsContainer, this.tabsScrollbar);\n\t\tthis.tabsAndActionsContainer?.classList.remove('wrapping');\n\t\ttabsContainer.classList.add('disable-sticky-tabs');\n\t\tif (this.stickyTabsBackground) { this.stickyTabsBackground.style.width = '0px'; }\n\t\tthis.clearConnectedTabClipping();\n\t\tconst visibleHeight = tabsContainer.clientHeight;\n\t\tconst contentHeight = tabsContainer.scrollHeight;\n\t\tconst previous = tabsScrollbar.getScrollDimensions();\n\t\ttabsScrollbar.setScrollDimensions({\n\t\t\twidth: tabsContainer.clientWidth, scrollWidth: tabsContainer.clientWidth,\n\t\t\theight: visibleHeight, scrollHeight: contentHeight\n\t\t});\n\t\tconst active = this.tabsModel.activeEditor ? this.getTabAndIndex(this.tabsModel.activeEditor)?.[0] : undefined;\n\t\tif (!active || this.blockRevealActiveTab) { this.blockRevealActiveTab = false; return; }\n\t\tif (previous.height === visibleHeight && previous.scrollHeight === contentHeight && !options?.forceRevealActiveTab) { return; }\n\t\tconst scrollTop = tabsScrollbar.getScrollPosition().scrollTop;\n\t\tconst tabTop = active.offsetTop;\n\t\tconst tabBottom = tabTop + active.offsetHeight;\n\t\tif (tabBottom > scrollTop + visibleHeight) {\n\t\t\ttabsScrollbar.setScrollPosition({ scrollTop: tabBottom - visibleHeight });\n\t\t} else if (tabTop < scrollTop) {\n\t\t\ttabsScrollbar.setScrollPosition({ scrollTop: tabTop });\n\t\t}\n\t}\n\n\tprivate doLayoutTabsWrapping(dimensions: IEditorTitleControlDimensions, forceTabsWrapMultiLine?: boolean): boolean {`);
  result = replaceUnique(result,
    "\t\tthis.tabsAndActionsContainer?.classList.remove('wrapping');\n\t\ttabsContainer.classList.add('disable-sticky-tabs');",
    "\t\tconst hadConnectedLabels = this.connectedTabLabels;\n\t\tthis.connectedTabLabels = false;\n\t\tthis.parent.classList.remove('connected-tabs-labels', 'connected-tabs-wrapping');\n\t\tthis.tabsAndActionsContainer?.classList.remove('wrapping', 'connected-tab-upper-bar');\n\t\tthis.tabsAndActionsContainer?.classList.toggle('has-add-tab', Boolean(this.addTabContainer && !this.addTabContainer.classList.contains('hidden')));\n\t\tthis.forEachTab((editor, index, tab, widget, label) => {\n\t\t\ttab.classList.toggle('last-tab', index === this.tabsModel.count - 1);\n\t\t\ttab.classList.remove('connected-tab-last', 'connected-tab-upper-row', 'connected-tab-top-row', 'last-in-row');\n\t\t\tif (hadConnectedLabels) { this.redrawTabLabel(editor, index, tab, widget, label); }\n\t\t\ttab.style.removeProperty('--tab-sizing-fit-width');\n\t\t});\n\t\ttabsContainer.classList.add('disable-sticky-tabs');");
  return result;
}

function patchCompiled(source) {
  let result = source;
  const classAnchor = 'mI=I([m(6,W),m(7,ne),m(8,He),m(9,Te),m(10,Fe),m(11,vi),m(12,nt),m(13,yn),m(14,le),m(15,gs),m(16,Et),m(17,ce),m(18,sc),m(19,mi),m(20,yt),m(21,Ce),m(22,ye)],mI);';
  let hook = `(()=>{
    const side=instance=>{if(instance.groupsView.partOptions.showTabs!=="multiple")return;const value=instance.groupsView.configurationService.getValue("${placementKey}");return value==="left"||value==="right"?value:void 0};
    const vertical=instance=>Boolean(side(instance));
    Object.defineProperty(oC.prototype,"tabsAreVertical",{get(){return vertical(this)},configurable:true});
    const originalCreate=oC.prototype.create;
    oC.prototype.create=function(parent){const result=originalCreate.call(this,parent);this.tabsContainer?.setAttribute("aria-orientation",vertical(this)?"vertical":"horizontal");return result};
    oC.prototype.createTabsScrollbar=function(scrollable){const isVertical=vertical(this),visibility=this.getTabsScrollbarVisibility(),size=this.getTabsScrollbarSizing();const bar=this._register(new Gce(scrollable,{horizontal:isVertical?2:visibility,horizontalScrollbarSize:size,vertical:isVertical?visibility:2,verticalScrollbarSize:size,scrollYToX:!isVertical,useShadows:false}));this._register(bar.onScroll(event=>{if(isVertical){if(event.scrollTopChanged)scrollable.scrollTop=event.scrollTop}else if(event.scrollLeftChanged){scrollable.scrollLeft=event.scrollLeft;this.updateConnectedTabClipping(event.scrollLeft)}}));return bar};
    oC.prototype.updateTabsScrollbarSizing=function(){this.tabsScrollbar?.updateOptions(vertical(this)?{verticalScrollbarSize:this.getTabsScrollbarSizing()}:{horizontalScrollbarSize:this.getTabsScrollbarSizing()})};
    oC.prototype.updateTabsScrollbarVisibility=function(){this.tabsScrollbar?.updateOptions(vertical(this)?{vertical:this.getTabsScrollbarVisibility()}:{horizontal:this.getTabsScrollbarVisibility()})};
    oC.prototype.doVerticalBookkeeping=function(){const hadConnectedLabels=this.connectedTabLabels;this.connectedTabLabels=false;this.parent.classList.remove("connected-tabs-labels","connected-tabs-wrapping");this.tabsAndActionsContainer?.classList.remove("wrapping","connected-tab-upper-bar");this.tabsAndActionsContainer?.classList.toggle("has-add-tab",!!(this.addTabContainer&&!this.addTabContainer.classList.contains("hidden")));this.forEachTab((editor,index,tab,widget,label)=>{tab.classList.toggle("last-tab",index===this.tabsModel.count-1);tab.classList.remove("connected-tab-last","connected-tab-upper-row","connected-tab-top-row","last-in-row");if(hadConnectedLabels)this.redrawTabLabel(editor,index,tab,widget,label);tab.style.removeProperty("--tab-sizing-fit-width")})};
    const originalTabsLayout=oC.prototype.doLayoutTabs;
    oC.prototype.doLayoutTabs=function(dimensions,options){if(!vertical(this))return originalTabsLayout.call(this,dimensions,options);this.tabsAndActionsContainer?.classList.remove("wrapping");const tabs=this.tabsContainer,bar=this.tabsScrollbar;if(!tabs||!bar)return;tabs.classList.add("disable-sticky-tabs");this.stickyTabsBackground.style.width="0px";this.clearConnectedTabClipping();const visible=tabs.clientHeight,content=tabs.scrollHeight,previous=bar.getScrollDimensions();bar.setScrollDimensions({width:tabs.clientWidth,scrollWidth:tabs.clientWidth,height:visible,scrollHeight:content});const active=this.tabsModel.activeEditor?this.getTabAndIndex(this.tabsModel.activeEditor)?.[0]:void 0;if(!active||this.blockRevealActiveTab){this.blockRevealActiveTab=false;return}if(previous.height===visible&&previous.scrollHeight===content&&!options?.forceRevealActiveTab)return;const position=bar.getScrollPosition().scrollTop,top=active.offsetTop,bottom=top+active.offsetHeight;if(bottom>position+visible)bar.setScrollPosition({scrollTop:bottom-visible});else if(top<position)bar.setScrollPosition({scrollTop:top})};
    const originalDragLocation=oC.prototype.getTabDragOverLocation;
    oC.prototype.getTabDragOverLocation=function(event,tab){if(!vertical(this))return originalDragLocation.call(this,event,tab);const rect=tab.getBoundingClientRect();return event.clientY-rect.top<=rect.height/2?"left":"right"};
    const originalCreateTabs=C4e.prototype.createEditorTabsControl;
    C4e.prototype.createEditorTabsControl=function(){if(this.groupsView.partOptions.showTabs!=="multiple"||!vertical(this))return originalCreateTabs.call(this);const control=this.instantiationService.createInstance(oC,this.parent,this.editorPartsView,this.groupsView,this.groupView,this.model,this.menuIds,this.showHeader,this.useModernUITabs);return this.editorTabsControlDisposable.add(control)};
    const originalTitleHeight=Object.getOwnPropertyDescriptor(mI.prototype,"titleHeight").get;
    Object.defineProperty(mI.prototype,"titleHeight",{get(){return side(this)?{total:0,offset:0}:originalTitleHeight.call(this)},configurable:true});
    const originalGroupLayout=mI.prototype.layout;
    mI.prototype.layout=function(width,height,top,left){const place=side(this);if(!place){this.element.classList.remove("tabs-left","tabs-right");this.titleContainer.style.removeProperty("width");this.titleContainer.style.removeProperty("height");this.editorContainer.style.removeProperty("margin-left");return originalGroupLayout.call(this,width,height,top,left)}this.lastLayout={width,height,top,left};this.element.classList.toggle("max-height-478px",height<=478);this.element.classList.remove("tabs-bottom");this.element.classList.toggle("tabs-left",place==="left");this.element.classList.toggle("tabs-right",place==="right");if(this.titleContainer.nextElementSibling!==this.editorContainer){const active=this.titleContainer.ownerDocument.activeElement,focused=this.titleContainer.contains(active)?active:void 0;this.element.insertBefore(this.titleContainer,this.editorContainer);focused?.focus()}const rawWidth=this.groupsView.configurationService.getValue("${widthKey}"),preferred=Math.min(480,Math.max(120,Number(rawWidth)||220)),titleWidth=Math.min(preferred,Math.max(0,width-this.editorPane.minimumWidth)),editorWidth=Math.max(0,width-this._contentRightInset-titleWidth);this.titleContainer.style.width=titleWidth+"px";this.titleContainer.style.height=height+"px";this.editorContainer.style.marginLeft=place==="left"?titleWidth+"px":"";this.titleControl.layout({container:new Pi(titleWidth,height),available:new Pi(titleWidth,height)},titleWidth);this.progressBar.getContainer().style.top="0px";this.editorContainer.style.width=editorWidth+"px";this.editorContainer.style.height=height+"px";this.editorPane.layout({width:editorWidth,height,top,left:left+(place==="left"?titleWidth:0)})};
    const captureTitleFocus=title=>{const active=title.ownerDocument.activeElement;if(!active||!title.contains(active))return;const region=active.closest('[role="tab"], .breadcrumbs-below-tabs, .editor-group-header-actions, .editor-toolbars');if(!region)return;const selector=region.matches('[role="tab"]')?'[role="tab"]':region.matches('.breadcrumbs-below-tabs')?'.breadcrumbs-below-tabs':region.matches('.editor-toolbars')?'.editor-toolbars':'.editor-group-header-actions';const regionIndex=Array.from(title.querySelectorAll(selector)).indexOf(region);if(regionIndex<0)return;const items=Array.from(region.querySelectorAll('[tabindex], button, [role="button"], a[href]'));return{selector,regionIndex,itemIndex:active===region?-1:items.indexOf(active),aria:active.getAttribute('aria-label'),title:active.getAttribute('title')}};
    const restoreTitleFocus=(title,snapshot)=>{if(!snapshot)return;const regions=title.querySelectorAll(snapshot.selector),region=regions[snapshot.regionIndex]??regions[0];if(!region)return;const items=Array.from(region.querySelectorAll('[tabindex], button, [role="button"], a[href]'));const labelled=items.find(item=>snapshot.aria&&item.getAttribute('aria-label')===snapshot.aria)??items.find(item=>snapshot.title&&item.getAttribute('title')===snapshot.title);const target=snapshot.itemIndex<0?region:labelled??items[snapshot.itemIndex]??items[0]??region;target.focus();if(title.ownerDocument.activeElement!==target&&snapshot.selector==='[role="tab"]')title.querySelector('[role="tab"][tabindex="0"]')?.focus()};
    const originalRelayout=mI.prototype.relayout;
    mI.prototype.relayout=function(){if(this.lastLayout){const place=side(this),wasSide=this.element.classList.contains("tabs-left")||this.element.classList.contains("tabs-right");if(Boolean(place)!==wasSide){const focus=captureTitleFocus(this.titleContainer);this.element.classList.toggle("tabs-left",place==="left");this.element.classList.toggle("tabs-right",place==="right");const options=this.groupsView.partOptions;this.titleControl.updateOptions({...options,showTabs:options.showTabs==="multiple"?"none":"multiple"},options);this.titleControl.openEditors(this.model.getEditors(1));restoreTitleFocus(this.titleContainer,focus)}}return originalRelayout.call(this)};
    const originalRegister=mI.prototype.registerListeners;
    mI.prototype.registerListeners=function(){originalRegister.call(this);this._register(this.groupsView.configurationService.onDidChangeConfiguration(event=>{if(event.affectsConfiguration("${widthKey}"))this.relayout()}))};
  })();`;
  hook = replaceUnique(hook,
    'this.tabsAndActionsContainer?.classList.remove("wrapping");const tabs=',
    'this.doVerticalBookkeeping();this.tabsAndActionsContainer?.classList.remove("wrapping");const tabs=');
  result = replaceUnique(result, classAnchor, classAnchor + hook);
  result = replaceUnique(result,
    't.setScrollPosition({scrollLeft:e.scrollLeft}),this.updateConnectedTabClipping(e.scrollLeft)',
    't.setScrollPosition(this.tabsAreVertical?{scrollTop:e.scrollTop}:{scrollLeft:e.scrollLeft}),this.tabsAreVertical||this.updateConnectedTabClipping(e.scrollLeft)');
  result = replaceUnique(result,
    'n.setScrollPosition({scrollLeft:n.getScrollPosition().scrollLeft-p.translationX})',
    'n.setScrollPosition(this.tabsAreVertical?{scrollTop:n.getScrollPosition().scrollTop-p.translationY}:{scrollLeft:n.getScrollPosition().scrollLeft-p.translationX})');
  result = replaceUnique(result,
    'else if([15,17,16,18,14,13].some(f=>h.equals(f)))',
    'else if((this.tabsAreVertical?[16,18,14,13]:[15,17,16,18,14,13]).some(f=>h.equals(f)))');
  result = replaceUnique(result,
    'n.setScrollPosition({scrollLeft:i.scrollLeft})}));for(let p of[or.Tap,ae.DBLCLICK])',
    'n.setScrollPosition(this.tabsAreVertical?{scrollTop:i.scrollTop}:{scrollLeft:i.scrollLeft})}));for(let p of[or.Tap,ae.DBLCLICK])');
  return result;
}

module.exports = { groupPath, tabsPath, titlePath, placementKey, widthKey, tabFolder,
  patchSourceGroup, patchSourceTabs, patchSourceTitle, patchCompiled };
