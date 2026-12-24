'use strict';

const sourcePath = 'src/vs/workbench/contrib/debug/browser/breakpointEditorContribution.ts';
const sourceSha256 = '50a4e557e00bf25427cb952280f2731658e802088eacb2e0727674abe60b2848';
const glyphClass = 'codicon-rocketbrain-java-main';
// A mark of a folded statement that stands beside the first line of its fold (rocketbrainCodeFolds.ts): a click on it opens the fold.
const carriedClass = 'rocketbrain-fold-carried';
// These, the arrow of Run and the marks beside the text (rocketbrainGutterMarks.ts) answer a click themselves. An empty cell beside a mark does not.
const ownGlyphs = String.raw`/(?:^| )(?:${glyphClass}|codicon-rocketbrain-mark-(?!blank(?: |$))\S+|${carriedClass})(?: |$)/`;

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

module.exports = { sourcePath, sourceSha256, glyphClass, carriedClass, patchBreakpointGutter, patchBreakpointHint };
