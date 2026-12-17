'use strict';

// The files a new project or a new module starts with: the build files of Maven and Gradle, the module files of a project without a
// build tool, and a first class. The texts are Rocketbrain's own (docs/desktop-03370-new-project.md).
const path = require('node:path');

const KOTLIN_VERSION = '2.5.0';
// Every list is written newest first, with the oldest Java a version runs on.
const GROOVY_VERSIONS = [['6.0.1', 17], ['5.1.4', 11], ['4.0.33', 8]], GRADLE_VERSIONS = [['9.9.4', 17], ['8.14.9', 8]];
const JUNIT = release => release >= 17 ? '6.1.3' : '5.13.4';
const newest = (versions, release) => (versions.find(([, least]) => release >= least) ?? versions.at(-1))[0];
const versionsFor = (versions, release) => versions.filter(([, least]) => release >= least).map(([version]) => version);
const xml = value => String(value).replace(/[&<>"']/gu, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[character]);
const quoted = value => String(value).replace(/\\/gu, '\\\\').replace(/'/gu, "\\'");
const slash = value => value.split(path.sep).join('/');

const EXTENSION = { java: 'java', kotlin: 'kt', groovy: 'groovy' };
const IGNORED = ['.idea/', '*.iml', '.gradle/', 'build/', 'target/', 'out/', '*.class', '.rocketbrain-jdt-out/', ''].join('\n');

/** Main with one line of output. `packageName` may be empty. */
function mainClass(language, packageName) {
  const head = packageName ? `package ${packageName}${language === 'java' ? ';' : ''}\n\n` : '';
  if (language === 'kotlin') return `${head}fun main() {\n    println("Hello, world!")\n}\n`;
  if (language === 'groovy') return `${head}class Main {\n    static void main(String[] args) {\n        println 'Hello, world!'\n    }\n}\n`;
  return `${head}public class Main {\n    public static void main(String[] args) {\n        System.out.println("Hello, world!");\n    }\n}\n`;
}

// In the compact structure of Kotlin the folders of the common package are left out.
function sampleFile(project) {
  if (!project.addSampleCode) return [];
  const own = project.buildSystem === 'intellij', root = own ? 'src' : `src/main/${project.language}`, name = own ? '' : project.groupId;
  const folder = project.language === 'kotlin' && project.compact ? '' : name.replaceAll('.', '/');
  return [[`${root}/${folder && folder + '/'}Main.${EXTENSION[project.language]}`, mainClass(project.language, name)]];
}

const element = (name, value) => `<${name}>${xml(value)}</${name}>`;
const dependency = ({ group, artifact, version, scope, type }) => ['    <dependency>', `      ${element('groupId', group)}`, `      ${element('artifactId', artifact)}`,
  ...version ? [`      ${element('version', version)}`] : [], ...type ? [`      ${element('type', type)}`] : [], ...scope ? [`      ${element('scope', scope)}`] : [], '    </dependency>'];
const plugin = (group, artifact, version, ...rest) => ['      <plugin>', `        ${element('groupId', group)}`, `        ${element('artifactId', artifact)}`, `        ${element('version', version)}`, ...rest, '      </plugin>'];

/** `parent` is the Maven module this one is put under: {groupId, artifactId, version, relativePath}. */
function mavenPom(project) {
  const { parent, language, javaVersion } = project, kotlin = language === 'kotlin', groovy = language === 'groovy';
  const lines = ['<?xml version="1.0" encoding="UTF-8"?>', '<project xmlns="http://maven.apache.org/POM/4.0.0"', '         xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"',
    '         xsi:schemaLocation="http://maven.apache.org/POM/4.0.0 http://maven.apache.org/xsd/maven-4.0.0.xsd">', '  <modelVersion>4.0.0</modelVersion>', ''];
  if (parent) lines.push('  <parent>', `    ${element('groupId', parent.groupId)}`, `    ${element('artifactId', parent.artifactId)}`, `    ${element('version', parent.version)}`,
    ...parent.relativePath && parent.relativePath !== '../pom.xml' ? [`    ${element('relativePath', parent.relativePath)}`] : [], '  </parent>', '');
  if (!parent || parent.groupId !== project.groupId) lines.push(`  ${element('groupId', project.groupId)}`);
  lines.push(`  ${element('artifactId', project.artifactId)}`);
  if (!parent) lines.push(`  ${element('version', '1.0-SNAPSHOT')}`);
  if (project.name && project.name !== project.artifactId) lines.push(`  ${element('name', project.name)}`);
  lines.push('', '  <properties>', `    ${element('maven.compiler.release', javaVersion)}`, `    ${element('project.build.sourceEncoding', 'UTF-8')}`,
    ...kotlin ? [`    ${element('kotlin.version', project.kotlinVersion ?? KOTLIN_VERSION)}`, `    ${element('kotlin.compiler.jvmTarget', javaVersion)}`] : [], '  </properties>', '');
  lines.push('  <dependencies>', ...kotlin ? dependency({ group: 'org.jetbrains.kotlin', artifact: 'kotlin-stdlib', version: '${kotlin.version}' }) : [],
    ...groovy ? dependency({ group: 'org.apache.groovy', artifact: 'groovy', version: project.groovyVersion ?? newest(GROOVY_VERSIONS, javaVersion) }) : [],
    ...dependency({ group: 'org.junit.jupiter', artifact: 'junit-jupiter', version: JUNIT(javaVersion), scope: 'test' }), '  </dependencies>', '');
  lines.push('  <build>', '    <plugins>', ...kotlin ? plugin('org.jetbrains.kotlin', 'kotlin-maven-plugin', '${kotlin.version}', '        <extensions>true</extensions>') : [],
    ...groovy ? plugin('org.codehaus.gmavenplus', 'gmavenplus-plugin', javaVersion >= 11 ? '5.1.0' : '4.3.1', '        <executions>', '          <execution>', '            <goals>',
      ...['addSources', 'addTestSources', 'compile', 'compileTests'].map(goal => `              ${element('goal', goal)}`), '            </goals>', '          </execution>', '        </executions>') : [],
    ...plugin('org.apache.maven.plugins', 'maven-compiler-plugin', '3.16.0'), ...plugin('org.apache.maven.plugins', 'maven-surefire-plugin', '3.7.0'), '    </plugins>', '  </build>', '</project>', '');
  return lines.join('\n');
}

/** The build file of Gradle. A module of another build has no settings file of its own. */
function gradleBuild(project) {
  const { language, javaVersion: release, groupId } = project, script = project.gradleDsl === 'kotlin', kotlin = language === 'kotlin', junit = JUNIT(release);
  const text = value => script ? JSON.stringify(value) : `'${quoted(value)}'`, call = (name, value) => script ? `${name}(${value})` : `${name} ${value}`;
  const id = (name, version) => `    ${call('id', text(name))}${version ? ` version ${text(version)}` : ''}`;
  const main = project.addSampleCode && `${groupId}.Main${kotlin ? 'Kt' : ''}`;
  const lines = ['plugins {', kotlin ? id('org.jetbrains.kotlin.jvm', project.kotlinVersion ?? KOTLIN_VERSION) : id(language === 'groovy' ? 'groovy' : 'java'), ...main ? [id('application')] : [], '}', '',
    `group = ${text(groupId)}`, `version = ${text('1.0-SNAPSHOT')}`, '', 'repositories {', '    mavenCentral()', '}', '',
    'dependencies {', ...language === 'groovy' ? [`    ${call('implementation', text(`org.apache.groovy:groovy:${project.groovyVersion ?? newest(GROOVY_VERSIONS, release)}`))}`] : [],
    `    ${call('testImplementation', `platform(${text(`org.junit:junit-bom:${junit}`)})`)}`, `    ${call('testImplementation', text('org.junit.jupiter:junit-jupiter'))}`,
    `    ${call('testRuntimeOnly', text('org.junit.platform:junit-platform-launcher'))}`, '}', '',
    ...kotlin ? ['kotlin {', `    jvmToolchain(${release})`, '}'] : ['java {', '    toolchain {', `        languageVersion = JavaLanguageVersion.of(${release})`, '    }', '}'], '',
    ...main ? ['application {', `    mainClass = ${text(main)}`, '}', ''] : [], script ? 'tasks.test {' : 'test {', '    useJUnitPlatform()', '}', ''];
  return lines.join('\n');
}
const gradleNames = dsl => dsl === 'kotlin' ? { build: 'build.gradle.kts', settings: 'settings.gradle.kts' } : { build: 'build.gradle', settings: 'settings.gradle' };

/** The release of Gradle that runs on this JDK: the newest one needs Java 17. */
const gradleFor = release => newest(GRADLE_VERSIONS, release);
const wrapperProperties = version => ['distributionBase=GRADLE_USER_HOME', 'distributionPath=wrapper/dists', `distributionUrl=https\\://services.gradle.org/distributions/gradle-${version}-bin.zip`,
  'networkTimeout=10000', 'validateDistributionUrl=true', 'zipStoreBase=GRADLE_USER_HOME', 'zipStorePath=wrapper/dists', ''].join('\n');

// The files of a project without a build tool, as IntelliJ IDEA reads them too.
const IDEA = '<?xml version="1.0" encoding="UTF-8"?>';
const levelOf = release => release === 8 ? 'JDK_1_8' : `JDK_${release}`;
const miscXml = ({ sdk, javaVersion }) => [IDEA, '<project version="4">', `  <component name="ProjectRootManager" version="2" languageLevel="${levelOf(javaVersion)}" default="true" project-jdk-name="${xml(sdk)}" project-jdk-type="JavaSDK">`,
  '    <output url="file://$PROJECT_DIR$/out" />', '  </component>', '</project>', ''].join('\n');
const moduleEntry = file => `      <module fileurl="file://${xml(file)}" filepath="${xml(file)}" />`;
const modulesXml = files => [IDEA, '<project version="4">', '  <component name="ProjectModuleManager">', '    <modules>', ...files.map(moduleEntry), '    </modules>', '  </component>', '</project>', ''].join('\n');
/** `sdk` is the name of a JDK of its own; without it the module uses the project's. */
const moduleFile = ({ sdk, content = '$MODULE_DIR$' } = {}) => [IDEA, '<module type="JAVA_MODULE" version="4">', '  <component name="NewModuleRootManager" inherit-compiler-output="true">', '    <exclude-output />', `    <content url="file://${xml(content)}">`,
  `      <sourceFolder url="file://${xml(content)}/src" isTestSource="false" />`, '    </content>', sdk ? `    <orderEntry type="jdk" jdkName="${xml(sdk)}" jdkType="JavaSDK" />` : '    <orderEntry type="inheritedJdk" />', '    <orderEntry type="sourceFolder" forTests="false" />', '  </component>', '</module>', ''].join('\n');

/** Adds a module to the text of .idea/modules.xml. `file` is written with $PROJECT_DIR$. */
function withModule(text, file) {
  if (!text) return modulesXml([file]);
  const entry = moduleEntry(file), end = text.lastIndexOf('</modules>');
  if (end >= 0) { const line = text.lastIndexOf('\n', end) + 1; return /^\s*$/u.test(text.slice(line, end)) ? text.slice(0, line) + entry + '\n' + text.slice(line) : text.slice(0, end) + '\n' + entry + '\n    ' + text.slice(end); }
  const empty = /<modules\s*\/>/u.exec(text);
  if (empty) return text.slice(0, empty.index) + `<modules>\n${entry}\n    </modules>` + text.slice(empty.index + empty[0].length);
  throw Error('.idea/modules.xml could not be read.');
}

/** What is written for a project (or, with `module`, for a module of one): relative paths with `/`. */
function layoutOf(project) {
  if (project.kind === 'empty') return { files: [['.gitignore', IGNORED]], directories: [], model: 'empty' };
  const files = project.module ? [] : [['.gitignore', IGNORED]], own = project.buildSystem === 'intellij', source = own ? 'src' : `src/main/${project.language}`;
  const directories = own ? [source] : [source, 'src/main/resources', `src/test/${project.language}`];
  if (project.buildSystem === 'maven') files.push(['pom.xml', mavenPom(project)]);
  else if (project.buildSystem === 'gradle') {
    const names = gradleNames(project.gradleDsl);
    files.push([names.build, gradleBuild(project)]);
    if (!project.parent) files.push([names.settings, `rootProject.name = ${project.gradleDsl === 'kotlin' ? JSON.stringify(project.artifactId) : `'${quoted(project.artifactId)}'`}\n`], ['gradle/wrapper/gradle-wrapper.properties', wrapperProperties(project.gradleVersion ?? gradleFor(project.javaVersion))]);
  } else if (!project.module) {
    const iml = `${project.moduleName ?? project.name}.iml`;
    files.push([iml, moduleFile()], ['.idea/misc.xml', miscXml(project)], ['.idea/modules.xml', modulesXml([`$PROJECT_DIR$/${iml}`])], ['.idea/.gitignore', 'workspace.xml\n']);
  }
  files.push(...sampleFile(project));
  return { files, directories, model: own ? 'sources' : project.buildSystem };
}

module.exports = { GRADLE_VERSIONS, GROOVY_VERSIONS, KOTLIN_VERSION, gradleBuild, gradleFor, gradleNames, layoutOf, mavenPom, miscXml, moduleFile, modulesXml, quoted, slash, versionsFor, withModule, wrapperProperties, xml };
