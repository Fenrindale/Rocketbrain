'use strict';

const sourcePath = 'src/vs/workbench/contrib/debug/browser/breakpointEditorContribution.ts';
const sourceSha256 = '50a4e557e00bf25427cb952280f2731658e802088eacb2e0727674abe60b2848';
const glyphClass = 'codicon-rocketbrain-java-main';
// A mark of a folded statement that stands beside the first line of its fold (rocketbrainCodeFolds.ts): a click on it opens the fold.
const carriedClass = 'rocketbrain-fold-carried';
// These, the arrow of Run, the marks beside the text (rocketbrainGutterMarks.ts) and those of breakpoints answer a click themselves. An empty cell beside a mark does not.
const ownGlyphs = String.raw`/(?:^| )(?:${glyphClass}|codicon-rocketbrain-mark-(?!blank(?: |$))\S+|${carriedClass}|rb-bp)(?: |$)/`;

function replaceUnique(source, original, replacement, place = 'click') {
  const first = source.indexOf(original);
  if (first < 0 || source.lastIndexOf(original) !== first) {
    throw Error(`The pinned breakpoint gutter ${place} condition did not have a unique insertion point.`);
  }
  return source.slice(0, first) + replacement + source.slice(first + original.length);
}

function patchBreakpointGutter(source, compiled = false) {
  if (compiled) {
    const original = 'if(!o.target.position||!e||o.target.type!==2||o.target.detail.isAfterLines||!this.marginFreeFromNonDebugDecorations(o.target.position.lineNumber)';
    return replaceUnique(source, original,
      `if(!o.target.position||!e||o.target.type!==2||o.target.detail.isAfterLines||o.target.element?.classList.contains("${glyphClass}")||o.target.element?.classList.contains("${carriedClass}")||!this.marginFreeFromNonDebugDecorations(o.target.position.lineNumber)`);
  }
  const original = '\t\t\t\t|| e.target.detail.isAfterLines\n\t\t\t\t|| !this.marginFreeFromNonDebugDecorations(e.target.position.lineNumber)';
  return replaceUnique(source, original,
    `\t\t\t\t|| e.target.detail.isAfterLines\n\t\t\t\t|| e.target.element?.classList.contains('${glyphClass}')\n\t\t\t\t|| e.target.element?.classList.contains('${carriedClass}')\n\t\t\t\t|| !this.marginFreeFromNonDebugDecorations(e.target.position.lineNumber)`);
}

/** Where a click sets no breakpoint, "Click to add a breakpoint" is not offered: it stood behind the tooltip of the mark under the pointer. */
function patchBreakpointHint(source) {
  const original = 'this.debugService.canSetBreakpointsIn(model) &&\n\t\t\t\t\tthis.marginFreeFromNonDebugDecorations(e.target.position.lineNumber)) {';
  return replaceUnique(source, original, original.replace(' &&\n', () => ` &&\n\t\t\t\t\t!${ownGlyphs}.test(e.target.element?.className ?? '') &&\n`), 'hint');
}

const lookEdits = [
  ["import { GutterActionsRegistry } from '../../codeEditor/browser/editorLineNumberMenu.js';\n",
    "import { breakpointGrounds, breakpointLineKind, breakpointMarks, breakpointNumbersSetting, breakpointOffer, breakpointSight, isBreakpointByNumber, isBreakpointOverNumber, toggleFieldWatchpoint } from '../../../browser/rocketbrainBreakpointLook.js';\nimport { GutterActionsRegistry } from '../../codeEditor/browser/editorLineNumberMenu.js';\n"],
  ['\t\t\t\t\t\tthis.debugService.addBreakpoints(uri, [{ lineNumber }]);',
    `\t\t\t\t\t\tawait (toggleFieldWatchpoint(this.debugService, model, lineNumber) ?? this.debugService.addBreakpoints(uri, [{ lineNumber }]));`],
  ["import { ILanguageService } from '../../../../editor/common/languages/language.js';\n", ''],
  ['CONTEXT_BREAKPOINT_WIDGET_VISIBLE, DebuggerString, IBreakpoint,', 'CONTEXT_BREAKPOINT_WIDGET_VISIBLE, IBreakpoint,'],
  // The place where a click would set one is shown where its mark will stand.
  ["const breakpointHelperDecoration: IModelDecorationOptions = {\n\tdescription: 'breakpoint-helper-decoration',\n\tglyphMarginClassName: ThemeIcon.asClassName(icons.debugBreakpointHint),\n",
    "const breakpointHelperDecoration = (isOverNumber: boolean): IModelDecorationOptions => ({\n\tdescription: 'breakpoint-helper-decoration',\n\t...breakpointOffer(isOverNumber),\n"],
  ["\"Click to add a breakpoint\")),\n\tstickiness: TrackedRangeStickiness.NeverGrowsWhenTypingAtEdges\n};\n", "\"Click to add a breakpoint\")),\n\tstickiness: TrackedRangeStickiness.NeverGrowsWhenTypingAtEdges\n});\n"],
  ['e.target.type === MouseTargetType.GUTTER_LINE_NUMBERS) && this.debugService', 'e.target.type === MouseTargetType.GUTTER_LINE_NUMBERS && isBreakpointByNumber(this.isOverNumber, model.getLanguageId(), model.uri.scheme)) && this.debugService'],
  ['\t\t\t\t}, breakpointHelperDecoration\n', '\t\t\t\t}, breakpointHelperDecoration(this.isOverNumber)\n'],
  ['showBreakpointsInOverviewRuler: boolean): { range: Range; options: IModelDecorationOptions }[] {', 'showBreakpointsInOverviewRuler: boolean, isOverNumber = false): { range: Range; options: IModelDecorationOptions }[] {'],
  ['showBreakpointsInOverviewRuler, hasOtherBreakpointsOnLine),\n', 'showBreakpointsInOverviewRuler, hasOtherBreakpointsOnLine, isOverNumber),\n'],
  ['showBreakpointsInOverviewRuler: boolean, hasOtherBreakpointsOnLine: boolean): IModelDecorationOptions {', 'showBreakpointsInOverviewRuler: boolean, hasOtherBreakpointsOnLine: boolean, isOverNumber: boolean): IModelDecorationOptions {'],
  ["\t\tdescription: 'breakpoint-decoration',\n\t\tglyphMargin: { position: GlyphMarginLane.Right },\n\t\tglyphMarginClassName: ThemeIcon.asClassName(icon),\n\t\tglyphMarginHoverMessage,\n",
    "\t\tdescription: 'breakpoint-decoration',\n\t\tglyphMargin: { position: GlyphMarginLane.Right },\n\t\t...marks,\n"],
  ['\t\toverviewRuler: overviewRulerDecoration,\n\t\tzIndex: 9999\n\t};', '\t\toverviewRuler: overviewRulerDecoration\n\t};'],
  ['\tprivate setDecorationsScheduler!: RunOnceScheduler;\n', '\tprivate setDecorationsScheduler!: RunOnceScheduler;\n\tprivate isOverNumber = false;\n\tprivate readonly breakpointGrounds = this.editor.createDecorationsCollection();\n'],
  ["\t\tthis.toDispose.push(this.editor.onDidChangeModelDecorations(() => this.onModelDecorationsChanged()));\n",
    "\t\tthis.toDispose.push(this.editor.onDidChangeModelDecorations(() => this.onModelDecorationsChanged()));\n\t\tthis.toDispose.push(this.editor.onDidChangeConfiguration(e => {\n\t\t\tif (e.hasChanged(EditorOption.lineNumbers)) {\n\t\t\t\tthis.setDecorationsScheduler.schedule();\n\t\t\t}\n\t\t}));\n"],
  ["if (e.affectsConfiguration('debug.showBreakpointsInOverviewRuler') ||", "if (e.affectsConfiguration(breakpointNumbersSetting) || e.affectsConfiguration('debug.showBreakpointsInOverviewRuler') ||"],
  ["\t\tconst debugSettings = this.configurationService.getValue<IDebugConfiguration>('debug');\n", "\t\tconst debugSettings = this.configurationService.getValue<IDebugConfiguration>('debug');\n\t\tthis.isOverNumber = isBreakpointOverNumber(this.editor, this.configurationService.getValue(breakpointNumbersSetting));\n"],
  ['this.debugService.getModel().areBreakpointsActivated(), debugSettings.showBreakpointsInOverviewRuler));', 'this.debugService.getModel().areBreakpointsActivated(), debugSettings.showBreakpointsInOverviewRuler, this.isOverNumber));'],
  ['\t\t\t// Set breakpoint decorations\n', '\t\t\tthis.breakpointGrounds.set(breakpointGrounds(desiredBreakpointDecorations));\n\n\t\t\t// Set breakpoint decorations\n'],
  ['\t\tthis.editor.removeDecorations(this.breakpointDecorations.map(bpd => bpd.decorationId));\n', '\t\tthis.editor.removeDecorations(this.breakpointDecorations.map(bpd => bpd.decorationId));\n\t\tthis.breakpointGrounds.clear();\n'],
  // The tooltip names the line: after a line typed above it is another one, and the class hears nothing of its own changes.
  ['\t\t\tthis.ignoreBreakpointsChangeEvent = true;\n', '\t\t\tthis.ignoreBreakpointsChangeEvent = true;\n\t\t\tthis.setDecorationsScheduler.schedule();\n']
];

/** The marks tell the kind and the state of a breakpoint in our own shapes and words (rocketbrainBreakpointLook.ts), and stand over the numbers of the lines. */
function patchBreakpointLook(source) {
  const words = ['\tconst languageService = accessor.get(ILanguageService);\n', '\n\tlet overviewRulerDecoration: IModelDecorationOverviewRulerOptions | null = null;\n'], [start, end] = words.map(part => source.indexOf(part));
  if (start < 0 || end < start) throw Error('The pinned breakpoint gutter hover did not have a unique insertion point.');
  const own = [
    '\tconst debugModel = debugService.getModel();',
    "\tconst sight = breakpointSight(breakpointLineKind(model, breakpoint.lineNumber), breakpoint, debugModel.getSessions(), breakpointsActivated);",
    "\tconst marks = breakpointMarks(`${breakpoint.uri.path.slice(breakpoint.uri.path.lastIndexOf('/') + 1)}:${breakpoint.lineNumber}`, sight, breakpoint, isOverNumber);",
    ''
  ].join('\n');
  return lookEdits.reduce((text, [from, to]) => replaceUnique(text, from, to, 'look'), source.slice(0, start) + own + source.slice(end));
}

module.exports = { sourcePath, sourceSha256, glyphClass, carriedClass, patchBreakpointGutter, patchBreakpointHint, patchBreakpointLook };
