'use strict';

function readyForCtrlClick(report, sourceFile, definitionFile) {
  return report?.state?.state === 'running' &&
    report.active?.endsWith('/' + sourceFile.replaceAll('\\', '/')) &&
    report.definitionTargets?.some(item => item.uri?.endsWith('/' + definitionFile)) ? report : null;
}

module.exports = { readyForCtrlClick };
