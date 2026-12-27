'use strict';

// Where Rocketbrain doesn't lay a Java file out as IntelliJ IDEA 2026.3 does, because that would change a string, tear the code apart or stick it together.

const assert = require('node:assert/strict');
const test = require('node:test');
const { laidOut, skip } = require('./helpers/java-layout-cases');

const help = (first, second) => `class Shop {
    String help = """
${first}
${second}
      """;
}
`;

test('a chosen part of a text block leaves the string as it is', { skip }, async () => {
  const text = help('      Tea is hot.', '          Milk is not.');
  assert.equal(await laidOut(help('      Tea is hot.', '«          Milk» is not.')), text);
  assert.equal(await laidOut(help('  «    Tea» is hot.', '          Milk is not.')), text);
  assert.equal(await laidOut(text), help('            Tea is hot.', '                Milk is not.').replace('      """;\n}', '            """;\n}'), 'all of it moves together');
});

test('a class whose name isn\'t typed yet is laid out as with one', { skip }, async () => {
  assert.equal(await laidOut('public class {int tea;void sell(){pour();}class extends Till{int cup;}}\n'), `public class {
    int tea;

    void sell() {
        pour();
    }

    class extends Till {
        int cup;
    }
}
`);
});

test('a second dot in a condition doesn\'t end it', { skip }, async () => {
  assert.equal(await laidOut('class Shop{void sell(){if(tea..cup())pour();while(tea..cup()){pour();}}}\n'), `class Shop {
    void sell() {
        if (tea..cup()) pour();
        while (tea..cup()) {
            pour();
        }
    }
}
`);
});

test('a comment at the end of a line takes no brace in', { skip }, async () => {
  assert.equal(await laidOut('class Shop{ // tea\n}\n', { KEEP_LINE_BREAKS: false, KEEP_SIMPLE_CLASSES_IN_ONE_LINE: true }), 'class Shop { // tea\n}\n');
});

test('a comment between the imports and the first member of a file without a class doesn\'t move the other members', { skip }, async () => {
  assert.equal(await laidOut('import java.util.List;\n// tea\nvoid sell(){}\nint size;\nclass Cup{}\n'), `import java.util.List;

// tea

void sell() {
}

int size;

class Cup {
}
`);
});

test('tens of thousands of comments, or of new braces, take no more than their share of time', { skip }, async () => {
  const many = (count, part) => part.repeat(count), took = async (text, style) => { const from = performance.now(); await laidOut(text, style); return performance.now() - from; };
  await took(`class Shop{${many(2_000, 'void sell(){if(tea)pour(); // tea\n}')}}\n`, { IF_BRACE_FORCE: 3 });
  assert.ok(await took(`class Shop{${many(40_000, '/* tea */ // milk\n')}}\n`) < 8_000);
  assert.ok(await took(`class Shop{void sell(){${many(40_000, '/* tea */ pour(); // milk\n')}}}\n`) < 8_000);
  assert.ok(await took(`class Shop{void sell(){${many(40_000, 'if(tea)pour();\n')}}}\n`, { IF_BRACE_FORCE: 3 }) < 8_000);
});
