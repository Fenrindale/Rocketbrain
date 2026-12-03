'use strict';

const sourcePath = 'src/vs/workbench/contrib/debug/browser/breakpointEditorContribution.ts';
const sourceSha256 = '50a4e557e00bf25427cb952280f2731658e802088eacb2e0727674abe60b2848';
const glyphClass = 'codicon-rocketbrain-java-main';

function replaceUnique(source, original, replacement) {
  const first = source.indexOf(original);
  if (first < 0 || source.lastIndexOf(original) !== first) {
    throw Error('The pinned breakpoint gutter click condition did not have a unique insertion point.');
  }
  return source.slice(0, first) + replacement + source.slice(first + original.length);
}

function patchBreakpointGutter(source, compiled = false) {
  if (compiled) {
    const original = 'if(!o.target.position||!e||o.target.type!==2||o.target.detail.isAfterLines||!this.marginFreeFromNonDebugDecorations(o.target.position.lineNumber)';
    return replaceUnique(source, original,
      `if(!o.target.position||!e||o.target.type!==2||o.target.detail.isAfterLines||o.target.element?.classList.contains("${glyphClass}")||!this.marginFreeFromNonDebugDecorations(o.target.position.lineNumber)`);
  }
  const original = '\t\t\t\t|| e.target.detail.isAfterLines\n\t\t\t\t|| !this.marginFreeFromNonDebugDecorations(e.target.position.lineNumber)';
  return replaceUnique(source, original,
    `\t\t\t\t|| e.target.detail.isAfterLines\n\t\t\t\t|| e.target.element?.classList.contains('${glyphClass}')\n\t\t\t\t|| !this.marginFreeFromNonDebugDecorations(e.target.position.lineNumber)`);
}

module.exports = { sourcePath, sourceSha256, glyphClass, patchBreakpointGutter };
