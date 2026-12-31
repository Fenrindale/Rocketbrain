'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { patchSource, patchedMethod, queryPrefix } = require('../desktop/db-ddl-tab-label.cjs');

function titleFor(resource, name, given) {
  const method = patchedMethod.replace('override getName(): string', 'getName()');
  return new Function('resource', 'name', 'given', `
    class NativeInput { getName() { return 'base label'; } }
    class ObjectInput extends NativeInput {
      constructor() { super(); this.resource = resource; this.name = name; this.customEditorLabelService = { getName: asked => asked === resource ? given : undefined }; }
      ${method}
    }
    return new ObjectInput().getName();
  `)(resource, name, given);
}

test('the name that the extension works out comes first, but for a tab that was given one of its own', () => {
  const resource = { scheme: 'rocketbrain-object-source', path: '/Database/Local/main/tables/crate', query: queryPrefix + 'Local', fragment: 'one' };
  assert.equal(titleFor(resource, undefined, 'main.crate (DDL)'), 'main.crate (DDL)');
  assert.equal(titleFor(resource, 'crate', 'main.crate (DDL)'), 'main.crate (DDL)');
  assert.equal(titleFor(resource, 'Custom', 'main.crate (DDL)'), 'Custom');
});

test('DDL source tab title uses the raw profile query and plain object path leaf', () => {
  for (const profile of ['RB Maria Page 01566', 'R&B #25%', '서울 %&#']) {
    const resource = {
      scheme: 'rocketbrain-object-source',
      path: '/Database/' + profile + '/rocketbrain_fixture/tables/departments',
      query: queryPrefix + profile,
      fragment: 'session-1',
    };
    assert.equal(titleFor(resource), `departments (DDL) [${profile}]`);
    assert.equal(titleFor(resource, 'departments'), `departments (DDL) [${profile}]`);
    assert.equal(titleFor(resource, 'Custom definition name'), 'Custom definition name');
    assert.equal(resource.path.split('/').at(-1), 'departments');
    assert.equal(titleFor({ ...resource, fragment: 'session-2' }), titleFor(resource));
    assert.notEqual(resource.fragment, 'session-2');
    assert.equal(titleFor({ ...resource, fragment: 'session-3.plain' }), 'departments (DDL)',
      'one saved data source uses the unqualified object tab title');
  }
});

test('the tab of a view has no DDL mark', () => {
  const view = { scheme: 'rocketbrain-object-source', path: '/Database/Local/main/views/latest', query: queryPrefix + 'Local', fragment: 'one' };
  assert.equal(titleFor(view), 'latest [Local]');
  assert.equal(titleFor({ ...view, fragment: 'one.plain' }), 'latest');
  assert.equal(titleFor({ ...view, path: '/Database/Local/main/triggers/guard', fragment: 'one.plain' }), 'guard (DDL)', 'a trigger that is only shown has no source');
});

test('DDL tab override leaves unrelated virtual documents and invalid labels alone', () => {
  const base = { path: '/Database/p/s/tables/departments', query: queryPrefix + 'prod' };
  assert.equal(titleFor({ ...base, scheme: 'another-scheme' }, 'native label'), 'native label');
  assert.equal(titleFor({ ...base, scheme: 'rocketbrain-object-source', query: '' }, 'native label'), 'native label');
  assert.equal(titleFor({ ...base, scheme: 'rocketbrain-object-source', query: queryPrefix }, 'native label'), 'native label');
  assert.equal(titleFor({ ...base, scheme: 'rocketbrain-object-source', path: '/' }, 'native label'), 'native label');
});

test('source patch refuses an unpinned editor input', () => {
  assert.throws(() => patchSource('unrelated source'), /Unexpected original/);
});
