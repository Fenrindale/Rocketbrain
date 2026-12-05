'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { reviewProjectSelection } = require('./project-import');
const { detectExistingSourcesFrameworks, scanExistingSourcesFrameworks } =
  require('./existing-sources-frameworks');

function fixture(t) {
  const root = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'rb-source-frameworks-')));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const write = (relative, contents) => {
    const file = path.join(root, relative);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, contents);
    return file;
  };
  return { root, write };
}

const configuration = 'import org.springframework.context.annotation.Configuration;\n' +
  '@Configuration public class SpringConfig {}\n';

test('existing-source framework detection requires real Spring configuration in selected Java roots', t => {
  const f = fixture(t);
  f.write('src/main/java/Example.java', '// @Configuration\nclass Example {}\n');
  f.write('src/test/java/SpringConfig.java', configuration);
  const review = reviewProjectSelection(f.root);
  assert.deepEqual(detectExistingSourcesFrameworks(review, ['src/main/java']), []);
  const candidate = detectExistingSourcesFrameworks(review, ['src/test/java'])[0];
  assert.equal(candidate.id, 'spring');
  assert.deepEqual(candidate.files.map(file => [file.relative, file.kind]),
    [['src/test/java/SpringConfig.java', 'spring-configuration-java']]);
  assert.match(candidate.files[0].sha256, /^[a-f0-9]{64}$/);
});

test('existing-source framework detection includes Spring beans XML outside source roots', t => {
  const f = fixture(t);
  f.write('src/main/java/Example.java', 'class Example {}\n');
  f.write('src/main/resources/empty.xml', '<!-- <beans xmlns="http://www.springframework.org/schema/beans"/> -->');
  f.write('src/main/resources/context.xml',
    '<beans xmlns="http://www.springframework.org/schema/beans"/>\n');
  const review = reviewProjectSelection(f.root);
  const candidate = detectExistingSourcesFrameworks(review, ['src/main/java'])[0];
  assert.deepEqual(candidate.files.map(file => [file.relative, file.kind]),
    [['src/main/resources/context.xml', 'spring-beans-xml']]);
  assert.equal(candidate.incomplete, false);
});

test('framework scan reports its file limit when Spring evidence is beyond the scanned files', t => {
  const f = fixture(t);
  f.write('src/main/java/AaaSpringConfig.java', configuration);
  for (let index = 0; index < 512; index++) {
    f.write(`src/main/java/Plain${String(index).padStart(3, '0')}.java`,
      `class Plain${index} {}\n`);
  }
  const review = reviewProjectSelection(f.root);
  const scan = scanExistingSourcesFrameworks(review, ['src/main/java']);
  assert.equal(scan.incomplete, true);
  assert.deepEqual(scan.candidates, []);
  assert.equal(Object.isFrozen(scan), true);
  assert.deepEqual(detectExistingSourcesFrameworks(review, ['src/main/java']), []);
});
