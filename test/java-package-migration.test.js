'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { changed } = require('../src/java/class-members');
const { BUILTIN, mayConcern, migrated, ownMaps, renamedBy } = require('../src/java/package-migration');
const { changedLines, classProject } = require('./helpers/class-project');

const [JAVAFX, JUNIT] = BUILTIN.map(item => item.rules), after = (text, rules, more) => changed(text, migrated(text, rules, more).edits);

test('imports, annotations, full names and links of JUnit 4 become those of JUnit 5', () => {
  assert.equal(after(`package demo;

import static org.junit.Assert.assertEquals;

import org.junit.Before;
import org.junit.Ignore;
import org.junit.Test;

/** See {@link org.junit.Before} and {@link Before}, not Before. */
class ShopTest {
    @Before void start() { Before(); }
    @Test @Ignore("later") void one() { assertEquals(1, 1); }
    @org.junit.After void end() {}
    void Before() { String text = "org.junit.Test"; } // org.junit.Test
}
`, JUNIT), `package demo;

import static org.junit.Assert.assertEquals;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Disabled;
import org.junit.jupiter.api.Test;

/** See {@link org.junit.jupiter.api.BeforeEach} and {@link BeforeEach}, not Before. */
class ShopTest {
    @BeforeEach void start() { Before(); }
    @Test @Disabled("later") void one() { assertEquals(1, 1); }
    @org.junit.jupiter.api.AfterEach void end() {}
    void Before() { String text = "org.junit.Test"; } // org.junit.Test
}
`);
});

test('a class that came with its whole package gets an import of its own', () => {
  const text = `package demo;

import org.junit.*;

class ATest {
    @BeforeClass static void a() {}
    @Test void Test() { Assert.assertTrue(true); }
}
`;
  assert.equal(after(text, JUNIT), `package demo;

import org.junit.*;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;

class ATest {
    @BeforeAll static void a() {}
    @Test void Test() { Assert.assertTrue(true); }
}
`);
  // A class of the same folder goes before one of such an import.
  assert.doesNotMatch(after(text, JUNIT, { siblings: new Set(['Test']) }), /api\.Test/u);
});

test('nothing is imported twice, and a name that means something else stays', () => {
  assert.equal(after(`import org.junit.Before;
import org.junit.jupiter.api.BeforeEach;
import a.Disabled;
import org.junit.Ignore;

class ATest {
    @Before void a() {}
    @Ignore void b() { Disabled x = null; }
}
`, JUNIT), `import org.junit.jupiter.api.BeforeEach;
import a.Disabled;

class ATest {
    @BeforeEach void a() {}
    @org.junit.jupiter.api.Disabled void b() { Disabled x = null; }
}
`);
  const own = 'class Test {}\nclass Other { Test test; @Before int a; }\n'; assert.equal(after(own, JUNIT), own);
});

test('packages take what is below them along', () => {
  assert.equal(after(`import com.sun.javafx.css.StyleManager;
import com.sun.javafx.scene.control.skin.*;
import static com.sun.javafx.css.Keys.ONE;

class A { com.sun.javafx.css.Other a = com.sun.javafx.css.Other.of(); String css = "com.sun.javafx.css"; }
`, JAVAFX), `import javafx.css.StyleManager;
import javafx.scene.control.skin.*;
import static javafx.css.Keys.ONE;

class A { javafx.css.Other a = javafx.css.Other.of(); String css = "com.sun.javafx.css"; }
`);
  const rules = [{ kind: 'package', from: 'a', to: 'x' }, { kind: 'package', from: 'a.b', to: 'y' }, { kind: 'class', from: 'a.b.C', to: 'z.D' }];
  assert.deepEqual(['a.One', 'a.b.One', 'a.b.C', 'a.b.C.Inner', 'ab.One', 'a'].map(name => renamedBy(rules, name)), ['x.One', 'y.One', 'z.D', 'z.D.Inner', undefined, undefined]);
  assert.deepEqual([mayConcern('import a.b.C;', [rules[2]]), mayConcern('import a.b.D;', [rules[2]])], [true, false]);
});

test('maps of the setting need a free name and rules that can be read', () => {
  const rule = { kind: 'class', from: 'a.B', to: 'a.C' };
  assert.deepEqual(ownMaps([{ name: ' One ', rules: [rule, { ...rule, to: 'a b' }, { kind: 'file', from: 'a', to: 'b' }] }, { name: 'One', rules: [] }, { name: BUILTIN[0].name, rules: [rule] }, { rules: [rule] }, null]), [{ name: 'One', description: '', rules: [rule], isOwn: true }]);
  assert.deepEqual(ownMaps('x'), []);
});

const MIGRATE = 'rocketbrain.java.migratePackages', NEW_MAP = 'rocketbrain.java.newMigrationMap', SETTING = 'rocketbrain.java.migrationMaps';
const files = {
  'shop/ATest.java': 'package shop;\n\nimport org.junit.Before;\n\nclass ATest {\n    @Before\n    void a() {}\n}\n',
  'shop/BTest.java': 'package shop;\n\nimport org.junit.Test;\n\nclass BTest {\n    @Test\n    void b() {}\n}\n',
  'shop/Crate.java': 'package shop;\n\nclass Crate {}\n'
};

test('a migration is shown before it is written', async t => {
  const now = classProject(t, { file: 'shop/Crate.java', caret: 'Crate', own: files });
  assert.equal(await now.execute(MIGRATE, [BUILTIN[1].name], () => ({ action: 'run', scope: 'project' })), undefined);
  const [window] = now.seen.windows; assert.deepEqual([window.id, window.name, window.isOwn, window.scopes], ['run', 'JUnit (4.x -> 5.0)', false, [{ id: 'project', label: 'Whole project' }]]);
  assert.equal(now.seen.tabs.length, 1); const before = files, all = await now.go();
  assert.deepEqual(changedLines(before, all), ['shop/ATest.java', '-import org.junit.Before;', '+import org.junit.jupiter.api.BeforeEach;', '-    @Before', '+    @BeforeEach', 'shop/BTest.java', '-import org.junit.Test;', '+import org.junit.jupiter.api.Test;']);
  // Nothing to do, and nothing chosen.
  await now.execute(MIGRATE, [BUILTIN[0].name], () => ({ action: 'run', scope: 'project' })); assert.deepEqual(now.seen.said, ["Nothing in the project uses the names of 'JavaFX (8 -> 9)'."]);
  await now.execute(MIGRATE, ['Gone']); assert.deepEqual(now.seen.hints, ['This migration map is no longer there.']); assert.equal(await now.execute(MIGRATE, [BUILTIN[1].name]), undefined); assert.equal(now.seen.tabs.length, 1);
});

test('maps of one\'s own are made, changed and taken away', async t => {
  const now = classProject(t, { file: 'shop/Crate.java', caret: 'Crate', own: files }), rules = [{ kind: 'class', from: 'shop.Crate', to: 'shop.Box' }], stored = () => now.seen.configuration[SETTING];
  await now.execute(NEW_MAP, [], () => ({ name: ' Mine ', description: 'Text ', rules })); assert.deepEqual(stored(), [{ name: 'Mine', description: 'Text', rules }]);
  assert.deepEqual([now.seen.windows[0].title, now.seen.windows[0].map, now.seen.windows[0].taken], ['New Migration Map', undefined, BUILTIN.map(item => item.name)]);
  await now.execute(NEW_MAP, [], () => ({ name: 'Mine', description: '', rules })); assert.deepEqual(now.seen.hints, ['This name can\'t be used for a migration map.']);
  await now.execute(MIGRATE, ['Mine'], window => { assert.equal(window.isOwn, true); return { action: 'edit' }; }, window => { assert.deepEqual([window.title, window.map.name, window.taken.includes('Mine')], ['Edit Migration Map', 'Mine', false]); return { ...window.map, name: 'Ours' }; });
  assert.deepEqual(stored().map(item => item.name), ['Ours']);
  await now.execute(MIGRATE, [BUILTIN[1].name], () => ({ action: 'copy' }), window => ({ ...window.map, name: 'JUnit again' })); assert.deepEqual(stored().map(item => [item.name, item.rules.length]), [['Ours', 1], ['JUnit again', 6]]);
  await now.execute(MIGRATE, ['Ours'], () => ({ action: 'remove' })); assert.deepEqual(stored().map(item => item.name), ['JUnit again']);
  // The maps that Rocketbrain brings stay.
  await now.execute(MIGRATE, [BUILTIN[1].name], () => ({ action: 'remove' })); assert.equal(stored().length, 1);
});
