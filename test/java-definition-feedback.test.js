'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { definitionFeedback, clearsDefinitionFeedback } = require('../src/java/definition-feedback');

test('Java definition failures point to existing trust, mode, setup and project controls', () => {
  assert.equal(definitionFeedback('unavailable', 'workspace-untrusted').command, 'workbench.trust.manage');
  assert.equal(definitionFeedback('unavailable', 'java-mode-inactive').command, 'rocketbrain.mode.intellij');
  assert.equal(definitionFeedback('unavailable', 'engine-unconfigured').command, 'rocketbrain.java.engineProblem');
  assert.equal(definitionFeedback('startup-incomplete', undefined, 'disabled').label, 'Java disabled');
  assert.equal(definitionFeedback('startup-incomplete', undefined, 'eclipse-review-required').command,
    'rocketbrain.java.projectFromExistingSources');
  assert.equal(definitionFeedback('jdt-indexing-timeout').label, 'Still importing');
  assert.equal(definitionFeedback('jdt-empty').command, 'rocketbrain.javaProjects.focus');
  assert.equal(definitionFeedback('unavailable', 'container-owned'), null);
  assert.equal(definitionFeedback('jdt-request-abandoned'), null);
});

test('a new or successful Java definition clears a prior failure without exposing source text', () => {
  assert.equal(clearsDefinitionFeedback('request'), true);
  assert.equal(clearsDefinitionFeedback('jdt-result'), true);
  assert.equal(clearsDefinitionFeedback('source-index-result'), true);
  assert.equal(clearsDefinitionFeedback('jdt-empty'), false);
  for (const phase of ['startup-error', 'provider-missing', 'jdt-error']) {
    const result = definitionFeedback(phase, 'C:\\private\\SomeMethod.java');
    assert.ok(result);
    assert.ok(!JSON.stringify(result).includes('SomeMethod'));
  }
});
