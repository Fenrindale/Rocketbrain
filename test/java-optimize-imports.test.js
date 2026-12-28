'use strict';

// Optimize Imports and the place of a new import (src/java/import-layout.js, runtime/java-inspections/ImportFacts.java, src/java/optimize-imports-vscode.js). What is expected was seen in
// IntelliJ IDEA 2026.3 (docs/desktop-05030-java-layout.md); the code is Rocketbrain's own. The tests that read Java use the engine of an installed app: ROCKETBRAIN_ENGINE_EXTENSION.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { readBundledEngine } = require('../src/java/bundled-engine');
const { LiveInspector } = require('../src/inspections/java-inspector');
const { readCodeStyle } = require('../src/java/code-style');
const { applied, importEdits, inTable, joinedEdits, mayJoin, optimizeEdits, readImports, sortedEdits, useCodeStyle } = require('../src/java/import-layout');
const { markJdtCompletions, resolveJdtCompletion } = require('../src/java/jdt-completion-acceptance');
const { FACTS, ownImports, ownImportsOf, registerOptimizeImports } = require('../src/java/optimize-imports-vscode');

const installed = process.env.ROCKETBRAIN_ENGINE_EXTENSION, engine = installed && readBundledEngine(path.resolve(installed)), skip = engine ? false : 'no engine in ROCKETBRAIN_ENGINE_EXTENSION';
let shared, folder;
/** What a text uses, as the inspector of these tests says it. */
function facts(text, name = 'A.java') {
  folder ??= fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'rb-imports-'))); shared ??= new LiveInspector({ engine, storage: path.join(os.tmpdir(), 'rb-inspector-of-tests'), onError: error => { throw error; } });
  return shared.imports({ path: path.join(folder, name), text, modules: [{ level: 25, system: engine.javaHome, sources: [folder], classpath: [], roots: [folder] }] });
}
test.after(async () => { shared?.dispose(); if (folder) { await new Promise(resolve => { setTimeout(resolve, 200); }); fs.rmSync(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); } });

/** cases: [{ name, style?, code, to }]. A second time nothing changes. */
function importCases(title, cases) {
  test(`Optimize Imports: ${title}`, { skip, timeout: 180_000 }, async t => {
    for (const { name, style = {}, code, to } of cases) await t.test(name, async () => {
      assert.deepEqual(readCodeStyle(style), style, 'the settings are known'); const made = applied(code, optimizeEdits(code, await facts(code), style)); assert.equal(made, to);
      assert.equal(applied(made, optimizeEdits(made, await facts(made), style)), made, 'the second time');
    });
  });
}
const added = (text, names, style) => applied(text, importEdits(text, names.map(name => name.startsWith('static ') ? { name: name.slice(7), isStatic: true } : { name }), style));

importCases('the order, the rows and the counts', [
  { name: 'every row in its order', code: `package demo;
import java.util.zip.ZipFile;
import java.util.List;
import java.util.function.Function;
import java.util.Map.Entry;
import java.util.Map;
import java.io.File;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.TimeUnit;
import javax.swing.JButton;
import javax.annotation.processing.Processor;
import org.w3c.dom.Node;
import org.xml.sax.InputSource;
class A { ZipFile a; List b; Function c; Entry d; Map e; File f; AtomicInteger g; TimeUnit h; JButton i; Processor j; Node k; InputSource l; }
`, to: `package demo;
import org.w3c.dom.Node;
import org.xml.sax.InputSource;

import javax.annotation.processing.Processor;
import javax.swing.*;
import java.io.File;
import java.util.List;
import java.util.Map;
import java.util.Map.Entry;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.function.Function;
import java.util.zip.ZipFile;
class A { ZipFile a; List b; Function c; Entry d; Map e; File f; AtomicInteger g; TimeUnit h; JButton i; Processor j; Node k; InputSource l; }
` },
  { name: 'five classes of a package become a star', code: `package demo;
import java.util.List;
import java.util.ArrayList;
import java.util.Map;
import java.util.HashMap;
import java.util.Set;
import java.util.concurrent.TimeUnit;
class A { List b; ArrayList c; Map d; HashMap e; Set f; TimeUnit g; }
`, to: `package demo;
import java.util.*;
import java.util.concurrent.TimeUnit;
class A { List b; ArrayList c; Map d; HashMap e; Set f; TimeUnit g; }
` },
  { name: 'four do not', code: `package demo;
import java.util.List;
import java.util.ArrayList;
import java.util.Map;
import java.util.HashMap;
class A { List b; ArrayList c; Map d; HashMap e; }
`, to: `package demo;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
class A { List b; ArrayList c; Map d; HashMap e; }
` },
  { name: 'without single class imports', style: { USE_SINGLE_CLASS_IMPORTS: false }, code: `package demo;
import java.util.List;
import java.util.Map.Entry;
import java.io.File;
import static java.lang.Math.max;
class A { List a; Entry b; File d; int c = max(1, 2); }
`, to: `package demo;
import java.io.*;
import java.util.*;
import java.util.Map.*;

import static java.lang.Math.*;
class A { List a; Entry b; File d; int c = max(1, 2); }
` },
  { name: 'packages that always come with a star', style: { PACKAGES_TO_USE_IMPORT_ON_DEMAND: 'java.io.**|java.util.concurrent.*|static java.lang.Math.*' }, code: `package demo;
import java.io.File;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import javax.swing.JButton;
import static java.lang.Math.max;
class A { File a; TimeUnit b; AtomicInteger c; JButton d; int c = max(1, 2); }
`, to: `package demo;
import javax.swing.JButton;
import java.io.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicInteger;

import static java.lang.Math.*;
class A { File a; TimeUnit b; AtomicInteger c; JButton d; int c = max(1, 2); }
` },
  { name: 'a class within a class counts for its own', code: `package demo;
import java.util.List;
import java.util.ArrayList;
import java.util.Map;
import java.util.Map.Entry;
import java.util.HashMap;
class A { List b; ArrayList c; Map d; HashMap e; Entry f; }
`, to: `package demo;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Map.Entry;
class A { List b; ArrayList c; Map d; HashMap e; Entry f; }
` },
  { name: 'three static names of a class', code: `package demo;
import static java.lang.Math.max;
import static java.lang.Math.min;
import static java.lang.Math.abs;
import static java.util.Collections.sort;
import static java.util.Collections.emptyList;
class A { int a = max(1, min(2, abs(3))); Object b = emptyList(); void m() { sort(null); } }
`, to: `package demo;
import static java.lang.Math.*;
import static java.util.Collections.emptyList;
import static java.util.Collections.sort;
class A { int a = max(1, min(2, abs(3))); Object b = emptyList(); void m() { sort(null); } }
` },
  { name: 'static imports by name', style: { NAMES_COUNT_TO_USE_IMPORT_ON_DEMAND: 99 }, code: `package demo;
import static java.util.Locale.US;
import static java.util.Locale.forLanguageTag;
import static java.util.Locale.UK;
import static java.util.Locale.getDefault;
import static java.util.Locale.Category;
import static java.util.Map.entry;
import static java.util.Map.Entry.comparingByKey;
class X { Object a = US, b = UK, c = forLanguageTag(""), d = getDefault(), e = Category.DISPLAY, f = entry(1, 2), g = comparingByKey(); }
`, to: `package demo;
import static java.util.Locale.Category;
import static java.util.Locale.UK;
import static java.util.Locale.US;
import static java.util.Locale.forLanguageTag;
import static java.util.Locale.getDefault;
import static java.util.Map.Entry.comparingByKey;
import static java.util.Map.entry;
class X { Object a = US, b = UK, c = forLanguageTag(""), d = getDefault(), e = Category.DISPLAY, f = entry(1, 2), g = comparingByKey(); }
` },
  { name: 'a table with the static ones first', style: { IMPORT_LAYOUT_TABLE: 'static *||java.**||javax.**||*' }, code: `package demo;
import java.util.List;
import static java.util.Map.entry;
import java.io.File;
import static java.lang.Math.max;
import org.w3c.dom.Node;
import javax.annotation.processing.Processor;
class A { List a; File b; Node c; Object d = entry(1, max(1, 2)); Processor e; }
`, to: `package demo;
import static java.lang.Math.max;
import static java.util.Map.entry;

import java.io.File;
import java.util.List;

import javax.annotation.processing.Processor;

import org.w3c.dom.Node;
class A { List a; File b; Node c; Object d = entry(1, max(1, 2)); Processor e; }
` },
  { name: 'rows without their subpackages', style: { IMPORT_LAYOUT_TABLE: 'java.util.*||java.**||*||static java.util.*||static *' }, code: `package demo;
import java.util.List;
import java.util.concurrent.TimeUnit;
import java.util.Map.Entry;
import static java.util.Map.entry;
import static java.util.List.of;
import java.io.File;
import static java.lang.Math.max;
import org.w3c.dom.Node;
import javax.annotation.processing.Processor;
class A { List a; File b; Node c; Object d = entry(1, max(1, 2)), f = of(); Processor e; TimeUnit g; Entry h; }
`, to: `package demo;
import java.util.List;

import java.io.File;
import java.util.Map.Entry;
import java.util.concurrent.TimeUnit;

import javax.annotation.processing.Processor;
import org.w3c.dom.Node;

import static java.lang.Math.max;
import static java.util.List.of;
import static java.util.Map.entry;
class A { List a; File b; Node c; Object d = entry(1, max(1, 2)), f = of(); Processor e; TimeUnit g; Entry h; }
` },
  { name: 'the longest name of a row wins', style: { IMPORT_LAYOUT_TABLE: 'java.**||java.util.**||java.util.concurrent.**||*' }, code: `package demo;
import java.util.List;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import java.io.File;
import org.w3c.dom.Node;
class A { List a; File b; TimeUnit c; AtomicInteger d; Node e; }
`, to: `package demo;
import java.io.File;

import java.util.List;

import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;

import org.w3c.dom.Node;
class A { List a; File b; TimeUnit c; AtomicInteger d; Node e; }
` },
  { name: 'several blank rows', style: { IMPORT_LAYOUT_TABLE: '*|||java.**||||static *' }, code: `package demo;
import java.util.List;
import org.w3c.dom.Node;
import static java.util.Map.entry;
class A { List a; Node e; Object b = entry(1, 2); }
`, to: `package demo;
import org.w3c.dom.Node;


import java.util.List;



import static java.util.Map.entry;
class A { List a; Node e; Object b = entry(1, 2); }
` },
  { name: 'a table without a row for all others', style: { IMPORT_LAYOUT_TABLE: 'java.**||javax.**' }, code: `package demo;
import java.util.List;
import org.w3c.dom.Node;
import org.xml.sax.InputSource;
import javax.annotation.processing.Processor;
import static java.util.Map.entry;
class A { List a; Node c; Processor e; InputSource f; Object d = entry(1, 1); }
`, to: `package demo;
import java.util.List;

import javax.annotation.processing.Processor;

import static java.util.Map.entry;
import org.w3c.dom.Node;
import org.xml.sax.InputSource;
class A { List a; Node c; Processor e; InputSource f; Object d = entry(1, 1); }
` },
  { name: 'static imports among the others', style: { LAYOUT_STATIC_IMPORTS_SEPARATELY: false }, code: `package demo;
import java.util.List;
import static java.util.Map.entry;
import java.io.File;
import static java.lang.Math.max;
import org.w3c.dom.Node;
import static org.w3c.dom.Node.TEXT_NODE;
class A { List a; File b; Node c; Object d = entry(1, max(1, 2)), e = TEXT_NODE; }
`, to: `package demo;
import org.w3c.dom.Node;
import static org.w3c.dom.Node.TEXT_NODE;

import java.io.File;
import static java.lang.Math.max;
import java.util.List;
import static java.util.Map.entry;
class A { List a; File b; Node c; Object d = entry(1, max(1, 2)), e = TEXT_NODE; }
` },
  { name: 'the star stands before the classes of its package', style: { CLASS_COUNT_TO_USE_IMPORT_ON_DEMAND: 2 }, code: `package demo;
import java.util.List;
import java.util.Map;
import java.awt.Button;
import java.awt.Color;
import java.util.concurrent.TimeUnit;
import java.util.Map.Entry;
class A { List a; Map b; Button c; Color d; TimeUnit e; Entry f; }
`, to: `package demo;
import java.awt.*;
import java.util.*;
import java.util.List;
import java.util.Map.Entry;
import java.util.concurrent.TimeUnit;
class A { List a; Map b; Button c; Color d; TimeUnit e; Entry f; }
` },
]);

importCases('what goes and what stays', [
  { name: 'nothing is used', code: `package demo;
import java.util.List;
import java.util.Map;

class A { }
`, to: `package demo;

class A { }
` },
  { name: 'twice the same', code: `package demo;
import java.util.List;
import java.util.List;
import java.util.*;
class A { List a; }
`, to: `package demo;
import java.util.List;
class A { List a; }
` },
  { name: 'a star that nobody needs', code: `package demo;
import java.util.*;
import java.io.*;
class A { List b; }
`, to: `package demo;
import java.util.List;
class A { List b; }
` },
  { name: 'names in JavaDoc count', code: `package demo;
import java.util.List;
import java.util.Map;
import java.io.File;
/** See {@link List} and {@link Map#get}, {@code File}. */
class A { }
`, to: `package demo;
import java.util.List;
import java.util.Map;
/** See {@link List} and {@link Map#get}, {@code File}. */
class A { }
` },
  { name: 'parameters in a link of JavaDoc', code: `package demo;
import java.util.List;
import java.util.Map;
import java.io.File;
import java.io.IOException;
import java.util.Set;
class A { /** @see String#equals(Object) x
 * @see A#n(Map, List)
 * @throws IOException if
 * @param Set x */ void m() { }
 void n(Object a, Object b) { } }
`, to: `package demo;
import java.io.IOException;
import java.util.List;
import java.util.Map;
class A { /** @see String#equals(Object) x
 * @see A#n(Map, List)
 * @throws IOException if
 * @param Set x */ void m() { }
 void n(Object a, Object b) { } }
` },
  { name: 'classes of the file itself', code: `package demo;
import demo.A.B;
import demo.A.C;
class A { static class B {} static class C {} }
class D { B b; }
`, to: `package demo;
import demo.A.B;
class A { static class B {} static class C {} }
class D { B b; }
` },
  { name: 'only the outer class is named', code: `package demo;
import java.util.Map;
import java.util.Map.Entry;
import java.util.AbstractMap.SimpleEntry;
class A { Map.Entry a; }
`, to: `package demo;
import java.util.Map;
class A { Map.Entry a; }
` },
  { name: 'static names that are inherited', code: `package demo;
import static java.util.LinkedHashMap.newLinkedHashMap;
import static java.time.LocalDate.MAX;
import static java.sql.Timestamp.valueOf;
import static java.sql.Timestamp.parse;
import static java.sql.Timestamp.UTC;
class A { Object b = MAX, c = newLinkedHashMap(1), d = valueOf(""), e = parse("x"), f = UTC(1, 2, 3, 4, 5, 6); }
`, to: `package demo;
import static java.sql.Timestamp.*;
import static java.time.LocalDate.MAX;
import static java.util.LinkedHashMap.newLinkedHashMap;
class A { Object b = MAX, c = newLinkedHashMap(1), d = valueOf(""), e = parse("x"), f = UTC(1, 2, 3, 4, 5, 6); }
` },
  { name: 'only whole names in the code', code: `package demo;
import java.util.List;
class A { java.util.List a; }
`, to: `package demo;
class A { java.util.List a; }
` },
  { name: 'a class that nobody knows', code: `package demo;
import foo.bar.Baz;
import foo.bar.Unused;
import java.util.List;
import foo.star.*;
import static foo.bar.Baz.qux;
import static foo.bar.Baz.unusedToo;
class A { Baz a; List b; Object c = qux(); }
`, to: `package demo;
import foo.bar.Baz;
import foo.star.*;

import java.util.List;

import static foo.bar.Baz.qux;
class A { Baz a; List b; Object c = qux(); }
` },
  { name: 'several that nobody knows', code: `package demo;
import a.A1;
import a.A2;
import a.A3;
import a.A4;
import a.A5;
import static s.S.a;
import static s.S.b;
import static s.S.c;
import static s.S.d;
class X { A1 a; A2 b; A3 c; A4 d; A5 e; int f = a + b + c; }
`, to: `package demo;
import a.*;
class X { A1 a; A2 b; A3 c; A4 d; A5 e; int f = a + b + c; }
` },
  { name: 'a star stays while a name is unknown', code: `package demo;
import java.util.*;
class X { List a; Nope e; }
`, to: `package demo;
import java.util.List;
class X { List a; Nope e; }
` },
]);

importCases('two classes with one name', [
  { name: 'List of two packages', code: `package demo;
import java.util.*;
import java.awt.*;
import java.util.List;
class A { List b; ArrayList c; Map d; HashMap e; Set f; Button g; Color h; }
`, to: `package demo;
import java.awt.*;
import java.util.*;
import java.util.List;
class A { List b; ArrayList c; Map d; HashMap e; Set f; Button g; Color h; }
` },
  { name: 'Date and Array', code: `package demo;
import java.util.List;
import java.util.ArrayList;
import java.util.Map;
import java.util.HashMap;
import java.util.Date;
import java.sql.Array;
import java.sql.Blob;
import java.sql.Clob;
import java.sql.Connection;
import java.sql.Driver;
import java.sql.NClob;
class A { List b; ArrayList c; Map d; HashMap e; Date f; Array g; Blob h; Clob i; Connection j; Driver k; NClob l; }
`, to: `package demo;
import java.sql.*;
import java.util.*;
import java.util.Date;
class A { List b; ArrayList c; Map d; HashMap e; Date f; Array g; Blob h; Clob i; Connection j; Driver k; NClob l; }
` },
  { name: 'a name of java.lang', style: { CLASS_COUNT_TO_USE_IMPORT_ON_DEMAND: 2 }, code: `package demo;
import java.lang.module.Configuration;
import java.lang.module.ModuleFinder;
import com.sun.jdi.Method;
import com.sun.jdi.Field;
class A { Configuration a; ModuleFinder b; Method c; Field d; Module f; Object g; Character h; VirtualMachineError i; }
`, to: `package demo;
import com.sun.jdi.*;

import java.lang.module.*;
class A { Configuration a; ModuleFinder b; Method c; Field d; Module f; Object g; Character h; VirtualMachineError i; }
` },
  { name: 'a method of two classes', code: `package demo;
import static java.lang.Math.*;
import static java.util.Collections.*;
class A { Object c = max(null); int d = max(1, 2); double e = sin(1); Object f = emptyList(); }
`, to: `package demo;
import static java.lang.Math.max;
import static java.lang.Math.sin;
import static java.util.Collections.emptyList;
import static java.util.Collections.max;
class A { Object c = max(null); int d = max(1, 2); double e = sin(1); Object f = emptyList(); }
` },
  { name: 'classes and static names', style: { NAMES_COUNT_TO_USE_IMPORT_ON_DEMAND: 2, CLASS_COUNT_TO_USE_IMPORT_ON_DEMAND: 2 }, code: `package demo;
import static java.util.Locale.US;
import static java.util.Locale.UK;
import static java.util.Locale.Category;
class A { Object a = US, b = UK; Category c; }
`, to: `package demo;
import static java.util.Locale.*;
class A { Object a = US, b = UK; Category c; }
` },
  { name: 'an unknown class beside a star', code: `package demo;
import a.Foo;
import a.*;
class A { Foo a; }
`, to: `package demo;
import a.*;
import a.Foo;
class A { Foo a; }
` },
]);

importCases('imports of modules', [
  { name: 'it stays', code: `package demo;
import module java.base;
class A { List a; File b; }
`, to: `package demo;
import module java.base;
class A { List a; File b; }
` },
  { name: 'it is taken apart', style: { PRESERVE_MODULE_IMPORTS: false }, code: `package demo;
import module java.base;
class A { List a; File b; }
`, to: `package demo;
import java.io.File;
import java.util.List;
class A { List a; File b; }
` },
  { name: 'one without use goes', style: { DELETE_UNUSED_MODULE_IMPORTS: true }, code: `package demo;
import module java.sql;
import module java.base;
import module java.desktop;
class A { List a; File b; Connection c; }
`, to: `package demo;
import module java.base;
import module java.sql;
class A { List a; File b; Connection c; }
` },
  { name: 'two modules know the name', code: `package demo;
import module java.base;
import module java.desktop;
import java.util.List;
class A { List a; JButton b; }
`, to: `package demo;
import module java.base;
import module java.desktop;

import java.util.List;
class A { List a; JButton b; }
` },
  { name: 'a class that the module brings', code: `package demo;
import module java.base;
import java.util.Map;
import java.util.List;
import java.io.File;
class A { List a; Map b; }
`, to: `package demo;
import module java.base;
class A { List a; Map b; }
` },
  { name: 'a file without a class', code: `import java.util.List;
import java.io.File;
import java.awt.Button;
void main() { List a; File b; Button c; IO.println(1); }
`, to: `import java.awt.*;
import java.util.List;
void main() { List a; File b; Button c; IO.println(1); }
` },
  { name: 'a row for modules in the table', style: { IMPORT_LAYOUT_TABLE: '*||module *||static *' }, code: `package demo;
import java.util.List;
import module java.base;
import java.awt.*;
class A { List a; File b; Map c; Button d; }
`, to: `package demo;
import java.awt.*;
import java.util.List;

import module java.base;
class A { List a; File b; Map c; Button d; }
` },
]);

importCases('texts that are not written to their end, or oddly', [
  { name: 'the word package in the comment above', code: `/* Part of the
   package files of the shop. */
package demo;
import java.util.Map;
import demo.Map.Pin;
import java.util.List;
class A { Map a; List b; }
`, to: `/* Part of the
   package files of the shop. */
package demo;
import java.util.List;
import java.util.Map;
class A { Map a; List b; }
` },
  { name: 'a package line without its semicolon', code: `package demo
import java.util.Map;
import java.util.List;
class A { Map a; List b; }
`, to: `package demo
import java.util.List;
import java.util.Map;
class A { Map a; List b; }
` },
  { name: 'imports without their semicolons', code: `package demo;
import java.util.Map
import java.util.Set
import java.util.List;
class A { Map a; List b; }
`, to: `package demo;
import java.util.List;
import java.util.Map
class A { Map a; List b; }
` },
  { name: 'a name that ends too early', code: `package demo;
import java.util.Set;
import java.io
class A { }
`, to: `package demo;
class A { }
` },
]);

importCases('names that stay as they are', [
  { name: 'twice the same: the comment stays, which the original loses', code: `package demo;
import java.util.List; // the one of the desk
import java.util.Map;
import java.util.List;
class A { List a; Map b; }
`, to: `package demo;
import java.util.List; // the one of the desk
import java.util.Map;
class A { List a; Map b; }
` },
  { name: 'a missing class of a well-known name', style: { CLASS_COUNT_TO_USE_IMPORT_ON_DEMAND: 2 }, code: `package demo;
import foo.bar.List;
import java.awt.Font;
import java.awt.Color;
import java.util.Map;
import java.util.Set;
class A { List a; Font b; Color c; Map d; Set e; }
`, to: `package demo;
import foo.bar.List;

import java.awt.*;
import java.util.*;
class A { List a; Font b; Color c; Map d; Set e; }
` },
  { name: 'a missing * counts as one of its names', style: { CLASS_COUNT_TO_USE_IMPORT_ON_DEMAND: 3 }, code: `package demo;
import static foo.Util.*;
import static foo.Util.go;
import static foo.Util.run;
import foo.bar.*;
import foo.bar.Baz;
class A { Object a = go(); Object b = stop(), c = run(); Baz d; Qux e; }
`, to: `package demo;
import foo.bar.*;
import foo.bar.Baz;

import static foo.Util.*;
class A { Object a = go(); Object b = stop(), c = run(); Baz d; Qux e; }
` },
  { name: 'two imports of one name: the first counts', style: { CLASS_COUNT_TO_USE_IMPORT_ON_DEMAND: 1 }, code: `package demo;
import java.util.List;
import java.util.Map;
import java.awt.Font;
import java.awt.List;
class A { List a; Font b; Map c; }
`, to: `package demo;
import java.awt.*;
import java.util.*;
import java.util.List;
class A { List a; Font b; Map c; }
` },
  { name: 'the first of them is missing', code: `package demo;
import foo.bar.List;
import java.util.List;
class A { List a; }
`, to: `package demo;
import foo.bar.List;
class A { List a; }
` },
  { name: 'two of them are missing: the last counts', code: `package demo;
import foo.bar.List;
import foo.List;
import java.awt.List;
class A { List a; }
`, to: `package demo;
import foo.List;
class A { List a; }
` },
  { name: 'a static name that the * of a class has too', style: { CLASS_COUNT_TO_USE_IMPORT_ON_DEMAND: 1, NAMES_COUNT_TO_USE_IMPORT_ON_DEMAND: 1 }, code: `package demo;
import java.util.Map.Entry;
import static java.util.List.of;
class A { Entry a; Object b = of(1); }
`, to: `package demo;
import java.util.Map.*;

import static java.util.List.of;
class A { Entry a; Object b = of(1); }
` },
  { name: 'a class imported both ways', code: `package demo;
import static java.lang.Thread.State;
import java.lang.Thread.State;
import static java.util.Map.Entry;
class A { State a; Entry b; }
`, to: `package demo;
import java.lang.Thread.State;

import static java.util.Map.Entry;
class A { State a; Entry b; }
` },
  { name: 'a nested class that is not open', code: `package demo;
import java.util.Collections;
import java.util.Collections.EmptyList;
class A { Collections a; EmptyList b; }
`, to: `package demo;
import java.util.Collections;
import java.util.Collections.EmptyList;
class A { Collections a; EmptyList b; }
` },
  { name: 'a missing name beside a missing *', code: `package demo;
import static foo.Util.*;
import static foo.Util.go;
class A { Object a = go(); Object b = stop(); }
`, to: `package demo;
import static foo.Util.*;
import static foo.Util.go;
class A { Object a = go(); Object b = stop(); }
` },
]);

importCases('names whose classes are missing', [
  { name: 'the owner of a method reference and of super', code: `package demo;
import foo.Desk;
import foo.Drawer;
import foo.Lid;
import foo.Unused;
class A implements Lid { Object m(Desk d) { Runnable r = Lid.super::close; return d.all().map(Drawer::size); } }
`, to: `package demo;
import foo.Desk;
import foo.Drawer;
import foo.Lid;
class A implements Lid { Object m(Desk d) { Runnable r = Lid.super::close; return d.all().map(Drawer::size); } }
` },
  { name: 'a "*" that brings only a nested class that is not open', code: `package demo;
import java.util.HashMap.*;
import java.util.Map;
class A { Node a; Map b; }
`, to: `package demo;
import java.util.HashMap.Node;
import java.util.Map;
class A { Node a; Map b; }
` },
  { name: 'the same with a static one', code: `package demo;
import static java.util.HashMap.*;
class A { Node a; }
`, to: `package demo;
import static java.util.HashMap.Node;
class A { Node a; }
` },
  { name: 'names that one of several static "*" may bring', code: `package demo;
import static foo.Paint.*;
import static foo.Paint.RED;
import static foo.Paint.BLUE;
import static foo.Paint.GREEN;
import static foo.Wood.*;
class A { Object a = RED + BLUE + GREEN; }
`, to: `package demo;
import static foo.Paint.*;
import static foo.Paint.BLUE;
import static foo.Paint.GREEN;
import static foo.Paint.RED;
import static foo.Wood.*;
class A { Object a = RED + BLUE + GREEN; }
` },
  { name: 'the constants of a switch over something unknown', code: `package demo;
import foo.Desk;
import static java.util.concurrent.TimeUnit.DAYS;
import static java.util.concurrent.TimeUnit.HOURS;
class A { int m(Desk d) { return switch (d.unit()) { case DAYS, HOURS -> 1; default -> 0; }; } }
`, to: `package demo;
import foo.Desk;

import static java.util.concurrent.TimeUnit.DAYS;
import static java.util.concurrent.TimeUnit.HOURS;
class A { int m(Desk d) { return switch (d.unit()) { case DAYS, HOURS -> 1; default -> 0; }; } }
` },
  { name: 'the class in "outer.new Inner()" belongs to the outer one, unless an import that leads nowhere has its name', code: `package demo;
import foo.Desk;
import foo.Desk.Drawer;
import java.util.Map.Entry;
class A { Object m(Desk d) { return d.new Drawer().put(d.new Entry()); } }
`, to: `package demo;
import foo.Desk;
import foo.Desk.Drawer;
class A { Object m(Desk d) { return d.new Drawer().put(d.new Entry()); } }
` },
  { name: 'code over which the compiler gives up: a reference to a method of a missing class', code: `package demo;
import foo.Desk;
import foo.Pair;
import foo.Task;
import foo.Unused;
import java.util.List;
import java.util.Map;
import java.util.Set;
import static java.lang.Math.max;
class A { int most = max(1, 2); /** @see Set */ <T> Pair<T> ask(Task<T> task) { return null; } String go() { return ""; } void m() { Pair<List<String>> all = ask(this::go); } }
`, to: `package demo;
import foo.Pair;
import foo.Task;

import java.util.List;
import java.util.Set;

import static java.lang.Math.max;
class A { int most = max(1, 2); /** @see Set */ <T> Pair<T> ask(Task<T> task) { return null; } String go() { return ""; } void m() { Pair<List<String>> all = ask(this::go); } }
` },
  { name: 'code over which the compiler gives up: two missing classes in one case', code: `package demo;
import foo.Desk;
import foo.Unused;
import java.util.List;
import java.util.Map;
class A { void m(Desk desk) { switch (desk.part()) { case Desk.Lid _, Desk.Leg _ -> List.of(); default -> { } } } }
`, to: `package demo;
import foo.Desk;

import java.util.List;
class A { void m(Desk desk) { switch (desk.part()) { case Desk.Lid _, Desk.Leg _ -> List.of(); default -> { } } } }
` },
  { name: 'a "*" of a class that is there but not open brings nothing', code: `package demo;
import static java.util.HashMap.Node.*;
import static foo.Wood.*;
class A { Object a = OAK; }
`, to: `package demo;
import static foo.Wood.*;
class A { Object a = OAK; }
` },
  { name: 'code that the compiler skips in a broken file', code: `package demo;
import foo.Desk;
import foo.Lid;
import foo.Unused;
class A { void a() { } ) void m(Object o) { Object a = new Desk(1); if (o instanceof Lid(int s)) { } } }
`, to: `package demo;
import foo.Desk;
import foo.Lid;
class A { void a() { } ) void m(Object o) { Object a = new Desk(1); if (o instanceof Lid(int s)) { } } }
` },
]);

importCases('modules that share names', [
  { name: 'one hands the other on', code: `package demo;
import module java.sql;
import module java.logging;
import java.util.List;
class A { Logger a; List b; }
`, to: `package demo;
import module java.sql;

import java.util.List;
class A { Logger a; List b; }
` },
  { name: 'a class that only one module has', style: { CLASS_COUNT_TO_USE_IMPORT_ON_DEMAND: 1 }, code: `package demo;
import module java.desktop;
import java.time.Duration;
class A { Duration a; }
`, to: `package demo;
import module java.desktop;

import java.time.*;
class A { Duration a; }
` },
  { name: 'a class that a module has twice', style: { CLASS_COUNT_TO_USE_IMPORT_ON_DEMAND: 1 }, code: `package demo;
import module java.desktop;
import javax.swing.text.Document;
class A { Document a; }
`, to: `package demo;
import module java.desktop;

import javax.swing.text.Document;
class A { Document a; }
` },
  { name: 'one without use does not make a name unclear', style: { DELETE_UNUSED_MODULE_IMPORTS: true }, code: `package demo;
import module java.base;
import module java.desktop;
import java.util.List;
class A { List a; }
`, to: `package demo;
import module java.base;
class A { List a; }
` },
]);

importCases('comments and blank lines', [
  { name: 'a comment behind an import goes with it', code: `package demo;
import java.util.List; // the list
import java.io.File;
class A { List a; File b; }
`, to: `package demo;
import java.io.File;
import java.util.List; // the list
class A { List a; File b; }
` },
  { name: 'a comment between two imports', code: `package demo;
import java.util.List;
// about files
import java.io.File;
import java.util.Map;

/** x */
class A { List a; File b; }
`, to: `package demo;
import java.io.File;
import java.util.List;

// about files

/** x */
class A { List a; File b; }
` },
  { name: 'the order is right already', code: `package demo;
import java.io.File;
// the list
import java.util.List;
class A { List a; File b; }
`, to: `package demo;
import java.io.File;
// the list
import java.util.List;
class A { List a; File b; }
` },
  { name: 'the comment above the first', code: `/* Licence */
import java.util.List;
import java.io.File;
class A { List a; File b; }
`, to: `/* Licence */
import java.io.File;
import java.util.List;
class A { List a; File b; }
` },
  { name: 'a comment within an import', code: `package demo;
import java.util./* x */List;
import java.io.File;
class A { List a; File b; }
`, to: `package demo;
import java.io.File;
import java.util./* x */List;
class A { List a; File b; }
` },
  { name: 'none is left before a comment', code: `package demo;

import java.util.List;
// x
class A { }
`, to: `package demo;

// x
class A { }
` },
  { name: 'none is left before a blank line', code: `package demo;

import java.util.List;
import java.util.Map;

class A { }
`, to: `package demo;

class A { }
` },
  { name: 'blank lines may stay', style: { KEEP_BLANK_LINES_BETWEEN_IMPORTS: true }, code: `package demo;
import java.util.List;

import java.io.File;


import java.util.Map;
class A { List a; File b; Map c; }
`, to: `package demo;
import java.io.File;
import java.util.List;
import java.util.Map;
class A { List a; File b; Map c; }
` },
  { name: 'comments behind lines that become one', code: `package demo;
import java.util.List; // l
import java.util.Map; // m
import java.util.Set; // s
import java.util.HashMap; // h
import java.util.ArrayList; // a
class A { List a; Map b; Set c; HashMap d; ArrayList e; }
`, to: `package demo;
import java.util.*;
class A { List a; Map b; Set c; HashMap d; ArrayList e; }
` },
  { name: 'imports over several lines', code: `package demo;
import   java . io . File ;
import java.util
   .List;
class A { List a; File b; }
`, to: `package demo;
import   java . io . File ;
import java.util
   .List;
class A { List a; File b; }
` },
  { name: 'lonely semicolons', code: `package demo;
import java.util.Map;;
import java.util.List;
;
class A { List a; Map b; }
`, to: `package demo;
import java.util.List;
import java.util.Map;

;
;
class A { List a; Map b; }
` },
]);

test('a new import stands beside its neighbours in the table and moves none of them', () => {
  const text = 'package demo;\n\nimport org.w3c.dom.Node;\n\nimport javax.swing.JButton;\nimport java.io.File;\nimport java.util.Map;\n\nimport static java.lang.Math.max;\n\nclass A {\n}\n', at = (name, before) => assert.equal(added(text, [name]), text.replace(before, `import ${name};\n${before}`));
  at('java.util.List', 'import java.util.Map;'); at('java.awt.Color', 'import java.io.File;'); at('javax.net.SocketFactory', 'import javax.swing.JButton;'); at('demo.other.Box', 'import org.w3c.dom.Node;'); at('static java.lang.Math.abs', 'import static java.lang.Math.max;');
  assert.equal(added(text, ['org.xml.sax.InputSource', 'java.util.Set', 'static java.util.List.of']), 'package demo;\n\nimport org.w3c.dom.Node;\nimport org.xml.sax.InputSource;\n\nimport javax.swing.JButton;\nimport java.io.File;\nimport java.util.Map;\nimport java.util.Set;\n\nimport static java.lang.Math.max;\nimport static java.util.List.of;\n\nclass A {\n}\n');
  // What stands there already, or comes with a star, is not written again.
  assert.equal(added(text, ['java.io.File', 'static java.lang.Math.max']), text); const star = text.replace('java.util.Map', 'java.util.*'); assert.equal(added(star, ['java.util.List']), star);
});

test('a new import stands behind the comment above its neighbour, and keeps the distances to the package and the class', () => {
  const noted = 'package demo;\n\nimport org.w3c.dom.Node;\n\n// files\nimport java.io.File;\n// maps\nimport java.util.Map;\n// end\n\nclass A {\n}\n';
  assert.equal(added(noted, ['java.awt.Color']), noted.replace('import java.io.File;', 'import java.awt.Color;\nimport java.io.File;')); assert.equal(added(noted, ['java.util.HashMap']), noted.replace('import java.util.Map;', 'import java.util.HashMap;\nimport java.util.Map;')); assert.equal(added(noted, ['org.w3c.dom.Text']), noted.replace('dom.Node;', 'dom.Node;\nimport org.w3c.dom.Text;'));
  const close = 'package demo;\nimport java.util.List;\nclass A {\n}\n'; assert.equal(added(close, ['java.util.Map']), 'package demo;\nimport java.util.List;\nimport java.util.Map;\n\nclass A {\n}\n'); assert.equal(added(close, ['java.io.File']), 'package demo;\n\nimport java.io.File;\nimport java.util.List;\nclass A {\n}\n');
  assert.equal(added('package demo;\n\n\n\nclass A {\n}\n', ['java.io.File']), 'package demo;\n\n\nimport java.io.File;\n\nclass A {\n}\n'); assert.equal(added('\n\nclass A {\n}\n', ['java.io.File']), 'import java.io.File;\n\nclass A {\n}\n');
});

test('a new import follows a table of its own', () => {
  const style = { IMPORT_LAYOUT_TABLE: 'static *|||java.**|java.util.concurrent.*||*' }, text = 'package demo;\n\nimport java.io.File;\n\nimport org.w3c.dom.Node;\n\nclass A {\n}\n';
  assert.equal(added(text, ['static java.lang.Math.max', 'java.util.concurrent.Future', 'java.util.List', 'demo.other.Box'], style), 'package demo;\n\nimport static java.lang.Math.max;\n\n\nimport java.io.File;\nimport java.util.List;\nimport java.util.concurrent.Future;\n\nimport demo.other.Box;\nimport org.w3c.dom.Node;\n\nclass A {\n}\n');
  assert.equal(added('import java.io.File;\n\nclass A {\n}\n', ['static java.lang.Math.max', 'java.util.List'], { LAYOUT_STATIC_IMPORTS_SEPARATELY: false }), 'import java.io.File;\nimport static java.lang.Math.max;\nimport java.util.List;\n\nclass A {\n}\n');
});

test('the first import stands below the package or the comment of the file, and above the class with its comment', () => {
  const cases = [['package demo;\n\nclass A {\n}\n', 'package demo;\n\n+\n\nclass A {\n}\n'], ['package demo; // t\nclass A {\n}\n', 'package demo; // t\n\n+\n\nclass A {\n}\n'], ['// Header\n\nclass A {\n}\n', '// Header\n\n+\n\nclass A {\n}\n'], ['/* Header */\n/** Doc. */\nclass A {\n}\n', '/* Header */\n\n+\n\n/** Doc. */\nclass A {\n}\n'],
    ['// About the class.\nclass A {\n}\n', '+\n\n// About the class.\nclass A {\n}\n'], ['package demo;\n\n// About the class.\nclass A {\n}\n', 'package demo;\n\n+\n\n// About the class.\nclass A {\n}\n'], ['class A {\n}\n', '+\n\nclass A {\n}\n'], ['package demo;', 'package demo;\n\n+\n'], ['', '+\n']];
  for (const [text, wanted] of cases) { assert.equal(added(text, ['java.util.List']), wanted.replace('+', 'import java.util.List;')); const lines = value => value.replaceAll('\n', '\r\n'); if (text.includes('\n')) assert.equal(added(lines(text), ['java.util.List']), lines(wanted).replace('+', 'import java.util.List;')); }
});

test('the fifth class of a package makes a star of them, and one that was clear until then gets a line', { skip, timeout: 180_000 }, async () => {
  const joined = async (text, name, style) => { const once = added(text, [name], style); return applied(once, joinedEdits(once, [name.startsWith('static ') ? { name: name.slice(7), isStatic: true } : { name }], await facts(once), style)); };
  const uses = 'class A {\n    ArrayList a;\n    HashMap b;\n    Map c;\n    Set d;\n    Connection e;\n    Date f;\n}\n', head = 'package demo;\n\nimport java.sql.*;\nimport java.util.ArrayList; // first\nimport java.util.HashMap;\nimport java.util.Map;\nimport java.util.Set;\n\n';
  assert.equal(await joined(head + uses, 'java.util.List'), `package demo;\n\nimport java.sql.*;\nimport java.sql.Date;\nimport java.util.*;\n\n${uses}`);
  const four = (head + uses).replace('import java.util.Set;\n', ''); assert.equal(await joined(four, 'java.util.List'), four.replace('import java.util.Map;', 'import java.util.List;\nimport java.util.Map;'));
  assert.equal(await joined('package demo;\n\nclass A {\n}\n', 'java.awt.Color'), 'package demo;\n\nimport java.awt.*;\n\nclass A {\n}\n');
  assert.equal(await joined('package demo;\n\nimport static java.lang.Math.abs;\nimport static java.lang.Math.min;\n\nclass A {\n}\n', 'static java.lang.Math.max'), 'package demo;\n\nimport static java.lang.Math.*;\n\nclass A {\n}\n');
  const module = 'package demo;\n\nimport module java.base;\n\nclass A {\n    List a;\n}\n'; assert.equal(await joined(module, 'java.util.List'), module);
  const twice = 'package demo;\n\nimport module java.desktop;\n\nclass A {\n    Document a;\n}\n', one = { CLASS_COUNT_TO_USE_IMPORT_ON_DEMAND: 1 }; assert.equal(await joined(twice, 'javax.swing.text.Document', one), twice.replace('desktop;\n', 'desktop;\n\nimport javax.swing.text.Document;\n'));
});

test('imports that the engine writes in its own order go where the table wants them', () => {
  const text = 'package demo;\n\nimport org.w3c.dom.Node;\n\nclass A {\n    Fil\n}\n', at = text.indexOf('\nclass'), use = { start: text.indexOf('Fil'), end: text.indexOf('Fil') + 3, text: 'File' };
  const { edits, added: names } = inTable(text, [{ start: at, end: at, text: 'import java.io.File;\n' }, use], {}); assert.deepEqual(names, [{ name: 'java.io.File', isStatic: false }]);
  assert.equal(applied(text, edits), text.replace('Fil\n', 'File\n').replace('Node;\n', 'Node;\n\nimport java.io.File;\n')); assert.equal(edits.at(-1), use, 'the other edits stay as they are');
  // More than an import: a comment, one that goes, and none at all.
  for (const other of [[{ start: at, end: at, text: '// new\nimport java.io.File;\n' }], [{ start: 15, end: at, text: 'import java.io.File;\n' }], [use]]) assert.deepEqual(inTable(text, other, {}), { edits: other, added: [] });
  const four = 'import java.util.A;\nimport java.util.B;\nimport java.util.C;\nimport java.util.D;\nclass X {}\n'; assert.equal(mayJoin(four, [{ name: 'java.util.D' }], {}), false); assert.equal(mayJoin(four, [{ name: 'java.util.D' }], { CLASS_COUNT_TO_USE_IMPORT_ON_DEMAND: 4 }), true); assert.equal(mayJoin('import javax.swing.JLabel;\n', [{ name: 'javax.swing.JLabel' }], {}), true);
});

test('nothing goes when nobody can say what the file uses', () => {
  const text = 'package demo;\nimport java.util.Map;\nimport static java.lang.Math.max;\nimport org.w3c.dom.Node;\nimport java.util.Map;\nclass A {}\n';
  assert.equal(applied(text, sortedEdits(text, {})), 'package demo;\nimport org.w3c.dom.Node;\n\nimport java.util.Map;\n\nimport static java.lang.Math.max;\nclass A {}\n');
  // An import that isn't written to its end, or something else between them, keeps everything where it is.
  for (const broken of ['import java.util.\nclass A {}\n', 'import java.util.Set;\nimport java..io;\nclass A {}\n', 'import java.util.Set;\nimport java.*.io;\nclass A {}\n', '<<<<<<< ours\nimport java.util.Set;\n=======\nimport java.util.List;\n>>>>>>> theirs\nclass A {}\n', 'import java.util.Set;\nint x;\nimport java.util.List;\nclass A {}\n']) { assert.equal(readImports(broken).isWhole, false); assert.deepEqual(sortedEdits(broken, {}), []); assert.deepEqual(optimizeEdits(broken, [['class', 'java.util.Map']], {}), []); }
});

// ----- In the editor

class Position { constructor(line, character) { Object.assign(this, { line, character }); } }
class Range { constructor(start, end) { Object.assign(this, { start, end }); } }
class TextEdit { constructor(range, newText) { Object.assign(this, { range, newText }); } }
/** As that of the editor: edits that are set come behind those that are there, and only setting nothing takes these away. */
class WorkspaceEdit { files = new Map(); entries() { return [...this.files.values()].map(({ uri, edits }) => [uri, edits]); } set(uri, edits) { if (!edits) this.files.delete(String(uri)); else this.files.set(String(uri), { uri, edits: [...this.files.get(String(uri))?.edits ?? [], ...edits] }); } replace(uri, range, text) { this.set(uri, [new TextEdit(range, text)]); } }
class Kind { constructor(value) { this.value = value; } contains(other) { return other.value === this.value || other.value.startsWith(`${this.value}.`); } }
const KIND = new Kind('source.organizeImports');
/** An editor with one file. answers: what the inspector says, one after the other. */
function editor(t, text, answers, settings) {
  const asked = [], document = { uri: 'file:///demo/A.java', languageId: 'java', version: 1, isClosed: false, getText: () => text, offsetAt: ({ line, character }) => text.split('\n').slice(0, line).reduce((sum, part) => sum + part.length + 1, 0) + character, positionAt: offset => { const lines = text.slice(0, offset).split('\n'); return new Position(lines.length - 1, lines.at(-1).length); } }; let provider;
  const vscode = { Position, Range, TextEdit, WorkspaceEdit, CodeAction: class { constructor(title, kind) { Object.assign(this, { title, kind }); } }, CodeActionKind: { SourceOrganizeImports: KIND }, languages: { registerCodeActionsProvider: (selector, made) => { provider = made; return { dispose() {} }; } },
    workspace: { isTrusted: true, textDocuments: [document], getConfiguration: () => ({ get: name => name === 'rocketbrain.java.codeStyle' ? settings : undefined }) }, commands: { async executeCommand(name, ...rest) { asked.push([name, ...rest]); const answer = answers.shift(); if (answer instanceof Error) throw answer; return answer; } } };
  const registered = registerOptimizeImports(vscode); t.after(() => { registered.dispose(); useCodeStyle(() => ({})); });
  const place = edit => ({ start: document.offsetAt(edit.range.start), end: document.offsetAt(edit.range.end), text: edit.newText }); return { vscode, document, asked, get provider() { return provider; }, after: edits => applied(text, edits.map(place)) };
}
const UNSORTED = 'package demo;\n\nimport java.util.Map;\nimport java.io.File;\n\nclass A {\n    File a;\n}\n';

test('Optimize Imports is an action of the editor that is worked out only for who asks for it', async t => {
  const lines = [['class', 'java.io.File']], window = editor(t, UNSORTED, [lines]), ask = only => window.provider.provideCodeActions(window.document, undefined, { only });
  assert.deepEqual(await ask(undefined), []); assert.deepEqual(await ask(new Kind('quickfix')), []); assert.deepEqual(window.asked, []);
  const [action] = await ask(KIND); assert.equal(action.kind, KIND); assert.deepEqual(window.asked, [[FACTS, window.document.uri, UNSORTED]]); assert.equal(window.after(action.edit.entries()[0][1]), UNSORTED.replace('import java.util.Map;\n', ''));
});

test('the inspector is asked twice, and without an answer the imports are only laid out', async t => {
  const lines = [['class', 'java.io.File'], ['class', 'java.util.Map']], sorted = UNSORTED.replace('import java.util.Map;\nimport java.io.File;', 'import java.io.File;\nimport java.util.Map;');
  for (const answers of [[Error('ended'), lines], [undefined, undefined], [Error('ended'), Error('ended')]]) { const window = editor(t, UNSORTED, [...answers]), [action] = await window.provider.provideCodeActions(window.document, undefined, { only: KIND }); assert.equal(window.asked.length, 2); assert.equal(window.after(action.edit.entries()[0][1]), sorted); }
  // Already right: an action without edits, so the editor doesn't say that there is none.
  const window = editor(t, sorted, [lines]), [action] = await window.provider.provideCodeActions(window.document, undefined, { only: KIND }); assert.deepEqual(action.edit.entries(), []);
});

test('an answer for a text that has changed is thrown away', async t => {
  const window = editor(t, UNSORTED, [[['class', 'java.io.File']]]), found = window.provider.provideCodeActions(window.document, undefined, { only: KIND }); window.document.version++; assert.deepEqual(await found, []);
});

test('an action and a completion of the engine write their import by the table of the settings', async t => {
  const text = 'package demo;\n\nimport org.w3c.dom.Node;\n\nclass A {\n    File a;\n}\n', settings = { IMPORT_LAYOUT_TABLE: 'java.**||*||static *' }, window = editor(t, text, [], settings), { vscode, document } = window;
  const engineEdit = () => new TextEdit(new Range(document.positionAt(text.indexOf('\nclass')), document.positionAt(text.indexOf('\nclass'))), 'import java.io.File;\n'), wanted = text.replace('import org', 'import java.io.File;\n\nimport org');
  assert.equal(window.after(await ownImports(vscode, document, [engineEdit()])), wanted);
  const action = { title: 'Import', edit: new WorkspaceEdit() }; action.edit.set(document.uri, [engineEdit()]); const other = [new TextEdit(new Range(new Position(0, 0), new Position(0, 0)), 'x')]; action.edit.set('file:///demo/B.java', other);
  await ownImportsOf(vscode, action); const now = new Map(action.edit.entries()); assert.equal(window.after(now.get(document.uri)), wanted, 'the edits of the engine are gone'); assert.deepEqual(now.get('file:///demo/B.java'), other, 'a file that is not open'); assert.deepEqual(window.asked, []);
  const plain = [new TextEdit(new Range(document.positionAt(20), document.positionAt(20)), 'x')]; assert.equal(await ownImports(vscode, document, plain), plain); assert.deepEqual(await ownImportsOf(vscode, { title: 'no edit' }), { title: 'no edit' });
});

test('an import of the engine that completes a package becomes a star in the same step', async t => {
  const text = 'package demo;\n\nimport java.util.ArrayList;\nimport java.util.HashMap;\nimport java.util.Map;\nimport java.util.Set;\n\nclass A {\n    Lis\n}\n', head = text.indexOf('import java.util.Map'), names = ['ArrayList', 'HashMap', 'List', 'Map', 'Set'];
  const edits = at => [new TextEdit(new Range(at(head), at(head)), 'import java.util.List;\n')], known = editor(t, text, [names.map(name => ['class', `java.util.${name}`])]);
  assert.equal(known.after(await ownImports(known.vscode, known.document, edits(known.document.positionAt))), 'package demo;\n\nimport java.util.*;\n\nclass A {\n    Lis\n}\n'); assert.equal(known.asked.length, 1);
  // Without an answer it keeps its own line.
  const unknown = editor(t, text, [undefined, undefined]); assert.equal(unknown.after(await ownImports(unknown.vscode, unknown.document, edits(unknown.document.positionAt))), text.replace('import java.util.Map;', 'import java.util.List;\nimport java.util.Map;'));
});

test('very long chains and comments say what they use as well', { skip, timeout: 120_000 }, async () => {
  const head = 'package demo;\n\nimport java.util.List;\nimport java.util.Map;\n\n', chain = `${head}class A {\n    Map<String, String> a;\n    Object b = new StringBuilder()${'.append(1)'.repeat(3000)};\n    Object c = 1${' + 1'.repeat(4000)};\n}\n`, long = `${head}/**\n * {@code ${'a b\n * '.repeat(20000)}}\n */\nclass A {\n    Map<String, String> a;\n}\n`;
  for (const text of [chain, long]) assert.equal(applied(text, optimizeEdits(text, await facts(text))), text.replace('import java.util.List;\n', ''));
});

test('more imports than the compiler tells problems lead nowhere', { skip, timeout: 60_000 }, async () => {
  const names = Array.from({ length: 150 }, (_, at) => `Part${at}`), text = `package demo;\n${names.map(name => `import foo.p${name}.${name};\n`).join('')}import static foo.Wood.*;\nclass A { Object a = OAK; Part149 b; }\n`;
  assert.equal(applied(text, optimizeEdits(text, await facts(text))), 'package demo;\nimport foo.pPart149.Part149;\n\nimport static foo.Wood.*;\nclass A { Object a = OAK; Part149 b; }\n');
});

test('classes of the own package need no import, and hide those of a star', { skip, timeout: 60_000 }, async () => {
  const files = { 'demo/List.java': 'package demo;\n\npublic class List {\n}\n', 'demo/Box.java': 'package demo;\n\npublic class Box {\n}\n' }, code = 'package demo;\n\nimport demo.Box;\nimport java.util.List;\nimport java.util.Map;\n\nclass Shelf {\n    Box a;\n    List b;\n    Map c;\n}\n';
  await facts('class A {\n}\n'); for (const [name, text] of Object.entries(files)) { fs.mkdirSync(path.join(folder, path.dirname(name)), { recursive: true }); fs.writeFileSync(path.join(folder, name), text); }
  try {
    const style = { CLASS_COUNT_TO_USE_IMPORT_ON_DEMAND: 2 }, optimized = async (text, own) => applied(text, optimizeEdits(text, await facts(text), own));
    assert.equal(await optimized(code, {}), code.replace('import demo.Box;\n', '')); assert.equal(await optimized(code, style), code.replace('import demo.Box;\n', '').replace('import java.util.List;\nimport java.util.Map;', 'import java.util.*;\nimport java.util.List;'));
    const own = code.replace('import java.util.List;\n', 'import java.util.Set;\n').replace('Box a', 'Set a'); assert.equal(await optimized(own, style), own.replace('import demo.Box;\nimport java.util.Set;\nimport java.util.Map;', 'import java.util.*;'));
  } finally { fs.rmSync(path.join(folder, 'demo'), { recursive: true, force: true }); }
});

test('the files of a package and of a module keep the imports of their annotations, comments and services', { skip, timeout: 60_000 }, async () => {
  await facts('class A {\n}\n'); fs.mkdirSync(path.join(folder, 'demo'), { recursive: true }); fs.writeFileSync(path.join(folder, 'demo/Printer.java'), 'package demo;\n\npublic interface Printer {\n}\n');
  const inPackage = '/**\n * About {@link List}.\n */\n@SuppressWarnings(Locale.LanguageRange.MAX_WEIGHT + "")\npackage demo.api;\n\nimport java.util.Map;\nimport java.util.Locale;\nimport java.util.List;\n';
  const inModule = 'import java.util.Map;\nimport java.sql.Driver;\nimport demo.Printer;\nimport demo.Set;\n\nmodule shop {\n    requires java.sql;\n    uses Printer;\n    provides Driver with Set;\n}\n';
  try {
    assert.equal(applied(inPackage, optimizeEdits(inPackage, await facts(inPackage, 'demo/api/package-info.java'))), inPackage.replace('import java.util.Map;\nimport java.util.Locale;\nimport java.util.List;', 'import java.util.List;\nimport java.util.Locale;'));
    assert.equal(applied(inModule, optimizeEdits(inModule, await facts(inModule, 'module-info.java'))), inModule.replace('import java.util.Map;\nimport java.sql.Driver;\nimport demo.Printer;\nimport demo.Set;', 'import demo.Printer;\nimport demo.Set;\n\nimport java.sql.Driver;'));
  } finally { fs.rmSync(path.join(folder, 'demo'), { recursive: true, force: true }); }
});

test('a repair of the inspector that needs a class writes its import by the same table', { skip, timeout: 120_000 }, async t => {
  t.after(() => useCodeStyle(() => ({}))); await facts('class A {\n}\n');
  const heads = ['', 'import java.io.File;\n\n', 'import org.w3c.dom.Node;\n\nimport java.io.File;\nimport java.util.Map;\nimport java.util.Set;\n\nimport static java.lang.Math.max;\n\n', 'import static java.lang.Math.max;\n\nimport java.io.File;\n\nimport org.w3c.dom.Node;\n\n', 'import java.util.concurrent.Future;\nimport org.w3c.dom.Node;\n\n'];
  const styles = [{}, { IMPORT_LAYOUT_TABLE: 'static *|||java.**||*' }, { IMPORT_LAYOUT_TABLE: 'java.util.*||java.**|||*' }, { IMPORT_LAYOUT_TABLE: 'org.**||java.util.concurrent.**||java.**||*' }, { LAYOUT_STATIC_IMPORTS_SEPARATELY: false }];
  const offered = async text => { const at = text.indexOf('equals'), list = await shared.offers({ path: path.join(folder, 'A.java'), text, modules: [{ level: 25, system: engine.javaHome, sources: [folder], classpath: [], roots: [folder] }] }, at), found = list.find(item => /Objects\.equals/u.test(item.title)); assert.ok(found, list.map(item => item.title).join(', ')); return applied(text, found.edits.map(([start, end, made]) => ({ start, end, text: made }))); };
  for (const style of styles) for (const head of heads) {
    useCodeStyle(() => style); const text = `package demo;\n\n${head}class A {\n    boolean is(Object one, Object other) {\n        return one.equals(other);\n    }\n}\n`;
    assert.equal(await offered(text), added(text, ['java.util.Objects'], style).replace('one.equals(other)', 'Objects.equals(one, other)'), JSON.stringify([style, head]));
  }
  // Counts and packages that always come with a star.
  const text = `package demo;\n\n${heads[2]}class A {\n    Map a;\n    Set b;\n    boolean is(Object one, Object other) {\n        return one.equals(other);\n    }\n}\n`, joined = text.replace('import java.util.Map;\nimport java.util.Set;', 'import java.util.*;').replace('one.equals(other)', 'Objects.equals(one, other)');
  for (const style of [{ CLASS_COUNT_TO_USE_IMPORT_ON_DEMAND: 3 }, { USE_SINGLE_CLASS_IMPORTS: false }, { PACKAGES_TO_USE_IMPORT_ON_DEMAND: 'java.util.*' }]) { useCodeStyle(() => style); assert.equal(await offered(text), joined, JSON.stringify(style)); }
});

test('a completion takes the import along, in its place or, when that cannot be told, where the engine wrote it', async t => {
  const text = 'package demo;\n\nimport org.w3c.dom.Node;\n\nclass A {\n    Fil\n}\n', window = editor(t, text, []), { vscode, document } = window, at = document.positionAt(text.indexOf('\nclass')), position = document.positionAt(text.indexOf('Fil') + 3);
  document.getWordRangeAtPosition = () => new Range(new Position(5, 4), position); const chosen = async () => { const [item] = markJdtCompletions(vscode, document, position, [{ label: 'File' }]); return (await resolveJdtCompletion(vscode, item, undefined, async asked => Object.assign(asked, { additionalTextEdits: [new TextEdit(new Range(at, at), 'import java.io.File;\n')] }))).additionalTextEdits; };
  assert.equal(window.after(await chosen()), text.replace('Node;\n', 'Node;\n\nimport java.io.File;\n')); vscode.workspace.getConfiguration = () => { throw Error('closed'); }; assert.equal(window.after(await chosen()), text.replace('\nclass', 'import java.io.File;\n\nclass'));
});
