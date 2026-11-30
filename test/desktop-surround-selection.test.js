'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { fileURLToPath,pathToFileURL } = require('node:url');
const { test } = require('node:test');
const { javaChoices, sqlChoices, surroundJavaChoices, renderSurroundChoice, registerDesktopSurround } = require('../src/desktop-surround-selection');
const { analyzeJavaSources } = require('../src/java/signature-compiler');
const { resolveLaunch,serverSettings } = require('../src/java/runtime');
const { StdioLsp,until } = require('./helpers/stdio-lsp');
const { runJavaFixture } = require('./helpers/instance-inline-fixture');

const form = (choices, id) => choices.find(choice => choice.id === id)?.parts;
const javaConfig = process.env.ROCKETBRAIN_JAVA_TEST_CONFIG;

test('Java surround offers control flow and keeps relative indentation, literal dollars and catch names', () => {
  const text = 'out.print("$message");\r\n    value += 2;';
  const choices = javaChoices(text, '    ', '  ', 'void test(Exception exception) {}');
  assert.deepEqual(choices.map(item => item.id),
    ['if', 'ifElse', 'while', 'for', 'doWhile', 'synchronized', 'tryCatch', 'tryFinally', 'tryCatchFinally', 'braces']);
  assert.match(form(choices, 'tryCatch')[0], /try \{\n  out\.print\("\$message"\);\n  value \+= 2;\n\} catch \(/);
  assert.deepEqual(form(choices, 'tryCatch').filter(part => typeof part === 'object'),
    [{ text: 'Exception', index: 1 }, { text: 'exception_', index: 2 }, { index: 2 }]);
  assert.match(renderSurroundChoice(form(choices,'tryCatchFinally')), /catch \(Exception exception_\) \{[\s\S]+finally \{\n  \/\/ Clean up/u);
  for (const invalid of ['value(', 'this();', 'return run();', 'int value = object();', 'java.lang.String value = object();', 'foo(";")) ;']) {
    assert.deepEqual(javaChoices(invalid, '', '  ', invalid), [], invalid);
  }
});

test('SQL query wrappers keep the terminator only outside the nested query and share the CTE name', () => {
  const text = "SELECT 'semi;colon' AS phrase;";
  const choices = sqlChoices(text, '', '  ', text, 0, { dialect: 'mysql' });
  assert.deepEqual(form(choices, 'subquery'), ["SELECT * FROM (\n  SELECT 'semi;colon' AS phrase\n) AS ", { text: 'subquery', index: 1 }, ';']);
  assert.deepEqual(form(choices, 'cte'), ['WITH ', { text: 'cte', index: 1 },
    " AS (\n  SELECT 'semi;colon' AS phrase\n)\nSELECT * FROM ", { index: 1 }, ';']);
  assert.deepEqual(form(sqlChoices('column_name + 1', '', '  ', '', 0, {}), 'parentheses'), ['(column_name + 1)']);
  assert.equal(form(sqlChoices('SELECT 1; SELECT 2;', '', '  ', '', 0, {}), 'cte'), undefined);
  assert.equal(form(sqlChoices('SELECT a,', '', '  ', '', 0, {}), 'subquery'), undefined);
});

test('SQL surrounds choose unused names and preserve comments and expression editing positions', () => {
  const { sourceLayout } = require('../src/db/sql-analysis');
  const { queryRangeAtCaret } = require('../src/db/sql-surround-selection');
  const options = { dialect: 'mysql', sqlMode: [] };
  function select(source, text = source) {
    return sqlChoices(text, '', '  ', source, source.indexOf(text), options, sourceLayout(source, options).tokens);
  }

  const source = 'SELECT 1; -- keep outside\r\nWITH cte AS (SELECT 2 AS result)\r\nSELECT result FROM cte;';
  const text = source.slice(source.indexOf('WITH'));
  assert.deepEqual(queryRangeAtCaret(source, source.indexOf('FROM'), options),
    { from: source.indexOf('WITH'), to: source.length });
  assert.equal(queryRangeAtCaret(source, source.indexOf('outside'), options), undefined);
  assert.deepEqual(form(select(source, text), 'cte').filter(part => typeof part === 'object'),
    [{ text: 'cte_2', index: 1 }, { index: 1 }]);

  const query = 'SELECT 7 AS amount; -- keep the selected comment';
  assert.equal(renderSurroundChoice(form(select(query), 'subquery')),
    'SELECT * FROM (\n  SELECT 7 AS amount -- keep the selected comment\n) AS subquery;');
  const expression = '3 + 4 # selected comment';
  assert.deepEqual(form(select('SELECT ' + expression + '\n AS amount;', expression), 'function'),
    [{ index: 1 }, '(3 + 4 # selected comment\n)']);
  assert.deepEqual(form(select('SELECT 1 WHERE 3 > 2;', '3 > 2'), 'function'), [{ index: 1 }, '(3 > 2)']);

  for (const [script, selection] of [
    ['SELECT 1 FROM sample;', 'SELECT 1'],
    ['SELECT amount FROM sample;', 'sample'],
    ['SELECT t.amount FROM sample t;', 't'],
    ['SELECT amount AS renamed FROM sample;', 'renamed'],
    ['SELECT 1 value;', '1 value'],
    ['SELECT 1, 2;', '1, 2'],
    ['SELECT 1 AS duplicate, 2 AS duplicate;'],
    ['SELECT 1 INTO @amount;'],
    ['SELECT a, FROM t;'],
    ['SELECT;'],
    ["SELECT 'first\nsecond' AS amount;"]
  ]) assert.deepEqual(select(script, selection), [], selection ?? script);
});

test('SQL compound wrappers honor the dialect and existing program context', () => {
  const text = 'SET @name = 5;';
  assert.equal(form(sqlChoices(text, '', '  ', text, 0, { dialect: 'mysql' }), 'begin'), undefined);
  assert.deepEqual(form(sqlChoices(text, '', '  ', text, 0, { dialect: 'mariadb' }), 'begin'),
    ['BEGIN NOT ATOMIC\n  SET @name = 5;\nEND;']);
  const program = 'CREATE PROCEDURE demo() BEGIN\n  ' + text + '\nEND';
  assert.deepEqual(form(sqlChoices(text, '  ', '  ', program, program.indexOf(text), { dialect: 'mysql' }), 'begin'),
    ['BEGIN\n  SET @name = 5;\nEND;']);
});

function host(language, code, inspectJava) {
  const disposables = [], registered = new Map(), inserts = [], picks = [];
  const disposable = { dispose() {} };
  const position = value => ({ line: 0, character: value });
  class Range {
    constructor(start, end) { this.start = start; this.end = end; }
  }
  class Selection extends Range {
    constructor(anchor, active = anchor) {
      super(position(Math.min(anchor, active)), position(Math.max(anchor, active)));
      this.anchor = position(anchor);
      this.active = position(active);
      this.isEmpty = anchor === active;
    }
    isEqual(range) { return this.start.character === range.start.character && this.end.character === range.end.character; }
  }
  const document = {
    uri: { scheme: 'file', toString: () => 'file:///fixture' }, version: 1, languageId: language,
    getText: range => range ? code.slice(range.start.character, range.end.character) : code,
    positionAt: position, offsetAt: value => value.character,
    lineAt: () => ({ text: code, range: new Range(position(0), position(code.length)) })
  };
  const editor = {
    document, selection: new Selection(3), get selections() { return [this.selection]; },
    options: { tabSize: 2, insertSpaces: true }, insertSnippet(...args) { inserts.push(args); return true; }
  };
  let provider;
  const vscode = {
    Range, CodeActionKind: { RefactorRewrite: 'refactor.rewrite' },
    CodeAction: class { constructor(title, kind) { this.title = title; this.kind = kind; } },
    SnippetString: class {
      parts = [];
      appendText(value) { this.parts.push(value); }
      appendPlaceholder(text, index) { this.parts.push({ text, index }); }
      appendTabstop(index) { this.parts.push({ index }); }
    },
    window: { activeTextEditor: editor, showQuickPick: (items, options) => new Promise(select => picks.push({ items, options, select })) },
    workspace: { fs: { isWritableFileSystem: () => true } },
    languages: { registerCodeActionsProvider(_selector, value) { provider = value; return disposable; } },
    commands: { registerCommand(id, handler) { registered.set(id, handler); return disposable; } }
  };
  const choose = registerDesktopSurround(vscode, disposables, () => ({ dialect: 'mysql' }), inspectJava);
  return { editor, document, Selection, choose, inserts, registered, picks,
    intentions: () => provider.provideCodeActions(document, editor.selection, {}, {}) };
}

test('the surround picker and per-caret intentions invoke the same guarded editor edit', async () => {
  const sql = host('sql', '  SELECT 42 AS answer;');
  const actions = sql.intentions();
  const action = actions.find(item => item.title === 'Surround with Common table expression (CTE)');
  assert.equal(action.kind, 'refactor.rewrite');
  await sql.registered.get(action.command.command)(...action.command.arguments);
  assert.equal(sql.inserts[0][1].start.character, 2);
  assert.deepEqual(sql.inserts[0][0].parts.filter(part => typeof part === 'object'), [{ text: 'cte', index: 1 }, { index: 1 }]);

  const java = host('java', '    out.print("$message");');
  const choosing = java.choose();
  assert.equal(java.picks[0].options.title, 'Surround With');
  java.picks[0].select(java.picks[0].items.find(item => item.id === 'tryCatch'));
  await choosing;
  assert.equal(java.inserts[0][1].start.character, 4);
  assert.match(java.inserts[0][0].parts[0], /out\.print\("\$message"\)/);

  await sql.registered.get(action.command.command)({ ...action.command.arguments[0], from: 0 }, 'cte');
  sql.document.version++;
  await sql.registered.get(action.command.command)(...action.command.arguments);
  assert.equal(sql.inserts.length, 1);
  const stalePicker = java.choose();
  java.editor.selection = new java.Selection(6);
  java.picks[1].select(java.picks[1].items[0]);
  await stalePicker;
  assert.equal(java.inserts.length, 1);
});

test('a code-looking selection inside a comment or SQL literal is not offered as executable code', () => {
  const java = host('java', '// abandoned();');
  java.editor.selection = new java.Selection(3, 15);
  assert.deepEqual(java.intentions(), []);
  const sql = host('sql', "SELECT 'SELECT 42';");
  sql.editor.selection = new sql.Selection(8, 17);
  assert.deepEqual(sql.intentions(), []);
});

test('the SQL shortcut inserts an empty function-name tab stop immediately before the selected expression', async () => {
  const source = 'SELECT -17 AS amount;';
  const sql = host('sql', source);
  const from = source.indexOf('-17');
  sql.editor.selection = new sql.Selection(from + 3, from);
  const choose = sql.choose();
  assert.deepEqual(sql.picks[0].items.map(choice => choice.id), ['parentheses', 'function']);
  sql.picks[0].select(sql.picks[0].items[1]);
  await choose;
  assert.equal(sql.inserts[0][1].start.character, from);
  assert.equal(sql.inserts[0][1].end.character, from + 3);
  assert.deepEqual(sql.inserts[0][0].parts, [{ index: 1 }, '(-17)']);
});

test('the Java picker can edit an attributed expression and filters a rejected compiler option', async () => {
  const source='return value;';
  const editor=host('java',source,async ({start,end})=>{
    assert.equal(start,7);
    assert.equal(end,12);
    return {plan:{expression:{start,end,type:'java.lang.Object',reference:true}},
      current:()=>true,check:async ({content})=>!content.includes('instanceof')};
  });
  editor.editor.selection=new editor.Selection(7,12);
  const choosing=editor.choose();
  await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(editor.picks[0].items.map(item=>item.id),['javaParentheses','javaCast']);
  editor.picks[0].select(editor.picks[0].items[1]);
  await choosing;
  assert.deepEqual(editor.inserts[0][0].parts,['((',{text:'java.lang.Object',index:1},') value)']);
  assert.equal(editor.inserts[0][1].start.character,7);
  assert.equal(editor.inserts[0][1].end.character,12);
  const conditional='flag ? left : right';
  const compound=surroundJavaChoices(conditional,{expression:{start:0,end:conditional.length,
    type:'java.lang.String',reference:true,compound:true}},'  ');
  assert.equal(renderSurroundChoice(form(compound,'javaCast')),'((java.lang.String) (flag ? left : right))');
  assert.equal(renderSurroundChoice(form(compound,'javaNegatedInstanceof')),'!((flag ? left : right) instanceof java.lang.Object)');
});

test('a Spring Maven bean runs after a hoisted catch/finally wrapper, Runnable closure and selected expression surrounds', {
  skip:!javaConfig, timeout:165000
},async t=>{
  const {javaHome,serverPath}=JSON.parse(await fs.readFile(javaConfig,'utf8'));
  const parent=await fs.realpath(os.tmpdir());
  const root=await fs.mkdtemp(path.join(parent,'rb-java-surround-spring-'));
  const project=path.join(root,'project');
  const file=path.join(project,'src','main','java','fixture','SurroundProbe.java');
  const uri=pathToFileURL(file).href,projectUri=pathToFileURL(project).href;
  const source=[
    'package fixture;',
    'import org.springframework.context.annotation.*;',
    '@Configuration(proxyBeanMethods = false)',
    'public class SurroundProbe {',
    '    @Bean String exercise() {',
    '        StringBuilder output = new StringBuilder();',
    '        int amount = read();',
    '        output.append(amount);',
    '        output.append("runnable");',
    '        Object candidate = "value";',
    '        output.append(candidate);',
    '        return output.toString();',
    '    }',
    '    private static int read() { return 17; }',
    '    public static void main(String[] args) {',
    '        try (var context = new AnnotationConfigApplicationContext(SurroundProbe.class)) {',
    '            System.out.print(context.getBean("exercise", String.class));',
    '        }',
    '    }',
    '}', ''
  ].join('\n');
  let lsp;
  t.after(async()=>{
    await lsp?.close();
    const owned=await fs.realpath(root);
    assert.equal(path.dirname(owned),parent);
    assert.match(path.basename(owned),/^rb-java-surround-spring-/);
    await fs.rm(owned,{recursive:true,force:true,maxRetries:8,retryDelay:180});
  });
  await fs.mkdir(path.dirname(file),{recursive:true});
  await fs.writeFile(file,source,{flag:'wx'});
  await fs.writeFile(path.join(project,'pom.xml'),`<project xmlns="http://maven.apache.org/POM/4.0.0">
    <modelVersion>4.0.0</modelVersion><groupId>fixture</groupId><artifactId>java-surround-proof</artifactId><version>1.0</version>
    <properties><maven.compiler.release>25</maven.compiler.release></properties>
    <dependencies><dependency><groupId>org.springframework</groupId><artifactId>spring-context</artifactId><version>7.0.10</version></dependency></dependencies>
  </project>`,{flag:'wx'});
  const launch=resolveLaunch({javaHome,serverPath,storagePath:path.join(root,'jdt')});
  const settings=serverSettings([{name:'JavaSE-25',path:javaHome,default:true}]);
  lsp=new StdioLsp(launch);
  await lsp.request('initialize',{
    processId:process.pid,rootUri:projectUri,workspaceFolders:[{uri:projectUri,name:'java-surround-proof'}],
    capabilities:{workspace:{configuration:true,workspaceFolders:true}},initializationOptions:{workspaceFolders:[projectUri],settings}
  },65000);
  lsp.notify('initialized',{});
  lsp.notify('workspace/didChangeConfiguration',{settings});
  lsp.notify('textDocument/didOpen',{textDocument:{uri,languageId:'java',version:1,text:source}});
  const command=(name,...args)=>lsp.request('workspace/executeCommand',{command:name,arguments:args},30000);
  const classpath=await until(async()=>{
    const projects=await command('java.project.getAll');
    if (!projects?.some(value=>!path.relative(fileURLToPath(value),project))) return;
    const result=await command('java.project.getClasspaths',projectUri,{scope:'runtime'});
    return result?.classpaths?.some(value=>/spring-context-7\.0\.10\.jar$/u.test(value)) ?
      result.classpaths.filter(value=>/\.jar$/iu.test(value)) : undefined;
  },65000);
  lsp.notify('textDocument/didClose',{textDocument:{uri}});
  const run=binary=>runJavaFixture({javaHome,file,binaryDirectory:path.join(root,binary),className:'fixture.SurroundProbe',classpath});
  assert.deepEqual(await run('before'),{output:'17runnablevalue'});

  async function options(text,marker,{inside=0,length=marker.length}={}) {
    const start=text.lastIndexOf(marker)+inside;
    assert.ok(start>=0);
    const result=await analyzeJavaSources({javaHome,classpath,storagePath:root,sources:[{uri,text}],
      inspection:{kind:'javaSurround',uri,start,end:start+length}});
    assert.deepEqual(result.errors,[]);
    return surroundJavaChoices(text,result.javaSurround,'    ');
  }
  function apply(text,forms,id,append='') {
    const choice=forms.find(item=>item.id===id);
    assert.ok(choice,id);
    return text.slice(0,choice.start)+renderSurroundChoice(choice.parts)+append+text.slice(choice.end);
  }
  const hoist=await options(source,'int amount = read();');
  assert.equal(form(hoist,'runnable'),undefined);
  assert.deepEqual(await options(source.replace('output.append(amount);','Runnable readAmount = () -> output.append(amount);'),
    'int amount = read();'),[]);
  const wrapped=apply(source,hoist,'tryCatchFinally');
  assert.match(wrapped,/int amount = 0;\ntry \{\n {4}amount = read\(\);/u);
  assert.match(wrapped,/\} finally \{\n {4}\/\/ Clean up/u);
  const closure=await options(wrapped,'output.append("runnable");');
  assert.equal(closure.filter(choice=>choice.id!=='javaRegion').length,11);
  assert.equal(renderSurroundChoice(form(closure,'javaRegion')),
    '//region Code\noutput.append("runnable");\n//endregion');
  const mutable=source.replace('int amount = read();','output = new StringBuilder();\n        int amount = read();');
  const captured=await options(mutable,'output.append("runnable");');
  const invalid=apply(mutable,captured,'runnable');
  const rejected=await analyzeJavaSources({javaHome,classpath,storagePath:root,sources:[{uri,text:invalid}],inspection:{kind:'check'}});
  assert.ok(rejected.errors.some(error=>/effectively final/u.test(error.message)));
  const runnable=apply(wrapped,closure,'runnable','\n        task.run();');
  assert.match(runnable,/java\.lang\.Runnable task = \(\) -> \{[\s\S]+task\.run\(\);/u);
  const selected=await options(runnable,'candidate');
  assert.deepEqual(selected.map(item=>item.id),['javaParentheses','javaCast','javaNegatedInstanceof']);
  const [parenthesized,cast,negated]=['javaParentheses','javaCast','javaNegatedInstanceof']
    .map(id=>apply(runnable,selected,id));
  assert.match(cast,/append\(\(\(java\.lang\.Object\) candidate\)\);/u);
  assert.match(negated,/append\(!\(candidate instanceof java\.lang\.Object\)\);/u);
  for (const [binary,edited,output] of [['parens',parenthesized,'17runnablevalue'],
    ['cast',cast,'17runnablevalue'],['instanceof',negated,'17runnablefalse']]) {
    await fs.writeFile(file,edited);
    assert.deepEqual(await run(binary),{output},binary);
  }
});
