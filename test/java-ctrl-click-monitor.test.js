'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { readyForCtrlClick } = require('./helpers/java-ctrl-click-monitor.cjs');

test('installed click probe accepts a resolved Gradle declaration while import still reports a warning', () => {
  const sourceFile = 'app/src/main/java/fixture/NavigationProbe.java';
  const definitionFile = 'CoreService.java';
  const observed = { active: 'file:///project/' + sourceFile,
    state: { state: 'running', ready: false, gradleImportIssue: 'The Gradle JVM is unavailable.' },
    definitionTargets: [{ uri: 'file:///project/core/src/main/java/fixture/core/' + definitionFile }] };
  assert.equal(readyForCtrlClick(observed, sourceFile, definitionFile), observed);
  assert.equal(readyForCtrlClick({ ...observed, state: { state: 'stopped' } }, sourceFile, definitionFile), null);
  assert.equal(readyForCtrlClick({ ...observed, active: 'file:///project/Other.java' }, sourceFile, definitionFile), null);
  assert.equal(readyForCtrlClick({ ...observed, definitionTargets: [] }, sourceFile, definitionFile), null);
});
