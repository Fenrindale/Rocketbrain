'use strict';

// The elements of a pom.xml (model version 4.0.0) and the words that some of them can say. `name` holds others, `name=` holds text,
// `name*` and `name=*` can stand there more than once.

const words = text => text.split(/\s+/u).filter(Boolean);
const BUILD = 'defaultGoal= directory= finalName= filters resources testResources pluginManagement plugins';
const PROJECT = 'modules distributionManagement properties dependencyManagement dependencies repositories pluginRepositories reporting';
const COORDINATES = 'groupId= artifactId= version=';
const FILES = 'directory= includes excludes';
const RESOURCE = `targetPath= filtering= ${FILES}`;
const REPOSITORY = 'releases snapshots id= name= url= layout=';
const PERSON = 'name= email= url= organization= organizationUrl= roles timezone= properties';
const TABLE = {
  '': 'project',
  project: `modelVersion= parent ${COORDINATES} packaging= name= description= url= inceptionYear= organization licenses developers contributors mailingLists prerequisites scm issueManagement ciManagement ${PROJECT} build profiles`,
  parent: `${COORDINATES} relativePath=`,
  profile: `id= activation build ${PROJECT}`, profiles: 'profile*',
  activation: 'activeByDefault= jdk= os property file', os: 'name= family= arch= version=', property: 'name= value=', file: 'missing= exists=',
  organization: 'name= url=', licenses: 'license*', license: 'name= url= distribution= comments=',
  developers: 'developer*', developer: `id= ${PERSON}`, contributors: 'contributor*', contributor: PERSON, roles: 'role=*',
  mailingLists: 'mailingList*', mailingList: 'name= subscribe= unsubscribe= post= archive= otherArchives', otherArchives: 'otherArchive=*',
  prerequisites: 'maven=', scm: 'connection= developerConnection= tag= url=', issueManagement: 'system= url=', ciManagement: 'system= url= notifiers',
  notifiers: 'notifier*', notifier: 'type= sendOnError= sendOnFailure= sendOnSuccess= sendOnWarning= address= configuration',
  modules: 'module=*', distributionManagement: 'repository snapshotRepository site downloadUrl= relocation status=',
  snapshotRepository: `uniqueVersion= ${REPOSITORY}`, site: 'id= name= url=', relocation: `${COORDINATES} message=`,
  dependencyManagement: 'dependencies', dependencies: 'dependency*', dependency: `${COORDINATES} type= classifier= scope= systemPath= exclusions optional=`,
  exclusions: 'exclusion*', exclusion: 'groupId= artifactId=',
  repositories: 'repository*', repository: REPOSITORY, pluginRepositories: 'pluginRepository*', pluginRepository: REPOSITORY,
  releases: 'enabled= updatePolicy= checksumPolicy=', snapshots: 'enabled= updatePolicy= checksumPolicy=',
  build: `sourceDirectory= scriptSourceDirectory= testSourceDirectory= outputDirectory= testOutputDirectory= extensions ${BUILD}`, 'profile/build': BUILD,
  extensions: 'extension*', extension: COORDINATES, filters: 'filter=*',
  resources: 'resource*', resource: RESOURCE, testResources: 'testResource*', testResource: RESOURCE, includes: 'include=*', excludes: 'exclude=*',
  pluginManagement: 'plugins', plugins: 'plugin*', plugin: `${COORDINATES} extensions= executions dependencies goals inherited= configuration`,
  executions: 'execution*', execution: 'id= phase= goals inherited= configuration', goals: 'goal=*',
  reporting: 'excludeDefaults= outputDirectory= plugins', 'reporting/plugins/plugin': `${COORDINATES} reportSets inherited= configuration`, reportSets: 'reportSet*', reportSet: 'id= reports inherited= configuration', reports: 'report=*',
  // Names of properties are free; these are the ones that Maven and its plugins read.
  properties: 'maven.compiler.release= maven.compiler.source= maven.compiler.target= project.build.sourceEncoding= project.reporting.outputEncoding='
};
const LISTS = new Map(Object.entries(TABLE).map(([name, list]) => [name, words(list).map(word => ({ name: word.replace(/[=*]+$/u, ''), isText: word.includes('='), isMany: word.endsWith('*') }))]));
/** Below these everything is the matter of a plugin. */
const FREE = new Set(['configuration']);

/** What can stand in an element that is reached by these names, undefined where that is not known. */
function elementsIn(names) {
  if (names.some(name => FREE.has(name))) return undefined;
  for (const count of [3, 2]) { const own = names.length >= count && LISTS.get(names.slice(-count).join('/')); if (own) return own; }
  // The site of a POM has no list for these two: extensions of a plugin is a word and not a list.
  const name = names.at(-1) ?? ''; if (name === 'extensions' && names.at(-2) !== 'build') return undefined;
  return LISTS.get(name);
}

const PHASES = words('validate initialize generate-sources process-sources generate-resources process-resources compile process-classes generate-test-sources process-test-sources generate-test-resources process-test-resources test-compile process-test-classes test prepare-package package pre-integration-test integration-test post-integration-test verify install deploy pre-clean clean post-clean pre-site site post-site site-deploy');
const YES = ['true', 'false'];
const VALUES = {
  modelVersion: ['4.0.0'], packaging: words('jar pom war ear ejb rar maven-plugin'), type: words('jar pom test-jar war ear ejb ejb-client rar maven-plugin java-source javadoc'),
  scope: words('compile provided runtime test system'), phase: PHASES, defaultGoal: words('clean compile test package verify install deploy'), optional: YES, inherited: YES, filtering: YES, enabled: YES, activeByDefault: YES, extensions: YES, uniqueVersion: YES, excludeDefaults: YES,
  updatePolicy: words('always daily never'), checksumPolicy: words('fail ignore warn'), layout: ['default'], sourceEncoding: ['UTF-8'], outputEncoding: ['UTF-8']
};
/** The words an element can say, for one that says one of a few. */
function valuesOf(names) {
  const name = names.at(-1), parent = names.at(-2); if (names.slice(0, -1).some(item => FREE.has(item))) return undefined;
  if (parent === 'properties') return /[Ee]ncoding$/u.test(name) ? ['UTF-8'] : undefined;
  if (name === 'type' && parent !== 'dependency') return undefined;
  return name === 'scope' && names.includes('dependencyManagement') ? [...VALUES.scope, 'import'] : Object.hasOwn(VALUES, name) ? VALUES[name] : undefined;
}

module.exports = { PHASES, elementsIn, valuesOf };
