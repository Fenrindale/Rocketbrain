'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { compiledRegistration } = require('../desktop/patch-workbench.cjs');

test('compiled workbench binds the context expression service used during startup', () => {
  const registration = compiledRegistration();
  const parameters = /^;\(\(([^)]*)\)=>\{/.exec(registration)?.[1].split(',');
  const invocation = registration.lastIndexOf('})(P,L,F,De,Xd,ye,ne,');
  assert.ok(parameters && invocation > 0, 'the pinned compiled registration has its expected wrapper');
  const firstArguments = registration.slice(invocation + 3).split(',').slice(0, 9);
  assert.equal(firstArguments.length, 9);
  assert.equal(parameters[7], 'ContextKeyExpr');
  assert.equal(firstArguments[7], 'D');
  assert.match(registration, /ContextKeyExpr\.greater\("workspaceFolderCount", 0\)/);
});

test('runtime imports used by the compiled workbench have a binding', () => {
  const source = fs.readFileSync(path.join(__dirname, '../desktop/workbench/rocketbrainTitlebar.ts'), 'utf8');
  const registration = compiledRegistration();
  const parameters = new Set(/^;\(\(([^)]*)\)=>\{/.exec(registration)[1].split(','));
  const unbound = new Set();
  for (const match of source.matchAll(/^import \{([^}]+)\} from [^;]+;/gm)) {
    for (const imported of match[1].split(',')) {
      const name = imported.trim().split(/\s+as\s+/).pop();
      if (!name || !new RegExp(`\\b${name}\\b`).test(registration) || parameters.has(name)) { continue; }
      // One statement can bring several names: const first = …, second = …;
      if (!new RegExp(`\\b(?:class|function|const|let|var)\\s+${name}\\b|\\b(?:const|let|var)\\s[^;\\n]*,\\s*${name}\\s*=`).test(registration)) {
        unbound.add(name);
      }
    }
  }
  assert.deepEqual([...unbound], []);
});
