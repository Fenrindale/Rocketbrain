'use strict';

// What a rename changes beside the answer of the engine, because Lombok makes other names from the renamed one (src/java/lombok-rename.js).
// The engine is a stand-in that answers as Eclipse JDT LS 1.63.0 with Lombok 1.18.48 was seen to: a made member stands at its annotation, a
// plain getter at the field. With the real engine and the real Lombok this runs in java-lombok-rename.integration.test.js.

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { MADE, guardRenames } = require('../src/java/rename-guard');
const { madeFrom } = require('../src/java/lombok-rename');
const { offsetAt, pointAt } = require('../src/java/usage-target');

const BASE = 'file:///c:/build/moor/', short = uri => uri.slice(BASE.length), MARK = /⟦([^|⟧]+)\|([^⟧]+)⟧/gu;
/**
 * An engine for sources with marks: ⟦=a|word⟧ is where the name a is declared, ⟦b>a|word⟧ a use of the member b that stands there.
 * renames: what the engine writes over the places of a mark. lost: files that it leaves out when it lists the uses of a name. above and below: the family of a class. library: classes that have no source.
 */
function engineOf(marked, { renames = {}, above = {}, below = {}, library = {}, config = {}, moves = [], lost = [], eol = '\n' } = {}) {
  const texts = {}, places = [];
  for (const [file, raw] of Object.entries(marked)) {
    const source = raw.replaceAll('\n', eol); let text = '', at = 0;
    for (const match of source.matchAll(MARK)) { text += source.slice(at, match.index); places.push({ file, key: match[1], start: text.length, end: text.length + match[2].length }); text += match[2]; at = match.index + match[0].length; }
    texts[file] = text + source.slice(at);
  }
  const rangeOf = ({ file, start, end }) => ({ start: pointAt(texts[file], start), end: pointAt(texts[file], end) }), locationOf = place => ({ uri: BASE + place.file, range: rangeOf(place) }), asked = [];
  const at = ({ textDocument, position }) => { const file = short(textDocument.uri), offset = offsetAt(texts[file], position); return places.find(place => place.file === file && place.start <= offset && offset < place.end) ?? places.find(place => place.file === file && place.end === offset) ?? { file, offset }; };
  const item = name => library[name] ? { name, uri: `jdt://contents/${name}.class`, selectionRange: { start: { line: 0, character: 0 } } } : (place => place && { name, uri: BASE + place.file, selectionRange: rangeOf(place) })(places.find(place => place.key === `=${name}`));
  const next = async (type, params) => {
    asked.push(type);
    if (type === 'textDocument/rename') {
      const own = Object.entries(renames).flatMap(([key, newText]) => places.filter(place => place.key === key).map(place => ({ ...place, newText })));
      return { documentChanges: [...[...new Set(own.map(place => place.file))].map(file => ({ textDocument: { uri: BASE + file, version: null }, edits: own.filter(place => place.file === file).map(place => ({ range: rangeOf(place), newText: place.newText })) })), ...moves.map(([from, to]) => ({ kind: 'rename', oldUri: BASE + from, newUri: BASE + to }))] };
    }
    if (type === 'textDocument/documentSymbol') return library[/([^/]+)\.class$/u.exec(params.textDocument.uri)[1]].map(name => ({ name, kind: 6 }));
    if (type === 'typeHierarchy/supertypes' || type === 'typeHierarchy/subtypes') return ((type.endsWith('subtypes') ? below : above)[params.item.name] ?? []).map(item);
    const place = at(params);
    if (type === 'textDocument/prepareTypeHierarchy') return place.key ? [item(place.key.replace(/^=|^.*>/u, ''))] : [];
    // Names without a mark are declared where they stand, those with "?" nowhere.
    // Right behind "::" it speaks of the interface of the function.
    if (type === 'textDocument/definition' && texts[place.file].slice(offsetAt(texts[place.file], params.position) - 2).startsWith('::')) return [{ uri: 'jdt://contents/BiFunction.class', range: { start: params.position, end: params.position } }];
    if (type === 'textDocument/definition') { if (!place.key) return [{ uri: BASE + place.file, range: { start: params.position, end: params.position } }]; const home = places.find(one => one.key === (place.key.startsWith('=') ? place.key : `=${place.key.split('>').at(-1)}`)); return home ? [locationOf(home)] : []; }
    assert.equal(type, 'textDocument/references'); return place.key ? places.filter(one => one.key === (place.key.startsWith('=') ? `use>${place.key.slice(1)}` : place.key) && !lost.includes(one.file)).map(locationOf) : [];
  };
  const textOf = async uri => texts[short(uri)], options = { configText: async file => config[file.replaceAll('\\', '/').replace(/^.*?\/moor\//u, '')] };
  const pointOf = (file, needle, shift = 0) => { const offset = texts[file].indexOf(needle); assert.ok(offset >= 0, needle); return { textDocument: { uri: BASE + file }, position: pointAt(texts[file], offset + shift) }; };
  /** The changed lines, as "file: line", and what is said about the places that stay. */
  const rename = async (file, needle, newName, { files = Object.keys(texts).map(name => BASE + name), shift = 0, engineOnly, token } = {}) => {
    const answer = await guardRenames(next, textOf, { ...options, files: files && (async () => files), wayTo: short })('textDocument/rename', { ...pointOf(file, needle, shift), newName, ...engineOnly && { engineOnly } }, token), now = { ...texts };
    for (const part of answer.documentChanges) if (!part.kind) { const name = short(part.textDocument.uri); for (const { range, newText } of part.edits.toReversed()) now[name] = now[name].slice(0, offsetAt(texts[name], range.start)) + newText + now[name].slice(offsetAt(texts[name], range.end)); }
    return { answer, texts: now, lines: Object.keys(texts).flatMap(name => now[name].split(/\r?\n/u).flatMap((line, index) => line === texts[name].split(/\r?\n/u)[index] ? [] : [`${name}: ${line.trim()}`])),
      unsure: answer.lombok?.unsure.map(({ uri, range, text }) => `${short(uri)}:${range.start.line + 1} ${texts[short(uri)].slice(offsetAt(texts[short(uri)], range.start), offsetAt(texts[short(uri)], range.end))}: ${text}`), isComplete: answer.lombok?.isComplete };
  };
  return { asked, rename, texts, madeFrom: (file, needle, shift) => madeFrom((({ textDocument: { uri }, position }) => ({ uri, position }))(pointOf(file, needle, shift)), { ask: next, textOf, ...options }).then(found => found && { ...found, uri: short(found.uri), line: texts[short(found.uri)].slice(0, found.offset).split('\n').length }) };
}

const CRATE = `package cargo;
import lombok.*;
⟦=Get|@Getter⟧
⟦=With|@With⟧
⟦=Build|@Builder(toBuilder = true)⟧
public class ⟦=Crate|Crate⟧ {
    private final String ⟦=owner|owner⟧;
    private final boolean ⟦=isOpen|isOpen⟧;
    @Singular private final List<String> ⟦=labels|labels⟧;
    String line() { return ⟦use>owner|owner⟧ + ⟦getter>owner|getOwner⟧(); }
}
`;
const MAIN = `package port;
import cargo.⟦use>Crate|Crate⟧;
import cargo.⟦use>Crate|Crate⟧.⟦class>Build|CrateBuilder⟧;
class Main {
    Object all(Other other) {
        ⟦class>Build|CrateBuilder⟧ half = ⟦use>Crate|Crate⟧.builder().⟦owner>Build|owner⟧("a").⟦open>Build|isOpen⟧(true).⟦one>Build|label⟧("b").⟦many>Build|labels⟧(List.of()).⟦clear>Build|clearLabels⟧();
        change(⟦use>Crate|Crate⟧::⟦with>With|withOwner⟧, ⟦use>Crate|Crate⟧::⟦getter>owner|getOwner⟧);
        // owner("in words") and withOwner
        return half.build().⟦withOpen>With|withOpen⟧(false).⟦flag>isOpen|isOpen⟧() + other.owner("z") + "owner(";
    }
}
`;
const crate = { 'cargo/Crate.java': CRATE, 'port/Main.java': MAIN }, ofOwner = { '=owner': 'holder', 'use>owner': 'holder', 'getter>owner': 'getHolder' };

test('the methods of a builder and withOwner change with the field, and nothing else of this name', async () => {
  const { lines, unsure, isComplete } = await engineOf(crate, { renames: ofOwner }).rename('cargo/Crate.java', 'owner;', 'holder');
  assert.deepEqual(lines, ['cargo/Crate.java: private final String holder;', 'cargo/Crate.java: String line() { return holder + getHolder(); }',
    'port/Main.java: CrateBuilder half = Crate.builder().holder("a").isOpen(true).label("b").labels(List.of()).clearLabels();', 'port/Main.java: change(Crate::withHolder, Crate::getHolder);']);
  assert.deepEqual([unsure, isComplete], [[], true]);
});

test('the uses in a file that the engine leaves out of its lists change too, and each list is asked for once', async () => {
  const twice = `package cargo;\nclass Twice {\n    Object all() { return ⟦use>Crate|Crate⟧.builder().⟦owner>Build|owner⟧("a").⟦owner>Build|owner⟧("b").build().⟦getter>owner|getOwner⟧(); }\n}\n`;
  const engine = engineOf({ ...crate, 'cargo/Twice.java': twice }, { renames: ofOwner, lost: ['cargo/Twice.java'] }), { texts, isComplete } = await engine.rename('cargo/Crate.java', 'owner;', 'holder');
  assert.match(texts['cargo/Twice.java'], /holder\("a"\)\.holder\("b"\)\.build\(\)\.getHolder/u); assert.equal(isComplete, true); assert.equal(engine.asked.filter(type => type === 'textDocument/references').length, 3, 'of the class, of owner() and of withOwner()');
});

test('Windows line ends and the plain form of an answer make no difference', async () => {
  const engine = engineOf(crate, { renames: ofOwner, eol: '\r\n' }), { lines, texts } = await engine.rename('cargo/Crate.java', 'owner;', 'holder');
  assert.equal(lines.length, 4); assert.doesNotMatch(texts['port/Main.java'], /[^\r]\n/u);
  const uri = BASE + 'cargo/Crate.java', text = engine.texts['cargo/Crate.java'], start = pointAt(text, text.indexOf('owner;')), ask = async (type, params) => type === 'textDocument/rename' ? { changes: { [uri]: [{ range: { start, end: { ...start, character: start.character + 5 } }, newText: 'holder' }] } } :
    type === 'textDocument/definition' && params.position.line === 5 ? [{ uri, range: { start: pointAt(text, text.indexOf('@Builder')), end: start } }] : [];
  const { changes, documentChanges } = await guardRenames(ask, async id => engine.texts[short(id)], { wayTo: short, files: async () => [BASE + 'port/Main.java'], configText: async () => undefined })('textDocument/rename', { textDocument: { uri }, position: start, newName: 'holder' });
  assert.equal(documentChanges, undefined); assert.deepEqual(Object.entries(changes).map(([id, edits]) => [short(id), edits.map(edit => edit.newText)]), [['port/Main.java', ['holder']], ['cargo/Crate.java', ['holder']]]);
});

test('a boolean isOpen: the engine takes isOpen(true) of the builder for the getter', async () => {
  // The getter of "shut" is isShut(), the method of the builder shut(..).
  const renames = { '=isOpen': 'shut', 'flag>isOpen': 'isShut', 'open>Build': 'isShut' }, { lines } = await engineOf(crate, { renames }).rename('cargo/Crate.java', 'isOpen;', 'shut');
  assert.deepEqual(lines, ['cargo/Crate.java: private final boolean shut;', 'port/Main.java: CrateBuilder half = Crate.builder().owner("a").shut(true).label("b").labels(List.of()).clearLabels();', 'port/Main.java: return half.build().withShut(false).isShut() + other.owner("z") + "owner(";']);
  // A comment between the brackets is no value: this is the getter.
  const remark = { ...crate, 'port/Main.java': MAIN.replace('⟦flag>isOpen|isOpen⟧()', '⟦flag>isOpen|isOpen⟧(/* now */)') }, said = await engineOf(remark, { renames }).rename('cargo/Crate.java', 'isOpen;', 'shut');
  assert.match(said.lines.at(-1), /withShut\(false\)\.isShut\(\/\* now \*\/\)/u);
});

test('@Singular makes three names, and a name without a singular is told', async () => {
  const renames = { '=labels': 'marks' }, { lines, unsure } = await engineOf(crate, { renames }).rename('cargo/Crate.java', 'labels;', 'marks');
  assert.deepEqual([lines[1], unsure], ['port/Main.java: CrateBuilder half = Crate.builder().owner("a").isOpen(true).mark("b").marks(List.of()).clearMarks();', []]);
  const none = await engineOf(crate, { renames: { '=labels': 'mark' } }).rename('cargo/Crate.java', 'labels;', 'mark');
  assert.match(none.lines[1], /\.label\("b"\)\.mark\(List\.of\(\)\)\.clearMark\(\)/u);
  assert.deepEqual(none.unsure, ["port/Main.java:6 label: Lombok makes no 'label' any more when the name is 'mark'", "cargo/Crate.java:9 labels: Lombok finds no singular for 'mark'. @Singular has to name it"]);
});

test('the class of a builder goes with its class, also when a method makes the builder', async () => {
  const yard = `package cargo;\nimport lombok.Builder;\nclass ⟦=Yard|Yard⟧ {\n    ⟦=OfYard|@Builder(builderMethodName = "crates")⟧ static ⟦use>Crate|Crate⟧ crate(String holder) { return null; }\n}\n`, use = 'package port;\nclass Use {\n    ⟦use>Yard|Yard⟧.⟦class>OfYard|CrateBuilder⟧ made = null;\n}\n';
  const { lines, answer, unsure } = await engineOf({ ...crate, 'cargo/Yard.java': yard, 'port/Use.java': use }, { renames: { '=Crate': 'Chest', 'use>Crate': 'Chest' }, moves: [['cargo/Crate.java', 'cargo/Chest.java']] }).rename('cargo/Crate.java', 'Crate {', 'Chest');
  assert.deepEqual(lines.filter(line => line.includes('ChestBuilder')), ['port/Main.java: import cargo.Chest.ChestBuilder;', 'port/Main.java: ChestBuilder half = Chest.builder().owner("a").isOpen(true).label("b").labels(List.of()).clearLabels();', 'port/Use.java: Yard.ChestBuilder made = null;']);
  assert.deepEqual([answer.documentChanges.at(-1).kind, unsure], ['rename', []]);
});

const HAND = `import lombok.Builder;
⟦=Build|@Builder⟧
public class ⟦=Hand|Hand⟧ {
    private String ⟦=finger|finger⟧;
    public static class ⟦=HandBuilder|HandBuilder⟧ {
        ⟦use>HandBuilder|HandBuilder⟧() { }
        public ⟦use>HandBuilder|HandBuilder⟧ ⟦=byHand|finger⟧(String ⟦=value|finger⟧) { this.⟦part>Build|finger⟧ = ⟦use>value|finger⟧.trim(); return this; }
        boolean isKnown() { return ⟦part>Build|finger⟧ != null || finger$set; }
    }
    static Object made() { return ⟦use>Hand|Hand⟧.builder().⟦use>byHand|finger⟧("f"); }
}
`;
test('a builder that somebody wrote a part of keeps doing what it did', async () => {
  const hand = { 'Hand.java': HAND }, { lines, unsure } = await engineOf(hand, { renames: { '=finger': 'thumb' } }).rename('Hand.java', 'finger;', 'thumb');
  assert.deepEqual(lines.map(line => line.slice(11)), ['private String thumb;', 'public HandBuilder thumb(String finger) { this.thumb = finger.trim(); return this; }', 'boolean isKnown() { return thumb != null || thumb$set; }', 'static Object made() { return Hand.builder().thumb("f"); }']); assert.deepEqual(unsure, []);
  const whole = await engineOf(hand, { renames: { '=Hand': 'Paw', 'use>Hand': 'Paw' } }).rename('Hand.java', 'Hand {', 'Paw');
  assert.deepEqual(whole.lines.map(line => line.slice(11)), ['public class Paw {', 'public static class PawBuilder {', 'PawBuilder() { }', 'public PawBuilder finger(String finger) { this.finger = finger.trim(); return this; }', 'static Object made() { return Paw.builder().finger("f"); }']);
  const own = await engineOf(hand, { renames: { '=HandBuilder': 'Maker', 'use>HandBuilder': 'Maker' } }).rename('Hand.java', 'HandBuilder {', 'Maker');
  assert.deepEqual(own.unsure, ["Hand.java:5 HandBuilder: Lombok adds to 'HandBuilder' because of its name, and will make a class of this name again"]);
});

const SOFT = 'import lombok.*;\nimport lombok.experimental.Accessors;\n⟦=Data|@Data⟧ @Accessors(prefix = "m", fluent = true)\nclass ⟦=Soft|Soft⟧ {\n    private int ⟦=rank|mRank⟧;\n    int other;\n}\n', USE = 'class Use {\n    int all(⟦use>Soft|Soft⟧ soft) { soft.⟦set>Data|rank⟧(3); return take(⟦use>Soft|Soft⟧::⟦get>Data|rank⟧) + soft.⟦get>Data|rank⟧(); }\n}\n';
test('a builder that takes a parameter of the new name writes to its field and not to the parameter', async () => {
  const till = `import lombok.Builder;
⟦=Build|@Builder⟧
class ⟦=Till|Till⟧ {
    private String ⟦=owner|owner⟧;
    static class ⟦=TillBuilder|TillBuilder⟧ {
        ⟦use>TillBuilder|TillBuilder⟧ by(String holder) { ⟦part>Build|owner⟧ = holder.trim(); return this; }
        ⟦use>TillBuilder|TillBuilder⟧ twice() { for (String holder : all) ⟦part>Build|owner⟧ += holder; ⟦part>Build|owner⟧ += "."; return this; }
        static void put(⟦use>TillBuilder|TillBuilder⟧ one, String holder) { one.⟦part>Build|owner⟧ = holder; }
        Object later() { return new Object() { void go(String holder) { ⟦part>Build|owner⟧ = holder; } }; }
    }
}
`;
  const { lines, unsure } = await engineOf({ 'Till.java': till }, { renames: { '=owner': 'holder' } }).rename('Till.java', 'owner;', 'holder');
  assert.deepEqual(lines.slice(1).map(line => line.slice(11)), ['TillBuilder by(String holder) { this.holder = holder.trim(); return this; }', 'TillBuilder twice() { for (String holder : all) this.holder += holder; holder += "."; return this; }', 'static void put(TillBuilder one, String holder) { one.holder = holder; }']);
  assert.deepEqual(unsure, ["Till.java:9 owner: There is a variable 'holder' here, so 'owner' keeps its name"]);
  const named = 'import lombok.experimental.FieldNameConstants;\n⟦=Names|@FieldNameConstants⟧\nclass ⟦=Named|Named⟧ {\n    String ⟦=street|street⟧;\n}\n', use = 'import static x.⟦use>Named|Named⟧.Fields.⟦key>Names|street⟧;\nclass Use {\n    String a(String road) { return ⟦key>Names|street⟧ + road; }\n    String b() { return ⟦key>Names|street⟧; }\n}\n';
  const constant = await engineOf({ 'Named.java': named, 'Use.java': use }, { renames: { '=street': 'road' } }).rename('Named.java', 'street;', 'road');
  assert.deepEqual([constant.lines.slice(1), constant.unsure], [['Use.java: import static x.Named.Fields.road;', 'Use.java: String b() { return road; }'], ["Use.java:3 street: There is a variable 'road' here, so 'street' keeps its name"]]);
});

test('accessors with a prefix and without get and set', async () => {
  const soft = { 'Soft.java': SOFT, 'Use.java': USE }, { lines } = await engineOf(soft, { renames: { '=rank': 'mGrade' } }).rename('Soft.java', 'mRank', 'mGrade');
  assert.deepEqual(lines, ['Soft.java: private int mGrade;', 'Use.java: int all(Soft soft) { soft.grade(3); return take(Soft::grade) + soft.grade(); }']);
  // Without the prefix no accessor is made at all.
  const lost = await engineOf(soft, { renames: { '=rank': 'grade' } }).rename('Soft.java', 'mRank', 'grade');
  assert.deepEqual([lost.lines, lost.unsure.length, lost.unsure[0]], [['Soft.java: private int grade;'], 3, "Use.java:2 rank: Lombok makes no 'rank' any more when the name is 'grade'"]);
  const plain = { ...soft, 'Soft.java': SOFT.replace('(prefix = "m", fluent = true)', '(chain = true)') }, config = { 'lombok.config': 'lombok.accessors.fluent = true\nlombok.accessors.prefix += m\n' };
  assert.equal((await engineOf(plain, { renames: { '=rank': 'mGrade' }, config }).rename('Soft.java', 'mRank', 'mGrade')).lines.length, 2, 'the same from lombok.config');
});

test('the engine writes a getter of Java Beans where Lombok makes another', async () => {
  const files = { 'A.java': 'import lombok.Data;\n@Data\nclass ⟦=A|A⟧ {\n    int ⟦=owner|owner⟧;\n    int all() { return ⟦getter>owner|getOwner⟧() + this.⟦use>owner|owner⟧; }\n}\n' };
  assert.equal((await engineOf(files, { renames: { '=owner': 'oName', 'use>owner': 'oName', 'getter>owner': 'getoName' } }).rename('A.java', 'owner;', 'oName')).lines[1], 'A.java: int all() { return getOName() + this.oName; }');
});

test('one change of the engine over several getters gets the names that Lombok makes', async () => {
  const files = { 'Spot.java': 'import lombok.Data;\n⟦=Data|@Data⟧\nclass ⟦=Spot|Spot⟧ {\n    int ⟦=row|row⟧;\n}\n', 'Use.java': 'class Use {\n    int all(⟦use>Spot|Spot⟧ s) { s.⟦both>row|setRow(2); return s.getRow⟧(); }\n}\n' };
  for (const [name, engine, word] of [['yCoord', 'yCoord', 'YCoord'], ['eMail', 'eMail', 'EMail'], ['uRL', 'uRL', 'URL'], ['line', 'Line', 'Line']])
    assert.equal((await engineOf(files, { renames: { '=row': name, 'both>row': `set${engine}(2); return s.get${engine}` } }).rename('Spot.java', 'row;', name)).lines[1], `Use.java: int all(Spot s) { s.set${word}(2); return s.get${word}(); }`);
});

test('constants of the names, also as an enum and with a static import', async () => {
  const files = { 'Named.java': 'import lombok.experimental.FieldNameConstants;\n⟦=Names|@FieldNameConstants(innerTypeName = "Keys")⟧\nclass ⟦=Named|Named⟧ {\n    String ⟦=street|street⟧;\n}\n',
    'Use.java': 'import static x.⟦use>Named|Named⟧.Keys.⟦key>Names|street⟧;\nclass Use {\n    String street(Object other) { return ⟦key>Names|street⟧ + ⟦use>Named|Named⟧.Keys.⟦key>Names|street⟧ + other.street + street(null); }\n}\n' };
  const { lines, unsure } = await engineOf(files, { renames: { '=street': 'road' } }).rename('Named.java', 'street;', 'road');
  assert.deepEqual([lines.slice(1), unsure], [['Use.java: import static x.Named.Keys.road;', 'Use.java: String street(Object other) { return road + Named.Keys.road + other.street + street(null); }'], []]);
});

test('a file that does not name the class is found in the project, and without its files the search is not complete', async () => {
  const files = { ...crate, 'port/Main.java': 'class Main { }\n', 'port/Far.java': 'class Far {\n    Object all(Order order) { return order.crate().⟦with>With|withOwner⟧("b"); }\n}\n' }, engine = engineOf(files, { renames: ofOwner });
  const all = await engine.rename('cargo/Crate.java', 'owner;', 'holder'); assert.deepEqual([all.lines.at(-1), all.isComplete], ['port/Far.java: Object all(Order order) { return order.crate().withHolder("b"); }', true]);
  const near = await engine.rename('cargo/Crate.java', 'owner;', 'holder', { files: null }); assert.deepEqual([near.lines.length, near.isComplete], [2, false]);
});

test('a place that the engine knows nothing of is not changed but told', async () => {
  const files = { ...crate, 'port/Main.java': 'import cargo.⟦use>Crate|Crate⟧;\nclass Main {\n    Object all() { return lost.⟦nothing|withOwner⟧("b"); }\n}\n' }, { lines, unsure } = await engineOf(files, { renames: ofOwner }).rename('cargo/Crate.java', 'owner;', 'holder');
  assert.equal(lines.length, 2); assert.deepEqual(unsure, ["port/Main.java:3 withOwner: The Java engine can't tell what 'withOwner' is here. Lombok makes one from 'owner'"]);
});

const CALLED = 'interface ⟦=Called|Called⟧ {\n    String ⟦=getName|getName⟧();\n}\n', BUOY = 'import lombok.Getter;\n@Getter\nclass ⟦=Buoy|Buoy⟧ implements ⟦use>Called|Called⟧ {\n    private String ⟦=name|name⟧;\n    String own(Called called, Buoy buoy) { return called.⟦use>getName|getName⟧() + buoy.⟦getter>name|getName⟧(); }\n}\n';
test('a getter that an interface asks for is told, from both sides, and the uses of the other stay', async () => {
  const files = { 'Called.java': CALLED, 'Buoy.java': BUOY }, family = { above: { Buoy: ['Called'] }, below: { Called: ['Buoy'] } }, use = 'Buoy.java: String own(Called called, Buoy buoy) { return ';
  const field = await engineOf(files, { ...family, renames: { '=name': 'label', 'getter>name': 'getLabel', 'use>getName': 'getLabel' } }).rename('Buoy.java', 'name;', 'label');
  assert.deepEqual([field.lines, field.unsure], [['Buoy.java: private String label;', use + 'called.getName() + buoy.getLabel(); }'], ["Buoy.java:4 name: 'getName' of 'Buoy' belongs to 'Called' as well, and Lombok won't make it any more"]]);
  const method = await engineOf(files, { ...family, renames: { '=getName': 'getLabel', 'getter>name': 'getLabel', 'use>getName': 'getLabel' } }).rename('Called.java', 'getName', 'getLabel');
  assert.deepEqual([method.lines, method.unsure], [['Called.java: String getLabel();', use + 'called.getLabel() + buoy.getName(); }'], ["Buoy.java:4 name: Lombok makes 'getName' of 'Buoy' from the field 'name', and it keeps its name"]]);
  const shared = await engineOf({ 'Buoy.java': BUOY }, { above: { Buoy: ['Known'] }, library: { Known: ['getName()', 'getName(String, Map<K, V>)'] }, renames: { '=name': 'label' } }).rename('Buoy.java', 'name;', 'label'); assert.match(shared.unsure[0], /belongs to 'Known'/u);
});

test('a getter that somebody wrote in a class below', async () => {
  const base = 'import lombok.Getter;\n@Getter\nclass ⟦=Base|Base⟧ {\n    String ⟦=title|title⟧;\n}\n', child = 'class ⟦=Child|Child⟧ extends ⟦use>Base|Base⟧ {\n    public String ⟦=own|getTitle⟧() { return ""; }\n    String all(Child child) { return child.⟦use>own|getTitle⟧(); }\n}\n', files = { 'Base.java': base, 'Child.java': child }, below = { Base: ['Child'] };
  const changed = await engineOf(files, { below, renames: { '=title': 'name', '=own': 'getName' } }).rename('Base.java', 'title;', 'name'); assert.deepEqual([changed.lines.slice(1), changed.unsure], [['Child.java: public String getName() { return ""; }', 'Child.java: String all(Child child) { return child.getName(); }'], []]);
  const left = await engineOf(files, { below, renames: { '=title': 'name' } }).rename('Base.java', 'title;', 'name'); assert.deepEqual([left.lines.length, left.unsure], [1, ["Child.java:2 getTitle: 'getTitle' in 'Child' overrides what Lombok makes from 'title', and won't any more"]]);
});

test('a new getter that takes the place of one of a class above or below is told', async () => {
  const base = 'import lombok.Getter;\n@Getter\nclass ⟦=Base|Base⟧ {\n    String ⟦=title|title⟧;\n    String label;\n}\n', child = 'import lombok.Getter;\n@Getter\nclass ⟦=Child|Child⟧ extends ⟦use>Base|Base⟧ {\n    String ⟦=sign|sign⟧;\n}\n', files = { 'Base.java': base, 'Child.java': child }, family = { above: { Child: ['Base'] }, below: { Base: ['Child'] } };
  const from = async (file, needle, key, name) => (await engineOf(files, { ...family, renames: { [`=${key}`]: name } }).rename(file, needle, name)).unsure;
  assert.deepEqual(await from('Child.java', 'sign;', 'sign', 'label'), ["Child.java:4 sign: 'Base' has 'getLabel' already, and what Lombok makes from 'label' takes its place in 'Child'"]);
  assert.deepEqual(await from('Base.java', 'title;', 'title', 'sign'), ["Child.java:4 sign: 'getSign' of 'Child' takes the place of what Lombok makes from 'sign' in 'Base'"]);
  assert.deepEqual(await from('Child.java', 'sign;', 'sign', 'mark'), []);
  const error = await engineOf({ 'Child.java': child }, { above: { Child: ['Known'] }, library: { Known: ['getCause()', 'getClass(int)'] }, renames: { '=sign': 'cause' } }).rename('Child.java', 'sign;', 'cause'); assert.match(error.unsure[0], /'Known' has 'getCause' already/u); assert.equal(error.unsure.length, 1);
});

test('a getter that fulfils an interface of a class below is told', async () => {
  const files = { 'Base.java': 'import lombok.Getter;\n@Getter\nclass ⟦=Base|Base⟧ {\n    String ⟦=name|name⟧;\n}\n', 'Called.java': CALLED, 'Child.java': 'class ⟦=Child|Child⟧ extends ⟦use>Base|Base⟧ implements ⟦use>Called|Called⟧ { }\n' };
  const { unsure } = await engineOf(files, { above: { Child: ['Base', 'Called'] }, below: { Base: ['Child'], Called: ['Child'] }, renames: { '=name': 'label' } }).rename('Base.java', 'name;', 'label');
  assert.deepEqual(unsure, ["Base.java:4 name: 'getName' of 'Base' belongs to 'Called' as well, and Lombok won't make it any more"]);
});

const VESSEL = 'import lombok.experimental.SuperBuilder;\n⟦=OfVessel|@SuperBuilder⟧\nclass ⟦=Vessel|Vessel⟧ {\n    String ⟦=title|title⟧;\n}\n';
test('a method that somebody wrote in the builder of a class below goes with that of the builder above', async () => {
  const ship = `import lombok.experimental.SuperBuilder;
@SuperBuilder
class ⟦=Ship|Ship⟧ extends ⟦use>Vessel|Vessel⟧ {
    static abstract class ⟦=ShipBuilder|ShipBuilder⟧<C extends ⟦use>Ship|Ship⟧, B extends ⟦use>ShipBuilder|ShipBuilder⟧<C, B>> extends ⟦use>Vessel|Vessel⟧.⟦class>OfVessel|VesselBuilder⟧<C, B> {
        @Override public B ⟦=own|title⟧(String title) { return super.⟦title>OfVessel|title⟧(title.trim()); }
    }
    static Object all() { return ⟦use>Ship|Ship⟧.builder().⟦use>own|title⟧("a"); }
}
`, files = { 'Vessel.java': VESSEL, 'Ship.java': ship }, family = { above: { Ship: ['Vessel'] }, below: { Vessel: ['Ship'] } };
  const { lines, unsure } = await engineOf(files, { ...family, renames: { '=title': 'name' } }).rename('Vessel.java', 'title;', 'name');
  assert.deepEqual([lines.slice(1), unsure], [['Ship.java: @Override public B name(String title) { return super.name(title.trim()); }', 'Ship.java: static Object all() { return Ship.builder().name("a"); }'], []]);
  // Without @Override it may be meant as a method of its own.
  const plain = await engineOf({ ...files, 'Ship.java': ship.replace('@Override ', '') }, { ...family, renames: { '=title': 'name' } }).rename('Vessel.java', 'title;', 'name');
  assert.equal(plain.unsure.length, 1); assert.match(plain.unsure[0], /^Ship\.java:5 title: /u);
  const asked = 'import lombok.Builder;\n⟦=Build|@Builder⟧\nclass ⟦=Till|Till⟧ {\n    String ⟦=owner|owner⟧;\n    static class ⟦=TillBuilder|TillBuilder⟧ implements ⟦use>Owned|Owned⟧ { }\n}\n', owned = 'interface ⟦=Owned|Owned⟧ {\n    Object ⟦=ask|owner⟧(String owner);\n}\n';
  const { unsure: [told] } = await engineOf({ 'Till.java': asked, 'Owned.java': owned }, { above: { TillBuilder: ['Owned'] }, renames: { '=owner': 'holder' } }).rename('Till.java', 'owner;', 'holder');
  assert.equal(told, "Till.java:4 owner: 'owner' of 'TillBuilder' belongs to 'Owned' as well, and Lombok won't make it any more");
});

test('the class of a builder is found in a file that does not name the class', async () => {
  const boat = 'class ⟦=Boat|Boat⟧ {\n    void go(Other.⟦class>OfVessel|VesselBuilder⟧<?, ?> one) { }\n}\n';
  const { lines } = await engineOf({ 'Vessel.java': VESSEL, 'Boat.java': boat }, { renames: { '=Vessel': 'Hull', 'use>Vessel': 'Hull' } }).rename('Vessel.java', 'Vessel {', 'Hull');
  assert.equal(lines.at(-1), 'Boat.java: void go(Other.HullBuilder<?, ?> one) { }');
});

test('names of one letter behind "::", a comment in the brackets, and packages that are named as folders of a build', async () => {
  const dot = 'package spot;\nimport lombok.*;\n⟦=Get|@Getter⟧\n⟦=Build|@Builder⟧\n@lombok.experimental.Accessors(fluent = true)\nclass ⟦=Dot|Dot⟧ {\n    int ⟦=x|x⟧;\n}\n', use = 'package spot;\nclass Use {\n    Object all() { return List.of(map(⟦use>Dot|Dot⟧::⟦get>Get|x⟧), map(⟦use>Dot|Dot⟧.builder()::⟦x>Build|x⟧), ⟦use>Dot|Dot⟧.builder().⟦x>Build|x⟧(1).build().⟦get>Get|x⟧(/* none */)); }\n}\n', engine = engineOf({ 'Dot.java': dot, 'Use.java': use }, { renames: { '=x': 'left' } });
  assert.equal((await engine.rename('Dot.java', 'x;', 'left')).lines.at(-1), 'Use.java: Object all() { return List.of(map(Dot::left), map(Dot.builder()::left), Dot.builder().left(1).build().left(/* none */)); }'); assert.equal((await engine.madeFrom('Use.java', '::x', 2))?.name, 'x');
  const far = 'package port.out;\nclass Far {\n    Object all(Order order) { return order.crate().⟦with>With|withOwner⟧("b"); }\n}\n', files = { ...crate, 'port/Main.java': 'class Main { }\n', 'src/port/out/Far.java': far, 'build/made/port/out/Far.java': far };
  assert.deepEqual((await engineOf(files, { renames: ofOwner, lost: ['src/port/out/Far.java', 'build/made/port/out/Far.java'] }).rename('cargo/Crate.java', 'owner;', 'holder')).lines.slice(2), ['src/port/out/Far.java: Object all(Order order) { return order.crate().withHolder("b"); }']);
});

test('names in texts, a parameter that goes by its name, and a new name that is taken', async () => {
  const text = 'import lombok.*;\n@ToString(of = {"owner", "other"})\n@With\nclass ⟦=A|A⟧ {\n    String ⟦=owner|owner⟧; String other;\n    @Builder(toBuilder = true) A(String owner, @Builder.ObtainVia(field = "owner") String more) { }\n    @Synchronized("owner") void a() { print("owner"); }\n    void withLock(int one, int two) { }\n    @ToString(of = "owner") static class In { String owner; }\n}\n';
  const { lines, unsure } = await engineOf({ 'A.java': text }, { renames: { '=owner': 'lock' } }).rename('A.java', 'owner;', 'lock'); assert.equal(lines.length, 1);
  assert.deepEqual(unsure, ["A.java:8 withLock: There is already a method 'withLock' here, and Lombok makes no 'withLock' beside it", "A.java:2 \"owner\": @ToString names 'owner' in a text, which is not changed", "A.java:6 \"owner\": @Builder.ObtainVia names 'owner' in a text, which is not changed",
    "A.java:7 \"owner\": @Synchronized names 'owner' in a text, which is not changed", "A.java:6 owner: toBuilder() takes the parameter and the field 'owner' for one by their name"]);
});

test('code that Lombok moves into a member of its own is known at the annotation only', async () => {
  const lazy = 'import lombok.*;\nclass ⟦=Lazy|Lazy⟧ {\n    ⟦with>With|@Getter(lazy = true)⟧ private final Object one = ⟦use>Crate|Crate⟧.builder().build().⟦inside>With|withOwner⟧("q");\n}\n';
  const { lines } = await engineOf({ ...crate, 'Lazy.java': lazy }, { renames: ofOwner }).rename('cargo/Crate.java', 'owner;', 'holder'); assert.equal(lines.at(-1), 'Lazy.java: @Getter(lazy = true) private final Object one = Crate.builder().build().withHolder("q");');
});

test('nothing is added where the engine changes nothing, for a plain class, when only its own answer is wanted, and after a cancel', async () => {
  const nothing = await engineOf(crate).rename('port/Main.java', '.owner("a")', 'holder', { shift: 1 }); assert.deepEqual([nothing.lines, nothing.answer.lombok], [[], undefined]);
  const plain = engineOf({ 'A.java': 'class ⟦=A|A⟧ { int ⟦=owner|owner⟧; }\n' }, { renames: { '=owner': 'holder' } }), own = await plain.rename('A.java', 'owner;', 'holder'); assert.deepEqual([own.lines.length, own.answer.lombok, plain.asked], [1, undefined, ['textDocument/rename']]);
  const engine = engineOf(crate, { renames: ofOwner }), only = await engine.rename('cargo/Crate.java', 'owner;', 'holder', { engineOnly: true }); assert.deepEqual([only.lines.length, only.answer.lombok, engine.asked], [3, undefined, ['textDocument/rename']]);
  const late = await engineOf(crate, { renames: ofOwner }).rename('cargo/Crate.java', 'owner;', 'holder', { token: { isCancellationRequested: true } }); assert.equal(late.isComplete, false);
  await assert.rejects(engineOf(crate, { renames: { '=Build': 'Other', 'class>Build': 'Other' } }).rename('port/Main.java', 'CrateBuilder half', 'Other'), new Error(MADE));
});

test('a made name leads to the name that it comes from', async () => {
  const files = { ...crate, 'Soft.java': SOFT, 'Use.java': USE, 'Bale.java': 'import lombok.With;\n⟦=OfBale|@With⟧\nrecord ⟦=Bale|Bale⟧(String ⟦=mark|mark⟧) {\n    Object all(Bale bale) { return bale.⟦with>OfBale|withMark⟧("a").⟦accessor>mark|mark⟧(); }\n}\n',
    'Yard.java': 'import lombok.Builder;\nclass Yard {\n    ⟦=OfYard|@Builder⟧ static ⟦use>Crate|Crate⟧ crate(String ⟦=holder|holder⟧) { return null; }\n    ⟦class>OfYard|CrateBuilder⟧ made = ⟦builder>OfYard|builder⟧().⟦holder>OfYard|holder⟧("a");\n    void ⟦=log|log⟧() { }\n}\n' }, engine = engineOf(files);
  for (const [file, needle, shift, uri, name, line, isNamed] of [['port/Main.java', '.owner("a")', 1, 'cargo/Crate.java', 'owner', 7, false], ['port/Main.java', 'label("b")', 0, 'cargo/Crate.java', 'labels', 9, false], ['port/Main.java', '::withOwner', 2, 'cargo/Crate.java', 'owner', 7, false], ['port/Main.java', '::getOwner', 2, 'cargo/Crate.java', 'owner', 7, true],
    ['port/Main.java', 'isOpen()', 0, 'cargo/Crate.java', 'isOpen', 8, true], ['port/Main.java', 'CrateBuilder half', 3, 'cargo/Crate.java', 'Crate', 6, false], ['Use.java', 'rank(3)', 0, 'Soft.java', 'mRank', 5, false], ['Bale.java', 'withMark', 0, 'Bale.java', 'mark', 3, false], ['Bale.java', 'mark();', 0, 'Bale.java', 'mark', 3, true],
    ['Yard.java', 'CrateBuilder', 0, 'cargo/Crate.java', 'Crate', 6, false], ['Yard.java', 'holder("a")', 0, 'Yard.java', 'holder', 3, false]]) { const found = await engine.madeFrom(file, needle, shift); assert.deepEqual(found && { ...found, offset: undefined }, { uri, name, line, isNamed, offset: undefined }, needle); }
  for (const [file, needle, shift] of [['Yard.java', 'builder()', 0], ['Yard.java', 'log()', 0], ['cargo/Crate.java', 'owner;', 0], ['port/Main.java', 'other.owner', 7], ['port/Main.java', '{', 0]]) assert.equal(await engine.madeFrom(file, needle, shift), undefined, needle);
});
