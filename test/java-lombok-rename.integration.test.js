'use strict';

// Renames in a project with Lombok, with the real engine through the real entry of the Java features, and every result compiled by javac with
// Lombok as its processor. It needs the engine of an installed build, whose extension folder ROCKETBRAIN_ENGINE_EXTENSION names, and a jar of
// Lombok, ROCKETBRAIN_LOMBOK_TEST_JAR. Nothing is downloaded: the project names the jar by its path.

const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { setTimeout: wait } = require('node:timers/promises');
const { lombokVersion } = require('../src/java/annotation-processing');
const { readBundledEngine } = require('../src/java/bundled-engine');
const { configFor, namesFrom, sourceOf, subjectAt } = require('../src/java/lombok-made');
const { madeFrom } = require('../src/java/lombok-rename');
const { offsetAt, pointAt } = require('../src/java/usage-target');
const { openWindow } = require('./helpers/engine-real');
const { sha256, temporary, write } = require('./helpers/lombok-fixture');

const extension = process.env.ROCKETBRAIN_ENGINE_EXTENSION, jar = process.env.ROCKETBRAIN_LOMBOK_TEST_JAR, options = { skip: !(extension && jar) && 'needs an installed Java engine and a jar of Lombok', timeout: 900_000 };
async function until(check, time = 180_000) { for (const end = Date.now() + time; ;) { const value = check(); if (value) return value; if (Date.now() > end) throw Error('It did not happen: ' + check); await wait(50); } }

/** Compiles files with the javac of the engine: { errors, folder }. */
function compile(t, files) {
  const root = write(temporary(t, 'rb-lombok-javac-'), files), out = path.join(root, 'out'), tool = name => path.join(readBundledEngine(path.resolve(extension)).javaHome, 'bin', process.platform === 'win32' ? `${name}.exe` : name); fs.mkdirSync(out);
  const { stderr } = spawnSync(tool('javac'), ['-J-Duser.language=en', '-proc:full', '-nowarn', '-cp', jar, '-processorpath', jar, '-d', out, ...Object.keys(files).filter(name => name.endsWith('.java')).map(name => path.join(root, name))], { encoding: 'utf8' });
  const classes = fs.readdirSync(out, { recursive: true }).map(String).filter(name => name.endsWith('.class')).map(name => path.join(out, name));
  return { errors: stderr.split(/\r?\n/u).filter(line => /: error: |^error: /u.test(line)), members: () => spawnSync(tool('javap'), ['-p', ...classes], { encoding: 'utf8' }).stdout };
}

test('the names are those that Lombok makes', options, async t => {
  const HEAD = 'import lombok.*; import lombok.experimental.Accessors; import lombok.experimental.FieldNameConstants; import lombok.experimental.WithBy; import java.util.*;\n';
  const bodies = ['@Getter @Setter @With @WithBy @AllArgsConstructor class A { int one; boolean isOpen; boolean wide; boolean issue; Boolean isBox; int aField; int uRL; boolean is1; int $sign; @Getter int $two; }',
    '@Getter @Setter @With @AllArgsConstructor @Accessors(prefix = {"m", "f_"}) class A { int mOne; int f_two; int f_Three; int m1; boolean mIsOpen; int mark; int m; int other; }', '@Getter @Setter @With @AllArgsConstructor @Accessors(fluent = true) class A { boolean isOpen; int one; }',
    '@Builder(setterPrefix = "with") @Accessors(prefix = "_") class A { @Singular List<String> _eggBoxes; @Singular("way") Map<String, String> _paths; int one; static int two; final int three = 1; @Builder.Default final int four = 4; }', 'class A { int one; @Builder A(int uno, @Singular List<String> dogs) { } }',
    '@Builder @With record A(String mark, boolean isOpen) { }', '@FieldNameConstants class A { int mOne; int twoWords; int aURLHere; static int no; }', '@Accessors(prefix = "m", fluent = true) class A { @Getter static class B { int mOne; int two; } @Getter @Accessors(chain = true) static class C { int mOne; @Accessors(prefix = "", fluent = false) int mTwo; } }'];
  const configs = [undefined, 'lombok.accessors.capitalization = beanspec\nlombok.getter.noIsPrefix = true\nlombok.builder.className = Make*\nlombok.fieldNameConstants.uppercase = true\n'];
  for (const config of configs) for (const [index, body] of bodies.entries()) {
    const files = { 'A.java': HEAD + body, ...config && { 'lombok.config': config } }, result = compile(t, files); assert.deepEqual(result.errors, [], body);
    const source = sourceOf(files['A.java']), last = name => name.split('$').findLast(part => part) ?? name, settings = await configFor(path.resolve('/A.java'), async file => path.basename(path.dirname(file)) ? undefined : config), names = new Set(), parts = new Set();
    for (const { start, value } of source.tokens) { const subject = subjectAt(source, start); if (subject) for (const item of namesFrom(source, subject, value, settings)) if (item.word) (item.kind === 'part' ? parts : names).add(item.word); }
    // What stands in the source or comes from no name.
    const others = new Set([...source.tokens.map(token => token.value), 'builder', 'build', 'toString', 'equals', 'hashCode', 'Fields']), members = [...result.members().matchAll(/(?:class [\w$.]*?\$?([\w]+)(?: \w[^\n]*)? \{|([\w$]+)(?:\(|;))/gu)].map(match => match[1] ?? last(match[2]));
    const made = new Set(members), missing = [...names].filter(name => !made.has(last(name))); assert.deepEqual(missing, [], `${index} ${config}`);
    const known = new Set([...others, ...[...names, ...parts, '$set', '$value', '$key', '$default', ...others].map(last)]); assert.deepEqual([...made].filter(name => !known.has(name)), [], `${index} ${config}`);
  }
});

const FILES = {
  'src/cargo/Crate.java': `package cargo;

import java.util.List;
import lombok.*;

@Getter
@With
@Builder(toBuilder = true)
@ToString(of = "weight")
public class Crate {
    private final String owner;
    private final int weight;
    private final boolean isOpen;
    @Singular private final List<String> labels;
}
`,
  'src/cargo/Vessel.java': `package cargo;

import lombok.*;
import lombok.experimental.Wither;

@Data
@NoArgsConstructor
@SuperBuilder
public class Vessel {
    private String title;
    @Wither(AccessLevel.PUBLIC) private Crate load;
    Vessel(String title, Crate load) { this.title = title; this.load = load; }
}
`,
  'src/cargo/Ship.java': `package cargo;

import lombok.Getter;
import lombok.experimental.*;

@SuperBuilder
@FieldNameConstants
@Getter
@Accessors(prefix = "m", fluent = true)
public class Ship extends Vessel {
    private int mMasts;
    @Getter(lazy = true) private final String mLine = Crate.builder().owner("q").build().withOwner("r").getOwner();

    @Override
    public String getTitle() { return "ship " + super.getTitle(); }
}
`,
  'src/cargo/Hand.java': `package cargo;

import lombok.Builder;

@Builder
public class Hand {
    private String finger;

    public static class HandBuilder {
        public HandBuilder finger(String finger) { this.finger = finger.trim(); return this; }
    }
}
`,
  'src/cargo/Called.java': 'package cargo;\n\npublic interface Called {\n    String getName();\n}\n',
  'src/cargo/Buoy.java': 'package cargo;\n\nimport lombok.*;\n\n@Getter\npublic class Buoy implements Called {\n    private String name;\n\n    @Builder(builderMethodName = "crates")\n    static Crate crate(String holder) { return null; }\n}\n',
  'src/cargo/Order.java': 'package cargo;\n\npublic class Order {\n    public Crate crate() { return null; }\n}\n',
  // It uses what Lombok makes in a class that it does not name; withLabels stands nowhere else.
  'src/port/Quay.java': 'package port;\n\nclass Quay {\n    String owner(cargo.Order order) { return order.crate().withOwner("z").withLabels(null).toBuilder().owner("y").build().getOwner(); }\n}\n',
  'src/port/Main.java': `package port;

import cargo.*;
import cargo.Crate.CrateBuilder;
import java.util.List;
import java.util.function.*;

class Main {
    Object crates(Buoy.CrateBuilder other) {
        CrateBuilder half = Crate.builder().owner("a").weight(2).isOpen(true).label("l").labels(List.of("m")).clearLabels();
        BiFunction<Crate, String, Crate> change = Crate::withOwner;
        return change.apply(half.build(), Buoy.crates().holder("h").build().getOwner()).withOpen(false).isOpen();
    }
    String ships(Ship ship, Vessel vessel, Buoy buoy, Called called) {
        Ship made = Ship.builder().title("t").masts(3).load(null).build();
        return ship.getTitle() + vessel.getTitle() + vessel.withLoad(null) + made.masts() + made.line() + Ship.Fields.mMasts + buoy.getName() + called.getName() + Hand.builder().finger("f").build();
    }
}
`,
};
const pom = file => `<project xmlns="http://maven.apache.org/POM/4.0.0"><modelVersion>4.0.0</modelVersion><groupId>shop</groupId><artifactId>shop</artifactId><version>1</version><properties><maven.compiler.source>21</maven.compiler.source><maven.compiler.target>21</maven.compiler.target></properties><dependencies><dependency><groupId>org.projectlombok</groupId><artifactId>lombok</artifactId><version>1</version><scope>system</scope><systemPath>${file.replaceAll('\\', '/')}</systemPath></dependency></dependencies><build><sourceDirectory>src</sourceDirectory></build></project>\n`;

test('a project builds after its names were changed', options, async t => {
  assert.deepEqual(compile(t, FILES).errors, [], 'the project itself');
  const file = path.join(temporary(t, 'rb-library-'), 'lombok.jar'); fs.copyFileSync(jar, file); const bytes = fs.readFileSync(jar), window = await openWindow(t, { extension, files: { ...FILES, 'pom.xml': pom(file) }, lombok: { path: file, version: lombokVersion(bytes), sha256: sha256(bytes) } });
  window.editor.vscode.workspace.findFiles = async pattern => pattern === '**/*.java' ? Object.keys(FILES).filter(name => name.endsWith('.java')).map(name => window.editor.vscode.Uri.file(path.join(window.root, name))) : [];
  window.editor.vscode.workspace.asRelativePath = uri => path.relative(window.root, uri.fsPath);
  await window.java.start(); await until(() => window.java.getState().state === 'running' && window.java.getState().ready); assert.equal(await window.java.buildWorkspace(), 1); assert.ok(window.launches.at(-1).args.some(arg => arg.startsWith('-javaagent:')));
  const uriOf = name => window.editor.vscode.Uri.file(path.join(window.root, name)).toString(), ask = (...parts) => window.client().sendRequest(...parts), relative = uri => path.relative(window.root, window.editor.vscode.Uri.parse(uri).fsPath).split(path.sep).join('/');
  const at = (name, needle) => { const offset = FILES[name].indexOf(needle); assert.ok(offset >= 0, needle); return { textDocument: { uri: uriOf(name) }, position: pointAt(FILES[name], offset) }; };
  const rename = async (name, needle, newName) => {
    const answer = await ask('textDocument/rename', { ...at(name, needle), newName }), now = { ...FILES };
    for (const part of answer.documentChanges) {
      if (part.kind) { now[relative(part.newUri)] = now[relative(part.oldUri)]; delete now[relative(part.oldUri)]; continue; }
      const id = relative(part.textDocument.uri), text = now[id]; now[id] = [...part.edits].sort((a, b) => offsetAt(text, b.range.start) - offsetAt(text, a.range.start)).reduce((own, { range, newText }) => own.slice(0, offsetAt(text, range.start)) + newText + own.slice(offsetAt(text, range.end)), text);
    }
    return { unsure: answer.lombok?.unsure.map(item => item.text) ?? [], isComplete: answer.lombok?.isComplete, main: now['src/port/Main.java'], quay: now['src/port/Quay.java'], ...compile(t, now) };
  };
  for (const [name, needle, next, word] of [['Crate', 'owner;', 'holder', '::withHolder'], ['Crate', 'isOpen;', 'shut', '.shut(true)'], ['Crate', 'labels;', 'boxes', '.box("l").boxes(List.of("m")).clearBoxes()'], ['Crate', 'Crate {', 'Chest', 'Buoy.ChestBuilder other'], ['Vessel', 'title;', 'name', 'ship.getName() + vessel.getName()'],
    ['Vessel', 'load;', 'cargo', 'vessel.withCargo(null)'], ['Ship', 'mMasts;', 'mPoles', 'made.poles() + made.line() + Ship.Fields.mPoles'], ['Hand', 'finger;', 'thumb', 'Hand.builder().thumb("f")'], ['Hand', 'Hand {', 'Paw', 'Paw.builder()'], ['Buoy', 'holder)', 'keeper', '.keeper("h")']]) {
    const { errors, main, quay, unsure, isComplete } = await rename(`src/cargo/${name}.java`, needle, next); assert.deepEqual([errors, unsure, isComplete], [[], [], true], `${name} ${needle} ${next}`); assert.ok(main.includes(word), `${word}\n${main}`);
    if (['holder', 'boxes'].includes(next)) assert.ok(quay.includes(next === 'holder' ? '.withHolder("z").withLabels(null).toBuilder().holder("y").build().getHolder()' : '.withOwner("z").withBoxes(null)'), quay);
  }
  assert.match((await rename('src/cargo/Buoy.java', 'name;', 'label')).unsure.join(), /belongs to 'Called'/u); assert.match((await rename('src/cargo/Called.java', 'getName', 'getLabel')).unsure.join(), /'getName' of 'Buoy'/u); assert.match((await rename('src/cargo/Ship.java', 'mMasts;', 'masts')).unsure.join(), /no 'masts' any more/u);
  for (const [needle, name] of [['owner("a")', 'owner'], ['withOwner;', 'owner'], ['clearLabels', 'labels'], ['CrateBuilder half', 'Crate'], ['CrateBuilder other', 'Crate'], ['masts()', 'mMasts'], ['mMasts +', 'mMasts'], ['getTitle() + vessel', undefined], ['holder("h")', 'holder']]) {
    const { textDocument, position } = at('src/port/Main.java', needle), found = await madeFrom({ uri: textDocument.uri, position }, { ask, textOf: async uri => uri.startsWith('file:') ? fs.readFileSync(window.editor.vscode.Uri.parse(uri).fsPath, 'utf8') : undefined }); assert.equal(found?.name, name, needle);
  }
});
