'use strict';

// A problem of the Java inspector with more than one fix, and one that is only offered (src/inspections/java-inspector.js, inspection-run.js).

const assert = require('node:assert/strict');
const test = require('node:test');
const { readInspection } = require('../src/inspections/java-inspector');
const { InspectedFile, fixEdits, waysOf } = require('../src/inspections/inspection-run');

const answer = ['in\t0', 'problem\tOne\t4\t7\t\t0\tFirst', 'fix\tDrop it', 'edit\t4\t7\t', 'fix\tTurn it', 'edit\t4\t7\tnew', 'edit\t9\t9\t;', 'problem\tTwo\t8\t9\t\t0\tSecond', 'offered', 'fix\tChange', 'edit\t8\t9\tz', 'problem\tThree\t0\t1\t\t0\tThird', 'end'].join('\n');

test('every fix of a problem is read with its own edits', () => {
  const [one, two, three] = readInspection(answer).files.get(0);
  assert.deepEqual(waysOf(one), [{ fix: 'Drop it', edits: [[4, 7, '']] }, { fix: 'Turn it', edits: [[4, 7, 'new'], [9, 9, ';']] }]); assert.ok(!one.isOffered);
  assert.equal(two.isOffered, true); assert.deepEqual(waysOf(two), [{ fix: 'Change', edits: [[8, 9, 'z']] }]); assert.deepEqual(waysOf(three), []);
});

test('the fixes follow the text, and one whose place changed goes while the others stay', () => {
  const file = new InspectedFile('A.java', 'int old x;\n'); file.problems = readInspection(answer).files.get(0).slice(0, 1);
  file.change(0, 0, '  '); assert.deepEqual(waysOf(file.problems[0]), [{ fix: 'Drop it', edits: [[6, 9, '']] }, { fix: 'Turn it', edits: [[6, 9, 'new'], [11, 11, ';']] }]);
  const [first, second] = waysOf(file.problems[0]); assert.deepEqual(fixEdits(file, [first]).edits, [[6, 9, '']]); assert.deepEqual(fixEdits(file, [second]).edits, [[6, 9, 'new'], [11, 11, ';']]);
  file.problems[0].edits.push([11, 12, '']); file.change(11, 12, 'y'); assert.deepEqual(waysOf(file.problems[0]).map(way => way.fix), ['Turn it']); assert.equal(file.problems[0].more, undefined);
  file.change(6, 8, 'k'); assert.deepEqual(waysOf(file.problems[0]), []); assert.equal(file.problems[0].isTouched, true);
});
