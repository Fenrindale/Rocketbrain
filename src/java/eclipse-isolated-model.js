'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { pathToFileURL, fileURLToPath } = require('node:url');
const { reviewEclipseWorkspace, reviewEclipseWorkspaceSelection,
  eclipseXml, eclipseChild } = require('./project-import');
const { isDescribed } = require('./iml-layout');

const STORAGE_NAME = 'eclipse-isolated-models';
const XML = value => String(value).replace(/[&<>"']/g, char =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[char]);
const same = (left, right) => process.platform === 'win32'
  ? path.normalize(left).toLowerCase() === path.normalize(right).toLowerCase()
  : path.normalize(left) === path.normalize(right);
const inside = (root, child) => {
  const relative = path.relative(root, child);
  return relative && relative !== '..' && !relative.startsWith('..' + path.sep) &&
    !path.isAbsolute(relative);
};
const one = (nodes, name) => {
  if (nodes.length !== 1) throw Error(`An isolated Eclipse model needs one ${name}.`);
  return nodes[0];
};
const children = (node, name) => (node?.children || []).filter(child => child.name === name);

function verifyIsolatableProject(plan) {
  const current = reviewEclipseWorkspaceSelection(plan.review, [plan.project.relative]);
  const project = one(current.projects, 'reviewed Eclipse project');
  if (project.projectReferences.length) {
    throw Error('Isolated Eclipse models with project references need a reviewed multi-project mapping.');
  }
  if (project.sourceRoots.some(source => source.relative === '.')) {
    throw Error('The Eclipse project root cannot be linked as a Java source directory.');
  }
  if (fs.existsSync(path.join(project.root, '.settings'))) {
    throw Error('Eclipse project-specific settings need separate isolated model review.');
  }
  const descriptor = eclipseXml(project.projectFile, 'projectDescription');
  const buildSpec = eclipseChild(descriptor, 'buildSpec');
  const builders = children(buildSpec, 'buildCommand');
  const builder = builders[0];
  const argumentsNode = builder && eclipseChild(builder, 'arguments');
  const naturesNode = eclipseChild(descriptor, 'natures');
  const projectsNode = eclipseChild(descriptor, 'projects');
  const allowedDescriptionChildren = new Set(['name', 'comment', 'projects', 'buildSpec', 'natures']);
  if (builders.length !== 1 ||
      buildSpec?.children.length !== 1 ||
      eclipseChild(builder, 'name')?.text.trim() !== 'org.eclipse.jdt.core.javabuilder' ||
      builder.children.length !== 2 || !argumentsNode || argumentsNode.children.length ||
      builder.children.some(child => child.name !== 'name' && child.name !== 'arguments') ||
      eclipseChild(descriptor, 'linkedResources') ||
      !projectsNode || projectsNode.children.length ||
      descriptor.children.some(child => !allowedDescriptionChildren.has(child.name))) {
    throw Error('Custom Eclipse builders, linked resources and project references need separate model review.');
  }
  const natures = children(naturesNode, 'nature').map(item => item.text.trim());
  if (naturesNode?.children.length !== 1 || natures.length !== 1 ||
      natures[0] !== 'org.eclipse.jdt.core.javanature') {
    throw Error('An isolated Eclipse model currently supports one Java nature.');
  }
  const classpath = eclipseXml(project.classpathFile, 'classpath');
  const entries = children(classpath, 'classpathentry');
  if (entries.length !== classpath.children.length || entries.length > 256) {
    throw Error('The Eclipse classpath contains entries outside this isolated model.');
  }
  const sourceEntries = [], libraryEntries = [];
  let jre = 0, output = 0;
  for (const entry of entries) {
    const { kind, path: entryPath, ...extra } = entry.attributes;
    if (Object.keys(extra).length) throw Error('An Eclipse classpath entry has unsupported attributes.');
    if (kind === 'src') {
      const source = project.sourceRoots.find(item => item.relative === entryPath);
      if (!source || sourceEntries.includes(source)) throw Error('An Eclipse source entry changed during review.');
      const attrs = entry.children;
      const test = attrs.length ? one(attrs, 'source attributes') : undefined;
      if (test && (test.name !== 'attributes' || test.children.length !== 1 ||
          test.children[0].name !== 'attribute' ||
          test.children[0].attributes.name !== 'test' ||
          test.children[0].attributes.value !== 'true' ||
          Object.keys(test.children[0].attributes).length !== 2)) {
        throw Error('Eclipse source include, exclude and custom attributes need separate model review.');
      }
      sourceEntries.push(source);
    } else if (kind === 'lib') {
      const library = project.libraries.find(item => item.relative === entryPath);
      if (!library || entry.children.length || libraryEntries.includes(library)) {
        throw Error('An Eclipse library entry changed during review.');
      }
      if (library.kind === 'file' && !/\.(?:jar|zip)$/i.test(library.relative)) {
        throw Error('An isolated Eclipse library file must be a JAR or ZIP.');
      }
      libraryEntries.push(library);
    } else if (kind === 'con') {
      if (entryPath !== 'org.eclipse.jdt.launching.JRE_CONTAINER' ||
          entry.children.length) throw Error('An Eclipse container needs separate model review.');
      jre++;
    } else if (kind === 'output') {
      if (entryPath !== 'bin' || entry.children.length) {
        throw Error('An Eclipse output entry needs separate model review.');
      }
      output++;
    } else throw Error('An Eclipse classpath entry needs separate model review.');
  }
  if (sourceEntries.length !== project.sourceRoots.length ||
      libraryEntries.length !== project.libraries.length || jre !== 1 || output !== 1) {
    throw Error('The Eclipse source, library, JRE or output declaration is incomplete.');
  }
  return { review: current, project, sourceEntries, libraryEntries };
}

function reviewEclipseIsolatedModel(review, relative) {
  const selected = reviewEclipseWorkspaceSelection(review, [relative]);
  const plan = Object.freeze({ review, project: selected.projects[0] });
  verifyIsolatableProject(plan);
  return plan;
}

function physicalDestination(storageRoot, originalRoot) {
  if (typeof storageRoot !== 'string' || !path.isAbsolute(storageRoot)) {
    throw Error('Choose an absolute app-data directory outside the Eclipse workspace.');
  }
  const storage = path.resolve(storageRoot);
  let ancestor = storage;
  while (!fs.existsSync(ancestor)) {
    const parent = path.dirname(ancestor);
    if (parent === ancestor) throw Error('The isolated Eclipse model storage cannot be resolved.');
    ancestor = parent;
  }
  const physical = path.resolve(fs.realpathSync.native(ancestor), path.relative(ancestor, storage));
  if (same(physical, originalRoot) || inside(originalRoot, physical) || inside(physical, originalRoot)) {
    throw Error('The isolated Eclipse model storage must stay outside the original workspace.');
  }
  return storage;
}

function createEclipseIsolatedModel(plan, storageRoot) {
  const current = verifyIsolatableProject(plan);
  const original = current.review.root;
  const storage = physicalDestination(storageRoot, original);
  fs.mkdirSync(storage, { recursive: true });
  const physicalStorage = fs.realpathSync.native(storage);
  physicalDestination(physicalStorage, original);
  const base = path.join(physicalStorage, STORAGE_NAME);
  fs.mkdirSync(base, { recursive: true });
  const shadowRoot = fs.mkdtempSync(path.join(base, 'model-'));
  const projectRoot = path.join(shadowRoot, 'project');
  fs.mkdirSync(projectRoot);
  const projectName = 'rb-eclipse-' + crypto.createHash('sha256')
    .update(current.project.root + '\0' + current.review.reviewId).digest('hex').slice(0, 16);
  const links = [
    ...current.sourceEntries.map((item, index) => ({ name: `src${index}`, kind: 'src',
      type: 2, path: path.join(current.project.root, ...item.relative.split('/')), test: item.role === 'test source' })),
    ...current.libraryEntries.map((item, index) => ({ name: `lib${index}${item.kind === 'file' ? path.extname(item.relative).toLowerCase() : ''}`,
      kind: 'lib', type: item.kind === 'file' ? 1 : 2,
      path: path.join(current.project.root, ...item.relative.split('/')) }))
  ];
  const projectXml = ['<?xml version="1.0" encoding="UTF-8"?>', '<projectDescription>',
    `  <name>${projectName}</name>`, '  <comment>Rocketbrain isolated Eclipse Java model</comment>',
    '  <projects></projects>',
    '  <buildSpec><buildCommand><name>org.eclipse.jdt.core.javabuilder</name><arguments></arguments></buildCommand></buildSpec>',
    '  <natures><nature>org.eclipse.jdt.core.javanature</nature></natures>',
    '  <linkedResources>',
    ...links.map(link => `    <link><name>${link.name}</name><type>${link.type}</type><locationURI>${XML(pathToFileURL(link.path).href)}</locationURI></link>`),
    '  </linkedResources>', '</projectDescription>', ''].join('\n');
  const classpathXml = ['<?xml version="1.0" encoding="UTF-8"?>', '<classpath>',
    ...links.map(link => link.kind === 'src'
      ? `  <classpathentry kind="src" path="${link.name}">${link.test
        ? '<attributes><attribute name="test" value="true"/></attributes>' : ''}</classpathentry>`
      : `  <classpathentry kind="lib" path="${link.name}"/>`),
    '  <classpathentry kind="con" path="org.eclipse.jdt.launching.JRE_CONTAINER"/>',
    '  <classpathentry kind="output" path="bin"/>', '</classpath>', ''].join('\n');
  fs.writeFileSync(path.join(projectRoot, '.project'), projectXml, { flag: 'wx' });
  fs.writeFileSync(path.join(projectRoot, '.classpath'), classpathXml, { flag: 'wx' });
  const shadowProjectSha256 = crypto.createHash('sha256').update(projectXml, 'utf8').digest('hex');
  const shadowClasspathSha256 = crypto.createHash('sha256').update(classpathXml, 'utf8').digest('hex');
  const record = Object.freeze({ version: 1, reviewId: current.review.reviewId,
    originalRoot: original, originalProject: current.project.root,
    sourceRoots: current.sourceEntries.map(item => path.join(current.project.root, ...item.relative.split('/'))),
    libraryPaths: current.libraryEntries.map(item => path.join(current.project.root, ...item.relative.split('/'))),
    shadowRoot, projectRoot, projectName, shadowProjectSha256, shadowClasspathSha256 });
  fs.writeFileSync(path.join(shadowRoot, 'model.json'), JSON.stringify(record, null, 2) + '\n',
    { flag: 'wx' });
  return record;
}

function hasEclipseMetadata(workspaceRoots) {
  return inspectEclipseMetadata(workspaceRoots).present;
}

function inspectEclipseMetadata(workspaceRoots) {
  if (!Array.isArray(workspaceRoots) || !workspaceRoots.length) return { present: false, incomplete: false };
  const roots = canonicalJdtRoots(workspaceRoots);
  if (!roots) return { present: false, incomplete: true, unsafe: true,
    reason: 'The folder is not there or cannot be read' };
  let reason, unsafe = false, present = false, mavenProject = false, gradleProject = false, metadataFiles = 0,
    projectFiles = 0, projectDescriptors = 0;
  const buildFiles = [], sources = [];
  for (const root of roots) {
    const scan = walkJdtDirectories(root.path, false);
    mavenProject ||= scan.mavenProject === true;
    gradleProject ||= scan.gradleProject === true;
    buildFiles.push(...scan.buildFiles ?? [], ...ideaLibraries(root.path)); sources.push(...scan.sources ?? []);
    for (const directory of scan.directories) {
      // Rocketbrain's own description of a module file: with it the engine would not start again after New Module.
      if (isDescribed(directory)) continue;
      for (const name of ['.project', '.classpath', '.settings']) {
        if (fs.existsSync(path.join(directory, name))) {
          present = true; metadataFiles++;
          if (name !== '.settings') projectFiles++;
          if (name === '.project') projectDescriptors++;
        }
      }
      if (metadataFiles > 1024) return { present: true, incomplete: true, unsafe: true,
        reason: 'Eclipse metadata scan exceeded 1024 files' };
    }
    if (!scan.complete) reason ||= scan.reason;
    unsafe ||= scan.unsafe;
  }
  return { present, projectFiles, projectDescriptors, mavenProject, gradleProject, buildFiles, sources, incomplete: Boolean(reason), unsafe, reason };
}

/** The walk leaves .idea out. The project libraries of a folder without a build tool are there. */
function ideaLibraries(root) {
  const folder = path.join(root, '.idea', 'libraries');
  try { return fs.readdirSync(folder, { withFileTypes: true }).filter(item => item.isFile() && /\.xml$/iu.test(item.name)).map(item => path.join(folder, item.name)); } catch { return []; }
}

// JDT's Maven importer writes Eclipse metadata into an otherwise plain Maven
// checkout. A verified, app-owned snapshot prevents that output from being
// mistaken for a pre-existing Eclipse project on the next launch. Unknown or
// changed metadata still takes the explicit Eclipse review path.
const JDT_METADATA_LIMIT = 1024 * 1024;
const JDT_SCAN_SKIP = new Set(['.git', '.gradle', '.idea', '.mvn', '.rocketbrain', '.settings',
  '.vscode', 'node_modules', 'target', 'build', 'dist', 'out', 'bin']);
const JDT_SCAN_DIRECTORIES = 20000;
const JDT_SCAN_ENTRIES = 100000;
const JDT_LINK_LIMIT = 64;
const JDT_METADATA_FILES = 1024;
const JDT_SETTINGS_DIRECTORIES = 512;
const JDT_TOTAL_METADATA_BYTES = 32 * 1024 * 1024;
function withoutLinkedComponents(location) {
  let current = path.resolve(location);
  for (;;) {
    if (fs.lstatSync(current).isSymbolicLink()) return false;
    const parent = path.dirname(current);
    if (parent === current) return true;
    current = parent;
  }
}

// The folder that is meant, whatever path leads to it: one that was opened through a link has the metadata of its target.
function canonicalJdtRoots(roots) {
  if (!Array.isArray(roots) || !roots.length || roots.length > 16) return null;
  try {
    return roots.map(input => {
      if (typeof input !== 'string' || !path.isAbsolute(input)) throw Error('JDT provenance requires absolute workspace roots.');
      const pathName = fs.realpathSync.native(path.resolve(input));
      const stat = fs.lstatSync(pathName);
      if (!stat.isDirectory() || stat.isSymbolicLink()) throw Error('JDT workspace root is not a directory.');
      return { path: pathName, stat };
    });
  } catch { return null; }
}

const BUILD_FILE = /^(?:pom\.xml|gradle\.properties|\.classpath|.+\.iml|.+\.versions\.toml)$/iu, GRADLE_FILE = /\.gradle(?:\.kts)?$/iu;
// `buildFiles` and `sources` are for whoever has to know before the engine starts what the project uses (lombok-sign.js): the files that
// describe its build, and of each folder the first two Java files. They are named here, as every start makes this walk, and read there.
function walkJdtDirectories(root, strict) {
  try {
    const buildFiles = [], sources = [];
    let gradleProject = false;
    const found = [], links = [], stack = [{ directory: root, depth: 0 }];
    const visited = new Set();
    let entriesSeen = 0, reason, mavenProject = false;
    while (stack.length) {
      const { directory, depth } = stack.pop();
      if (visited.has(directory)) continue;
      visited.add(directory);
      const stat = fs.lstatSync(directory);
      if (!stat.isDirectory() || stat.isSymbolicLink()) {
        reason = 'A linked or unavailable directory was skipped';
        if (strict) return { directories: found, complete: false, unsafe: false, reason };
        continue;
      }
      found.push(directory);
      if (found.length > JDT_SCAN_DIRECTORIES) return { directories: found, complete: false,
        unsafe: true, reason: 'Directory scan exceeded 20000 directories' };
      const entries = fs.readdirSync(directory, { withFileTypes: true });
      // Like Import Project, ignore build output, src resources and external links.
      // The Eclipse safety scan can visit linked directories outside this workspace.
      const relative = path.relative(root, directory);
      if (!strict && (relative === '' || inside(root, directory))) {
        const isResource = relative.split(path.sep).some(part => part === 'src' || part === '.metadata' || JDT_SCAN_SKIP.has(part));
        let java = 0;
        for (const entry of entries) {
          if (!entry.isFile()) continue;
          const isGradle = GRADLE_FILE.test(entry.name);
          // The scripts that a build shares among its modules stand below src.
          if (isGradle || !isResource && BUILD_FILE.test(entry.name)) buildFiles.push(path.join(directory, entry.name));
          else if (java < 2 && /\.java$/iu.test(entry.name)) { java++; sources.push(path.join(directory, entry.name)); }
          mavenProject ||= !isResource && entry.name === 'pom.xml';
          gradleProject ||= !isResource && isGradle;
        }
      }
      entriesSeen += entries.length;
      if (entriesSeen > JDT_SCAN_ENTRIES) return { directories: found, complete: false,
        unsafe: true, reason: 'Directory scan exceeded 100000 entries' };
      for (const entry of entries) {
        if (JDT_SCAN_SKIP.has(entry.name)) continue;
        if (entry.isSymbolicLink()) {
          reason = 'Linked resources prevent complete provenance';
          const linked = path.join(directory, entry.name);
          try {
            const target = fs.realpathSync.native(linked), targetStat = fs.statSync(linked);
            if (strict) {
              const stat = fs.lstatSync(linked);
              links.push({ path: linked, target, directory: targetStat.isDirectory(),
                dev: stat.dev, ino: stat.ino, birthtimeMs: stat.birthtimeMs });
              continue;
            }
            if (targetStat.isDirectory()) {
              if (depth >= 64) return { directories: found, complete: false, unsafe: true,
                reason: 'Directory scan exceeded 64 levels' };
              stack.push({ directory: target, depth: depth + 1 });
            }
          } catch {
            if (strict) return { directories: found, complete: false, unsafe: true,
              reason: 'A linked resource could not be inspected' };
          }
          continue;
        }
        if (!entry.isDirectory()) continue;
        if (depth >= 64) return { directories: found, complete: false,
          unsafe: true, reason: 'Directory scan exceeded 64 levels' };
        stack.push({ directory: path.join(directory, entry.name), depth: depth + 1 });
      }
    }
    links.sort((a, b) => a.path.localeCompare(b.path));
    return { directories: found, links, entriesSeen, mavenProject, gradleProject, buildFiles, sources, complete: strict || !reason, unsafe: false, reason };
  } catch { return { directories: [], complete: false, unsafe: true,
    reason: 'Directory scan could not finish' }; }
}

const jdtMetadataKey = roots => {
  const canonical = canonicalJdtRoots(roots);
  return canonical && 'rocketbrain.jdtGeneratedMetadata.v1.' + crypto.createHash('sha256')
    .update(JSON.stringify(canonical.map(root => root.path.toLowerCase()))).digest('hex');
};

function jdtMetadataSnapshot(roots) {
  const canonical = canonicalJdtRoots(roots);
  if (!canonical) return null;
  try {
    const rootRecords = [], files = [], settings = [], links = [];
    let metadataBytes = 0, settingsFiles = 0, linkedDirectories = 0, linkedEntries = 0;
    for (const { path: root, stat: rootStat } of canonical) {
      rootRecords.push({ path: root, dev: rootStat.dev, ino: rootStat.ino,
        birthtimeMs: rootStat.birthtimeMs });
      const scan = walkJdtDirectories(root, true);
      if (!scan.complete || scan.links.length > JDT_LINK_LIMIT) return null;
      for (const link of scan.links) {
        if (link.directory) {
          const targetScan = walkJdtDirectories(link.target, false);
          linkedDirectories += targetScan.directories.length;
          linkedEntries += targetScan.entriesSeen || 0;
          if (linkedDirectories > JDT_SCAN_DIRECTORIES || linkedEntries > JDT_SCAN_ENTRIES) return null;
          if (targetScan.unsafe || targetScan.directories.some(directory =>
            fs.existsSync(path.join(directory, '.project')) ||
            fs.existsSync(path.join(directory, '.classpath')) ||
            fs.existsSync(path.join(directory, '.settings')))) return null;
        }
        links.push(link);
      }
      for (const directory of scan.directories) {
        if (fs.lstatSync(directory).isSymbolicLink()) return null;
        const settingsPath = path.join(directory, '.settings');
        if (fs.existsSync(settingsPath)) {
          if (!withoutLinkedComponents(settingsPath) || !fs.lstatSync(settingsPath).isDirectory()) return null;
          const names = fs.readdirSync(settingsPath, { withFileTypes: true });
          if (names.length > 128) return null;
          const children = [];
          for (const entry of names) {
            if (!entry.isFile() || entry.isSymbolicLink()) return null;
            const file = path.join(settingsPath, entry.name), stat = fs.lstatSync(file);
            if (!stat.isFile() || stat.isSymbolicLink() || stat.size > JDT_METADATA_LIMIT) return null;
            metadataBytes += stat.size;
            if (++settingsFiles > 4096 || metadataBytes > JDT_TOTAL_METADATA_BYTES) return null;
            children.push({ name: entry.name, dev: stat.dev, ino: stat.ino,
              birthtimeMs: stat.birthtimeMs, mtimeMs: stat.mtimeMs, size: stat.size,
              sha256: crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex') });
          }
          children.sort((a, b) => a.name.localeCompare(b.name));
          settings.push({ path: settingsPath, children });
          if (settings.length > JDT_SETTINGS_DIRECTORIES) return null;
        }
        for (const name of ['.project', '.classpath']) {
          const file = path.join(directory, name);
          if (!fs.existsSync(file)) continue;
          const stat = fs.lstatSync(file);
          if (!stat.isFile() || stat.isSymbolicLink() || stat.size > JDT_METADATA_LIMIT) return null;
          metadataBytes += stat.size;
          if (metadataBytes > JDT_TOTAL_METADATA_BYTES) return null;
          const content = fs.readFileSync(file);
          files.push({ path: file, dev: stat.dev, ino: stat.ino,
            birthtimeMs: stat.birthtimeMs, mtimeMs: stat.mtimeMs, size: stat.size,
            sha256: crypto.createHash('sha256').update(content).digest('hex') });
          if (files.length > JDT_METADATA_FILES) return null;
        }
      }
    }
    files.sort((a, b) => a.path.localeCompare(b.path));
    settings.sort((a, b) => a.path.localeCompare(b.path));
    links.sort((a, b) => a.path.localeCompare(b.path));
    return { roots: rootRecords, files, settings, links };
  } catch { return null; }
}

function beginJdtGeneratedMetadata(roots) {
  const snapshot = jdtMetadataSnapshot(roots);
  if (!snapshot || snapshot.files.length || snapshot.settings.length) return null;
  return { version: 1, phase: 'pending', ...snapshot };
}

function completeJdtGeneratedMetadata(pending, roots) {
  const current = jdtMetadataSnapshot(roots);
  if (pending?.version !== 1 || pending.phase !== 'pending' || !current ||
      JSON.stringify(current.roots) !== JSON.stringify(pending.roots) ||
      JSON.stringify(current.links) !== JSON.stringify(pending.links) ||
      pending.files?.length !== 0 || !Array.isArray(pending.settings) || pending.settings.length !== 0 ||
      !current.files.length) return null;
  const groups = new Map();
  for (const file of current.files) {
    const directory = path.dirname(file.path);
    if (!groups.has(directory)) groups.set(directory, new Set());
    groups.get(directory).add(path.basename(file.path));
  }
  for (const [directory, names] of groups) {
    if (!names.has('.project')) return null;
    const pom = path.join(directory, 'pom.xml');
    if (!fs.existsSync(pom) || !fs.lstatSync(pom).isFile() || fs.lstatSync(pom).size > JDT_METADATA_LIMIT ||
        !withoutLinkedComponents(pom)) return null;
    const project = fs.readFileSync(path.join(directory, '.project'), 'utf8');
    if (!project.includes('<projectDescription>') ||
        !project.includes('org.eclipse.m2e.core.maven2Nature') ||
        !project.includes('org.eclipse.m2e.core.maven2Builder')) return null;
    if (names.has('.classpath')) {
      const classpath = fs.readFileSync(path.join(directory, '.classpath'), 'utf8');
      if (!classpath.includes('<classpath>') || !classpath.includes('maven.pomderived')) return null;
    } else if (!/<packaging>\s*pom\s*<\/packaging>/i.test(fs.readFileSync(pom, 'utf8'))) {
      return null;
    }
  }
  return { version: 1, phase: 'verified', roots: current.roots, files: current.files,
    settings: current.settings, links: current.links,
    createdSettings: current.settings.map(item => item.path) };
}

function validJdtGeneratedMetadata(record, roots, trusted) {
  if (!trusted || record?.version !== 1 || record.phase !== 'verified' ||
      !Array.isArray(record.files) || !record.files.length) return false;
  const current = jdtMetadataSnapshot(roots);
  return Boolean(current && JSON.stringify(current.roots) === JSON.stringify(record.roots) &&
    JSON.stringify(current.files) === JSON.stringify(record.files) &&
    JSON.stringify(current.settings) === JSON.stringify(record.settings) &&
    JSON.stringify(current.links) === JSON.stringify(record.links));
}

function refreshJdtGeneratedMetadata(record, roots, trusted) {
  return validJdtGeneratedMetadata(record, roots, trusted) ? record : null;
}

function reviewSettingsOnlyMaven(root) {
  const snapshot = jdtMetadataSnapshot([root]);
  if (!snapshot || !snapshot.settings.length ||
      !fs.existsSync(path.join(root, 'pom.xml'))) return null;
  const canonical = snapshot.roots[0].path, pom = path.join(canonical, 'pom.xml');
  if (!fs.lstatSync(pom).isFile() || !withoutLinkedComponents(pom)) return null;
  return { root: canonical, settings: snapshot.settings,
    files: snapshot.files, roots: snapshot.roots, links: snapshot.links,
    count: snapshot.settings.reduce((sum, item) => sum + item.children.length, 0) };
}

function createSettingsOnlyMavenBackup(root, storageRoot) {
  const review = reviewSettingsOnlyMaven(root);
  if (!review) throw Error('Review a physical Maven project with only existing Eclipse settings.');
  const storage = physicalDestination(storageRoot, review.root);
  fs.mkdirSync(storage, { recursive: true });
  const physicalStorage = fs.realpathSync.native(storage);
  physicalDestination(physicalStorage, review.root);
  const base = path.join(physicalStorage, 'settings-only-maven-backups');
  fs.mkdirSync(base, { recursive: true });
  if (!withoutLinkedComponents(base)) throw Error('Maven metadata backup storage contains a linked directory.');
  physicalDestination(fs.realpathSync.native(base), review.root);
  const backupRoot = fs.mkdtempSync(path.join(base, 'review-'));
  const backupFiles = [];
  const originals = [
    ...review.settings.flatMap(directory => directory.children.map(child => ({
      path: path.join(directory.path, child.name), sha256: child.sha256 }))),
    ...review.files.map(file => ({ path: file.path, sha256: file.sha256 }))
  ];
  for (const item of originals) {
    const original = item.path;
    const relative = path.relative(review.root, original);
    if (!inside(review.root, original) || relative.startsWith('..') || path.isAbsolute(relative)) {
      throw Error('The reviewed Eclipse setting is outside the Maven project.');
    }
    const content = fs.readFileSync(original);
    if (crypto.createHash('sha256').update(content).digest('hex') !== item.sha256) {
      throw Error('Eclipse settings changed while the backup was prepared. Review them again.');
    }
    const destination = path.join(backupRoot, relative);
    fs.mkdirSync(path.dirname(destination), { recursive: true });
    fs.writeFileSync(destination, content, { flag: 'wx' });
    backupFiles.push({ relative: relative.split(path.sep).join('/'), sha256: item.sha256 });
  }
  const current = jdtMetadataSnapshot([root]);
  if (!current || JSON.stringify(current) !== JSON.stringify({ roots: review.roots,
    files: review.files, settings: review.settings, links: review.links })) {
    throw Error('Eclipse settings changed while the backup was prepared. Review them again.');
  }
  return { version: 1, mode: 'settings-only-maven', root: review.root,
    roots: review.roots, files: review.files, settings: review.settings, links: review.links,
    backupRoot, backupFiles };
}

function sameMetadataContentAndIdentity(left, right) {
  const withoutModifiedTime = (key, value) => key === 'mtimeMs' ? undefined : value;
  return JSON.stringify(left, withoutModifiedTime) === JSON.stringify(right, withoutModifiedTime);
}

function validSettingsOnlyMavenBackup(record, root, storageRoot, checkCurrent = true) {
  if (record?.version !== 1 || record.mode !== 'settings-only-maven' ||
      !Array.isArray(record.backupFiles) || !Array.isArray(record.settings) ||
      !Array.isArray(record.files) || !Array.isArray(record.links)) return false;
  try {
    const canonical = canonicalJdtRoots([root]);
    if (!canonical || !same(canonical[0].path, record.root)) return false;
    const storage = fs.realpathSync.native(storageRoot);
    if (!inside(storage, record.backupRoot) || !withoutLinkedComponents(record.backupRoot) ||
        record.backupFiles.length > 5120) return false;
    const expected = new Map([
      ...record.settings.flatMap(directory => directory.children.map(child => [
        path.relative(record.root, path.join(directory.path, child.name)).split(path.sep).join('/'), child.sha256])),
      ...record.files.map(file => [path.relative(record.root, file.path).split(path.sep).join('/'), file.sha256])
    ]);
    if (expected.size !== record.backupFiles.length) return false;
    const seen = new Set();
    for (const item of record.backupFiles) {
      if (typeof item.relative !== 'string' || !item.relative || item.relative.split('/').some(
        part => !part || part === '.' || part === '..')) return false;
      if (seen.has(item.relative) || expected.get(item.relative) !== item.sha256) return false;
      seen.add(item.relative);
      const file = path.join(record.backupRoot, ...item.relative.split('/'));
      if (!inside(record.backupRoot, file) || !withoutLinkedComponents(file)) return false;
      const stat = fs.lstatSync(file);
      if (!stat.isFile() || stat.size > JDT_METADATA_LIMIT ||
          crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex') !== item.sha256) return false;
    }
    if (!checkCurrent) return true;
    const current = jdtMetadataSnapshot([root]);
    return Boolean(current && sameMetadataContentAndIdentity(current.roots, record.roots) &&
      sameMetadataContentAndIdentity(current.files, record.files) &&
      sameMetadataContentAndIdentity(current.settings, record.settings) &&
      sameMetadataContentAndIdentity(current.links, record.links));
  } catch { return false; }
}


function linkedDestination(link) {
  const uri = eclipseChild(link, 'locationURI')?.text.trim();
  const location = eclipseChild(link, 'location')?.text.trim();
  if (Boolean(uri) === Boolean(location)) return null;
  if (uri) {
    const parsed = new URL(uri);
    return parsed.protocol === 'file:' && !parsed.search && !parsed.hash
      ? fs.realpathSync.native(fileURLToPath(parsed)) : null;
  }
  const local = process.platform === 'win32' && /^\/\/[A-Za-z]:\//.test(location)
    ? fileURLToPath('file:///' + location.slice(2)) : location;
  return path.isAbsolute(local) ? fs.realpathSync.native(local) : null;
}

function shadowContractMatches(record, projectFile, classpathFile, sourceRoles) {
  const description = eclipseXml(projectFile, 'projectDescription');
  if (Object.keys(description.attributes).length ||
      description.children.some(child => !new Set(['name', 'comment', 'projects',
        'buildSpec', 'natures', 'linkedResources', 'filteredResources']).has(child.name)) ||
      eclipseChild(description, 'name')?.text.trim() !== record.projectName ||
      eclipseChild(description, 'comment')?.text.trim() !== 'Rocketbrain isolated Eclipse Java model' ||
      eclipseChild(description, 'projects')?.children.length) return false;
  const build = eclipseChild(description, 'buildSpec');
  const command = build?.children.length === 1 ? build.children[0] : null;
  const argumentsNode = eclipseChild(command, 'arguments');
  if (command?.name !== 'buildCommand' || command.children.length !== 2 ||
      command.children.some(child => !['name', 'arguments'].includes(child.name)) ||
      eclipseChild(command, 'name')?.text.trim() !== 'org.eclipse.jdt.core.javabuilder' ||
      !argumentsNode || argumentsNode.children.length ||
      eclipseChild(description, 'natures')?.children.length !== 1 ||
      eclipseChild(eclipseChild(description, 'natures'), 'nature')?.text.trim() !==
        'org.eclipse.jdt.core.javanature') return false;
  const links = eclipseChild(description, 'linkedResources');
  const expected = new Map([
    ...record.sourceRoots.map((target, index) => [`src${index}`, { target, type: '2' }]),
    ...record.libraryPaths.map((target, index) => [`lib${index}${
      fs.statSync(target).isFile() ? path.extname(target).toLowerCase() : ''}`,
    { target, type: fs.statSync(target).isFile() ? '1' : '2' }])
  ]);
  if (!links || links.children.length !== expected.size) return false;
  for (const link of links.children) {
    if (link.name !== 'link' || Object.keys(link.attributes).length ||
        link.children.length !== 3 || link.children.some(child =>
          !['name', 'type', 'locationURI', 'location'].includes(child.name))) return false;
    const name = eclipseChild(link, 'name')?.text.trim();
    const wanted = expected.get(name);
    if (!wanted || eclipseChild(link, 'type')?.text.trim() !== wanted.type ||
        !same(linkedDestination(link), fs.realpathSync.native(wanted.target))) return false;
    expected.delete(name);
  }
  if (expected.size) return false;
  const filtered = eclipseChild(description, 'filteredResources');
  if (filtered) {
    const filter = filtered.children.length === 1 ? filtered.children[0] : null;
    const matcher = eclipseChild(filter, 'matcher');
    if (filter?.name !== 'filter' || filter.children.length !== 4 ||
        !/^\d+$/.test(eclipseChild(filter, 'id')?.text.trim() || '') ||
        eclipseChild(filter, 'name')?.text.trim() ||
        eclipseChild(filter, 'type')?.text.trim() !== '30' ||
        matcher?.children.length !== 2 ||
        eclipseChild(matcher, 'id')?.text.trim() !== 'org.eclipse.core.resources.regexFilterMatcher' ||
        eclipseChild(matcher, 'arguments')?.text.trim() !==
          'node_modules|\\.git|__CREATED_BY_JAVA_LANGUAGE_SERVER__') return false;
  }
  const classpath = eclipseXml(classpathFile, 'classpath');
  const entries = classpath.children;
  if (Object.keys(classpath.attributes).length ||
      entries.length !== record.sourceRoots.length + record.libraryPaths.length + 2 ||
      entries.some(entry => entry.name !== 'classpathentry')) return false;
  for (const [index, entry] of entries.entries()) {
    const { kind, path: entryPath, ...extra } = entry.attributes;
    if (Object.keys(extra).length) return false;
    if (index < record.sourceRoots.length) {
      if (kind !== 'src' || entryPath !== `src${index}`) return false;
      if (Boolean(entry.children.length) !== (sourceRoles[index] === 'test source')) return false;
      const test = entry.children.length === 1 ? entry.children[0] : null;
      if (entry.children.length && (test?.name !== 'attributes' || test.children.length !== 1 ||
          test.children[0].name !== 'attribute' ||
          test.children[0].attributes.name !== 'test' ||
          test.children[0].attributes.value !== 'true' ||
          Object.keys(test.children[0].attributes).length !== 2)) return false;
    } else if (index < record.sourceRoots.length + record.libraryPaths.length) {
      const library = record.libraryPaths[index - record.sourceRoots.length];
      const name = `lib${index - record.sourceRoots.length}${
        fs.statSync(library).isFile() ? path.extname(library).toLowerCase() : ''}`;
      if (kind !== 'lib' || entryPath !== name || entry.children.length) return false;
    } else if (index === entries.length - 2) {
      if (kind !== 'con' || entryPath !== 'org.eclipse.jdt.launching.JRE_CONTAINER' ||
          entry.children.length) return false;
    } else if (kind !== 'output' || entryPath !== 'bin' || entry.children.length) return false;
  }
  return true;
}

function inspectEclipseIsolatedModel(record, storageRoot, workspaceRoots, checkDigests) {
  try {
    if (record?.version !== 1 || record.mode !== 'isolated' || typeof record.root !== 'string' ||
        !Array.isArray(workspaceRoots) || workspaceRoots.length !== 1 ||
        !same(record.root, fs.realpathSync.native(workspaceRoots[0])) ||
        !Array.isArray(record.sourceRoots) || !Array.isArray(record.libraryPaths)) return false;
    const root = fs.realpathSync.native(record.root);
    const original = fs.realpathSync.native(record.originalRoot);
    const project = fs.realpathSync.native(record.originalProject);
    if (!same(root, original) && !same(root, project)) return false;
    const storage = fs.realpathSync.native(storageRoot);
    const shadow = fs.realpathSync.native(record.shadowRoot);
    const shadowProject = fs.realpathSync.native(record.projectRoot);
    if (!inside(storage, shadow) || !inside(shadow, shadowProject) ||
        same(original, shadow) || inside(original, shadow) || inside(shadow, original)) return false;
    for (const [name, expected] of [['.project', record.shadowProjectSha256],
      ['.classpath', record.shadowClasspathSha256]]) {
      const file = path.join(shadowProject, name);
      const stat = fs.lstatSync(file);
      if (!stat.isFile() || stat.size > 1024 * 1024 ||
          !same(fs.realpathSync.native(file), file) ||
          typeof expected !== 'string' || !/^[a-f0-9]{64}$/.test(expected)) return null;
    }
    const review = reviewEclipseWorkspace(original);
    const relative = path.relative(original, project);
    const plan = reviewEclipseIsolatedModel(review, relative);
    if (![review.reviewId, review.textReviewId].includes(record.reviewId) ||
        !same(plan.project.root, project) ||
        record.projectName !== 'rb-eclipse-' + crypto.createHash('sha256')
          .update(project + '\0' + record.reviewId).digest('hex').slice(0, 16)) return null;
    const sourceRoots = plan.project.sourceRoots.map(item => path.join(project, ...item.relative.split('/')));
    const libraries = plan.project.libraries.map(item => path.join(project, ...item.relative.split('/')));
    if (sourceRoots.length !== record.sourceRoots.length || libraries.length !== record.libraryPaths.length ||
        !sourceRoots.every((item, index) => same(item, record.sourceRoots[index])) ||
        !libraries.every((item, index) => same(item, record.libraryPaths[index])) ||
        !shadowContractMatches(record, path.join(shadowProject, '.project'),
          path.join(shadowProject, '.classpath'),
          plan.project.sourceRoots.map(item => item.role))) return null;
    const digests = Object.fromEntries([['.project', 'shadowProjectSha256'],
      ['.classpath', 'shadowClasspathSha256']].map(([name, key]) => [key,
      crypto.createHash('sha256').update(fs.readFileSync(path.join(shadowProject, name))).digest('hex')]));
    if (checkDigests && Object.entries(digests).some(([key, value]) => record[key] !== value)) return null;
    return digests;
  } catch { return null; }
}

function validEclipseIsolatedModel(record, storageRoot, workspaceRoots) {
  return Boolean(inspectEclipseIsolatedModel(record, storageRoot, workspaceRoots, true));
}

function refreshEclipseIsolatedModelDigests(record, storageRoot, workspaceRoots) {
  const digests = inspectEclipseIsolatedModel(record, storageRoot, workspaceRoots, false);
  if (!digests) throw Error('The isolated Eclipse model changed outside its reviewed source and library contract.');
  return { ...record, ...digests };
}

module.exports = { reviewEclipseIsolatedModel, createEclipseIsolatedModel,
  hasEclipseMetadata, inspectEclipseMetadata, validEclipseIsolatedModel, refreshEclipseIsolatedModelDigests,
  jdtMetadataKey, beginJdtGeneratedMetadata, completeJdtGeneratedMetadata,
  validJdtGeneratedMetadata, refreshJdtGeneratedMetadata,
  reviewSettingsOnlyMaven, createSettingsOnlyMavenBackup,
  validSettingsOnlyMavenBackup };
