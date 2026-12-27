'use strict';

// A typed } and the colon of a case label lay their code out (docs/desktop-04860-smart-keys.md): the line of the sign in the editor
// (desktop/workbench/rocketbrainSmartKeys.ts), the closed block with the formatter of the Java engine (src/java/closing-keys.js).
// The editor of Code OSS and the engine are small stand-ins here; the rules, the hook and the command are the real ones.

const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const esbuild = require('esbuild');
const { COMMAND, closedBlocks, codeOf, laidOut, registerClosingKeys } = require('../src/java/closing-keys');

const contents = `export class Range { constructor(a, b, c, d) { Object.assign(this, { startLineNumber: a, startColumn: b, endLineNumber: c, endColumn: d }); } }
export class Selection extends Range { constructor(a, b, c, d) { super(a, b, c, d); this.positionLineNumber = c; this.positionColumn = d; } isEmpty() { return this.startLineNumber === this.endLineNumber && this.startColumn === this.endColumn; } getPosition() { return { lineNumber: this.positionLineNumber, column: this.positionColumn }; } getStartPosition() { return { lineNumber: this.startLineNumber, column: this.startColumn }; } }
export const EndOfLinePreference = { TextDefined: 0, LF: 1 };`;
const codeOss = { name: 'code-oss', setup(build) { build.onResolve({ filter: /^\.\.\/\.\.\// }, () => ({ path: 'all', namespace: 'code-oss' })); build.onLoad({ filter: /.*/, namespace: 'code-oss' }, () => ({ contents, loader: 'js' })); } };
const bundled = async entry => { const module = { exports: {} }; Function('module', 'exports', (await esbuild.build({ stdin: { contents: entry, resolveDir: path.join(__dirname, '..', 'desktop', 'workbench'), loader: 'ts' }, plugins: [codeOss], bundle: true, write: false, format: 'cjs', logLevel: 'silent' })).outputFiles[0].text)(module, module.exports); return module.exports; };
const workbench = bundled("export * from './rocketbrainSmartKeys'; export { javaClosing } from './rocketbrainSmartKeysJava'; export { Selection } from '../../editor/common/core/selection.js';");

/** A text with its carets at | : the text, and where the carets are. */
const split = marked => { const carets = []; let text = ''; for (const char of marked) if (char === '|') carets.push(text.length); else text += char; return { text, carets }; };
const joined = (text, carets) => [...carets].sort((a, b) => b - a).reduce((all, at) => `${all.slice(0, at)}|${all.slice(at)}`, text);

/** What the rules make of a sign typed at every caret: the text afterwards, and how many blocks were closed. */
async function ruled(marked, sign, unit = 4) {
  const { javaClosing } = await workbench, before = split(marked); let text = before.text; const carets = [];
  before.carets.forEach((at, index) => { text = text.slice(0, at + index) + sign + text.slice(at + index); carets.push(at + index + 1); });
  const { lines, blocks } = javaClosing(text, carets, sign, unit);
  for (const line of [...lines].sort((a, b) => b.start - a.start)) { const move = line.width - (line.end - line.start); text = text.slice(0, line.start) + ' '.repeat(line.width) + text.slice(line.end); carets.forEach((at, index) => { if (at >= line.end) carets[index] = at + move; }); }
  return { text: joined(text, carets), blocks };
}

test('a typed } goes under the line that opened its block', async () => {
  assert.deepEqual(await ruled('class Kettle {\n    void boil(int level) {\n        while (level<3) {\n        level++;\n   |', '}'), { text: 'class Kettle {\n    void boil(int level) {\n        while (level<3) {\n        level++;\n        }|', blocks: 1 });
  assert.deepEqual(await ruled('class Kettle {\n  void boil() {\n      pour();\n          |', '}'), { text: 'class Kettle {\n  void boil() {\n      pour();\n  }|', blocks: 1 }, 'the line of the brace counts, not the depth');
  assert.deepEqual(await ruled('class Kettle {\n    void boil() {\n        if (hot) {\n            pour();\n        } else{\n    stop();\n|', '}'), { text: 'class Kettle {\n    void boil() {\n        if (hot) {\n            pour();\n        } else{\n    stop();\n        }|', blocks: 1 });
  assert.deepEqual(await ruled('class Kettle {\n    void boil() {\n        Runnable job=new Runnable(){\n        public void run(){}\n|', '}'), { text: 'class Kettle {\n    void boil() {\n        Runnable job=new Runnable(){\n        public void run(){}\n        }|', blocks: 1 });
  assert.deepEqual(await ruled('class Kettle {\n    void boil() {\n        pour();\n    |', '}'), { text: 'class Kettle {\n    void boil() {\n        pour();\n    }|', blocks: 1 }, 'a brace that stands right still closes a block');
});

test('a head of several lines: the brace goes under the line that the head begins on', async () => {
  const member = code => `class Kettle {\n    ${code}`, statement = code => member(`void boil(int level) {\n        ${code}`);
  const row = async (code, wanted) => { const { text, blocks } = await ruled(`${code}\n   |`, '}'); assert.equal(text.split('\n').at(-1), `${' '.repeat(wanted)}}|`, code); assert.equal(blocks, 1, code); };
  for (const [code, wanted] of [
    ['class Kettle extends Pot\n        implements Tool<Cup, Lid>, Thing {\n    int level;', 0], ['record Cup(int size,\n           int level) {\n    static int count;', 0], ['enum Size\n        implements Tool,\n                   Thing {\n    SMALL;', 0],
    [member('void boil(int level,\n              int time) {\n        pour();'), 4], [member('Kettle(int level,\n           int time) {\n        pour();'), 4], [member('void boil(int level)\n            throws Cold,\n                   Empty {\n        pour();'), 4],
    [member('@Marks({\n        1, 2\n    })\n    public synchronized <T extends Cup> Map<T,\n            Lid> boil(int level) {\n        pour();'), 4]
  ]) await row(code, wanted);
  for (const [code, wanted] of [['if (level > 1 &&\n                level < 3) {\n            pour();', 8], ['if (hot) {\n            pour();\n        } else if (level > 1 &&\n                level < 3) {\n            stop();', 8], ['while (level > 1\n                && hot) {\n            pour();', 8], ['for (int cup = 0;\n             cup < 3; cup++) {\n            pour();', 8],
    ['try (Cup one = cup();\n             Cup two = cup()) {\n            pour();', 8], ['try {\n            pour();\n        } catch (final Cold\n                 problem) {\n            stop();', 8], ['synchronized (\n                lid) {\n            pour();', 8], ['if (hot)\n            for (int cup = 0;\n                 cup < 3; cup++) {\n                pour();', 12],
    // A statement behind another head on the same line: both go by the line of the first one.
    ['if (level > 1 &&\n                hot) for (Cup cup : cups) {\n            pour();', 8], ['for (Cup cup :\n                cups) while (hot &&\n                cold) synchronized (cup) {\n            pour();', 8], ['if (hot && // later\n                cold) // now\n            try {\n                pour();', 12],
    ['if (hot) {\n            pour();\n        } else\n        {\n            stop();', 8], ['outer:\n            while (hot &&\n                    cold) {\n                pour();', 12], ['pour(1)\n            if (hot) {\n                stop();', 12],
    // What stands in an expression goes by its own line: the switch, the lambda, the class.
    ['int cups =\n                switch (level) {\n                    default -> 1;', 16], ['int cups = switch (level +\n                1) {\n            default -> 1;', 8], ['cups.stream()\n                .map(cup -> {\n                    return cup;', 16], ['use((one,\n             two) -> {\n            pour();', 8], ['use(1,\n                new Tool<int[]>() {\n                    int size;', 16],
    ['Tool tool = new Tool(1,\n                2) {\n            int size;', 8], ['Tool tool = new Tool<Map<Cup, ? extends Lid>>(1,\n                2) {\n            int size;', 8], ['switch (size) {\n            case SMALL,\n                 LARGE -> {\n                pour();', 12], ['switch (size) {\n            case 1: {\n                pour();', 12]
  ]) await row(statement(code), wanted);
  // A constant of an enum has a head of its own, wherever the one before it stands.
  await row('enum Size { SMALL,\n    LARGE(1,\n          2) {\n        int count;', 4); await row('enum Size {\n    SMALL, LARGE;\n    Map<Cup,\n            Lid> lids() {\n        pour();', 4);
  const label = await ruled('class Kettle {\n    int cups(int level) {\n        return switch (level *\n                2) {\n  case 2|', ':'); assert.equal(label.text.split('\n').at(-1), '            case 2:|');
});

test('a comment with the path of a pattern in it, and a text that ends with a backslash, end where they end', async () => {
  const under = async before => assert.deepEqual(await ruled(`class Kettle {\n${before}\n    void boil() {\n        pour();\n   |`, '}'), { text: `class Kettle {\n${before}\n    void boil() {\n        pour();\n    }|`, blocks: 1 }, before);
  await under('    /**\n     * Takes /cups/** and "/*" { as well.\n     */'); await under('    /* Takes cups/* {\n       and lids/* as well. */'); await under('    /*\n      Takes cups/* {\n      and lids.\n    */'); await under('    String text = """\n            {\n            one\\\\""";'); await under('    String text = """\n            a \\""" { \\\\\\""" {\n            """;');
  assert.deepEqual(blocksOf('class Kettle {\n    /**\n     * Takes /cups/** { too.\n     */\n    String text = "";\n}|'), [' {\n    /**\n     * Takes /cups/** { too.\n     */\n    String text = "";\n}']);
  assert.deepEqual(blocksOf('    /**\n     * Takes { and /cups/* too.\n     */\n    void boil() {\n        pour();\n    }\n}|'), [], 'the brace of a comment has no partner');
  assert.deepEqual(blocksOf('    void boil() {\n        String text = """\n            }\n            one\\\\""";\n    }|'), [' {\n        String text = """\n            }\n            one\\\\""";\n    }']);
  // One that was never closed still ends before the next one, also when that touches a word.
  assert.deepEqual(blocksOf('    /*\n    void boil(int level/* in cups */) {\n        pour();\n    }|'), [' {\n        pour();\n    }']);
  assert.deepEqual(blocksOf('    /* later\n    void boil() {\n        pour(); /* now */\n    }|'), [' {\n        pour(); /* now */\n    }']);
});

test('a brace behind code, the end of an array and a brace without a partner stay where they are', async () => {
  assert.deepEqual(await ruled('class Kettle {\n    void boil() {\n        while (hot) { pour();|', '}'), { text: 'class Kettle {\n    void boil() {\n        while (hot) { pour();}|', blocks: 0 });
  assert.deepEqual(await ruled('class Kettle {\n    int[] marks = {5, 6,\n  7,\n  |', '}'), { text: 'class Kettle {\n    int[] marks = {5, 6,\n  7,\n  }|', blocks: 0 });
  assert.deepEqual(await ruled('int level = 2;\n      |', '}'), { text: 'int level = 2;\n      }|', blocks: 0 });
  assert.deepEqual(await ruled('class Kettle {\n    // a note {\n            |', '}'), { text: 'class Kettle {\n    // a note {\n}|', blocks: 1 }, 'a brace in a comment opens nothing');
  assert.deepEqual(await ruled('class Kettle {\n    void boil() {\n        /* done\n            |\n        */', '}'), { text: 'class Kettle {\n    void boil() {\n        /* done\n            }|\n        */', blocks: 0 }, 'and one typed into a comment closes nothing');
});

test('the colon of a case label puts the label one step into its switch', async () => {
  assert.deepEqual(await ruled('class Kettle {\n    void boil(int level) {\n        switch (level) {\n                    case 2|', ':'), { text: 'class Kettle {\n    void boil(int level) {\n        switch (level) {\n            case 2:|', blocks: 0 });
  assert.deepEqual(await ruled('class Kettle {\n    void boil(int level) {\n        switch (level) {\n            case 2:\n                pour();\n        default|', ':'), { text: 'class Kettle {\n    void boil(int level) {\n        switch (level) {\n            case 2:\n                pour();\n            default:|', blocks: 0 });
  assert.deepEqual(await ruled('    switch (level) {\n  case 2|', ':', 2), { text: '    switch (level) {\n      case 2:|', blocks: 0 }, 'a step is as wide as the file has it');
  for (const kept of ['class Kettle {\n    void boil(int level) {\n        int cups = level > 2 ? 4\n   |', '    switch (level) {\n        case 1: pour(); case 2|', '    switch (level) {\n  case 2 -> level > 1 ? 3 |', '    outer|', '    for (int cup |'])
    assert.equal((await ruled(kept, ':')).text, kept.replace('|', ':|'));
});

test('every caret has its own line', async () => {
  assert.deepEqual(await ruled('class Kettle {\n    void boil() {\n        pour();\n  |\n    void cool() {\n        stop();\n            |\n', '}'), { text: 'class Kettle {\n    void boil() {\n        pour();\n    }|\n    void cool() {\n        stop();\n    }|\n', blocks: 2 });
  assert.deepEqual(await ruled('    switch (level) {\n  case 2|\n            break;\n                default|', ':'), { text: '    switch (level) {\n        case 2:|\n            break;\n        default:|', blocks: 0 });
});

/** An editor whose text holds the carets at | ; run tells which commands of the extensions the keys asked for. */
async function open(marked, { language = 'java', settings = {}, eol = '\n', tabs = false, run } = {}) {
  const { connectSmartKeys, Selection } = await workbench, asked = [], steps = [];
  let { text, carets } = split(marked), typed, willType;
  const placeOf = at => { const before = text.slice(0, at); return { lineNumber: before.split('\n').length, column: at - before.lastIndexOf('\n') }; }, offsetOf = (lineNumber, column) => text.split('\n').slice(0, lineNumber - 1).reduce((sum, line) => sum + line.length + 1, 0) + column - 1;
  const caretAt = at => { const { lineNumber, column } = placeOf(at); return new Selection(lineNumber, column, lineNumber, column); }, written = (value, preference) => preference === 1 ? value : value.replaceAll('\n', eol);
  const from = range => offsetOf(range.startLineNumber, range.startColumn), to = range => offsetOf(range.endLineNumber, range.endColumn);
  const model = { getLanguageId: () => language, getValueLength: () => text.length, getValue: preference => written(text, preference), getValueInRange: (range, preference) => written(text.slice(from(range), to(range)), preference), getOptions: () => ({ indentSize: 4, tabSize: 4, insertSpaces: !tabs }), getLineContent: line => text.split('\n')[line - 1],
    // Opens the last step again, so what follows belongs to it (test/smart-keys-editor.test.js undoes it in the editor itself).
    popStackElement() {} };
  const editor = { getModel: () => model, getSelections: () => carets.map(at => caretAt(at)), getSelection: () => caretAt(carets[0]), getPosition: () => placeOf(carets[0]), hasTextFocus: () => true, pushUndoStop: () => steps.push('stop'), revealPosition() {},
    // As the editor does it: every caret has a command or none, the changes are made together, and a caret that was kept moves with them.
    executeCommands(_, commands) {
      const changes = [], kept = new Map();
      commands.forEach((command, index) => command?.getEditOperations(model, { addEditOperation: (range, next) => changes.push({ start: from(range), end: to(range), text: next }), trackSelection: selection => { kept.set(`caret ${index}`, offsetOf(selection.positionLineNumber, selection.positionColumn)); return `caret ${index}`; } }));
      const moved = at => at + changes.filter(change => change.end <= at).reduce((sum, change) => sum + change.text.length - (change.end - change.start), 0), next = carets.map(moved), after = new Map([...kept].map(([id, at]) => [id, moved(at)]));
      for (const change of changes.sort((a, b) => b.start - a.start)) text = text.slice(0, change.start) + change.text + text.slice(change.end);
      carets = next; steps.push('change'); commands.forEach((command, index) => { if (!command) return; const found = command.computeCursorState(model, { getTrackedSelection: id => caretAt(after.get(id)) }); carets[index] = offsetOf(found.positionLineNumber, found.positionColumn); });
    },
    executeCommand(source, command) { this.executeCommands(source, [command]); }, executeEdits() { throw Error('The closing keys change the text through commands.'); },
    _getViewModel: () => ({ getCursorAutoClosedCharacters: () => [] }), onWillType: listener => { willType = listener; return { dispose() {} }; }, onDidType: listener => { typed = listener; return { dispose() {} }; }, onDidDispose: () => ({ dispose() {} }) };
  connectSmartKeys({ editors: { listCodeEditors: () => [editor], onCodeEditorAdd: () => ({ dispose() {} }) }, active: () => editor, setting: key => settings[key], context: () => '', on() {}, keep() {},
    ...run === null ? {} : { run: command => { asked.push(command); return (run ?? (async () => true))(command); } } });
  return { asked, steps, shown: () => joined(text, carets),
    type(sign) { willType(sign); carets = carets.map((at, index) => { text = text.slice(0, at + index) + sign + text.slice(at + index); return at + index + 1; }); steps.push('type'); typed(sign); return joined(text, carets); } };
}

test('the braces of the rows of test/fixtures/smart-keys.json stand where IntelliJ IDEA put them', async () => {
  const rows = require('./fixtures/smart-keys.json').java.filter(([, keys]) => keys.length === 1 && keys[0] === '}'), caretLine = text => text.split('\n').find(row => row.includes('|')); assert.ok(rows.length >= 3);
  for (const [name, , before, after] of rows) assert.equal(caretLine((await ruled(before, '}')).text), caretLine(after), name);
});

test('in the editor the brace moves with the key, and the engine is asked to lay the block out', async () => {
  const one = await open('class Kettle {\n    void boil(int level) {\n        while (level<3) {\n        level++;\n   |');
  assert.equal(one.type('}'), 'class Kettle {\n    void boil(int level) {\n        while (level<3) {\n        level++;\n        }|'); assert.deepEqual(one.asked, [COMMAND]);
  // The brace and its move are one step: nothing ends the step of the typed sign before the move.
  assert.deepEqual(one.steps, ['type', 'change']);
  const right = await open('class Kettle {\n    void boil() {\n        pour();\n    |'); assert.equal(right.type('}'), 'class Kettle {\n    void boil() {\n        pour();\n    }|'); assert.deepEqual(right.steps, ['type'], 'a brace that the editor placed is left alone'); assert.deepEqual(right.asked, [COMMAND]);
  const several = await open('class Kettle {\n    void boil() {\n        pour();\n  |\n    void cool() {\n        stop();\n            |\n');
  assert.equal(several.type('}'), 'class Kettle {\n    void boil() {\n        pour();\n    }|\n    void cool() {\n        stop();\n    }|\n'); assert.deepEqual(several.asked, [COMMAND], 'once for all carets');
});

test('in the editor a typed } goes over the one that is there, and no block is laid out', async () => {
  const row = await open('class Kettle {\n    int[] marks = {5, 6|};\n}\n'); assert.equal(row.type('}'), 'class Kettle {\n    int[] marks = {5, 6}|;\n}\n'); assert.deepEqual(row.asked, []); assert.deepEqual(row.steps, ['type', 'change'], 'in the step of the key');
  const block = 'class Kettle {\n    void boil() {\n        while (hot) {\n            pour();\n        |}\n    }\n}\n', set = await open(block); assert.equal(set.type('}'), block.replace('|}', '}|'), 'the brace that Enter set'); assert.deepEqual(set.asked, []);
  assert.equal((await open(block.replaceAll('    ', '\t'), { tabs: true, eol: '\r\n' })).type('}'), block.replaceAll('    ', '\t').replace('|}', '}|'));
  // One is missing: it is written, and closes its block.
  const missing = 'class Kettle {\n    void boil() {\n        while (hot) {\n            pour();\n        |}\n}\n', added = await open(missing); assert.equal(added.type('}'), missing.replace('|', '}|')); assert.deepEqual(added.asked, [COMMAND]);
  // Without the pairs of the editor nothing brings a brace, so none is taken for the typed one.
  const alone = await open('class Kettle {\n    int[] marks = {5, 6|};\n}\n', { settings: { 'editor.autoClosingBrackets': 'never' } }); assert.equal(alone.type('}'), 'class Kettle {\n    int[] marks = {5, 6}|};\n}\n');
  const other = await open('begin {|} end', { language: 'sql' }); assert.equal(other.type('}'), 'begin {}|} end');
});

test('tabs, the line ends of Windows and a failing engine', async () => {
  assert.equal((await open('class Kettle {\n\tvoid boil() {\n\t\twhile (hot) {\n\t\t\tpour();\n|', { tabs: true })).type('}'), 'class Kettle {\n\tvoid boil() {\n\t\twhile (hot) {\n\t\t\tpour();\n\t\t}|');
  assert.equal((await open('class Kettle {\n    void boil() {\n        pour();\n            |\n}\n', { eol: '\r\n' })).type('}'), 'class Kettle {\n    void boil() {\n        pour();\n    }|\n}\n');
  const failing = await open('class Kettle {\n    void boil() {\n        pour();\n  |', { run: async () => { throw Error('The command is not there yet.'); } });
  assert.equal(failing.type('}'), 'class Kettle {\n    void boil() {\n        pour();\n    }|'); await new Promise(resolve => setImmediate(resolve)); assert.deepEqual(failing.asked, [COMMAND]);
  assert.equal((await open('class Kettle {\n    void boil() {\n        pour();\n  |', { run: null })).type('}'), 'class Kettle {\n    void boil() {\n        pour();\n    }|', 'a window without commands of extensions');
});

test('the setting of Smart Keys turns the layout off, and other code is none of it', async () => {
  const off = await open('class Kettle {\n    void boil() {\n        pour();\n  |', { settings: { 'rocketbrain.java.reformatBlockOnBrace': false } });
  assert.equal(off.type('}'), 'class Kettle {\n    void boil() {\n        pour();\n    }|', 'the brace still finds its place'); assert.deepEqual(off.asked, []);
  for (const [marked, sign, options] of [['class Kettle {\n    void boil() {\n        while (hot) { pour();|', '}'], ['class Kettle {\n    int[] marks = {5,\n  6\n  |', '}'], ['begin\n  select 1;\n      |', '}', { language: 'sql' }], ['        switch (level) {\n  case 2|', ':', { language: 'sql' }], ['    /*\n   a note\n   *|', '/']]) {
    const kept = await open(marked, options); assert.equal(kept.type(sign), marked.replace('|', `${sign}|`)); assert.deepEqual(kept.asked, []); assert.deepEqual(kept.steps, ['type']);
  }
  const label = await open('        switch (level) {\n  case 2|'); assert.equal(label.type(':'), '        switch (level) {\n            case 2:|'); assert.deepEqual(label.asked, [], 'a label is no block');
  const selected = await open('class Kettle {\n    void boil() {\n        pour();\n  |'); selected.type('}'); assert.deepEqual(selected.asked, [COMMAND]);
});

// ---- the block and its layout

const blocksOf = marked => { const { text, carets } = split(marked); return closedBlocks(text, carets).map(({ from, to }) => text.slice(from, to)); };

test('a closed block reaches from behind what stands before its brace to the typed one', () => {
  assert.deepEqual(blocksOf('class Kettle {\n    void boil(int level) {\n        while (level<3){\n        level++;\n        }|'), ['{\n        level++;\n        }']);
  assert.deepEqual(blocksOf('    if (hot) {\n        pour();\n    } else  {\n   stop();\n    }|'), ['  {\n   stop();\n    }'], 'the blanks before the brace belong to it, the block before does not');
  assert.deepEqual(blocksOf('    Runnable job=new Runnable() // later\n    {\n    }|'), [' // later\n    {\n    }']);
  assert.deepEqual(blocksOf('{\n}|'), ['{\n}']);
  for (const none of ['    while (hot) { pour();}|', '    int[] marks = {5,\n  6\n  }|', '    @Marks({\n  5\n  }|', '    int[][] marks = {{5},\n  {6\n  }|', '    while (hot) {\n    }\n|', '    // {\n    }|', '    String note = "{\n    }|'])
    assert.deepEqual(blocksOf(none), [], none);
  assert.deepEqual(blocksOf('    void boil() {\n        while (hot) {\n        pour();\n        }|\n    }|\n    void cool() {\n    }|'), [' {\n        while (hot) {\n        pour();\n        }\n    }', ' {\n    }'], 'a block inside another one is laid out with it');
});

/** What an engine answers for a range: the blanks between two words as its layout of the whole text has them. */
function engineEdits(text, formatted, from, to) {
  const here = codeOf(text), there = codeOf(formatted), edits = []; assert.deepEqual(here.map(token => token.value), there.map(token => token.value), 'the sample layout keeps the code');
  for (let index = 0; index + 1 < here.length; index++) {
    const start = here[index].end, end = here[index + 1].start, gap = formatted.slice(there[index].end, there[index + 1].start);
    if (start >= from && end <= to && gap !== text.slice(start, end)) edits.push({ start, end, text: gap });
  }
  return edits;
}
const after = (text, change) => change ? text.slice(0, change.start) + change.text + text.slice(change.end) : text;

test('the lines of a block move to where its brace stands', () => {
  // The engine counts from the top of the file; the method here stands two blanks in, and the loop under it.
  const text = 'class Kettle {\n  void boil(int level) {\n  while (level<3){\n  level++;\n        pour( level );\n  }\n', formatted = 'class Kettle {\n    void boil(int level) {\n        while (level < 3) {\n            level++;\n            pour(level);\n        }\n';
  const [block] = closedBlocks(text, [text.lastIndexOf('}') + 1]), change = laidOut(text, block, engineEdits(text, formatted, block.from, block.to));
  assert.equal(after(text, change), 'class Kettle {\n  void boil(int level) {\n  while (level<3) {\n      level++;\n      pour(level);\n  }\n', 'the head keeps its blanks, the block is laid out under it');
  assert.ok(change.start >= block.from && change.end < block.to, 'the typed brace is not written again');
  assert.equal(laidOut(text, block, []), undefined); assert.equal(laidOut(text, block, engineEdits(text, text, block.from, block.to)), undefined);
  const done = after(text, change), [again] = closedBlocks(done, [done.lastIndexOf('}') + 1]); assert.equal(laidOut(done, again, engineEdits(done, formatted, again.from, again.to)), undefined, 'a block that is laid out stays');
});

test('what is laid out already stays under a head of several lines', async () => {
  for (const laid of ['class Kettle extends Pot\n        implements Tool {\n    int level;\n\n    void boil() {\n        pour();\n    }\n}', 'class Kettle {\n    void boil(int level,\n              int time) {\n        pour();\n    }', 'class Kettle {\n    void boil(int level) {\n        if (level > 1 &&\n                level < 3) {\n            pour();\n        }', 'class Kettle {\n    void boil(int level) {\n        Tool tool = new Tool(1,\n                2) {\n            int size;\n        }']) {
    const marked = laid.replace(/ *\}$/u, '|'), { text, carets } = split((await ruled(marked, '}')).text), [block] = closedBlocks(text, carets), change = laidOut(text, block, engineEdits(text, laid, block.from, block.to));
    assert.equal(after(text, change), laid); assert.equal(change, undefined, 'the brace alone finds its place');
  }
});

test('comments keep their words and lines, and go with their block', () => {
  const head = 'class Kettle {\n    void boil() {\n', text = `${head}  pour( ); // one, two and three\n  /* first\n     second\n\n   * third */\n      // fourth\n      // fifth\n  stop();\n    }`;
  // The engine cuts a long line in two, joins two short ones and writes stars before the lines of a block.
  const laid = `${head}        pour(); // one, two\n                // and three\n        /*\n         * first second\n         *\n         * third\n         */\n        // fourth fifth\n        stop();\n    }`, [block] = closedBlocks(text, [text.length]);
  const wanted = `${head}        pour(); // one, two and three\n        /* first\n           second\n\n         * third */\n        // fourth\n        // fifth\n        stop();\n    }`;
  assert.equal(after(text, laidOut(text, block, engineEdits(text, laid, block.from, block.to))), wanted);
  assert.equal(after(text, laidOut(text, block, [{ start: block.from, end: block.to, text: laid.slice(laid.indexOf(') {') + 1) }])), wanted, 'one change for the whole range');
  // Only the inside of the comments is changed: nothing is left to do.
  const long = `${head}        pour(); // one, two and three\n    }`, [own] = closedBlocks(long, [long.length]); assert.equal(laidOut(long, own, [{ start: long.indexOf(' and'), end: long.indexOf(' and') + 1, text: '\n                // ' }]), undefined);
  // A comment that is gone, or one that nobody wrote, makes the answer worthless.
  const at = long.indexOf(' // one'), end = long.indexOf('\n', at), pour = { start: long.indexOf('pour'), end: long.indexOf('pour'), text: ' ' };
  assert.ok(laidOut(long, own, [pour])); assert.equal(laidOut(long, own, [pour, { start: at, end, text: '' }]), undefined); assert.deepEqual(laidOut(long, own, [pour, { start: at, end, text: ' // one &amp; two' }]), laidOut(long, own, [pour]), 'other words are not taken');
  assert.equal(laidOut(`${head}pour();\n    }`, closedBlocks(`${head}pour();\n    }`, [head.length + 13])[0], [{ start: head.length, end: head.length, text: '        // done\n        ' }]), undefined);
});

test('line comments that the formatter joins go under each other', () => {
  const head = 'class Kettle {\n    void boil() {\n', laid = `${head}        // one two three\n        pour(); // four five\n    }`;
  // The later ones stood deeper or less deep than the first. Behind code a comment keeps its distance to the one before it.
  const text = `${head}    // one\n         // two\n  // three\n      pour(); // four\n              // five\n    }`, [block] = closedBlocks(text, [text.length]);
  assert.equal(after(text, laidOut(text, block, engineEdits(text, laid, block.from, block.to))), `${head}        // one\n        // two\n        // three\n        pour(); // four\n                // five\n    }`);
  const tabbed = 'class Kettle {\n\tvoid boil() {\n// one\n\t\t\t// two\n\t}', [own] = closedBlocks(tabbed, [tabbed.length]); assert.equal(after(tabbed, laidOut(tabbed, own, [{ start: own.from, end: own.to, text: ' {\n\t\t// one two\n\t}' }], { tabSize: 4, insertSpaces: false })), 'class Kettle {\n\tvoid boil() {\n\t\t// one\n\t\t// two\n\t}');
});

test('a long class with many comments is laid out in time', () => {
  // Reading the whole text again for every comment took seconds here. The best of three counts: other work may run beside the test.
  const member = index => `    /** What cup ${index} holds,\n     * and more. */\n    void cup${index}() {\n        pour( ); // ${index}\n    }\n\n`, text = `class Kettle {\n${Array.from({ length: 8000 }, (_, index) => member(index)).join('')}}`, [block] = closedBlocks(text, [text.length]), laid = text.slice(block.from).replaceAll('pour( )', 'pour()').replace(/\/\*\* (.*)\n( +)\* (.*) \*\//gu, '/**\n$2* $1 $3\n$2*/');
  let best = Infinity, change; for (let run = 0; run < 3 && best > 1000; run++) { const from = performance.now(); change = laidOut(text, block, [{ start: block.from, end: block.to, text: laid }]); best = Math.min(best, performance.now() - from); }
  assert.equal(after(text, change), text.replaceAll('pour( )', 'pour()')); assert.ok(best < 1000, `${Math.round(best)} ms`);
});

test('a comment moves with the brace of its block, with tabs and the line ends of Windows as well', () => {
  // The method stands two blanks in and the engine counts four, so all lines go back by two; the later lines of a comment with them.
  const text = 'class Kettle {\r\n  void boil() {\r\n  pour( ); /** One\r\n            * two. */\r\n  // three   \r\n  }', laid = 'class Kettle {\n    void boil() {\n        pour();\n        /**\n         * One two.\n         */\n        // three\n    }', [block] = closedBlocks(text, [text.length]);
  assert.equal(after(text, laidOut(text, block, engineEdits(text, laid, block.from, block.to))), 'class Kettle {\r\n  void boil() {\r\n      pour();\r\n      /** One\r\n       * two. */\r\n      // three\r\n  }');
  const tabbed = 'class Kettle {\n\tvoid boil() {\n/* one\n * two */\n\tstop();\n\t}', formatted = 'class Kettle {\n\tvoid boil() {\n\t\t/*\n\t\t * one two\n\t\t */\n\t\tstop();\n\t}', [deep] = closedBlocks(tabbed, [tabbed.length]);
  assert.equal(after(tabbed, laidOut(tabbed, deep, engineEdits(tabbed, formatted, deep.from, deep.to), { tabSize: 4, insertSpaces: false })), 'class Kettle {\n\tvoid boil() {\n\t\t/* one\n\t\t * two */\n\t\tstop();\n\t}');
});

test('changes outside the block and changes of the code are not taken', () => {
  const text = 'class Kettle {\n    void boil( ) {\n        while (hot) {\n    pour( );\n        }\n', formatted = 'class Kettle {\n    void boil() {\n        while (hot) {\n            pour();\n        }\n';
  const [block] = closedBlocks(text, [text.lastIndexOf('}') + 1]), all = engineEdits(text, formatted, 0, text.length);
  assert.equal(after(text, laidOut(text, block, all)), 'class Kettle {\n    void boil( ) {\n        while (hot) {\n            pour();\n        }\n', 'the head of the method is outside');
  assert.equal(laidOut(text, block, [{ start: block.from + 2, end: block.from + 2, text: 'int extra;' }]), undefined);
  assert.equal(laidOut(text, block, [{ start: block.from, end: block.to, text: ' {\n            pour();\n        }\n\n' }]), undefined, 'nothing comes behind the brace');
  assert.equal(laidOut(text, block, [{ start: block.from, end: block.from + 4, text: ' {' }, { start: block.from + 2, end: block.from + 8, text: '' }]), undefined, 'two changes of the same place');
  assert.equal(after(text, laidOut(text, block, [{ start: block.from, end: block.to, text: ' {\n            pour();\n        }' }])), 'class Kettle {\n    void boil( ) {\n        while (hot) {\n            pour();\n        }\n', 'one change for the whole range');
});

test('the braces that the settings force around a statement come with the layout, and only whole pairs of them', () => {
  const text = 'class Kettle {\n    void boil() {\n        while (hot) {\n    if(full) pour(); // first\n    // then\n  if (cold)\n  for (;;) { stop(); }\n        }\n';
  const inside = ' {\n            if (full) {\n                pour(); // first\n            }\n            // then\n            if (cold) {\n                for (; ; ) {\n                    stop();\n                }\n            }\n        }';
  const [block] = closedBlocks(text, [text.lastIndexOf('}') + 1]), of = made => laidOut(text, block, [{ start: block.from, end: block.to, text: made }]);
  assert.equal(after(text, of(inside)), `${text.slice(0, block.from)}${inside}\n`);
  assert.equal(of(inside.replace('\n            }\n        }', '\n        }')), undefined, 'one that nobody closes'); assert.equal(of(inside.replace('(full) {', '(full) { {')), undefined);
  assert.equal(of(inside.replace('stop();', 'stop(); stop();')), undefined, 'something else than a brace');
});

test('a text block keeps its lines, Windows its line ends and a file its tabs', () => {
  const text = '  void note() {\n  String text = """\n      one\n    two\n      """;\n     send(text);\n  }', formatted = 'void note() {\n    String text = """\n      one\n    two\n      """;\n    send(text);\n}';
  const [block] = closedBlocks(text, [text.length]); assert.equal(after(text, laidOut(text, block, engineEdits(text, formatted, block.from, block.to))), '  void note() {\n      String text = """\n      one\n    two\n      """;\n      send(text);\n  }');
  const windows = 'class Kettle {\r\n  void boil() {\r\n  pour( );\r\n\r\n\r\n      stop();\r\n  }', laid = 'class Kettle {\n    void boil() {\n        pour();\n\n        stop();\n    }';
  const [wide] = closedBlocks(windows, [windows.length]), change = laidOut(windows, wide, engineEdits(windows, laid, wide.from, wide.to));
  assert.equal(after(windows, change), 'class Kettle {\r\n  void boil() {\r\n      pour();\r\n\r\n      stop();\r\n  }'); assert.ok(windows[change.start] !== '\n' && windows[change.end] !== '\n', 'no line end is cut in two');
  const tabbed = 'class Kettle {\n\tvoid boil() {\n\t\t\tpour( );\nstop();\n\t}', withTabs = 'class Kettle {\n\t\tvoid boil() {\n\t\t\tpour();\n\t\t\tstop();\n\t\t}';
  const [deep] = closedBlocks(tabbed, [tabbed.length]); assert.equal(after(tabbed, laidOut(tabbed, deep, engineEdits(tabbed, withTabs, deep.from, deep.to), { tabSize: 4, insertSpaces: false })), 'class Kettle {\n\tvoid boil() {\n\t\tpour();\n\t\tstop();\n\t}');
});

// ---- the command

/** An editor of the extensions with the carets at | , and what was done to it. */
function desk(marked, { language = 'java', setting, options = { tabSize: 4, insertSpaces: true } } = {}) {
  let { text, carets } = split(marked), version = 1; const commands = new Map(), written = [];
  const positionAt = at => { const before = text.slice(0, at), line = before.split('\n').length - 1; return { line, character: at - before.lastIndexOf('\n') - 1 }; }, offsetAt = ({ line, character }) => text.split('\n').slice(0, line).reduce((sum, row) => sum + row.length + 1, 0) + character;
  class Range { constructor(start, end) { Object.assign(this, { start, end }); } }
  const document = { languageId: language, uri: { toString: () => 'file:///work/Kettle.java' }, get version() { return version; }, getText: () => text, positionAt, offsetAt };
  const editor = { document, options, get selections() { return carets.map(at => ({ isEmpty: true, active: positionAt(at) })); },
    async edit(change, steps) { const list = []; change({ replace: (range, next) => list.push({ start: offsetAt(range.start), end: offsetAt(range.end), text: next }) }); for (const item of list.sort((a, b) => b.start - a.start)) { text = text.slice(0, item.start) + item.text + text.slice(item.end); carets = carets.map(at => at >= item.end ? at + item.text.length - (item.end - item.start) : at); } version++; written.push({ steps, count: list.length }); return true; } };
  const vscode = { Range, window: { activeTextEditor: editor }, workspace: { getConfiguration: (section, scope) => ({ get: (key, fallback) => { assert.equal(`${section}.${key}`, 'rocketbrain.java.reformatBlockOnBrace'); assert.equal(scope, document); return setting ?? fallback; } }) },
    commands: { registerCommand: (id, run) => { commands.set(id, run); return { dispose() {} }; } } };
  return { vscode, written, shown: () => joined(text, carets), text: () => text, run: () => commands.get(COMMAND)(), type(at, next) { text = text.slice(0, at) + next + text.slice(at); carets = carets.map(caret => caret >= at ? caret + next.length : caret); version++; } };
}
/** An engine that lays the whole text out as given and answers for the asked range, as the editor passes its answer on. */
const engine = (formatted, asked = []) => (document, range, options) => { asked.push(options); const text = document.getText(); return engineEdits(text, formatted, document.offsetAt(range.start), document.offsetAt(range.end)).map(edit => ({ range: { start: document.positionAt(edit.start), end: document.positionAt(edit.end) }, newText: edit.text })); };

const sample = 'class Kettle {\n    void boil(int level) {\n    while (level<3){\n    level++;\n          pour( level );\n    }|', sampleLaid = 'class Kettle {\n    void boil(int level) {\n        while (level < 3) {\n            level++;\n            pour(level);\n        }';

test('the command lays out the closed block as a step of its own', async () => {
  const one = desk(sample), asked = []; registerClosingKeys(one.vscode, { format: engine(sampleLaid, asked) });
  assert.equal(await one.run(), true); assert.equal(one.shown(), 'class Kettle {\n    void boil(int level) {\n    while (level<3) {\n        level++;\n        pour(level);\n    }|');
  assert.deepEqual(one.written, [{ steps: { undoStopBefore: true, undoStopAfter: true }, count: 1 }]); assert.deepEqual(asked, [{ tabSize: 4, insertSpaces: true }]);
  assert.equal(await one.run(), false, 'nothing is left to do'); assert.equal(one.written.length, 1);
  const two = desk('class Kettle {\n    void boil() {\n    pour( );\n    }|\n    void cool() {\n          stop( );\n    }|\n'); registerClosingKeys(two.vscode, { format: engine('class Kettle {\n    void boil() {\n        pour();\n    }\n    void cool() {\n        stop();\n    }\n') });
  assert.equal(await two.run(), true); assert.equal(two.shown(), 'class Kettle {\n    void boil() {\n        pour();\n    }|\n    void cool() {\n        stop();\n    }|\n'); assert.deepEqual(two.written.map(item => item.count), [2], 'all carets in one step');
  const wide = desk(sample, { options: { tabSize: 8, indentSize: 2, insertSpaces: false } }), sizes = []; registerClosingKeys(wide.vscode, { format: engine(sampleLaid, sizes) }); await wide.run(); assert.deepEqual(sizes, [{ tabSize: 2, insertSpaces: false }], 'an indent of its own comes before the tab size');
});

test('a slow, failing or absent engine leaves the block as it was typed', async () => {
  const typedText = sample.replace('|', '');
  const slow = desk(sample); registerClosingKeys(slow.vscode, { patience: 20, format: () => new Promise(resolve => setTimeout(() => resolve(engine(sampleLaid)(slow.vscode.window.activeTextEditor.document, { start: { line: 0, character: 0 }, end: { line: 5, character: 5 } }, {})), 200)) });
  assert.equal(await slow.run(), false); assert.equal(slow.text(), typedText); assert.deepEqual(slow.written, []);
  const failing = desk(sample); registerClosingKeys(failing.vscode, { format: async () => { throw Error('The engine is starting.'); } }); assert.equal(await failing.run(), false); assert.equal(failing.text(), typedText);
  const silent = desk(sample); registerClosingKeys(silent.vscode, { format: async () => undefined }); assert.equal(await silent.run(), false); assert.equal(silent.text(), typedText);
  const none = desk(sample); none.vscode.commands.executeCommand = async (id, uri, range, options) => { assert.equal(id, 'vscode.executeFormatRangeProvider'); assert.equal(uri, none.vscode.window.activeTextEditor.document.uri); assert.deepEqual(options, { tabSize: 4, insertSpaces: true }); return []; };
  registerClosingKeys(none.vscode); assert.equal(await none.run(), false, 'the formatter of the editor is asked when no other is given'); assert.equal(none.text(), typedText);
});

test('the setting, other languages and text typed in the meantime', async () => {
  const neverAsked = () => { throw Error('The formatter was asked.'); };
  for (const made of [desk(sample, { setting: false }), desk(sample, { language: 'sql' }), desk('class Kettle {\n    void boil() { pour();}|'), desk('class Kettle {\n    int[] marks = {5,\n  6\n  }|')]) { registerClosingKeys(made.vscode, { format: neverAsked }); assert.equal(await made.run(), false); assert.deepEqual(made.written, []); }
  const on = desk(sample, { setting: true }); registerClosingKeys(on.vscode, { format: engine(sampleLaid) }); assert.equal(await on.run(), true);
  // A line typed behind the brace while the engine works stays, and the block is still laid out.
  const behind = desk(sample), end = sample.indexOf('|'); registerClosingKeys(behind.vscode, { format: async (...asked) => { behind.type(end, '\n    pour(0);'); return engine(`${sampleLaid}\n    pour(0);`)(...asked); } });
  assert.equal(await behind.run(), true); assert.equal(behind.shown(), 'class Kettle {\n    void boil(int level) {\n    while (level<3) {\n        level++;\n        pour(level);\n    }\n    pour(0);|');
  const before = desk(sample); registerClosingKeys(before.vscode, { format: async (...asked) => { const found = engine(sampleLaid)(...asked); before.type(0, '// kettle\n'); return found; } });
  assert.equal(await before.run(), false, 'a change before the brace makes the answer stale'); assert.equal(before.text(), `// kettle\n${sample.replace('|', '')}`);
});
