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

/** What the module file of a project of the engine says, or undefined when the project has its level from elsewhere: a build, or an Eclipse project's own settings. */
function moduleElements({ root, tool, buildOnly }) {
  if (buildOnly || !['java', 'eclipse'].includes(tool) || BUILD_FILES.some(name => fs.existsSync(path.join(root, name))) || tool === 'eclipse' && !isOurs(root)) return undefined;
  let names; try { names = fs.readdirSync(root).filter(name => /\.iml$/iu.test(name)); } catch { return undefined; }
  return names.length === 1 ? elements(path.join(root, names[0]))?.filter(item => item.component === 'NewModuleRootManager') ?? [] : [];
}
/** The version that a module has for itself in its .iml file, or undefined. */
const ownFileLevel = (project, module = moduleElements(project)) => versionOf(module?.find(item => item.depth === 1)?.attributes.LANGUAGE_LEVEL);
/** The version that .idea/misc.xml gives the modules around this one. isDefault: it is only the one of its JDK. */
function projectFileLevel(project, workspaceRoots = [], module = moduleElements(project)) {
  const folder = module && projectDirOf(project.root, workspaceRoots), manager = folder && elements(path.join(folder, '.idea', 'misc.xml'))?.find(item => item.component === 'ProjectRootManager' && item.depth === 1);
  const level = versionOf(manager?.attributes.languageLevel);
  return level && { level, isDefault: manager.attributes.default === 'true' };
}

/**
 * The level for a project of the engine as its compliance, or undefined when the files of IntelliJ IDEA say nothing about it.
 * sdkVersion: the version of the JDK that was chosen in Rocketbrain for this project. A level that is only the default of its JDK follows it.
 * chosen: what counts more than the files because it was chosen in Project Structure (chosenLevels in project-structure-vscode.js).
 */
function moduleFileLevel(project, workspaceRoots = [], sdkVersion, chosen = {}) {
  const module = moduleElements(project); if (!module || chosen.isOwn) return undefined;
  const own = chosen.isProjectDefault ? undefined : ownFileLevel(project, module); if (own) return complianceOf(own);
  // A module with a JDK of its own has its name in .classpath already.
  if (chosen.isProject || module.some(item => item.name === 'orderEntry' && item.attributes.type === 'jdk')) return undefined;
  const found = projectFileLevel(project, workspaceRoots, module);
  return found && complianceOf(found.isDefault && versionOf(String(sdkVersion)) || found.level);
}

module.exports = { levelSettings, moduleFileLevel, ownFileLevel, projectFileLevel };
