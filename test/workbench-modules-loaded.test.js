'use strict';

// A module of the workbench that nothing imports is copied into Code OSS and checked there, but the build leaves it out without a word.
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), test = require('node:test');
const desktop = path.join(__dirname, '../desktop'), folder = path.join(desktop, 'workbench');

test('the build reaches every module of the workbench from Code OSS', () => {
  const files = fs.readdirSync(folder).filter(name => name.endsWith('.ts')), uses = (name, typesToo) => [...fs.readFileSync(path.join(folder, name), 'utf8').matchAll(/^(?:import|export)\s+(type\s+)?(?:[^;']*?\bfrom\s+)?'\.\/(\w+)\.js'/gmu)].filter(([, type]) => typesToo || !type).map(([, , to]) => `${to}.ts`).filter(other => files.includes(other));
  // The patches of Code OSS import the first ones.
  const patches = fs.readdirSync(desktop).filter(name => name.endsWith('.cjs')).map(name => fs.readFileSync(path.join(desktop, name), 'utf8')).join('\n');
  const reached = new Set(files.filter(name => patches.includes(`/${name.slice(0, -3)}.js`))); assert.ok(reached.has('rocketbrainTitlebar.ts'));
  for (const name of reached) for (const next of uses(name)) reached.add(next);
  const left = files.filter(name => !reached.has(name)), onlyTypes = name => !/^(?:export )?(?:const|let|function|async function|class|new |if|for)\b/mu.test(fs.readFileSync(path.join(folder, name), 'utf8')) && files.some(other => uses(other, true).includes(name));
  assert.deepEqual(left.filter(name => !onlyTypes(name)), [], 'Import it, in rocketbrainTitlebar.ts when it only has to run.');
});
