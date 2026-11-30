'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { fileURLToPath,pathToFileURL } = require('node:url');
const { test } = require('node:test');
const { analyzeJavaSources } = require('../src/java/signature-compiler');
const { safePatch } = require('../src/java/editor-statements-vscode');
const { resolveLaunch,serverSettings } = require('../src/java/runtime');
const { StdioLsp,until } = require('./helpers/stdio-lsp');
const { runJavaFixture } = require('./helpers/instance-inline-fixture');

const config = process.env.ROCKETBRAIN_JAVA_TEST_CONFIG;
const options = { skip: !config, timeout: 100000 };

function analyze(text, action, marker, length = 0, context = {}) {
  const { javaHome } = JSON.parse(fs.readFileSync(config, 'utf8'));
  const uri = context.uri || pathToFileURL(path.join(__dirname, 'StatementShortcutFixture.java')).href;
  const active = text.indexOf(marker);
  assert.ok(active >= 0, marker);
  return analyzeJavaSources({ javaHome, classpath: context.classpath, namedModule: uri.endsWith('/module-info.java'), sources: [{ uri, text }],
    inspection: { kind: 'editorStatements', uri, action, anchor: active + length, active, indent: '    ' }
  }).then(result => {
    assert.deepEqual(result.errors, []);
    return safePatch(text, result.editorStatement);
  });
}

test('an editor statement edit must contain exact source ranges and valid result caret positions', () => {
  assert.equal(safePatch('call()', {}), undefined);
  assert.throws(() => safePatch('call()', { start: 0, end: 20, text: ';', anchor: 1, active: 1 }), /invalid statement edit/);
  assert.throws(() => safePatch('call()', { start: 6, end: 6, text: ';', anchor: 1, active: 20 }), /invalid statement or caret/);
});

test('Javac moves multiline block siblings with their comments and keeps a reversed selection', options, async () => {
  const text = [
    'class StatementShortcutFixture {',
    '    void run() {',
    '        first(); // trailing stays with first',
    '',
    '        // description of second',
    '        /* multiline',
    '         * comment */',
    '        second(',
    '            12);',
    '    }',
    '}'
  ].join('\r\n');
  const changed = await analyze(text, 'up', 'second(', 'second'.length);
  assert.ok(changed);
  assert.match(changed.next, /description of second\r\n[\s\S]*second\(\r\n {12}12\);\r\n\r\n {8}first\(\); \/\/ trailing/u);
  assert.equal(changed.next.slice(changed.active, changed.anchor), 'second');
  const restored = await analyze(changed.next, 'down', 'second(');
  assert.equal(restored?.next, text);

  const dependency = 'class Demo {\n    void run() {\n        int needed = 1;\n        print(needed);\n    }\n}';
  const boundary = 'class Demo {\n    void run() {\n        begin();\n        if (good) {\n            innerOnly();\n        }\n    }\n}';
  const ignored = await Promise.all([
    analyze(dependency, 'up', 'print('),
    analyze(boundary, 'up', 'innerOnly(')
  ]);
  assert.deepEqual(ignored, [undefined, undefined]);
});

test('Javac moves explicitly selected method declarations and switch-case siblings within their own scopes', options, async()=>{
  const members=[
    'class Draft {',
    '    void firstMethod() {}',
    '',
    '    /** Comment travels with the nested class. */',
    '    static class SecondType {}',
    '',
    '    int seed = acquire();',
    '}',''
  ].join('\n');
  const cases=[
    'class Draft {',
    '    void run(int code) {',
    '        switch (code) {',
    '            case 0:',
    '                firstAction();',
    '                // continue this case',
    '                secondAction();',
    '                break;',
    '            default:',
    '                fallbackAction();',
    '        }',
    '    }',
    '}',''
  ].join('\n');
  const inline='class Draft { void run() { first(); second(); } }';
  const [memberUp,caseDown,sameLine,crossLabel,initializer] = await Promise.all([
    analyze(members,'up','SecondType'),analyze(cases,'down','firstAction'),analyze(inline,'up','second()'),
    analyze(cases,'up','fallbackAction'),analyze(members,'down','SecondType')
  ]);
  assert.match(memberUp?.next || '',/Comment travels[^\n]*\n {4}static class SecondType \{\}\n\n {4}void firstMethod/u);
  assert.equal(memberUp.next.slice(memberUp.active,memberUp.active+'SecondType'.length),'SecondType');
  assert.match(caseDown?.next || '',/case 0:\n {16}\/\/ continue this case\n {16}secondAction\(\);\n {16}firstAction\(\);\n {16}break;/u);
  assert.equal(sameLine?.next,inline.replace('first(); second();','second(); first();'));
  assert.equal(crossLabel,undefined);
  assert.match(initializer?.next || '',/int seed = acquire\(\);\n\n {4}\/\*\* Comment travels/u);
  assert.equal(await analyze(inline.replace('second();','second(); /* stays with second */'),'up','second()'),undefined);
  assert.equal((await analyze(memberUp.next,'down','SecondType'))?.next,members);
});

test('Javac preserves fields, type imports and constant switch rule ownership while guarding initialization and flow', options, async()=>{
  const members=[
    'package sample;',
    'import java.util.List;',
    '// Set import',
    'import java.util.Set;',
    '',
    'class First {}',
    '/** Second owns this comment. */',
    'class Second {',
    '    private int ready;',
    '    // This value has no initializer.',
    '    private int enabled;',
    '    private int a = later();',
    '    private int b = later();',
    '    private int later() { return 1; }',
    '    int choose(int key) {',
    '        return switch (key) {',
    '            case 0 -> a;',
    '            // rule for one',
    '            case 1 -> b;',
    '            default -> 0;',
    '        };',
    '    }',
    '}', ''
  ].join('\n');
  const [field,imported,type,rule,initialization,flow,pattern]=await Promise.all([
    analyze(members,'up','enabled'),
    analyze(members,'up','java.util.Set'),
    analyze(members,'up','class Second'),
    analyze(members,'up','case 1 ->'),
    analyze(members,'up','int b ='),
    analyze('class Demo {\n    int run() {\n        int value;\n        value = 4;\n        int result = value;\n        return result;\n    }\n}','up','int result'),
    analyze('class Demo {\n    void run(Object value) {\n        System.out.println(value);\n        switch (value) {\n            case String s when !s.isEmpty() -> System.out.println(s);\n            case String rest -> System.out.println(rest);\n            default -> {}\n        }\n    }\n}','up','case String rest')
  ]);
  assert.match(field?.next || '',/This value has no initializer\.\n {4}private int enabled;\n {4}private int ready;/u);
  assert.match(imported?.next || '',/Set import\nimport java.util.Set;\nimport java.util.List;/u);
  assert.match(type?.next || '',/Second owns this comment[^]*class Second[^]*class First \{\}/u);
  assert.match(rule?.next || '',/rule for one\n {12}case 1 -> b;\n {12}case 0 -> a;/u);
  assert.equal((await analyze(field.next,'down','enabled'))?.next,members);
  assert.deepEqual([initialization,flow,pattern],[undefined,undefined,undefined]);
});

test('Javac completes a pending Java statement and opens an indented body where the grammar permits it', options, async () => {
  const semicolon = 'class Demo {\n    void run() {\n        first() // keep this comment\n    }\n}';
  const method = 'class Demo {\r\n    void run()\r\n}';
  const block = 'class Demo {\n    void run() {\n        if (permit)\n    }\n}';
  const bad = 'class Demo {\n    void run() {\n        int value =\n    }\n}';
  const [completed, body, condition, declined] = await Promise.all([
    analyze(semicolon, 'complete', 'first('),
    analyze(method, 'complete', 'run('),
    analyze(block, 'complete', 'permit'),
    analyze(bad, 'complete', 'value')
  ]);
  assert.match(completed?.next || '', /first\(\); \/\/ keep this comment\n {8}\n/u);
  assert.equal(completed.next.slice(completed.active - 9, completed.active + 1), '\n        \n');
  assert.equal(body?.next, 'class Demo {\r\n    void run() {\r\n        \r\n    }\r\n}');
  assert.match(condition?.next || '', /if \(permit\) \{\n {12}\n {8}\}/u);
  assert.equal(declined, undefined);
});

test('Javac completes declaration, resource, exception and switch bodies with the caret inside the new block', options, async()=>{
  const drafts=[
    ['public abstract class Draft // note','Draft',/class Draft \{ \/\/ note\n {4}\n\}/u],
    ['record Item(int value)','Item',/record Item\(int value\) \{\n {4}\n\}/u],
    ['class Draft {\n    static // initialization\n}','static',/static \{ \/\/ initialization\n {8}\n {4}\}/u],
    ['class Draft { void run(){\n    try (var resource = open()) // cleanup\n}}','open',/open\(\)\) \{ \/\/ cleanup\n {8}\n {4}\}/u],
    ['class Draft { void run(){\n    try { touch(); } catch (RuntimeException failure) // catch\n}}','failure',/failure\) \{ \/\/ catch\n {8}\n {4}\}/u],
    ['class Draft { void run(){\n    try { touch(); } finally // cleanup\n}}','finally',/finally \{ \/\/ cleanup\n {8}\n {4}\}/u],
    ['class Draft { void run(){\n    if (permit) { touch(); } else // alternative\n}}','else',/else \{ \/\/ alternative\n {8}\n {4}\}/u],
    ['class Draft { void run(int key){\n    switch (key) // cases\n}}','switch (key)',/switch \(key\) \{ \/\/ cases\n {8}\n {4}\}/u],
    ['class Draft { int run(int key){\n    return switch (key) // cases\n}}','switch (key)',/return switch \(key\) \{ \/\/ cases\n {8}\n {4}\};/u]
  ];
  for (let start=0;start<drafts.length;start+=3) await Promise.all(drafts.slice(start,start+3).map(async([draft,marker,shape])=>{
    const completed=await analyze(draft,'complete',marker);
    assert.match(completed?.next || '',shape,marker+' in '+draft);
    assert.equal(completed?.next[completed.active],'\n','Caret must remain on the indented body line.');
  }));
});

test('Javac repairs multiline delimiters and ends package, import, field and interface declarations safely', options, async()=>{
  const drafts=[
    ['class Draft { void run(){\n    call(\n        first,\n        second; // keep\n}}','first',/second\); \/\/ keep\n {4}/u],
    ['package demo // keep\nclass Draft {}','demo',/package demo; \/\/ keep\n\nclass Draft/u],
    ['import java.util.List // keep\nclass Draft {}','List',/import java\.util\.List; \/\/ keep\n\nclass Draft/u],
    ['class Draft {\n    int value = compute() // keep\n}','compute',/int value = compute\(\); \/\/ keep\n {4}/u],
    ['interface Draft {\n    void hook() // keep\n}','hook',/void hook\(\); \/\/ keep\n {4}/u]
  ];
  for (const [draft,marker,shape] of drafts) {
    const completed=await analyze(draft,'complete',marker);
    assert.match(completed?.next || '',shape,marker);
  }
  const ambiguous='class Draft {\n    void run() { missed(1 2); }\n}';
  assert.equal(await analyze(ambiguous,'complete','missed'),undefined);
});

test('Javac completes lambda and switch rule bodies, incomplete case labels and module directives', options, async()=>{
  const cases=[
    ['class Demo { void run(){\n    Runnable job = () -> // work\n}}','->',/job = \(\) -> \{ \/\/ work\n {8}\n {4}\};/u],
    ['class Demo { void run(){\n    call(() -> // work\n    );\n}}','->',/call\(\(\) -> \{ \/\/ work\n {8}\n {4}\}\n {4}\);/u],
    ['class Demo { void run(int x){\n    switch (x) {\n        case 0 -> // work\n        default -> {}\n    }\n}}','case 0',/case 0 -> \{ \/\/ work\n {12}\n {8}\}/u],
    ['class Demo { void run(int x){\n    switch (x) {\n        case 0 // classic\n        default: break;\n    }\n}}','case 0',/case 0: \/\/ classic\n {12}\n/u],
    ['class Demo { void run(int x){\n    switch (x) {\n        case 0 // rule\n        default -> {}\n    }\n}}','case 0',/case 0 -> \{ \/\/ rule\n {12}\n {8}\}/u],
    ['module sample.fixture {\n    requires java.sql // directive\n}', 'java.sql', /requires java.sql; \/\/ directive\n {4}\n/u,{
      uri:pathToFileURL(path.join(__dirname,'module-info.java')).href}],
    ['class Demo { void run(){\n    Runnable job = () -> // work\n    job.run();\n}}','->',
      /job = \(\) -> \{ \/\/ work\n {8}\n {4}\};\n {4}job\.run\(\);/u],
    ['class Demo { void run(){\n    Runnable job = () -> // work\n    fire();\n}}','->',
      /job = \(\) -> \/\/ work\n {4}fire\(\);\n {4}\n/u]
  ];
  for (const [fresh,marker,shape,context] of cases) {
    const result=await analyze(fresh,'complete',marker,0,context);
    assert.match(result?.next || '',shape,fresh);
    assert.equal(result.next[result.active],'\n');
  }
});

test('Javac closes typed method, constructor, record and complete control operands', options, async()=>{
  const cases=[
    ['class Draft {\n    static int count(\n}', 'count(',
      'class Draft {\n    static int count() {\n        |\n    }\n}'],
    ['class Draft {\r\n    Draft(int count // note\r\n}', 'int count',
      'class Draft {\r\n    Draft(int count) { // note\r\n        |\r\n    }\r\n}'],
    ['class Draft {\n    void run(\n        int value // keep\n}', 'int value',
      'class Draft {\n    void run(\n        int value) { // keep\n        |\n    }\n}'],
    ['class Draft { void run(){\n    if (\n        flag // keep\n}}', 'flag',
      'class Draft { void run(){\n    if (\n        flag) { // keep\n        |\n    }\n}}'],
    ['class Draft { void run(){\n    for (int i = 0;\n        i < 2;\n        i++ // keep\n}}', 'i++',
      'class Draft { void run(){\n    for (int i = 0;\n        i < 2;\n        i++) { // keep\n        |\n    }\n}}'],
    ['record Draft(int count // note', 'int count',
      'record Draft(int count) { // note\n    |\n}'],
    ['class Draft { void run(){\n    if (ready() // note\n}}', 'ready()',
      'class Draft { void run(){\n    if (ready()) { // note\n        |\n    }\n}}'],
    ['class Draft { void run(){\n    try { call(); } catch (Exception error\n}}', 'Exception error',
      'class Draft { void run(){\n    try { call(); } catch (Exception error) {\n        |\n    }\n}}'],
    ['class Draft { int run(int key){\n    return switch (key // branches\n}}', 'switch (key',
      'class Draft { int run(int key){\n    return switch (key) { // branches\n        |\n    };\n}}'],
    ['class Draft { void run(java.util.List<String> keys){\n    for (var key : keys\n}}', 'key : keys',
      'class Draft { void run(java.util.List<String> keys){\n    for (var key : keys) {\n        |\n    }\n}}'],
  ];
  for (let start=0;start<cases.length;start+=3) await Promise.all(cases.slice(start,start+3).map(async([draft,marker,expected])=>{
    const patch=await analyze(draft,'complete',marker);
    assert.ok(patch,draft);
    assert.equal(patch.next.slice(0,patch.active)+'|'+patch.next.slice(patch.active),expected);
  }));
});

test('Javac verifies empty headers before creating a condition slot and preserves existing clauses', options, async()=>{
  const cases=[
    ['    for\n    after();','for','    for (|) {\n        \n    }\n    after();'],
    ['    if ( // condition\n','if (','    if (|) { // condition\n        \n    }\n'],
    ['    while ()\n','while (','    while (|) {\n        \n    }\n'],
    ['    switch\n','switch','    switch (|) {\n        \n    }\n'],
    ['    synchronized (\n','synchronized (','    synchronized (|) {\n        \n    }\n'],
    ['    if (flag\n        first();\n    else second();','flag',
      '    if (flag)|\n        first();\n    else second();'],
    ['    if (\n    { first(); }\n    else second();','if (',
      '    if (|)\n    { first(); }\n    else second();'],
    ['    while (\n    ;','while (','    while (|)\n    ;'],
    ['    try { call(); } catch (Exception ex\n    { recover(); } finally { close(); }','Exception ex',
      '    try { call(); } catch (Exception ex)|\n    { recover(); } finally { close(); }']
  ];
  for (let start=0;start<cases.length;start+=3) await Promise.all(cases.slice(start,start+3).map(async([body,marker,expected])=>{
    const draft='class Draft { void run(){\n'+body+'\n}}';
    const patch=await analyze(draft,'complete',marker);
    assert.ok(patch,draft);
    assert.equal(patch.next.slice(0,patch.active)+'|'+patch.next.slice(patch.active),'class Draft { void run(){\n'+expected+'\n}}');
  }));
});

test('Javac leaves valid attached bodies, comments, strings and text blocks intact at the caret', options, async()=>{
  const cases=[
    ['class Draft {\n    void run(\n    { work(); }\n}', 'run(', 'class Draft {\n    void run()\n    { work(); }\n}'],
    ['class Draft { void run(){\n    if (flag) {\n        work();\n    } else { keep(); }\n}}', 'flag'],
    ['class Draft { void run(){\n    print("for unedited")\n}}', 'unedited'],
    ['class Draft { void run(){\n    print() // if (untouched\n}}', 'untouched'],
    ['class Draft { void run(){\n    print("""\n        if (untouched\n        """)\n}}', 'untouched'],
    ['class Draft { void run(){\n    print() /* if (untouched */\n}}', 'untouched'],
    ['class Draft { void run(){\n    if () {\n        work();\n    }\n}}', 'if (']
  ];
  for (let start=0;start<cases.length;start+=3) await Promise.all(cases.slice(start,start+3).map(async([draft,marker,expected])=>{
    assert.equal((await analyze(draft,'complete',marker))?.next,expected,draft);
  }));
});

test('Javac moves adjacent argument, declaration parameter, enum and array elements without rewriting separators', options, async () => {
  const source = [
    'enum Demo { FIRST(1), SECOND(2);',
    '    Demo(int number) {}',
    '    void sample(int lower, int upper) {',
    '        test(first(), second());',
    '        var data = new int[]{ top, bottom };',
    '    }',
    '}'
  ].join('\n');
  const [argument, parameter, constant, value, comment] = await Promise.all([
    analyze(source, 'right', 'first()'),
    analyze(source, 'left', 'upper'),
    analyze(source, 'left', 'SECOND'),
    analyze(source, 'right', 'top'),
    analyze(source.replace('first(), ', 'first(), /* owned by second */ '), 'left', 'second()')
  ]);
  assert.match(argument?.next || '', /test\(second\(\), first\(\)\);/u);
  assert.equal(argument.next.slice(argument.active, argument.active + 5), 'first');
  assert.match(parameter?.next || '', /void sample\(int upper, int lower\)/u);
  assert.match(constant?.next || '', /enum Demo \{ SECOND\(2\), FIRST\(1\);/u);
  assert.match(value?.next || '', /new int\[\]\{ bottom, top \}/u);
  assert.match(comment?.next || '', /test\(\/\* owned by second \*\/ second\(\), first\(\)\);/u);
});

test('Javac keeps attached comments, multi-element selections and fixed Java list items', options, async () => {
  const comments = [
    'class Demo {',
    '    void run() {',
    '        method(/* first note */ first(),',
    '            // second note',
    '            second() /* second suffix */);',
    '    }',
    '}', ''
  ].join('\r\n');
  const multiple='class Demo { void m() { call(first(), second(), third(), fourth()); } }';
  const parameter='class Demo { void m(Demo this, String first, int second, long... arguments) {} }';
  const [moved,group,formal,variadic] = await Promise.all([
    analyze(comments,'right','first()'),
    analyze(multiple,'right','first()','first(), second()'.length),
    analyze(parameter,'left','second'),
    analyze(parameter,'right','second')
  ]);
  assert.match(moved?.next || '', /\(\/\/ second note\r\n {12}second\(\) \/\* second suffix \*\/,\r\n {12}\/\* first note \*\/ first\(\)\);/u);
  assert.equal(moved.next.slice(moved.active,moved.active+7),'first()');
  assert.equal(group?.next,multiple.replace('first(), second(), third()','third(), first(), second()'));
  assert.equal(group.next.slice(group.active,group.anchor),'first(), second()');
  assert.equal(formal?.next,parameter.replace('String first, int second','int second, String first'));
  assert.equal(variadic,undefined);
  const ambiguous='class Demo { void m() { pair(first(), // this may describe first()\n second()); } }';
  assert.equal(await analyze(ambiguous,'left','second()'),undefined);
});

test('Javac swaps annotation attributes, record components, annotated enum constants and switch labels', options, async () => {
  const variants=[
    ['@Mode(left = true, /* value */ right = false) class Demo {}','left','right',
      /@Mode\(\/\* value \*\/ right = false, left = true\)/u],
    ['record Demo(String left, /* second field */ int right, long... trail) {}','right','left',
      /record Demo\(\/\* second field \*\/ int right, String left, long\.\.\. trail\)/u],
    ['enum Demo { @Flag("first") FIRST, @Flag("second") SECOND { }; }','SECOND','left',
      /enum Demo \{ @Flag\("second"\) SECOND \{ \}, @Flag\("first"\) FIRST; \}/u],
    ['class Demo { java.util.Map<String, /* second type */ Integer> entries; }','Integer','left',
      /Map<\/\* second type \*\/ Integer, String>/u],
    ['class Demo { int m(int x) { return switch(x) { case 1, /* second label */ 2 -> 3; default -> 0; }; } }',
      '2 ->','left',/case \/\* second label \*\/ 2, 1 ->/u],
    ['class Demo { void m() throws IllegalStateException, /* second throw */ IllegalArgumentException {} }',
      'IllegalArgumentException','left',/throws \/\* second throw \*\/ IllegalArgumentException, IllegalStateException/u]
  ];
  for (let start=0;start<variants.length;start+=3) await Promise.all(variants.slice(start,start+3).map(async ([text,marker,direction,expected])=>{
    assert.match((await analyze(text,direction,marker))?.next || '',expected,text);
  }));
});

test('Javac reparses edited statements and structural element order in a running Spring Maven bean', {
  skip: !config, timeout: 145000
}, async t => {
  const { javaHome, serverPath, debugBundlePath } = JSON.parse(fs.readFileSync(config, 'utf8'));
  const temporaryDirectory = await fs.promises.realpath(os.tmpdir());
  const directory = await fs.promises.mkdtemp(path.join(temporaryDirectory, 'rb-java-statements-spring-'));
  const project = path.join(directory, 'project');
  const file = path.join(project, 'src', 'main', 'java', 'fixture', 'SpringStatementProbe.java');
  const projectUri = pathToFileURL(project).href;
  const uri = pathToFileURL(file).href;
  const source = [
    'package fixture;',
    'import org.springframework.context.annotation.*;',
    '@Configuration(/* mode */ proxyBeanMethods = false, /* bean */ value = "statementConfig")',
    'public class SpringStatementProbe {',
    '    @Bean String statementProof() {',
    '        var value = new StringBuilder();',
    '        value.append(',
    '            "A"',
    '        ); // retain the method call comment',
    '        value.append("B");',
    '        switch (0) {',
    '            case 0:',
    '                value.append("C");',
    '                // This comment belongs to D.',
    '                value.append("D");',
    '                break;',
    '            default:',
    '                break;',
    '        }',
    '        value.append(new Pair(/* first */ "E", /* second */ "F").join());',
    '        value.append(choose(1));',
    '        Runnable hook = () -> { value.append("H"); }; // retain hook',
    '        hook.run();',
    '        return value.toString();',
    '    }',
    '    private int earlier;',
    '    // The token field keeps its comment and value.',
    '    private String token = "G";',
    '    private String choose(int flag) {',
    '        return switch (flag) {',
    '            case 0 -> "ignored";',
    '            case 1 -> token;',
    '            default -> "other";',
    '        };',
    '    }',
    '    record Pair(String left, String right) { String join() { return left + right; } }',
    '    public static void main(String[] args) {',
    '        try (var context = new AnnotationConfigApplicationContext(SpringStatementProbe.class)) {',
    '            System.out.print(context.getBean("statementProof", String.class));',
    '        }',
    '    }',
    '}', ''
  ].join('\n');
  let lsp;
  t.after(async () => {
    await lsp?.close();
    const owned = await fs.promises.realpath(directory);
    assert.equal(path.dirname(owned), temporaryDirectory);
    assert.match(path.basename(owned), /^rb-java-statements-spring-/);
    await fs.promises.rm(owned, { recursive: true, force: true, maxRetries: 8, retryDelay: 180 });
  });
  await fs.promises.mkdir(path.dirname(file), { recursive: true });
  await fs.promises.writeFile(file, source, { flag: 'wx' });
  await fs.promises.writeFile(path.join(project, 'pom.xml'), `<project xmlns="http://maven.apache.org/POM/4.0.0">
  <modelVersion>4.0.0</modelVersion>
  <groupId>fixture</groupId><artifactId>jdt-spring-statements</artifactId><version>1.0</version>
  <properties><maven.compiler.release>25</maven.compiler.release></properties>
  <dependencies><dependency><groupId>org.springframework</groupId><artifactId>spring-context</artifactId><version>7.0.10</version></dependency></dependencies>
</project>`, { flag: 'wx' });
  const launch = resolveLaunch({ javaHome, serverPath, debugBundlePath, storagePath: path.join(directory, 'jdt') });
  const settings = serverSettings([{ name: 'JavaSE-25', path: javaHome, default: true }]);
  lsp = new StdioLsp(launch);
  const command = (name, ...args) => lsp.request('workspace/executeCommand', { command: name, arguments: args }, 40000);
  await lsp.request('initialize', {
    processId: process.pid, rootUri: projectUri, workspaceFolders: [{ uri: projectUri, name: 'spring-statements' }],
    capabilities: { workspace: { configuration: true, workspaceFolders: true } },
    initializationOptions: { bundles: launch.bundles, workspaceFolders: [projectUri], settings }
  }, 65000);
  lsp.notify('initialized', {});
  lsp.notify('workspace/didChangeConfiguration', { settings });
  lsp.notify('textDocument/didOpen', { textDocument: { uri, text: source, languageId: 'java', version: 1 } });
  const classpath = await until(async () => {
    const imported = await command('java.project.getAll');
    if (!imported?.some(value => path.relative(fileURLToPath(value), project) === '')) return;
    const paths = await command('java.project.getClasspaths', projectUri, { scope: 'runtime' });
    return paths?.classpaths?.some(value => /spring-context-7\.0\.10\.jar$/u.test(value)) ?
      paths.classpaths.filter(value => /\.jar$/iu.test(value)) : undefined;
  }, 65000);
  lsp.notify('textDocument/didClose', { textDocument: { uri } });

  const run = async binary => runJavaFixture({ javaHome, file, binaryDirectory: path.join(directory, binary),
    className: 'fixture.SpringStatementProbe', classpath });
  assert.deepEqual(await run('before'), { output: 'ABCDEFGH' });
  const draft = source.replace('); // retain', '; // retain');
  const completed = await analyze(draft, 'complete', '"A"');
  assert.match(completed?.next || '', /\); \/\/ retain the method call comment/u);
  const moved = await analyze(completed.next, 'up', '"D"');
  assert.match(moved?.next || '', /This comment belongs to D\.\n {16}value\.append\("D"\);\n {16}value\.append\("C"\);/u);
  const attribute=await analyze(moved.next,'left','value = "statementConfig"');
  assert.match(attribute?.next || '',/@Configuration\(\/\* bean \*\/ value = "statementConfig", \/\* mode \*\/ proxyBeanMethods = false\)/u);
  const argument=await analyze(attribute.next,'right','"E"');
  assert.match(argument?.next || '',/new Pair\(\/\* second \*\/ "F", \/\* first \*\/ "E"\)\.join/u);
  const field=await analyze(argument.next,'up','String token',0,{uri,classpath});
  assert.match(field?.next || '',/token field keeps[^]*String token = "G";\n {4}private int earlier;/u);
  const rule=await analyze(field.next,'up','case 1 ->',0,{uri,classpath});
  assert.match(rule?.next || '',/case 1 -> token;\n {12}case 0 -> "ignored";/u);
  const pending=rule.next.replace(' -> { value.append("H"); }; // retain hook',' -> // retain hook');
  const lambda=await analyze(pending,'complete','Runnable hook',0,{uri,classpath});
  assert.match(lambda?.next || '',/Runnable hook = \(\) -> \{ \/\/ retain hook\n {12}\n {8}\};/u);
  let finished=lambda.next.slice(0,lambda.active)+'value.append("H");'+lambda.next.slice(lambda.active);
  await fs.promises.writeFile(file,finished);
  assert.deepEqual(await run('after'), { output: 'ABDCFEGH' });

  const typedMethod='    static int headerCount(\n        int n';
  const methodDraft=finished.replace('    record Pair',typedMethod+' // keep this note\n\n    record Pair');
  const diagnosticTurn=lsp.notifications.length;
  lsp.notify('textDocument/didOpen',{textDocument:{uri,version:2,languageId:'java',text:methodDraft}});
  const responses=after=>lsp.notifications.slice(after).filter(row=>row.method==='textDocument/publishDiagnostics'&&
    row.params.uri?.startsWith('file:')&&!path.relative(fileURLToPath(row.params.uri),file));
  const observedDiagnostics=(after,match)=>until(()=>responses(after).find(row=>match(row.params.diagnostics)),30000)
    .catch(error=>{throw Error('Spring template diagnostics: '+JSON.stringify(responses(after)),{cause:error});});
  await observedDiagnostics(diagnosticTurn,rows=>rows.some(item=>item.severity===1));
  const method=await analyze(methodDraft,'complete','        int n',0,{uri,classpath});
  assert.match(method?.next||'',/headerCount\(\n {8}int n\) \{ \/\/ keep this note\n {8}\n {4}\}/u);
  finished=method.next.slice(0,method.active)+'return n + 1;'+method.next.slice(method.active);

  const loopDraft=finished.replace('        return value.toString();','        for\n        return value.toString();');
  const loop=await analyze(loopDraft,'complete','        for',0,{uri,classpath});
  assert.ok(loop);
  assert.equal(loop.next.slice(loop.active-5,loop.active+1),'for ()');
  finished=(loop.next.slice(0,loop.active)+'int i = 0; i < headerCount(0); i++'+loop.next.slice(loop.active))
    .replace(/i\+\+\) \{\n {12}\n/u,'i++) {\n            value.append("I");\n');

  const argumentDraft=finished.replace('        return value.toString();','        value.appen "J"\n        return value.toString();');
  const wrapped=await analyze(argumentDraft,'complete',' "J"',0,{uri,classpath});
  assert.match(wrapped?.next||'',/value\.append\("J"\);/u);
  finished=wrapped.next;

  const clearedTurn=lsp.notifications.length;
  lsp.notify('textDocument/didChange',{textDocument:{uri,version:3},contentChanges:[{text:finished}]});
  await observedDiagnostics(clearedTurn,rows=>rows.every(item=>item.severity!==1));
  lsp.notify('textDocument/didClose',{textDocument:{uri}});
  await fs.promises.writeFile(file,finished);
  assert.deepEqual(await run('headers'),{output:'ABDCFEGHIJ'});
  if (process.env.ROCKETBRAIN_STATEMENT_HEADER_RECEIPT) {
    await fs.promises.writeFile(process.env.ROCKETBRAIN_STATEMENT_HEADER_RECEIPT,JSON.stringify({
      project:'Spring Context 7.0.10 Maven',multilineMethodHeader:true,originalMethodComment:true,
      typedLoopCondition:true,wrappedCallArgument:true,jdtSyntaxDiagnosticsCleared:true,actual:'ABDCFEGHIJ'
    },null,2)+'\n');
  }
});

test('Javac wraps one existing expression in the exact or uniquely completed method invocation', options, async () => {
  const source=tail => [
    'class StatementShortcutFixture {',
    '    void run(int count) {',
    '        System.out.'+tail,
    '    }',
    '}', ''
  ].join('\n');
  const string=await analyze(source('println"hello"; // kept'),'complete','"hello"');
  const scoped=await analyze(source('printl count + 6'),'complete',' count + 6');
  assert.match(string?.next || '', /println\("hello"\); \/\/ kept/u);
  assert.match(scoped?.next || '', /println\(count \+ 6\);/u);
  assert.equal(scoped?.next[scoped.active-1], ';');
  assert.equal(await analyze(source('prin "overloaded names"'),'complete',' "overloaded names"'),undefined);
  assert.equal(await analyze(source('println "one", "two"'),'complete',' "one"'),undefined);
  assert.equal(await analyze(source('missing "one"'),'complete',' "one"'),undefined);
});
