'use strict';

// The language level of a project without a build tool stands in .idea/misc.xml, and that of a module with one of its own in its .iml file.
// The Java engine reads neither and takes the level of its newest JDK, so it is told (docs/desktop-03910-iml-layout.md has the other marks).
const fs = require('node:fs');
const path = require('node:path');
const { elements, projectDirOf } = require('./iml-layout');
const { OUTPUT } = require('./iml-engine-files');

const BUILD_FILES = ['pom.xml', 'build.gradle', 'build.gradle.kts', 'settings.gradle', 'settings.gradle.kts'];
const COMPLIANCE = 'org.eclipse.jdt.core.compiler.compliance';
// The engine compiles nothing older than 8, and takes a level that it does not know for an error everywhere.
const OLDEST = 8, NEWEST = 27;

/** 17 of JDK_17, JDK_17_PREVIEW or 17, and 8 of JDK_1_8 or 1.8. */
function versionOf(value) {
  const version = Number(/^(?:JDK_)?(?:1[_.])?(\d{1,2})(?:_PREVIEW)?$/u.exec(value ?? '')?.[1]);
  return version >= OLDEST && version <= NEWEST ? version : undefined;
}
const complianceOf = version => version === undefined ? undefined : version === 8 ? '1.8' : String(version);
/** What has to be sent to the engine for a level, as Project Structure does. */
const levelSettings = compliance => ({ [COMPLIANCE]: compliance, 'org.eclipse.jdt.core.compiler.source': compliance, 'org.eclipse.jdt.core.compiler.codegen.targetPlatform': compliance });

/** Whether the .classpath of a folder is one that Rocketbrain wrote beside a module file. An Eclipse project has settings of its own. */
const isOurs = root => { try { return fs.readFileSync(path.join(root, '.classpath'), 'utf8').includes(`"${OUTPUT}"`); } catch { return false; } };

/**
 * The level for a project of the engine as its compliance, or undefined when the files of IntelliJ IDEA say nothing about it.
 * sdkVersion: the version of the JDK that was chosen in Rocketbrain for this project. A level that is only the default of its JDK follows it.
 */
function moduleFileLevel(project, workspaceRoots = [], sdkVersion) {
  const { root, tool } = project;
  if (project.buildOnly || !['java', 'eclipse'].includes(tool) || BUILD_FILES.some(name => fs.existsSync(path.join(root, name))) || tool === 'eclipse' && !isOurs(root)) return undefined;
  let names; try { names = fs.readdirSync(root).filter(name => /\.iml$/iu.test(name)); } catch { return undefined; }
  const module = names.length === 1 ? elements(path.join(root, names[0]))?.filter(item => item.component === 'NewModuleRootManager') ?? [] : [];
  const own = versionOf(module.find(item => item.depth === 1)?.attributes.LANGUAGE_LEVEL); if (own) return complianceOf(own);
  // A module with a JDK of its own has its name in .classpath already.
  if (module.some(item => item.name === 'orderEntry' && item.attributes.type === 'jdk')) return undefined;
  const folder = projectDirOf(root, workspaceRoots), manager = folder && elements(path.join(folder, '.idea', 'misc.xml'))?.find(item => item.component === 'ProjectRootManager' && item.depth === 1);
  const level = versionOf(manager?.attributes.languageLevel); if (!level) return undefined;
  return complianceOf(manager.attributes.default === 'true' && versionOf(String(sdkVersion)) || level);
}

module.exports = { levelSettings, moduleFileLevel };
