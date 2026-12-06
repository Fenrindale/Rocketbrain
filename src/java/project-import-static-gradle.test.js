'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { reviewProjectSelection, reviewNestedBuilds, verifyProjectReview } = require('./project-import');
const { gradleStaticMembers, gradleStaticReview, verifiedModuleGraph } = require('./workbench-model');

function removeTemporary(root) {
  const temp = fs.realpathSync.native(os.tmpdir());
  const target = fs.realpathSync.native(root);
  assert.ok(target.startsWith(temp + path.sep));
  fs.rmSync(target, { recursive: true, force: true });
}

function temporaryProject(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'rocketbrain-gradle-review-'));
  t.after(() => removeTemporary(root));
  fs.writeFileSync(path.join(root, 'build.gradle'), 'plugins { id "java" }\n');
  return root;
}

test('reviews existing and absent static Gradle modules without asserting a complete graph', t => {
  const root = temporaryProject(t);
  const names = Array.from({ length: 17 }, (_, index) => `module${String(index).padStart(2, '0')}`);
  fs.writeFileSync(path.join(root, 'settings.gradle'),
    ['rootProject.name = "synthetic"', ...names.map(name => `include ':${name}'`)].join('\n'));
  for (const [index, name] of names.entries()) {
    if (index >= 15) continue;
    const module = path.join(root, name);
    for (const relative of ['src/main/java', 'src/test/resources',
      ...(index === 0 ? ['src/main/resources'] : [])]) {
      fs.mkdirSync(path.join(module, ...relative.split('/')), { recursive: true });
    }
    fs.writeFileSync(path.join(module, 'build.gradle'), 'plugins { id "java" }\n');
  }
  let deep = path.join(root, names[0], 'src', 'main', 'java');
  for (let index = 0; index < 12; index++) {
    deep = path.join(deep, `package${index}`);
    fs.mkdirSync(deep);
  }

  const staticReview = gradleStaticReview(root, [root]);
  assert.equal(staticReview.declaredCount, 17);
  assert.equal(staticReview.members.length, 15);
  assert.deepEqual(staticReview.missing.map(item => item.relative), names.slice(15));
  assert.equal(staticReview.unsupportedCount, 0);
  assert.equal(staticReview.complete, false);
  assert.equal(gradleStaticMembers(root, [root]), undefined);

  const review = reviewProjectSelection(root);
  const descriptor = review.available.find(item => item.model === 'gradle');
  assert.ok(descriptor);
  assert.equal(descriptor.moduleGraph, undefined);
  assert.equal(review.sourceRoots.length, 0);
  assert.equal(descriptor.moduleReview.declaredCount, 17);
  assert.equal(descriptor.moduleReview.members.length, 15);
  assert.equal(descriptor.moduleReview.missing.length, 2);
  assert.equal(descriptor.moduleReview.sourceRootCount, 31);
  assert.deepEqual(descriptor.moduleReview.members[0].sourceRoots.map(item => item.relative),
    [`${names[0]}/src/main/java`, `${names[0]}/src/main/resources`,
      `${names[0]}/src/test/resources`]);
  for (const member of descriptor.moduleReview.members) {
    assert.equal(member.root, fs.realpathSync.native(path.join(root, member.relative)));
    assert.ok(member.sourceRoots.every(source => source.moduleRoot === member.relative));
  }
  assert.equal(reviewNestedBuilds(root).truncated, false);
  assert.equal(reviewNestedBuilds(root).candidates.length, 15);
  assert.equal(verifyProjectReview(review).reviewId, review.reviewId);

  fs.mkdirSync(path.join(root, names[15]));
  assert.throws(() => verifyProjectReview(review), /changed/);
});

test('a complete Gradle graph includes module 31 and stops before a 65th root project', t => {
  const root = temporaryProject(t);
  const names = Array.from({ length: 64 }, (_, index) => `module${String(index + 1).padStart(2, '0')}`);
  for (const name of names) {
    fs.mkdirSync(path.join(root, name));
    fs.writeFileSync(path.join(root, name, 'build.gradle'), 'plugins { id "java" }\n');
  }
  const declare = count => fs.writeFileSync(path.join(root, 'settings.gradle'),
    names.slice(0, count).map(name => `include ':${name}'`).join('\n') + '\n');
  declare(31);
  assert.equal(gradleStaticReview(root, [root]).complete, true);
  assert.equal(verifiedModuleGraph(root, 'gradle', [root]).members.length, 31);
  declare(63);
  assert.equal(gradleStaticReview(root, [root]).complete, true);
  assert.equal(verifiedModuleGraph(root, 'gradle', [root]).members.length, 63);
  declare(64);
  assert.equal(gradleStaticReview(root, [root]).complete, false);
  assert.equal(verifiedModuleGraph(root, 'gradle', [root]), undefined);
});

test('static module review records supported members alongside dynamic settings', t => {
  const root = temporaryProject(t);
  fs.mkdirSync(path.join(root, 'app'));
  fs.writeFileSync(path.join(root, 'app', 'build.gradle'), 'plugins { id "java" }\n');
  fs.writeFileSync(path.join(root, 'settings.gradle'),
    "include ':app'\nif (System.getenv('EXTRA')) include ':extra'\n");
  const descriptor = reviewProjectSelection(root).available.find(item => item.model === 'gradle');
  assert.equal(descriptor.moduleReview.members.length, 1);
  assert.equal(descriptor.moduleReview.unsupportedCount, 1);
  assert.equal(descriptor.moduleReview.complete, false);
  assert.equal(descriptor.moduleGraph, undefined);
});

test('static module review rejects a symlinked declared module', t => {
  const root = temporaryProject(t);
  const actual = path.join(root, 'actual');
  fs.mkdirSync(actual);
  fs.writeFileSync(path.join(actual, 'build.gradle'), 'plugins { id "java" }\n');
  try {
    fs.symlinkSync(actual, path.join(root, 'alias'), process.platform === 'win32' ? 'junction' : 'dir');
  } catch (error) {
    if (['EPERM', 'EACCES', 'ENOTSUP'].includes(error.code)) return t.skip('Directory links unavailable');
    throw error;
  }
  fs.writeFileSync(path.join(root, 'settings.gradle'), "include ':alias'\n");
  const review = gradleStaticReview(root, [root]);
  assert.equal(review.declaredCount, 1);
  assert.equal(review.members.length, 0);
  assert.equal(review.unsupportedCount, 1);
  assert.equal(review.complete, false);
  assert.equal(gradleStaticMembers(root, [root]), undefined);
});

test('a missing module ancestor becoming a symlink invalidates the import review', t => {
  const root = temporaryProject(t);
  const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'rocketbrain-gradle-outside-'));
  t.after(() => removeTemporary(outside));
  fs.writeFileSync(path.join(root, 'settings.gradle'), "include ':parent:child'\n");
  const before = reviewProjectSelection(root);
  const beforeModule = before.available[0].moduleReview;
  assert.deepEqual(beforeModule.missing, [{ relative: 'parent/child', reason: 'missing' }]);
  try {
    fs.symlinkSync(outside, path.join(root, 'parent'), process.platform === 'win32' ? 'junction' : 'dir');
  } catch (error) {
    if (['EPERM', 'EACCES', 'ENOTSUP'].includes(error.code)) return t.skip('Directory links unavailable');
    throw error;
  }
  const after = reviewProjectSelection(root);
  const afterModule = after.available[0].moduleReview;
  assert.equal(afterModule.members.length, 0);
  assert.equal(afterModule.missing.length, 0);
  assert.equal(afterModule.unsupportedCount, 1);
  assert.equal(afterModule.complete, false);
  assert.notEqual(afterModule.fingerprint, beforeModule.fingerprint);
  assert.notEqual(after.reviewId, before.reviewId);
  assert.throws(() => verifyProjectReview(before), /changed/);
});
