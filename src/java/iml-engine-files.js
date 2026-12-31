'use strict';

// A module without a build tool is described by an .iml file, which the Java engine doesn't read. Beside it lie the two files that the
// engine reads (.project and .classpath); iml-jdt-bridge.js writes the same ones for a module that is taken from existing sources.
const fs = require('node:fs');
const path = require('node:path');
const { OUTPUT } = require('./iml-layout');
const { readModule } = require('./iml-modules');
const { xml } = require('./project-layouts');

const BUILD_FILES = ['pom.xml', 'build.gradle', 'build.gradle.kts', '.project', '.classpath'];
const JRE = 'org.eclipse.jdt.launching.JRE_CONTAINER';

/** The two texts for a folder. `release` names a JDK of its own; without it the JDK of the project is used. */
function engineTexts({ name, sources, release }) {
  const project = ['<?xml version="1.0" encoding="UTF-8"?>', '<projectDescription>', `  <name>${xml(name)}</name>`, '  <comment></comment>', '  <projects></projects>',
    '  <buildSpec><buildCommand><name>org.eclipse.jdt.core.javabuilder</name><arguments></arguments></buildCommand></buildSpec>', '  <natures><nature>org.eclipse.jdt.core.javanature</nature></natures>', '</projectDescription>', ''].join('\n');
  const jre = release ? `${JRE}/org.eclipse.jdt.internal.debug.ui.launcher.StandardVMType/JavaSE-${release === 8 ? '1.8' : release}` : JRE;
  const classpath = ['<?xml version="1.0" encoding="UTF-8"?>', '<classpath>', ...sources.map(({ path: at, scope }) => `  <classpathentry kind="src" path="${xml(at)}">${scope === 'test' ? '<attributes><attribute name="test" value="true"/></attributes>' : ''}</classpathentry>`),
    `  <classpathentry kind="con" path="${jre}"/>`, `  <classpathentry kind="output" path="${OUTPUT}"/>`, '</classpath>', ''].join('\n');
  return { project, classpath };
}
function write(folder, texts) {
  if (BUILD_FILES.some(name => fs.existsSync(path.join(folder, name)))) return false;
  const file = path.join(folder, '.project'); fs.writeFileSync(file, texts.project, { flag: 'wx' });
  try { fs.writeFileSync(path.join(folder, '.classpath'), texts.classpath, { flag: 'wx' }); } catch (error) { fs.unlinkSync(file); throw error; }
  return true;
}

/** For a module that was just made: its sources are in src. */
const describeNewModule = ({ folder, name, release }) => write(folder, engineTexts({ name, release, sources: [{ path: 'src', scope: 'main' }] }));

/**
 * The project folder itself, once it gets modules: the engine takes a folder of sources by itself only while it finds no described
 * project in it. Answers false when there is nothing to describe or the folder has a build file.
 */
function describeProjectFolder(root) {
  let names; try { names = fs.readdirSync(root).filter(name => /\.iml$/iu.test(name)); } catch { return false; }
  if (names.length !== 1 || BUILD_FILES.some(name => fs.existsSync(path.join(root, name)))) return false;
  const module = readModule(path.join(root, names[0])), within = item => { const relative = path.relative(root, item.path); return relative.startsWith('..') || path.isAbsolute(relative) ? undefined : relative.split(path.sep).join('/'); };
  const sources = (module?.contents ?? []).flatMap(content => content.roots).filter(item => (item.kind === 'source' || item.kind === 'test') && fs.existsSync(item.path)).map(item => ({ path: within(item), scope: item.kind === 'test' ? 'test' : 'main' })).filter(item => item.path !== undefined);
  // Its libraries, dependencies and JDK follow from the module file (iml-classpath.js).
  return sources.length && sources.every(item => item.path) ? write(root, engineTexts({ name: module.name, sources })) : false;
}

module.exports = { OUTPUT, describeNewModule, describeProjectFolder, engineTexts };
