'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { SaxesParser } = require('saxes');
const { reviewImlModule } = require('./existing-iml-module');

const digest = value => createHash('sha256').update(value).digest('hex');
const same = (a, b) => path.normalize(a).toLowerCase() === path.normalize(b).toLowerCase();
const xml = value => String(value).replace(/[&<>"']/g, character =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[character]);

function xmlTree(content, rootName) {
  if (Buffer.byteLength(content) > 256 * 1024 || content.includes('\ufffd') ||
      /<!\s*(?:DOCTYPE|ENTITY)/iu.test(content)) throw Error('The generated Java metadata is unsupported.');
  const parser = new SaxesParser(), stack = [];
  let root, nodes = 0;
  parser.on('opentag', tag => {
    if (++nodes > 256 || stack.length > 16) throw Error('The Java metadata exceeds the review limit.');
    const node = { name: tag.name, attributes: Object.fromEntries(
      Object.entries(tag.attributes).sort(([a], [b]) => a.localeCompare(b))), text: '', children: [] };
    if (stack.length) stack.at(-1).children.push(node);
    else if (root) throw Error('The Java metadata has multiple roots.');
    else root = node;
    stack.push(node);
  });
  parser.on('text', value => { if (stack.length) stack.at(-1).text += value; });
  parser.on('comment', () => { throw Error('The Java metadata contains an unreviewed comment.'); });
  parser.on('cdata', () => { throw Error('The Java metadata contains unsupported CDATA.'); });
  parser.on('closetag', () => { stack.at(-1).text = stack.at(-1).text.trim(); stack.pop(); });
  parser.write(content).close();
  if (root?.name !== rootName) throw Error('The Java metadata has an unexpected root.');
  return root;
}

function generatedFile(file) {
  const stat = fs.lstatSync(file);
  if (!stat.isFile() || stat.isSymbolicLink() || stat.size > 256 * 1024 ||
      !same(file, fs.realpathSync.native(file))) throw Error('Generated Java metadata is no longer a physical file.');
  return fs.readFileSync(file, 'utf8');
}

function generatedMetadataState(plan) {
  const project = generatedFile(path.join(plan.root, '.project'));
  const classpath = generatedFile(path.join(plan.root, '.classpath'));
  const current = xmlTree(project, 'projectDescription');
  const expected = xmlTree(plan.projectXml, 'projectDescription');
  const filters = current.children.filter(child => child.name === 'filteredResources');
  if (filters.length > 1) throw Error('The generated Eclipse project filter changed.');
  if (filters.length) {
    const filter = filters[0].children[0];
    const value = name => filter?.children.find(child => child.name === name)?.text;
    const matcher = filter?.children.find(child => child.name === 'matcher');
    if (Object.keys(filters[0].attributes).length || filters[0].children.length !== 1 ||
        Object.keys(filter?.attributes || {}).length || filter?.children.length !== 4 ||
        filter.children.some(child => Object.keys(child.attributes).length) ||
        !['id', 'name', 'type', 'matcher'].every(name =>
          filter.children.filter(child => child.name === name).length === 1) ||
        !/^\d+$/.test(value('id') || '') || value('name') !== '' || value('type') !== '30' ||
        matcher?.children.length !== 2 || Object.keys(matcher.attributes).length ||
        matcher.children.some(child => Object.keys(child.attributes).length) ||
        !['id', 'arguments'].every(name => matcher.children.filter(child => child.name === name).length === 1) ||
        matcher.children.find(child => child.name === 'id')?.text !== 'org.eclipse.core.resources.regexFilterMatcher' ||
        matcher.children.find(child => child.name === 'arguments')?.text !==
          'node_modules|\\.git|__CREATED_BY_JAVA_LANGUAGE_SERVER__')
      throw Error('The generated Eclipse project filter changed.');
  }
  current.children = current.children.filter(child => child.name !== 'filteredResources');
  if (JSON.stringify(current) !== JSON.stringify(expected) ||
      JSON.stringify(xmlTree(classpath, 'classpath')) !== JSON.stringify(xmlTree(plan.classpathXml, 'classpath')))
    throw Error('The generated Eclipse project/classpath changed beyond JDT formatting.');
  return { projectHash: digest(project), classpathHash: digest(classpath) };
}

function eclipseName(project) {
  if (project.tool !== 'eclipse' || !project.natures?.includes('org.eclipse.jdt.core.javanature'))
    throw Error('An .iml module dependency currently requires an observed plain Eclipse Java project.');
  const file = path.join(project.root, '.project'), stat = fs.lstatSync(file);
  if (!stat.isFile() || stat.isSymbolicLink() || stat.size > 128 * 1024)
    throw Error('The referenced Java project has no bounded Eclipse descriptor.');
  const content = fs.readFileSync(file, 'utf8');
  if (/<!\s*(?:DOCTYPE|ENTITY)/iu.test(content)) throw Error('The referenced project has unsupported XML entities.');
  const parser = new SaxesParser(), stack = [];
  let name;
  parser.on('opentag', tag => stack.push(tag.name));
  parser.on('text', value => {
    if (stack.length === 2 && stack[0] === 'projectDescription' && stack[1] === 'name')
      name = (name || '') + value;
  });
  parser.on('closetag', () => stack.pop());
  parser.write(content).close();
  if (!name || name.length > 120) throw Error('The referenced Eclipse project has no usable name.');
  return name;
}

function planImlJdtBridge(descriptor, projects, configuredJdks = []) {
  const checked = reviewImlModule(descriptor.file);
  if (checked.descriptorHash !== descriptor.descriptorHash)
    throw Error('The .iml changed after review. Open it again.');
  const root = checked.directory;
  if (projects.some(project => {
    try { return eclipseName(project).toLowerCase() === checked.name.toLowerCase(); }
    catch { return false; }
  })) throw Error('An observed Java project already uses this .iml module name.');
  if (fs.existsSync(path.join(root, '.project')) || fs.existsSync(path.join(root, '.classpath')))
    throw Error('This module directory already has Eclipse project metadata. Review its existing model separately.');
  if (['pom.xml', 'build.gradle', 'build.gradle.kts'].some(name => fs.existsSync(path.join(root, name))))
    throw Error('This module has a build descriptor. Import that build model instead of replacing it with an .iml bridge.');
  if (!checked.sourceRoots.length) throw Error('This .iml has no Java source root for the Java engine to index.');
  if (checked.sourceRoots.some(source => same(source.path, root)))
    throw Error('A module-wide source root would overlap Java output. Review a separate source directory.');
  const dependencies = checked.dependencies.map(name => {
    const matches = projects.filter(project => {
      try { return eclipseName(project) === name; } catch { return false; }
    });
    if (matches.length !== 1 || same(matches[0].root, root))
      throw Error(`The .iml dependency ${name} is not one uniquely observed plain Java module.`);
    return { name, root: matches[0].root };
  });
  if (checked.sdk !== 'inherited') {
    if (typeof checked.sdk !== 'string' || !configuredJdks.some(jdk => jdk.name === checked.sdk &&
        typeof jdk.path === 'string' && fs.existsSync(jdk.path)))
      throw Error('The SDK that the .iml names is not among the JDKs of Project Structure.');
  }
  const output = '.rocketbrain-jdt-out';
  if (fs.existsSync(path.join(root, output)))
    throw Error('The module already has a Rocketbrain Java output directory. Review it before import.');
  const projectXml = ['<?xml version="1.0" encoding="UTF-8"?>', '<projectDescription>',
    `  <name>${xml(checked.name)}</name>`,
    '  <comment>Rocketbrain imported IntelliJ module</comment>',
    '  <projects></projects>',
    '  <buildSpec><buildCommand><name>org.eclipse.jdt.core.javabuilder</name><arguments></arguments></buildCommand></buildSpec>',
    '  <natures><nature>org.eclipse.jdt.core.javanature</nature></natures>',
    '</projectDescription>', ''].join('\n');
  const classpathXml = ['<?xml version="1.0" encoding="UTF-8"?>', '<classpath>',
    ...checked.sourceRoots.map(source => {
      const relative = path.relative(root, source.path).split(path.sep).join('/');
      return `  <classpathentry kind="src" path="${xml(relative)}">${source.scope === 'test'
        ? '<attributes><attribute name="test" value="true"/></attributes>' : ''}</classpathentry>`;
    }),
    ...dependencies.map(item => `  <classpathentry kind="src" path="/${xml(item.name)}"/>`),
    ...checked.libraries.map(library =>
      `  <classpathentry kind="lib" path="${xml(path.relative(root, library).split(path.sep).join('/'))}"/>`),
    `  <classpathentry kind="con" path="org.eclipse.jdt.launching.JRE_CONTAINER${
      checked.sdk === 'inherited' ? '' : '/org.eclipse.jdt.internal.debug.ui.launcher.StandardVMType/' + xml(checked.sdk)}"/>`,
    `  <classpathentry kind="output" path="${output}"/>`, '</classpath>', ''].join('\n');
  return { descriptor: checked, root, projects, configuredJdks, dependencies, projectXml, classpathXml,
    projectHash: digest(projectXml), classpathHash: digest(classpathXml) };
}

function createImlJdtBridge(plan) {
  const fresh = planImlJdtBridge(plan.descriptor, plan.projects, plan.configuredJdks);
  if (fresh.projectHash !== plan.projectHash || fresh.classpathHash !== plan.classpathHash)
    throw Error('The .iml or referenced Java module changed after review.');
  const projectFile = path.join(plan.root, '.project');
  const classpathFile = path.join(plan.root, '.classpath');
  fs.writeFileSync(projectFile, plan.projectXml, { flag: 'wx' });
  try { fs.writeFileSync(classpathFile, plan.classpathXml, { flag: 'wx' }); }
  catch (error) {
    if (digest(fs.readFileSync(projectFile)) === plan.projectHash) fs.unlinkSync(projectFile);
    throw error;
  }
  return { projectFile, classpathFile };
}

function rollbackImlJdtBridge(plan) {
  const removed = [], changed = [];
  let recognized = false;
  try { generatedMetadataState(plan); recognized = true; }
  catch { /* Another writer may have changed one or both generated files. */ }
  for (const [file, expected] of [[path.join(plan.root, '.classpath'), plan.classpathHash],
    [path.join(plan.root, '.project'), plan.projectHash]]) {
    if (!fs.existsSync(file)) continue;
    const stat = fs.lstatSync(file);
    if (!stat.isFile() || stat.isSymbolicLink() ||
        !recognized && digest(fs.readFileSync(file)) !== expected) {
      changed.push(file);
      continue;
    }
    fs.unlinkSync(file);
    removed.push(file);
  }
  return { removed, changed };
}

function observedImlJdtBridge(plan, projects) {
  const imported = projects.find(project => same(project.root, plan.root) &&
    project.tool === 'eclipse' && project.natures?.includes('org.eclipse.jdt.core.javanature'));
  if (!imported || !plan.descriptor.sourceRoots.every(source =>
    imported.sourceRoots?.some(root => !root.unavailable && same(root.path, source.path))) ||
    !plan.descriptor.libraries.every(library => imported.libraries?.some(entry =>
      !entry.unavailable && typeof entry.path === 'string' && same(entry.path, library))) ||
    !plan.dependencies.every(dependency => imported.libraries?.some(entry =>
      !entry.unavailable && typeof entry.path === 'string' &&
      (same(entry.path, dependency.root) || entry.path.toLowerCase().startsWith(
        dependency.root.toLowerCase() + path.sep)))) ||
    plan.descriptor.sdk !== 'inherited' && !plan.configuredJdks.some(jdk =>
      jdk.name === plan.descriptor.sdk && typeof imported.jdk === 'string' && same(jdk.path, imported.jdk))) return null;
  return imported;
}

module.exports = { planImlJdtBridge, createImlJdtBridge, generatedMetadataState, rollbackImlJdtBridge,
  observedImlJdtBridge };
