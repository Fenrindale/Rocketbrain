'use strict';

// Editor > General > Breadcrumbs as in IntelliJ IDEA and DataGrip: the breadcrumbs row shows only in editors whose language is
// checked on that page (none is by default), and it sits under the editor while Bottom is chosen. A row that holds the SQL
// console toolbar, the HTTP request toolbar (34 px high) or the DDL toolbar stays above the editor whatever is chosen. Applied after db-ddl-toolbar-row.cjs.

const { sourcePath, sourceSha256, patchSource: patchDdlRowSource } = require('./db-ddl-toolbar-row.cjs');

function replaceOnce(source, before, after) {
  const first = source.indexOf(before);
  if (first < 0 || source.indexOf(before, first + before.length) >= 0) {
    throw Error('Pinned breadcrumbs anchor is missing or repeated.');
  }
  return source.slice(0, first) + after + source.slice(first + before.length);
}

function patchBody(original) {
  let text = original;
  text = replaceOnce(text, "import { BreadcrumbsControl, BreadcrumbsControlFactory } from './breadcrumbsControl.js';\n", [
    "import { BreadcrumbsControl, BreadcrumbsControlFactory } from './breadcrumbsControl.js';",
    "import { isCodeEditor } from '../../../../editor/browser/editorBrowser.js';",
    "import { IConfigurationService } from '../../../../platform/configuration/common/configuration.js';",
    '',
  ].join('\n'));
  text = replaceOnce(text, '\tprivate visible = false;\n', [
    '\tprivate visible = false;',
    '\tprivate rbBreadcrumbsHome: HTMLElement | undefined;',
    '\tprivate rbConfiguration: IConfigurationService | undefined;',
    '\tprivate rbConsoleRow = 0;',
    '\tprivate rbWatched: unknown;',
    '\tprivate readonly rbEditor = this._register(new MutableDisposable<DisposableStore>());',
    '',
  ].join('\n'));
  text = replaceOnce(text,
    '\t\treturn this.breadcrumbsControl?.isHidden() === false ? BreadcrumbsControl.HEIGHT : 0;',
    '\t\treturn this.rbConsoleRow || (this.breadcrumbsVisible ? BreadcrumbsControl.HEIGHT : 0);');
  text = replaceOnce(text, '\t\t\tthis.updateBreadcrumbsVisibility(false);\n\t\t}\n', [
    '\t\t\tthis.rbBreadcrumbsHome = breadcrumbsParent;',
    '\t\t\tthis.rbConfiguration = this.instantiationService.invokeFunction(accessor => accessor.get(IConfigurationService));',
    '\t\t\tthis._register(this.rbConfiguration.onDidChangeConfiguration(() => this.rbRefresh()));',
    '\t\t\tthis._register(this.groupView.onDidActiveEditorChange(() => { this.rbWatchEditor(); this.rbRefresh(); }));',
    '\t\t\tconst rbRow = this.breadcrumbsContainer;',
    '\t\t\tconst rbRows = new MutationObserver(() => {',
    "\t\t\t\tconst held = !rbRow.classList.contains('rb-sql-console-host') ? 0 : rbRow.classList.contains('rb-http-host') ? 34 : BreadcrumbsControl.HEIGHT;",
    '\t\t\t\tif (held !== this.rbConsoleRow) {',
    '\t\t\t\t\tthis.rbConsoleRow = held;',
    '\t\t\t\t\tthis.updateBreadcrumbsVisibility(true);',
    '\t\t\t\t}',
    '\t\t\t});',
    "\t\t\trbRows.observe(rbRow, { attributes: true, attributeFilter: ['class'] });",
    '\t\t\tthis._register(toDisposable(() => rbRows.disconnect()));',
    '\t\t\tthis.rbWatchEditor();',
    '\t\t\tthis.updateBreadcrumbsVisibility(false);',
    '\t\t}',
    '',
  ].join('\n'));
  text = replaceOnce(text, '\thandleEditorsChange(changed: boolean): void {\n', [
    '\thandleEditorsChange(changed: boolean): void {',
    '\t\tthis.rbWatchEditor();',
    '',
  ].join('\n'));
  text = replaceOnce(text, [
    '\tprivate updateBreadcrumbsVisibility(relayout: boolean): void {',
    '\t\tthis.breadcrumbsVisible = this.breadcrumbsControl?.isHidden() === false;',
    "\t\tthis.breadcrumbsContainer?.classList.toggle('hidden', !this.breadcrumbsVisible && !this.isManagedDdl());",
    '\t\tthis.updateVisibility(relayout);',
    '\t}',
  ].join('\n'), [
    '\t// The row shows for the toolbar of an SQL console or of HTTP requests, or with breadcrumbs for an editor whose language is checked.',
    '\tprivate rbRowShown(): boolean {',
    '\t\tif (this.rbConsoleRow) {',
    '\t\t\treturn true;',
    '\t\t}',
    '\t\tif (this.breadcrumbsControl?.isHidden() !== false) {',
    '\t\t\treturn false;',
    '\t\t}',
    '\t\tif (!this.rbConfiguration) {',
    '\t\t\treturn true;',
    '\t\t}',
    '\t\tconst control = this.groupView.activeEditorPane?.getControl();',
    '\t\tconst model = isCodeEditor(control) ? control.getModel() : null;',
    "\t\treturn !!model && this.rbConfiguration.getValue<boolean>('rocketbrain.editor.breadcrumbs',",
    '\t\t\t{ overrideIdentifier: model.getLanguageId(), resource: model.uri }) === true;',
    '\t}',
    '',
    '\tprivate rbBottom(shown: boolean): boolean {',
    '\t\t// Tabs on the left or right keep the row in their column.',
    '\t\tconst sideTabs = this.groupView.element.classList.contains(\'tabs-left\') || this.groupView.element.classList.contains(\'tabs-right\');',
    '\t\treturn shown && !sideTabs && !this.rbConsoleRow && !this.isManagedDdl() &&',
    "\t\t\tthis.rbConfiguration?.getValue<string>('rocketbrain.editor.breadcrumbsPlacement') !== 'top';",
    '\t}',
    '',
    '\t// A text editor reports its model and language later than the group reports the editor.',
    '\tprivate rbWatchEditor(): void {',
    '\t\tconst control = this.groupView.activeEditorPane?.getControl();',
    '\t\tif (control === this.rbWatched) {',
    '\t\t\treturn;',
    '\t\t}',
    '\t\tthis.rbWatched = control;',
    '\t\tif (!isCodeEditor(control)) {',
    '\t\t\tthis.rbEditor.clear();',
    '\t\t\treturn;',
    '\t\t}',
    '\t\tconst store = new DisposableStore();',
    '\t\tstore.add(control.onDidChangeModel(() => this.rbRefresh()));',
    '\t\tstore.add(control.onDidChangeModelLanguage(() => this.rbRefresh()));',
    '\t\tthis.rbEditor.value = store;',
    '\t}',
    '',
    '\tprivate rbRefresh(): void {',
    '\t\tconst shown = this.rbRowShown();',
    "\t\tconst bottom = this.breadcrumbsContainer?.classList.contains('rb-breadcrumbs-bottom') === true;",
    '\t\tif (shown !== this.breadcrumbsVisible || this.rbBottom(shown) !== bottom) {',
    '\t\t\tthis.updateBreadcrumbsVisibility(true);',
    '\t\t}',
    '\t}',
    '',
    '\tprivate rbPlace(): void {',
    '\t\tconst row = this.breadcrumbsContainer;',
    '\t\tif (!row || !this.rbBreadcrumbsHome) {',
    '\t\t\treturn;',
    '\t\t}',
    '\t\tconst bottom = this.rbBottom(this.breadcrumbsVisible);',
    '\t\tconst parent = bottom ? this.groupView.element : this.rbBreadcrumbsHome;',
    '\t\tif (row.parentElement !== parent) {',
    '\t\t\tparent.appendChild(row);',
    '\t\t}',
    "\t\trow.classList.toggle('rb-breadcrumbs-bottom', bottom);",
    '\t}',
    '',
    '\tprivate updateBreadcrumbsVisibility(relayout: boolean): void {',
    '\t\tthis.breadcrumbsVisible = this.rbRowShown();',
    "\t\tthis.breadcrumbsContainer?.classList.toggle('hidden', !this.breadcrumbsVisible && !this.isManagedDdl());",
    '\t\tthis.rbPlace();',
    '\t\tthis.updateVisibility(relayout);',
    '\t}',
  ].join('\n'));
  return text;
}

// The pinned header control with the DDL toolbar row, then the breadcrumbs rules.
function patchSource(source) {
  return patchBody(patchDdlRowSource(source));
}

module.exports = { sourcePath, sourceSha256, patchSource, patchBody };
