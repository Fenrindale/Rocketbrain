'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { parseModel } = require('../src/java/gradle-source-model-probe');

const field = value => Buffer.from(value).toString('base64url');
const build = `B ${field('/build')} ${field('')}`;
const project = index => `P ${field('/build')} ${field(`/build/module${index}`)} ` +
  `${field(`:module${index}`)} ${field(`:module${index}`)}`;

test('Gradle composite model accepts 31 modules and at most 64 projects', () => {
  const projects = Array.from({ length: 64 }, (_, index) => project(index));
  assert.equal(parseModel([build, ...projects.slice(0, 32)].join('\n')).length, 33);
  assert.equal(parseModel([build, ...projects].join('\n')).length, 65);
  assert.throws(() => parseModel([build, ...projects, project(64)].join('\n')),
    /exceeded its graph limit/);
});
