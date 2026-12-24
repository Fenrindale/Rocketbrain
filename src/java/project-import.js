'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { SaxesParser } = require('saxes');
const { LIMITS, buildFingerprint, fail, hash, local, gradleStaticReview,
  verifiedModuleGraph } = require('./workbench-model');

const descriptors = Object.freeze([
  { file: 'pom.xml', model: 'maven', label: 'Maven' },
  { file: 'build.gradle', model: 'gradle', label: 'Gradle (Groovy)' },
  { file: 'build.gradle.kts', model: 'gradle', label: 'Gradle (Kotlin)' },
  { file: '.project', model: 'eclipse', label: 'Eclipse project' }
]);
const suggested = Object.freeze([
  ['src/main/java', 'main source'], ['src/test/java', 'test source'],
  ['src/main/resources', 'main resources'], ['src/test/resources', 'test resources'],
  ['src/main/kotlin', 'main Kotlin source'], ['src/test/kotlin', 'test Kotlin source'],
  ['src/main/groovy', 'main Groovy source'], ['src/test/groovy', 'test Groovy source']
]);
const excludedSourceFolders = new Set(['.git', '.gradle', '.idea', '.metadata', 'node_modules',
  'target', 'build', 'out', 'bin', 'dist']);
const nestedBuildFiles = new Set(['pom.xml', 'build.gradle', 'build.gradle.kts',
  'settings.gradle', 'settings.gradle.kts', 'build.xml', 'build.sbt', '.project']);
const nestedModelNames = new Set(['pom.xml', 'build.gradle', 'build.gradle.kts']);
const NESTED_BUILD_LIMITS = Object.freeze({ depth: 8, entries: 20000, candidates: 512 });
const ECLIPSE_WORKSPACE_LIMITS = Object.freeze({ children: 256, projects: 30, entries: 256 });

const eclipseXml = (file, expectedRoot) => eclipseTree(fs.readFileSync(file, 'utf8'), expectedRoot);
function eclipseTree(contents, expectedRoot) {
  if (/<!\s*(?:DOCTYPE|ENTITY)/i.test(contents)) {
    throw fail('Eclipse project declarations with XML entities are outside this import review.');
  }
  const parser = new SaxesParser({ xmlns: true });
  const stack = [];
  let root;
  parser.on('opentag', tag => {
    if (stack.length > 24) throw fail('Eclipse project metadata nesting is too deep.');
    if (tag.uri) throw fail('Namespaced Eclipse project metadata is outside this import review.');
    const node = { name: tag.local, text: '', attributes: Object.fromEntries(
      Object.entries(tag.attributes).map(([name, attribute]) => [name, attribute.value])), children: [] };
    if (stack.length) stack.at(-1).children.push(node);
    else if (root) throw fail('Eclipse project metadata has more than one root.');
    else root = node;
    stack.push(node);
  });
  parser.on('text', value => { if (stack.length) stack.at(-1).text += value; });
  parser.on('cdata', value => { if (stack.length) stack.at(-1).text += value; });
  parser.on('closetag', () => { stack.pop(); });
  parser.write(contents).close();
  if (root?.name !== expectedRoot) throw fail(`Expected Eclipse <${expectedRoot}> metadata.`);
  return root;
}

function eclipseChild(node, name) {
  const children = node?.children.filter(child => child.name === name) || [];
  if (children.length > 1) throw fail(`Duplicate Eclipse <${name}> metadata.`);
  return children[0];
}

// The filter that the Java engine writes into the .project of every project that it takes in.
function isEngineFilter(filter) {
  if (filter.name !== 'filter' || filter.children.length !== 4) return false;
  const matcher = eclipseChild(filter, 'matcher'), textOf = (node, name) => eclipseChild(node, name)?.text.trim();
  return /^\d+$/.test(textOf(filter, 'id') || '') && textOf(filter, 'name') === '' && textOf(filter, 'type') === '30' &&
    matcher?.children.length === 2 && textOf(matcher, 'id') === 'org.eclipse.core.resources.regexFilterMatcher' &&
    textOf(matcher, 'arguments') === 'node_modules|\\.git|__CREATED_BY_JAVA_LANGUAGE_SERVER__';
}
// The same for two .project files that say the same about the project. To add its filter the engine writes the whole file anew: with its own
// spaces, with elements that say nothing, and in its own order. That is no change of the reviewed project.
function descriptionDigest(contents) {
  const said = node => {
    const children = node.children.filter(child => !isEngineFilter(child)).map(said).filter(Boolean), text = node.text.trim();
    return children.length || text || Object.keys(node.attributes).length ? [node.name, node.attributes, text, children] : null;
  };
  try {
    const [, attributes, , children] = said(eclipseTree(contents, 'projectDescription'));
    return hash([attributes, children.sort((a, b) => a[0].localeCompare(b[0]))]);
  } catch { return hash(contents); }
}

function eclipsePath(root, relative, type) {
  if (typeof relative !== 'string' || !relative || relative.includes('\\') ||
      relative.includes('\0') || path.posix.isAbsolute(relative) ||
      /^[A-Za-z]:/.test(relative) || relative.split('/').some(part => part === '..' || part === '.')) {
    throw fail(`Review ${type} paths inside each Eclipse project.`);
  }
  const file = path.join(root, ...relative.split('/'));
  let cursor = root;
  for (const part of relative.split('/')) {
    cursor = path.join(cursor, part);
    const stat = fs.lstatSync(cursor);
    if (stat.isSymbolicLink()) throw fail(`Review physical ${type} paths inside each Eclipse project.`);
  }
  return file;
}

function eclipseProject(root, directory) {
  const file = regularDescriptor(directory, '.project');
  if (!file) return null;
  const classpath = regularDescriptor(directory, '.classpath');
  if (!classpath) throw fail('An Eclipse Java project needs its .classpath file.');
  const description = eclipseXml(file, 'projectDescription');
  const name = eclipseChild(description, 'name')?.text.trim();
  if (!name || name.length > 120 || /[\\/\x00-\x1f]/.test(name)) {
    throw fail('The Eclipse project name must be a local name of at most 120 characters.');
  }
  const natures = eclipseChild(description, 'natures')?.children
    .filter(child => child.name === 'nature').map(child => child.text.trim()) || [];
  if (!natures.includes('org.eclipse.jdt.core.javanature')) {
    throw fail('The Eclipse project does not declare a Java nature.');
  }
  const tree = eclipseXml(classpath, 'classpath');
  const entries = tree.children.filter(child => child.name === 'classpathentry');
  if (entries.length > ECLIPSE_WORKSPACE_LIMITS.entries) {
    throw fail('Review at most 256 Eclipse classpath entries per project.');
  }
  const sourceRoots = [], libraries = [], projectReferences = [], unsupported = [];
  for (const entry of entries) {
    const { kind, path: entryPath } = entry.attributes;
    if (kind === 'src' && /^\/[A-Za-z0-9_.-]+$/.test(entryPath || '')) {
      projectReferences.push(entryPath.slice(1));
    } else if (kind === 'src') {
      const relative = entryPath || '';
      const source = relative ? eclipsePath(directory, relative, 'source') : directory;
      if (!fs.lstatSync(source).isDirectory()) throw fail('An Eclipse source root is not a directory.');
      const test = entry.children.some(child => child.name === 'attributes' && child.children.some(attribute =>
        attribute.name === 'attribute' && attribute.attributes.name === 'test' &&
        attribute.attributes.value === 'true')) || /(^|\/)test(s)?(\/|$)/i.test(relative);
      sourceRoots.push({ relative: relative || '.', role: test ? 'test source' : 'main source' });
    } else if (kind === 'lib') {
      const library = eclipsePath(directory, entryPath, 'library');
      const stat = fs.lstatSync(library);
      if (!stat.isFile() && !stat.isDirectory()) throw fail('An Eclipse library is not a file or directory.');
      libraries.push({ relative: entryPath, kind: stat.isDirectory() ? 'directory' : 'file' });
    } else if (kind === 'con' && /^org\.eclipse\.jdt\.launching\.JRE_CONTAINER(?:\/|$)/.test(entryPath || '')) {
      // The selected JDK is resolved by the Java engine after the workspace opens.
    } else if (kind === 'output') {
      if (typeof entryPath !== 'string' || !entryPath || entryPath.includes('\\') ||
          entryPath.includes('\0') || path.posix.isAbsolute(entryPath) ||
          /^[A-Za-z]:/.test(entryPath) ||
          entryPath.split('/').some(part => part === '..' || part === '.')) {
        throw fail('Review output paths inside each Eclipse project.');
      }
    } else {
      unsupported.push({ kind: kind || '', path: entryPath || '' });
    }
  }
  const text = fs.readFileSync(file, 'utf8');
  return Object.freeze({ name, root: directory, relative: path.relative(root, directory),
    projectFile: file, classpathFile: classpath,
    projectDigest: descriptionDigest(text), textDigest: hash(text),
    classpathDigest: hash(fs.readFileSync(classpath, 'utf8')),
    sourceRoots: Object.freeze(sourceRoots), libraries: Object.freeze(libraries),
    projectReferences: Object.freeze(projectReferences), unsupported: Object.freeze(unsupported) });
}

function reviewEclipseWorkspace(selection) {
  const selected = path.resolve(local(selection));
  const stat = fs.lstatSync(selected);
  if (!stat.isDirectory() || stat.isSymbolicLink()) throw fail('Choose a physical Eclipse workspace directory.');
  const root = fs.realpathSync.native(selected);
  const ownProject = fs.existsSync(path.join(root, '.project'));
  const children = ownProject ? [] : fs.readdirSync(root, { withFileTypes: true });
  if (children.length > ECLIPSE_WORKSPACE_LIMITS.children) {
    throw fail('Review an Eclipse workspace with at most 256 immediate entries.');
  }
  const projects = [], problems = [];
  if (ownProject) {
    try { projects.push(eclipseProject(root, root)); }
    catch (error) { problems.push({ directory: '.', message: error.message }); }
  }
  for (const child of children.sort((a, b) => a.name.localeCompare(b.name))) {
    if (!child.isDirectory() || child.isSymbolicLink() || child.name === '.metadata') continue;
    const directory = path.join(root, child.name);
    try {
      const project = eclipseProject(root, directory);
      if (project) projects.push(project);
    } catch (error) {
      if (fs.existsSync(path.join(directory, '.project'))) {
        problems.push({ directory: child.name, message: error.message });
      } else throw error;
    }
    if (projects.length + problems.length > ECLIPSE_WORKSPACE_LIMITS.projects) {
      throw fail(`Review at most ${ECLIPSE_WORKSPACE_LIMITS.projects} Eclipse projects per workspace.`);
    }
  }
  const names = new Set();
  for (const project of projects) {
    if (names.has(project.name.toLowerCase())) {
      problems.push({ directory: project.relative, message: 'Duplicate Eclipse project name.' });
    }
    names.add(project.name.toLowerCase());
  }
  // JDT can import sibling Maven/Gradle projects while opening the workspace,
  // even when the user selects only Eclipse projects in our picker. Count the
  // direct build roots and statically declared members before Java starts.
  const modelRoots = new Set([...projects.map(project => project.root),
    ...problems.map(problem => path.join(root, problem.directory))]);
  const companionModels = [];
  for (const child of children) {
    if (!child.isDirectory() || child.isSymbolicLink() || excludedSourceFolders.has(child.name)) continue;
    const directory = path.join(root, child.name);
    for (const descriptor of descriptors.filter(item => item.model !== 'eclipse')) {
      const file = regularDescriptor(directory, descriptor.file);
      if (!file) continue;
      const graph = verifiedModuleGraph(directory, descriptor.model, [root]);
      modelRoots.add(directory);
      for (const member of graph?.members || []) modelRoots.add(member);
      companionModels.push([path.relative(root, file), hash(fs.readFileSync(file, 'utf8')),
        graph?.fingerprint || null]);
    }
  }
  if (projects.length && modelRoots.size > ECLIPSE_WORKSPACE_LIMITS.projects) {
    throw fail(`The Eclipse workspace declares more than ${ECLIPSE_WORKSPACE_LIMITS.projects} Java project roots across Eclipse, Maven and Gradle. Open a smaller workspace.`);
  }
  const idBy = digest => hash([root, projects.map(project => [project.relative, project.name,
    project[digest], project.classpathDigest, project.sourceRoots, project.libraries,
    project.projectReferences, project.unsupported]), problems, companionModels]);
  // Up to 0.493 a .project was known by its bytes, and the separate models that were made then still are.
  return Object.freeze({ root, projects: Object.freeze(projects), problems: Object.freeze(problems),
    observedModelRoots: modelRoots.size, reviewId: idBy('projectDigest'), textReviewId: idBy('textDigest') });
}

function verifyEclipseWorkspaceReview(review) {
  const current = reviewEclipseWorkspace(review.root);
  if (current.reviewId !== review.reviewId) throw fail('The Eclipse workspace changed. Review its projects again.');
  return current;
}

function reviewEclipseWorkspaceSelection(review, relativeNames) {
  const current = verifyEclipseWorkspaceReview(review);
  if (!Array.isArray(relativeNames) || !relativeNames.length ||
      relativeNames.length > current.projects.length ||
      new Set(relativeNames).size !== relativeNames.length) {
    throw fail('Select one or more reviewed Eclipse projects.');
  }
  const selected = relativeNames.map(relative => current.projects.find(project => project.relative === relative));
  if (selected.some(project => !project)) throw fail('An Eclipse project selection changed. Review the workspace again.');
  if (current.problems.some(problem => selected.some(project =>
    project.relative === problem.directory))) {
    throw fail('A selected Eclipse project has ambiguous metadata. Review the workspace again.');
  }
  const byName = new Set(selected.map(project => project.name));
  for (const project of selected) {
    if (project.unsupported.length) {
      throw fail(`${project.name} has unsupported Eclipse classpath entries: ` +
        project.unsupported.map(entry => entry.kind).join(', '));
    }
    const missing = project.projectReferences.filter(name => !byName.has(name));
    if (missing.length) {
      throw fail(`${project.name} references unselected Eclipse projects: ${missing.join(', ')}.`);
    }
    if (rootCandidates(project.root).some(item => item.model !== 'eclipse')) {
      throw fail(`${project.name} also has a Maven or Gradle build. Select its build model separately.`);
    }
  }
  return Object.freeze({ root: current.root, reviewId: current.reviewId,
    projects: Object.freeze(selected) });
}

function regularDescriptor(root, name) {
  const file = path.join(root, name);
  try {
    const stat = fs.lstatSync(file);
    if (!stat.isFile() || stat.isSymbolicLink() || stat.size > 1024 * 1024) {
      throw fail('Project build files must be regular local files no larger than 1 MiB.');
    }
    return file;
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
}

function rootCandidates(root) {
  return descriptors.flatMap(item => {
    const file = regularDescriptor(root, item.file);
    return file ? [{ ...item, path: file,
      digest: (item.model === 'eclipse' ? descriptionDigest : hash)(fs.readFileSync(file, 'utf8')),
      moduleGraph: verifiedModuleGraph(root, item.model, [root]),
      ...(item.model === 'gradle' && { moduleReview: gradleImportReview(root) }) }] : [];
  });
}

function gradleImportReview(root) {
  const review = gradleStaticReview(root, [root]);
  if (!review) return undefined;
  let sourceRootCount = 0;
  const members = review.members.map(member => {
    const relative = path.relative(root, member).split(path.sep).join('/');
    const sourceRoots = sourceCandidates(member).map(source => ({
      relative: path.posix.join(relative, source.relative),
      role: source.role, moduleRoot: relative
    }));
    sourceRootCount += sourceRoots.length;
    if (sourceRootCount > LIMITS.sourceRoots) {
      throw fail('Review at most 100 source roots across the Gradle modules.');
    }
    return Object.freeze({ root: member, relative,
      sourceRoots: Object.freeze(sourceRoots.map(source => Object.freeze(source))) });
  });
  return Object.freeze({ declaredCount: review.declaredCount,
    members: Object.freeze(members), missing: review.missing,
    unsupportedCount: review.unsupportedCount, complete: review.complete,
    sourceRootCount,
    fingerprint: hash([review.fingerprint, members.map(member => [member.root, member.sourceRoots])]) });
}

function reviewNestedBuilds(selection) {
  const selected = path.resolve(local(selection));
  const stat = fs.lstatSync(selected);
  if (!stat.isDirectory() || stat.isSymbolicLink()) throw fail('Choose a physical project directory.');
  const root = fs.realpathSync.native(selected);
  const pending = [{ directory: root, depth: 0 }];
  const candidates = [];
  let entries = 0, truncated = false;
  for (let cursor = 0; cursor < pending.length && !truncated; cursor++) {
    const { directory, depth } = pending[cursor];
    const children = fs.readdirSync(directory, { withFileTypes: true })
      .sort((left, right) => left.name.localeCompare(right.name));
    for (const child of children) {
      if (++entries > NESTED_BUILD_LIMITS.entries) { truncated = true; break; }
      if (child.isSymbolicLink()) continue;
      const file = path.join(directory, child.name);
      if (child.isDirectory()) {
        if (excludedSourceFolders.has(child.name) || child.name === 'src') continue;
        if (depth < NESTED_BUILD_LIMITS.depth) pending.push({ directory: file, depth: depth + 1 });
        else truncated = true;
      } else if (depth > 0 && child.isFile() && nestedModelNames.has(child.name)) {
        const descriptor = descriptors.find(item => item.file === child.name);
        const fileStat = fs.lstatSync(file);
        if (!fileStat.isFile() || fileStat.isSymbolicLink() || fileStat.size > 1024 * 1024) continue;
        candidates.push(Object.freeze({ ...descriptor, path: file, file: path.relative(root, file),
          digest: hash(fs.readFileSync(file)) }));
        if (candidates.length >= NESTED_BUILD_LIMITS.candidates) { truncated = true; break; }
      }
    }
  }
  candidates.sort((left, right) => left.file.localeCompare(right.file));
  return Object.freeze({ root, candidates: Object.freeze(candidates), truncated,
    fingerprint: hash([root, candidates.map(item => [item.file, item.digest]), truncated]) });
}

function sourceCandidates(root, includeNested = false) {
  const parents = [{ relative: '.', depth: 0 }], found = [];
  let entries = 0;
  for (let cursor = 0; cursor < parents.length; cursor++) {
    const parent = parents[cursor];
    const parentDirectory = path.join(root, parent.relative);
    if (fs.realpathSync.native(parentDirectory) !== parentDirectory) {
      throw fail('A reviewed source folder changed. Review the project again.');
    }
    for (const [relative, role] of suggested) {
      const file = path.join(root, parent.relative, ...relative.split('/'));
      try {
        const stat = fs.lstatSync(file);
        if (!stat.isDirectory() || stat.isSymbolicLink() ||
            fs.realpathSync.native(file) !== file) continue;
        found.push({ relative: parent.relative === '.' ? relative :
          path.posix.join(parent.relative.split(path.sep).join('/'), relative),
        role, moduleRoot: parent.relative.split(path.sep).join('/') });
        if (found.length > 16) throw fail('Review at most 16 source roots in this wizard.');
      } catch (error) {
        if (error.code === 'ENOENT') continue;
        throw error;
      }
    }
    if (!includeNested || parent.depth >= 2) continue;
    for (const child of fs.readdirSync(parentDirectory, { withFileTypes: true })
      .sort((left, right) => left.name.localeCompare(right.name))) {
      if (++entries > 20000) throw fail('Review at most 20000 source folder entries.');
      if (!child.isDirectory() || child.isSymbolicLink() || excludedSourceFolders.has(child.name) ||
          child.name === 'src' || child.name === 'lib' || child.name === 'libs') continue;
      parents.push({ relative: path.join(parent.relative, child.name), depth: parent.depth + 1 });
    }
  }
  return found;
}

function existingSourceEvidence(root) {
  const pending = [{ directory: root, depth: 0 }];
  let entries = 0, javaFiles = 0, triggerFile = null, nestedBuildFile = null;
  while (pending.length) {
    const { directory, depth } = pending.pop();
    if (depth > 32) throw fail('Review existing sources in a folder no deeper than 32 levels.');
    const handle = fs.opendirSync(directory), children = [];
    try {
      let child;
      while ((child = handle.readSync()) !== null) {
        if (++entries > 20000) throw fail('Review existing sources in a folder with at most 20000 entries.');
        children.push(child);
      }
    } finally {
      handle.closeSync();
    }
    children.sort((a, b) => a.name.localeCompare(b.name));
    for (const child of children) {
      if (child.isSymbolicLink()) continue;
      const file = path.join(directory, child.name);
      if (child.isDirectory()) {
        if (!excludedSourceFolders.has(child.name)) pending.push({ directory: file, depth: depth + 1 });
        continue;
      }
      if (!child.isFile()) continue;
      if (nestedBuildFiles.has(child.name)) nestedBuildFile ||= path.relative(root, file);
      if (!child.name.endsWith('.java')) continue;
      const stat = fs.lstatSync(file);
      if (!stat.isFile() || stat.isSymbolicLink() || stat.size > 1024 * 1024) continue;
      javaFiles++;
      triggerFile ||= file;
    }
  }
  return Object.freeze({ javaFiles, triggerFile,
    triggerDigest: triggerFile ? hash(fs.readFileSync(triggerFile, 'utf8')) : null,
    nestedBuildFile });
}

function netBeansAntProject(root, evidence) {
  if (!evidence?.triggerFile || evidence.nestedBuildFile !== 'build.xml') return false;
  try {
    const metadata = path.join(root, '.nbproject');
    const build = path.join(root, 'build.xml');
    const folder = fs.lstatSync(metadata), script = fs.lstatSync(build);
    return folder.isDirectory() && !folder.isSymbolicLink() &&
      fs.realpathSync.native(metadata) === metadata &&
      script.isFile() && !script.isSymbolicLink() && script.size <= 1024 * 1024;
  } catch { return false; }
}

function reviewProjectSelection(selection) {
  const selected = path.resolve(local(selection));
  const stat = fs.lstatSync(selected);
  if (stat.isSymbolicLink()) throw fail('Select a physical project directory or build file.');
  if (!stat.isDirectory() && !stat.isFile()) throw fail('Select a project directory or build file.');
  const chosenFile = stat.isFile() ? path.basename(selected) : null;
  if (chosenFile && !descriptors.some(item => item.file === chosenFile)) {
    throw fail('Select a Maven, Gradle or Eclipse project file, or its directory.');
  }
  const root = fs.realpathSync.native(stat.isDirectory() ? selected : path.dirname(selected));
  const available = rootCandidates(root);
  if (chosenFile && !available.some(item => item.file === chosenFile)) {
    throw fail('The selected project file changed while it was being reviewed.');
  }
  const existingSources = !available.length && !chosenFile ? existingSourceEvidence(root) : null;
  const netBeansAnt = !available.length && netBeansAntProject(root, existingSources);
  const sourceRoots = sourceCandidates(root, !available.length);
  if (netBeansAnt && !sourceRoots.some(item => item.relative === 'src' || item.relative.startsWith('src/'))) {
    const source = path.join(root, 'src');
    try {
      const stat = fs.lstatSync(source);
      if (stat.isDirectory() && !stat.isSymbolicLink() && fs.realpathSync.native(source) === source) {
        sourceRoots.push({ relative: 'src', role: 'main source', moduleRoot: '.' });
      }
    } catch (error) { if (error.code !== 'ENOENT') throw error; }
  }
  const fingerprint = buildFingerprint(root);
  const buildModels = available.filter(item => item.model !== 'eclipse');
  const selectedModels = chosenFile ? available.filter(item => item.file === chosenFile) : available;
  // JDT may create .project while importing an already-reviewed Maven or Gradle
  // project. Keep that generated descriptor out of the review identity, while
  // still offering pre-existing Eclipse metadata as an explicit model choice.
  const identityModels = chosenFile === '.project' || !buildModels.length ? selectedModels :
    selectedModels.filter(item => item.model !== 'eclipse');
  return Object.freeze({
    selected, root, name: path.basename(root),
    available: Object.freeze(selectedModels
      .map(item => Object.freeze(item))),
    ambiguous: selectedModels.length > 1 || Boolean(chosenFile === '.project' && buildModels.length),
    sourceRoots: Object.freeze(sourceRoots.map(item => Object.freeze(item))),
    existingSources,
    netBeansAnt,
    fingerprint,
    reviewId: hash([root, chosenFile, identityModels.map(item => [item.file, item.digest,
      item.moduleGraph?.fingerprint, item.moduleReview?.fingerprint]),
      sourceRoots, existingSources, netBeansAnt, fingerprint])
  });
}

function verifyProjectReview(review) {
  const now = reviewProjectSelection(review.selected);
  if (now.reviewId !== review.reviewId || now.root !== review.root) {
    throw fail('The project files or source directories changed. Review the project again.');
  }
  return now;
}

function reviewExistingSourcesConfiguration(review, input) {
  const current = verifyProjectReview(review);
  if (!input || typeof input !== 'object') throw fail('Choose the project name, location and source roots again.');
  const name = typeof input.name === 'string' ? input.name.trim() : '';
  if (!name || name.length > 120 || /[<>:"/\\|?*\x00-\x1f]/.test(name) || /^\.+$/.test(name) ||
      /[. ]$/.test(name) || /^(?:CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\..*)?$/i.test(name)) {
    throw fail('Use a project name of at most 120 characters without path separators or reserved characters.');
  }
  const location = input.location;
  if (typeof location !== 'string' || !location || location.length > 4096 ||
      location.includes('\0') || !path.isAbsolute(location)) {
    throw fail('Choose an absolute local project location.');
  }
  const resolvedLocation = path.resolve(location);
  const existing = fs.existsSync(resolvedLocation) ? fs.lstatSync(resolvedLocation) : null;
  if (existing && (existing.isSymbolicLink() || !existing.isDirectory())) {
    throw fail('Choose a physical project directory or a new location.');
  }
  const parent = existing ? resolvedLocation : path.dirname(resolvedLocation);
  const parentStat = fs.existsSync(parent) ? fs.lstatSync(parent) : null;
  if (!parentStat?.isDirectory() || parentStat.isSymbolicLink()) {
    throw fail('Choose a location with an existing physical parent directory.');
  }
  if (input.format !== 'directory' && input.format !== 'file') {
    throw fail('Choose a directory-based or file-based project format.');
  }
  const candidates = current.sourceRoots.length ? current.sourceRoots.map(item => item.relative) : ['.'];
  if (!Array.isArray(input.sourceRoots) || input.sourceRoots.length > candidates.length ||
      new Set(input.sourceRoots).size !== input.sourceRoots.length ||
      input.sourceRoots.some(item => typeof item !== 'string' || !candidates.includes(item))) {
    throw fail('Choose source roots from the reviewed project folders.');
  }
  for (const relative of input.sourceRoots) {
    const folder = path.resolve(current.root, relative);
    const stat = fs.lstatSync(folder);
    if (!stat.isDirectory() || stat.isSymbolicLink()) {
      throw fail('A selected source directory changed. Review the project again.');
    }
  }
  return Object.freeze({ reviewId: current.reviewId, root: current.root, name,
    location: resolvedLocation, format: input.format,
    sourceRoots: Object.freeze([...input.sourceRoots]), nextStep: 'libraries' });
}

module.exports = { reviewProjectSelection, verifyProjectReview, reviewNestedBuilds,
  reviewExistingSourcesConfiguration, reviewEclipseWorkspace, verifyEclipseWorkspaceReview,
  reviewEclipseWorkspaceSelection, eclipseXml, eclipseChild, descriptionDigest };
