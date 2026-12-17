'use strict';

// File templates: the text a new file starts with. The names follow the File and Code Templates page of IntelliJ IDEA and
// DataGrip 2026.3 (orig-idea and orig-dg/pages-0292/templates); every text here is Rocketbrain's own.

const MAX_TEXT = 64 * 1024, MAX_TEMPLATES = 200, MAX_DEPTH = 8;
const HEADER = '#parse("File Header.java")\n';
const PACKAGE = '#if (${PACKAGE_NAME} != "")\npackage ${PACKAGE_NAME};\n\n#end\n';
const KOTLIN = '#if (${PACKAGE_NAME} != "")\npackage ${PACKAGE_NAME}\n\n#end\n' + HEADER;
const GROOVY = PACKAGE.replace(';', '') + HEADER;
const END = '#[[$END$]]#';
const java = declaration => PACKAGE + HEADER + declaration + ' {\n}\n';
const kotlin = declaration => KOTLIN + declaration;
const groovy = declaration => GROOVY + declaration + ' {\n}\n';
const openapi = version => `${version}
info:
  title: #[[$title$]]#
  version: #[[$version$]]#
paths:
  /#[[$path$]]#:
    get:
      responses:
        '200':
          description: #[[$description$]]#
${END}`;

// used: Rocketbrain makes this file from New. The others keep their place in the list and can be read and copied.
const file = (name, extension, text, options = {}) => Object.freeze({ name, extension, text, group: 'files', live: false, reformat: true, used: false, ...options });
const FILES = [
  file('AGENTS', 'md', `# Agent guide\n\n## Build and test\n\n${END}\n`, { live: true, used: true, database: true }),
  file('Air Workflow', 'md', `# Workflow\n\n1. ${END}\n`, { live: true, database: true }),
  file('AnnotationType', 'java', java('public @interface ${NAME}'), { used: true }),
  file('AsyncAPI', 'yaml', `asyncapi: 2.6.0
info:
  title: #[[$title$]]#
  version: #[[$version$]]#
channels:
  #[[$channel$]]#:
    subscribe:
      message:
        payload:
          type: object
${END}`, { live: true, used: true }),
  file('Class', 'java', java('public class ${NAME}'), { used: true }),
  file('CSS File', 'css', '', { used: true }),
  file('Docker Compose', 'yaml', `services:\n  #[[$service$]]#:\n    image: #[[$image$]]#\n${END}`, { live: true, used: true }),
  file('Dockerfile', '', 'FROM eclipse-temurin:21-jre\nWORKDIR /app\nCOPY . .\n', { live: true, used: true }),
  file('Enum', 'java', java('public enum ${NAME}'), { used: true }),
  file('Exception', 'java', PACKAGE + HEADER + 'public class ${NAME} extends RuntimeException {\n    public ${NAME}(String message) {\n        super(message);\n    }\n}\n', { used: true }),
  file('FxmlFile', 'fxml', '<?xml version="1.0" encoding="UTF-8"?>\n<?import javafx.scene.layout.AnchorPane?>\n<AnchorPane xmlns:fx="http://javafx.com/fxml" prefWidth="480" prefHeight="320"/>\n'),
  file('Gant Script', 'gant', "target(main: 'Main target') {\n}\nsetDefaultTarget(main)\n"),
  file('Generic Empty File', '', '', { used: true, database: true }),
  file('Gradle Build Script', 'gradle', "plugins {\n    id 'java'\n}\n\nrepositories {\n    mavenCentral()\n}\n"),
  file('Gradle Build Script with wrapper', 'gradle', "plugins {\n    id 'java'\n}\n\nrepositories {\n    mavenCentral()\n}\n\nwrapper {\n    gradleVersion = '${GRADLE_VERSION}'\n}\n"),
  file('Groovy Annotation', 'groovy', groovy('@interface ${NAME}')),
  file('Groovy Class', 'groovy', groovy('class ${NAME}')),
  file('Groovy DSL Script', 'gdsl', GROOVY),
  file('Groovy Enum', 'groovy', groovy('enum ${NAME}')),
  file('Groovy Interface', 'groovy', groovy('interface ${NAME}')),
  file('Groovy Script', 'groovy', GROOVY),
  file('Groovy Trait', 'groovy', groovy('trait ${NAME}')),
  file('HTML File', 'html', `<!doctype html>\n<html lang="en">\n<head>\n    <meta charset="utf-8">\n    <title>#[[$title$]]#</title>\n</head>\n<body>\n${END}\n</body>\n</html>\n`, { live: true, used: true }),
  file('HTTP Private Environment File', 'json', '{\n  "dev": {\n    "token": ""\n  }\n}\n'),
  file('HTTP Public Environment File', 'json', '{\n  "dev": {\n    "host": "localhost:8080"\n  }\n}\n'),
  file('HTTP Request', 'http', '###\nGET http://localhost:8080/\nAccept: application/json\n', { live: true, used: true }),
  file('HTTP Request Scratch', 'http', 'GET http://localhost:8080/\n'),
  file('Interface', 'java', java('public interface ${NAME}'), { used: true }),
  file('JavaFXApplication', 'java', PACKAGE + 'import javafx.application.Application;\nimport javafx.stage.Stage;\n\n' + HEADER
    + 'public class ${NAME} extends Application {\n    @Override\n    public void start(Stage stage) {\n        stage.show();\n    }\n\n    public static void main(String[] args) {\n        launch(args);\n    }\n}\n'),
  file('JavaScript File', 'js', '', { used: true }),
  file('JSX File', 'jsx', '', { used: true }),
  file('Kotlin Annotation', 'kt', kotlin('annotation class ${NAME}\n'), { used: true }),
  file('Kotlin Class', 'kt', kotlin('class ${NAME} {\n}\n'), { used: true }),
  file('Kotlin Data Class', 'kt', kotlin('data class ${NAME}()\n'), { used: true }),
  file('Kotlin Enum', 'kt', kotlin('enum class ${NAME} {\n}\n'), { used: true }),
  file('Kotlin File', 'kt', KOTLIN, { used: true }),
  file('Kotlin Interface', 'kt', kotlin('interface ${NAME} {\n}\n'), { used: true }),
  file('Kotlin Object', 'kt', kotlin('object ${NAME} {\n}\n'), { used: true }),
  file('Kotlin Script', 'kts', '#!/usr/bin/env kotlin\n', { used: true }),
  file('Kotlin Script Gradle.gradle', 'kts', 'plugins {\n    java\n}\n\nrepositories {\n    mavenCentral()\n}\n'),
  file('Kotlin Script MainKts.main', 'kts', '#!/usr/bin/env kotlin\n', { used: true }),
  file('Kotlin Sealed Class', 'kt', kotlin('sealed class ${NAME} {\n}\n')),
  file('Kotlin Sealed Interface', 'kt', kotlin('sealed interface ${NAME} {\n}\n')),
  file('Markdown File', 'md', '', { used: true, database: true }),
  file('module-info', 'java', HEADER + 'module #[[$MODULE_NAME$]]# {\n}\n', { live: true, used: true }),
  file('OpenAPI', 'yaml', openapi('openapi: 3.0.3'), { live: true, used: true }),
  file('package-info', 'java', HEADER + 'package ${PACKAGE_NAME};\n', { used: true }),
  file('package.json', 'json', '{\n  "name": "${PROJECT_NAME}",\n  "version": "0.1.0",\n  "private": true\n}\n'),
  file('README', 'md', `# \${PROJECT_NAME}\n\n${END}\n`, { live: true, used: true, database: true }),
  file('Record', 'java', java('public record ${NAME}()'), { used: true }),
  file('SimpleSourceFile', 'java', 'void main() {\n}\n'),
  file('SKILL', 'md', `---\nname: #[[$name$]]#\ndescription: #[[$description$]]#\n---\n\n${END}\n`, { live: true, used: true, database: true }),
  file('Swagger', 'yaml', openapi("swagger: '2.0'"), { live: true, used: true }),
  file('tsconfig.json', 'json', '{\n  "compilerOptions": {\n    "target": "ES2022",\n    "module": "NodeNext",\n    "strict": true\n  }\n}\n'),
  file('TypeScript File', 'ts', '', { used: true }),
  file('TypeScript JSX File', 'tsx', '', { used: true }),
  file('XML Properties File', 'xml', '<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE properties SYSTEM "http://java.sun.com/dtd/properties.dtd">\n<properties>\n</properties>\n', { used: true })
];
const INCLUDES = [file('File Header', 'java', '', { group: 'includes', used: true })];

// Templates of the Code and Other tabs. Rocketbrain writes generated code through the language engine, so these can only be read.
const code = (name, extension, text) => Object.freeze({ name, extension, text, group: 'code', live: false, reformat: true, used: false });
const annotated = (type, signature, word = 'public ') => `@${type}\n${word}${signature} {\n    \${BODY}\n}`;
const jvmTests = [];
for (const [family, annotations] of [
  ['JUnit3', {}],
  ['JUnit4', { SetUp: 'org.junit.Before', TearDown: 'org.junit.After', Test: 'org.junit.Test', BeforeClass: 'org.junit.BeforeClass', AfterClass: 'org.junit.AfterClass', Parameters: 'org.junit.runners.Parameterized.Parameters' }],
  ['JUnit5', { SetUp: 'org.junit.jupiter.api.BeforeEach', TearDown: 'org.junit.jupiter.api.AfterEach', Test: 'org.junit.jupiter.api.Test', BeforeAll: 'org.junit.jupiter.api.BeforeAll', AfterAll: 'org.junit.jupiter.api.AfterAll' }],
  ['TestNG', { SetUp: 'org.testng.annotations.BeforeMethod', TearDown: 'org.testng.annotations.AfterMethod', Test: 'org.testng.annotations.Test', BeforeClass: 'org.testng.annotations.BeforeClass', AfterClass: 'org.testng.annotations.AfterClass', Parameters: 'org.testng.annotations.DataProvider' }]
]) {
  const parent = family === 'JUnit3' ? ' extends junit.framework.TestCase' : '';
  if (family === 'JUnit3') jvmTests.push(code('JUnit3 SetUp Method', 'java', 'protected void setUp() throws Exception {\n    super.setUp();\n}'),
    code('JUnit3 TearDown Method', 'java', 'protected void tearDown() throws Exception {\n    super.tearDown();\n}'),
    code('JUnit3 Test Method', 'java', 'public void test${NAME}() {\n    ${BODY}\n}'));
  for (const [role, type] of Object.entries(annotations)) jvmTests.push(code(`${family} ${role} Method`, 'java',
    annotated(type, role === 'Parameters' ? 'static Object[][] ${NAME}()' : `${/Class$|All$/u.test(role) ? 'static ' : ''}void ${family === 'TestNG' && role === 'Test' ? 'test' : ''}\${NAME}()`, family === 'JUnit5' ? '' : 'public ')));
  jvmTests.push(code(`${family} Test Class`, 'java', `${family === 'JUnit5' ? '' : 'public '}class \${NAME}${parent} {\n    \${BODY}\n}`));
  const kotlinFamily = annotations, kt = (role, text) => jvmTests.push(code(`Kotlin ${family} ${role} Function`, 'kt', text));
  if (family === 'JUnit3') { kt('SetUp', 'override fun setUp() {\n    super.setUp()\n}'); kt('TearDown', 'override fun tearDown() {\n    super.tearDown()\n}'); kt('Test', 'fun test${NAME}() {\n    ${BODY}\n}'); }
  else for (const role of family === 'JUnit5' ? ['SetUp', 'TearDown', 'Test'] : ['Parameters', 'SetUp', 'TearDown', 'Test']) kt(role, `@${kotlinFamily[role]}\nfun \${NAME}() {\n    \${BODY}\n}`);
  jvmTests.push(code(`Kotlin ${family} Test Class`, 'kt', `class \${NAME}${family === 'JUnit3' ? ' : junit.framework.TestCase()' : ''} {\n    \${BODY}\n}`));
}
const ktor = (version, kind) => code(`Ktor ${version} ${kind} Test Method`, 'kt', `@Test\nfun test\${NAME}() = testApplication {\n    ${kind === 'HTTP' ? "client.get(\"${URL}\")" : "client.webSocket(\"${URL}\") { }"}\n}`);
const reactClass = typed => `import React from 'react';\n\nexport default class \${NAME} extends React.Component${typed ? '<Props>' : ''} {\n    render() {\n        return null;\n    }\n}\n`;
const CODE = [
  code('Catch Statement Body', 'java', 'throw new IllegalStateException(${EXCEPTION});'), code('Catch Statement Declaration', 'java', '${EXCEPTION_TYPE} ${EXCEPTION}'),
  code('compose-desktop-build.gradle', 'kts', 'plugins {\n    kotlin("jvm")\n    id("org.jetbrains.compose")\n}\n'), code('compose-desktop-main', 'kt', 'import androidx.compose.ui.window.singleWindowApplication\n\nfun main() = singleWindowApplication {\n}\n'),
  code('compose-desktop-run-configuration', 'xml', '<component name="ProjectRunConfigurationManager">\n</component>\n'), code('compose-gradle', 'properties', 'kotlin.code.style=official\n'),
  code('compose-gradle-wrapper', 'properties', 'distributionBase=GRADLE_USER_HOME\ndistributionPath=wrapper/dists\n'), code('compose-settings.gradle', 'kts', 'rootProject.name = "${PROJECT_NAME}"\n'),
  code('Groovy JUnit SetUp Method', 'groovy', 'void setUp() {\n    ${BODY}\n}'), code('Groovy JUnit TearDown Method', 'groovy', 'void tearDown() {\n    ${BODY}\n}'),
  code('Groovy JUnit Test Case', 'groovy', 'class ${NAME} extends GroovyTestCase {\n    ${BODY}\n}'), code('Groovy JUnit Test Method', 'groovy', 'void test${NAME}() {\n    ${BODY}\n}'), code('Groovy New Method Body', 'groovy', 'return ${DEFAULT_RETURN_VALUE}'),
  code('I18nized Concatenation', 'java', 'MessageFormat.format(${RESOURCE_BUNDLE}.getString("${PROPERTY_KEY}"), ${PARAMETERS})'), code('I18nized Expression', 'java', '${RESOURCE_BUNDLE}.getString("${PROPERTY_KEY}")'),
  code('Implemented Method Body', 'java', 'return ${DEFAULT_RETURN_VALUE};'), code('JavaDoc Class', 'java', '/**\n * ${NAME}\n */'), code('JavaDoc Constructor', 'java', '/**\n * ${NAME}\n */'), code('JavaDoc Field', 'java', '/**\n * ${NAME}\n */'), code('JavaDoc Method', 'java', '/**\n * ${NAME}\n */'), code('JavaDoc Overriding Method', 'java', '/** {@inheritDoc} */'),
  code('JavaScript Implemented Method Body', 'js', "throw new Error('${METHOD_NAME}');"), code('JavaScript Overridden Method Body', 'js', '${CALL_SUPER}'), code('JavaScriptFetch', 'js', "const response = await fetch('${URL}');"),
  ...jvmTests,
  ktor(1, 'HTTP'), ktor(1, 'WebSocket'), ktor(2, 'HTTP'), ktor(2, 'WebSocket'), code('Ktor Client Generator', 'kt', 'suspend fun ${NAME}(client: HttpClient) {\n    client.get("${URL}")\n}'), code('Ktor Test Class', 'kt', 'class ${NAME} {\n    ${BODY}\n}'),
  code('New Kotlin Function Body', 'kt', 'TODO("${FUNCTION_NAME}")'), code('New Kotlin Property Initializer', 'kt', 'TODO()'), code('New Kotlin Secondary Constructor Body', 'kt', 'TODO()'), code('New Method Body', 'java', 'return ${DEFAULT_RETURN_VALUE};'), code('Overridden Method Body', 'java', '${RETURN}${CALL_SUPER};'),
  code('React Class Component', 'js', reactClass(false)), code('React Function Component', 'js', 'export default function ${NAME}() {\n    return null;\n}\n'), code('Retrofit', 'java', 'public interface ${NAME} {\n    ${BODY}\n}'),
  code('Spock cleanup Method', 'groovy', 'def cleanup() {\n    ${BODY}\n}'), code('Spock Test Method', 'groovy', 'def "${NAME}"() {\n    ${BODY}\n}'), code('Spock_SetUp_Method', 'groovy', 'def setup() {\n    ${BODY}\n}'), code('Switch Default Branch', 'java', 'throw new IllegalStateException("" + ${EXPRESSION});'),
  code('Typed React Class Component', 'tsx', reactClass(true)), code('Typed React Function Component', 'tsx', 'export default function ${NAME}(props: Props) {\n    return null;\n}\n'), code('TypeScript Implemented Method Body', 'ts', "throw new Error('${METHOD_NAME}');")
].sort((a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }));
const fxJava = (name, parent) => `package \${PACKAGE_NAME};\n\npublic class ${name}${parent} {\n}\n`;
const other = (folder, name, extension, text) => Object.freeze({ ...code(name, extension, text), group: 'other', folder });
const OTHER = [
  other('JavaFX', 'javafx-build.gradle', 'kts', 'plugins {\n    java\n    application\n    id("org.openjfx.javafxplugin")\n}\n'), other('JavaFX', 'javafx-gradle-wrapper', 'properties', 'distributionBase=GRADLE_USER_HOME\ndistributionPath=wrapper/dists\n'),
  other('JavaFX', 'javafx-hello-view', 'fxml', '<?xml version="1.0" encoding="UTF-8"?>\n<?import javafx.scene.layout.VBox?>\n<VBox xmlns:fx="http://javafx.com/fxml"/>\n'),
  other('JavaFX', 'javafx-HelloApplication-groovy', 'groovy', fxJava('HelloApplication', ' extends javafx.application.Application')), other('JavaFX', 'javafx-HelloApplication-java', 'java', fxJava('HelloApplication', ' extends javafx.application.Application')), other('JavaFX', 'javafx-HelloApplication-kotlin', 'kt', 'package ${PACKAGE_NAME}\n\nclass HelloApplication : javafx.application.Application() {\n}\n'),
  other('JavaFX', 'javafx-HelloController-groovy', 'groovy', fxJava('HelloController', '')), other('JavaFX', 'javafx-HelloController-java', 'java', fxJava('HelloController', '')), other('JavaFX', 'javafx-HelloController-kotlin', 'kt', 'package ${PACKAGE_NAME}\n\nclass HelloController\n'),
  other('JavaFX', 'javafx-Launcher-groovy', 'groovy', fxJava('Launcher', '')), other('JavaFX', 'javafx-Launcher-java', 'java', fxJava('Launcher', '')), other('JavaFX', 'javafx-maven-wrapper', 'properties', 'distributionUrl=\n'), other('JavaFX', 'javafx-module-info', 'java', 'module ${MODULE_NAME} {\n    requires javafx.controls;\n    requires javafx.fxml;\n}\n'),
  other('JavaFX', 'javafx-pom', 'xml', '<?xml version="1.0" encoding="UTF-8"?>\n<project xmlns="http://maven.apache.org/POM/4.0.0">\n</project>\n'), other('JavaFX', 'javafx-settings.gradle', 'kts', 'rootProject.name = "${PROJECT_NAME}"\n'),
  other('Maven', 'Maven Project', 'xml', '<?xml version="1.0" encoding="UTF-8"?>\n<project xmlns="http://maven.apache.org/POM/4.0.0">\n    <modelVersion>4.0.0</modelVersion>\n</project>\n'), other('Maven', 'Maven Settings', 'xml', '<?xml version="1.0" encoding="UTF-8"?>\n<settings xmlns="http://maven.apache.org/SETTINGS/1.0.0">\n</settings>\n'), other('Maven', 'Maven Toolchains', 'xml', '<?xml version="1.0" encoding="UTF-8"?>\n<toolchains>\n</toolchains>\n')
];
const BUILTIN = Object.freeze([...FILES, ...INCLUDES, ...CODE, ...OTHER]);
const keyOf = template => `${template.group}/${template.name}.${template.extension}`;
const BUILTIN_KEYS = new Map(BUILTIN.map(template => [keyOf(template), template]));

const validName = name => typeof name === 'string' && name.trim() === name && name.length > 0 && name.length <= 120 && !/[<>:"/\\|?*\x00-\x1f]/u.test(name);
const validExtension = value => typeof value === 'string' && value.length <= 40 && /^[\w.+-]*$/u.test(value);

// A stored template replaces the built-in one with the same name and extension, or adds one of its own.
function normalizeStored(value) {
  if (!Array.isArray(value)) return [];
  const seen = new Set(), result = [];
  for (const item of value.slice(0, MAX_TEMPLATES)) {
    if (!item || typeof item !== 'object' || !validName(item.name) || !validExtension(item.extension ?? '') ||
        typeof item.text !== 'string' || Buffer.byteLength(item.text) > MAX_TEXT || item.text.includes('\0') ||
        item.group !== undefined && !['files', 'includes'].includes(item.group)) continue;
    const template = { name: item.name, extension: item.extension ?? '', text: item.text.replace(/\r\n?/gu, '\n'), group: item.group ?? 'files',
      live: item.liveTemplates === true, reformat: item.reformat !== false,
      fileName: typeof item.fileName === 'string' && !/[\x00-\x1f]/u.test(item.fileName) ? item.fileName.trim().slice(0, 400) : '',
      // A child template names its parent as Name.extension; both files are made together.
      ...(validName(item.parent) && { parent: item.parent }) };
    const key = keyOf(template);
    if (seen.has(key)) continue;
    seen.add(key); result.push(template);
  }
  return result;
}

const byName = (a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' });
// The templates of one scheme: built-in ones, the changed text where one is stored, and the user's own.
function listTemplates(stored, mode = 'java') {
  const changed = new Map(normalizeStored(stored).map(template => [keyOf(template), template]));
  const rows = BUILTIN.filter(template => mode === 'java' || template.database).map(template => {
    const own = changed.get(keyOf(template));
    changed.delete(keyOf(template));
    return { ...template, builtin: true, ...(own && { text: own.text, live: own.live, reformat: own.reformat, changed: true, original: template.text }) };
  });
  for (const template of changed.values()) {
    if (mode !== 'java' && BUILTIN_KEYS.has(keyOf(template))) continue;
    rows.push({ ...template, builtin: false, used: true });
  }
  return ['files', 'includes', 'code', 'other'].flatMap(group => {
    const own = rows.filter(row => row.group === group);
    return group === 'other' ? own : own.sort(byName);
  });
}

// ---- The template language: the parts of Apache Velocity the originals' templates use. ----
class TemplateError extends Error {}

const NAME = /^[A-Za-z][\w-]*/u;
function closingParenthesis(text, start) {
  let depth = 0, quote = '';
  for (let at = start; at < text.length; at++) {
    const char = text[at];
    if (quote) { if (char === quote) quote = ''; continue; }
    if (char === '"' || char === "'") quote = char;
    else if (char === '(') depth++;
    else if (char === ')' && --depth === 0) return at;
  }
  throw new TemplateError('A directive is missing its closing parenthesis.');
}

function reference(text, at) {
  const match = /^\$!?(?:\{([A-Za-z][\w-]*)\}|([A-Za-z][\w-]*))/u.exec(text.slice(at, at + 200));
  return match && { name: match[1] ?? match[2], length: match[0].length };
}

function tokenize(text) {
  const tokens = [];
  let buffer = '', at = 0;
  const flush = () => { if (buffer) tokens.push({ kind: 'text', text: buffer }); buffer = ''; };
  // A directive that stands alone on its line takes the whole line with it.
  const directive = (token, end) => {
    const lineStart = buffer.lastIndexOf('\n') + 1, before = buffer.slice(lineStart);
    const opensLine = (lineStart > 0 || !tokens.length || tokens.at(-1).endsLine) && /^[ \t]*$/u.test(before);
    const rest = /^[ \t]*(?:\r?\n|$)/u.exec(text.slice(end));
    const whole = opensLine && rest;
    if (whole) buffer = buffer.slice(0, lineStart);
    flush();
    tokens.push({ ...token, ...(whole && { endsLine: true }) });
    at = whole ? end + rest[0].length : end;
  };
  while (at < text.length) {
    if (text.startsWith('#[[', at)) {
      const end = text.indexOf(']]#', at + 3);
      if (end < 0) throw new TemplateError('A #[[ block is missing its ]]#.');
      flush(); tokens.push({ kind: 'raw', text: text.slice(at + 3, end) }); at = end + 3;
      continue;
    }
    if (text.startsWith('#*', at)) {
      const end = text.indexOf('*#', at + 2);
      if (end < 0) throw new TemplateError('A #* comment is missing its *#.');
      directive({ kind: 'comment' }, end + 2);
      continue;
    }
    if (text.startsWith('##', at)) {
      const end = text.indexOf('\n', at);
      directive({ kind: 'comment' }, end < 0 ? text.length : end);
      continue;
    }
    if (text[at] === '#') {
      const word = /^#\{?(if|elseif|else|end|set|parse|stop)\}?/u.exec(text.slice(at, at + 12));
      if (word) {
        const kind = word[1];
        let end = at + word[0].length, body = '';
        if (['if', 'elseif', 'set', 'parse'].includes(kind)) {
          const open = /^\s*\(/u.exec(text.slice(end));
          if (!open) throw new TemplateError(`#${kind} needs an expression in parentheses.`);
          const start = end + open[0].length - 1, close = closingParenthesis(text, start);
          body = text.slice(start + 1, close).trim(); end = close + 1;
        }
        directive({ kind, body }, end);
        continue;
      }
    }
    if (text[at] === '$') {
      const found = reference(text, at);
      if (found) {
        flush(); tokens.push({ kind: 'value', name: found.name, source: text.slice(at, at + found.length) }); at += found.length;
        continue;
      }
    }
    buffer += text[at++];
  }
  flush();
  return tokens;
}

function parseBlocks(tokens) {
  let at = 0;
  const block = depth => {
    if (depth > 32) throw new TemplateError('The template nests too many #if blocks.');
    const nodes = [];
    while (at < tokens.length) {
      const token = tokens[at];
      if (['elseif', 'else', 'end'].includes(token.kind)) {
        if (!depth) throw new TemplateError(`#${token.kind} has no #if before it.`);
        return nodes;
      }
      at++;
      if (token.kind !== 'if') { nodes.push(token); continue; }
      const branches = [{ test: token.body, nodes: block(depth + 1) }];
      for (;;) {
        const next = tokens[at++];
        if (!next) throw new TemplateError('An #if is missing its #end.');
        if (next.kind === 'end') break;
        branches.push({ test: next.kind === 'elseif' ? next.body : undefined, nodes: block(depth + 1) });
      }
      nodes.push({ kind: 'choice', branches });
    }
    if (depth) throw new TemplateError('An #if is missing its #end.');
    return nodes;
  };
  return block(0);
}

// Values, strings, numbers, ==, !=, !, && and || with parentheses, as the originals' conditions are written.
function evaluate(text, variables) {
  const parts = text.match(/\$!?\{?[A-Za-z][\w-]*\}?|"[^"]*"|'[^']*'|-?\d+(?:\.\d+)?|==|!=|&&|\|\||[!()]|\b(?:true|false|null)\b/gu) ?? [];
  if (parts.join('').length !== text.replace(/\s+(?=(?:[^"']*["'][^"']*["'])*[^"']*$)/gu, '').length) throw new TemplateError(`"${text.slice(0, 80)}" is not a condition this template language knows.`);
  let at = 0;
  const primary = () => {
    const part = parts[at++];
    if (part === undefined) throw new TemplateError('A condition is not complete.');
    if (part === '!') return !truth(primary());
    if (part === '(') { const value = either(); if (parts[at++] !== ')') throw new TemplateError('A condition is missing its closing parenthesis.'); return value; }
    if (part[0] === '"') return part.slice(1, -1).replace(/\$!?\{?([A-Za-z][\w-]*)\}?/gu, (all, name) => variables.get(name) ?? all);
    if (part[0] === "'") return part.slice(1, -1);
    if (part[0] === '$') return variables.get(part.replace(/[^\w-]/gu, ''));
    if (part === 'true' || part === 'false') return part === 'true';
    if (part === 'null') return undefined;
    if (/^-?\d/u.test(part)) return part;
    throw new TemplateError('A condition is not complete.');
  };
  const truth = value => value !== undefined && value !== false && value !== '';
  const compare = () => {
    let left = primary();
    while (['==', '!='].includes(parts[at])) { const same = parts[at++] === '==', right = primary(); left = (String(left ?? '') === String(right ?? '')) === same; }
    return left;
  };
  const both = () => { let left = compare(); while (parts[at] === '&&') { at++; const right = compare(); left = truth(left) && truth(right); } return left; };
  const either = () => { let left = both(); while (parts[at] === '||') { at++; const right = both(); left = truth(left) || truth(right); } return left; };
  const value = either();
  if (at !== parts.length) throw new TemplateError('A condition has text after its end.');
  return value;
}
const truthful = value => value !== undefined && value !== false && value !== '';

const SNIPPET_MARK = /\$([A-Za-z_]\w*)\$/gu;
/**
 * The text of a new file. `snippet` is set when Live Templates are on and the text holds $NAME$ fields: the same text with those
 * fields as an editor snippet, $END$ being the place the caret ends at. A text with no other field only has the place: `caret`.
 */
function renderTemplate(template, values = {}, includes = []) {
  const variables = new Map(Object.entries(values)), pieces = [];
  let size = 0;
  const push = (text, raw) => { size += text.length; if (size > MAX_TEXT * 4) throw new TemplateError('The new file is too large.'); pieces.push({ text, raw }); };
  const run = (text, depth) => {
    if (depth > MAX_DEPTH) throw new TemplateError('Include templates include each other.');
    const walk = nodes => {
      for (const node of nodes) {
        if (node.kind === 'text') push(node.text);
        else if (node.kind === 'raw') push(node.text, true);
        else if (node.kind === 'value') push(variables.get(node.name) ?? node.source);
        else if (node.kind === 'choice') { const hit = node.branches.find(branch => branch.test === undefined || truthful(evaluate(branch.test, variables))); if (hit) walk(hit.nodes); }
        else if (node.kind === 'set') {
          const match = /^\$!?\{?([A-Za-z][\w-]*)\}?\s*=\s*([\s\S]+)$/u.exec(node.body);
          if (!match) throw new TemplateError('#set needs a name and a value.');
          variables.set(match[1], String(evaluate(match[2], variables) ?? ''));
        } else if (node.kind === 'parse') {
          const name = /^["']([^"']+)["']$/u.exec(node.body)?.[1];
          const found = includes.find(item => `${item.name}.${item.extension}` === name);
          if (!found) throw new TemplateError(`There is no include template named ${name ?? node.body}.`);
          const before = pieces.length;
          run(found.text, depth + 1);
          const added = pieces.slice(before).map(piece => piece.text).join('');
          if (added && !added.endsWith('\n') && node.endsLine) push('\n');
        } else if (node.kind === 'stop') return false;
      }
    };
    walk(parseBlocks(tokenize(text)));
  };
  run(template.text, 0);
  const text = pieces.map(piece => piece.text).join('');
  if (!template.live || !pieces.some(piece => piece.text.search(SNIPPET_MARK) >= 0)) return { text };
  const escape = value => value.replace(/[\\$}]/gu, '\\$&');
  const numbers = new Map();
  const snippet = pieces.map(piece => {
    let result = '', last = 0;
    for (const match of piece.text.matchAll(SNIPPET_MARK)) {
      result += escape(piece.text.slice(last, match.index));
      if (match[1] === 'END') result += '$0';
      else {
        const first = !numbers.has(match[1]);
        if (first) numbers.set(match[1], numbers.size + 1);
        const value = variables.get(match[1]);
        result += first ? `\${${numbers.get(match[1])}${value ? ':' + escape(value) : ''}}` : `$${numbers.get(match[1])}`;
      }
      last = match.index + match[0].length;
    }
    return result + escape(piece.text.slice(last));
  }).join('');
  const plain = text.replace(SNIPPET_MARK, (_all, name) => name === 'END' ? '' : variables.get(name) ?? '');
  return numbers.size ? { text: plain, snippet } : { text: plain, caret: text.search(/\$END\$/u) };
}

// Names a template uses that nothing gives a value to; the originals ask for them before the file is made.
function unknownVariables(template, known, includes = []) {
  const names = new Set(known), asked = new Set(), seen = new Set();
  const visit = text => {
    for (const token of tokenize(text)) {
      if (token.kind === 'set') { const name = /^\$!?\{?([A-Za-z][\w-]*)/u.exec(token.body)?.[1]; if (name) names.add(name); }
      else if (token.kind === 'value') { if (!names.has(token.name)) asked.add(token.name); }
      else if (token.kind === 'parse') {
        const name = token.body.replace(/^["']|["']$/gu, ''), found = includes.find(item => `${item.name}.${item.extension}` === name);
        if (found && !seen.has(name)) { seen.add(name); visit(found.text); }
      }
    }
  };
  visit(template.text);
  return [...asked];
}

const two = value => String(value).padStart(2, '0');
function predefinedVariables({ name = '', fileName = '', packageName = '', projectName = '', directory = '', user = '', now = new Date() } = {}) {
  const month = style => now.toLocaleString('en-US', { month: style });
  return { NAME: name, FILE_NAME: fileName, PACKAGE_NAME: packageName, PROJECT_NAME: projectName, DIR_PATH: directory, USER: user, PRODUCT_NAME: 'Rocketbrain',
    DATE: now.toLocaleDateString(), TIME: now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }), YEAR: String(now.getFullYear()), MONTH: two(now.getMonth() + 1), MONTH_NAME_SHORT: month('short'), MONTH_NAME_FULL: month('long'),
    DAY: two(now.getDate()), HOUR: two(now.getHours()), MINUTE: two(now.getMinutes()), SECOND: two(now.getSeconds()), DS: '$' };
}

module.exports = { BUILTIN, TemplateError, normalizeStored, listTemplates, renderTemplate, unknownVariables, predefinedVariables, keyOf, validName, validExtension };
