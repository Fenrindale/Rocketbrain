'use strict';

const fs = require('node:fs');
const path = require('node:path');
const M = require('./workbench-model');
const {mavenTasks} = require('./workbench-tasks');
const {pomTree} = require('./dependency-builds');
const {librariesOf} = require('./workbench-source-layout');

const TOOLS = Object.freeze(['maven', 'gradle']);
const GONE = 'The folder of the project is gone.';

function descriptor(project, roots) {
  const names = project.tool === 'maven' ? ['pom.xml'] : ['build.gradle.kts', 'build.gradle'];
  const found = names.map(name => path.join(project.root,name)).filter(file => fs.existsSync(file));
  if (found.length > 1) throw M.fail('Choose one active Gradle build descriptor before reloading this project.');
  if (found.length) return M.workspacePath(found[0],roots,{directory:false});
  throw M.fail('The observed build descriptor is unavailable. Refresh the Java project model.');
}

function profiles(project, file) {
  if (project.tool !== 'maven') return [];
  const stat = fs.lstatSync(file);
  if (!stat.isFile() || stat.size > M.LIMITS.fileBytes) throw M.fail('Use a bounded regular Maven POM.');
  const tree = pomTree({path:file,text:fs.readFileSync(file,'utf8')});
  const profilesNode = tree.children.find(child => child.name === 'profiles' && child.namespace === tree.namespace);
  const records = profilesNode?.children.filter(child => child.name === 'profile' && child.namespace === tree.namespace) || [];
  if (records.length > 100) throw M.fail('Inspect at most 100 Maven profiles.');
  return records.map(profile => profile.children.find(child => child.name === 'id' && child.namespace === tree.namespace))
    .filter(Boolean).map(id => id.text.trim()).filter(value => /^[A-Za-z0-9_.-]{1,160}$/.test(value));
}

function existingTasks(workbench, project) {
  const groups = workbench.getTreeChildren(project.id);
  const tasks = groups.find(group => group.id === project.id + ':tasks');
  return tasks?.children?.filter(child => child.kind === 'task' && child.tool === project.tool) || [];
}

function buildWindowModel(tool, snapshot, workbench, roots, recent = []) {
  if (!TOOLS.includes(tool)) throw M.fail('Choose a Maven or Gradle tool window.');
  const nodes = new Map(), rootsOut = [];
  const add = (kind, id, label, project, parent, extra = {}) => {
    if (nodes.has(id)) throw M.fail('The build tool view found a duplicate node.');
    const node = {id,kind,label,tool,projectId:project.id,projectUri:project.uri,
      fingerprint:project.buildFingerprint,parentId:parent?.id,children:[],...extra};
    nodes.set(id,node);
    if (parent) parent.children.push(node); else rootsOut.push(node);
    return node;
  };
  for (const project of snapshot.projects.filter(item => item.tool === tool)) {
    const root = add('project',tool+':'+project.id,project.name,project,null,{root:project.root});
    let file;
    try {
      if (!fs.existsSync(project.root)) throw M.fail(GONE);
      M.workspacePath(project.root,roots);
      if (M.buildFingerprint(project.root) !== project.buildFingerprint) throw M.fail('Build files changed after Java project observation.');
      file = descriptor(project,roots);
    } catch (problem) {
      add('stale',root.id+':stale','Refresh the Java project model',project,root,{detail:problem.message});
      continue;
    }
    root.descriptor = file;
    const observed = existingTasks(workbench,project);
    if (tool === 'maven') {
      let available, declaredProfiles;
      try { available = observed.length ? observed : mavenTasks(project); declaredProfiles = profiles(project,file); }
      catch (problem) {
        add('stale',root.id+':unsupported','Maven POM needs review',project,root,{detail:problem.message});
        continue;
      }
      const lifecycle = add('group',root.id+':lifecycle','Lifecycle',project,root);
      const plugins = add('group',root.id+':plugins','Plugins',project,root);
      const seenTasks = new Set(), pluginGroups = new Map();
      for (const task of available) {
        const name = task.name;
        if (seenTasks.has(name)) continue;
        seenTasks.add(name);
        let parent = lifecycle;
        if (task.group !== 'Lifecycle') {
          const plugin = name.split(':').slice(0,-1).join(':') || 'Other goals';
          parent = pluginGroups.get(plugin);
          if (!parent) {
            parent = add('group',plugins.id+':'+plugin,plugin,project,plugins);
            pluginGroups.set(plugin,parent);
          }
        }
        add('task',parent.id+':'+name,parent === lifecycle ? name : name.split(':').at(-1),project,parent,
          {taskName:name,taskId:task.id || null,detail:task.description || task.provenance});
      }
      if (declaredProfiles.length) {
        const group = add('group',root.id+':profiles','Profiles',project,root);
        for (const name of new Set(declaredProfiles)) add('profile',group.id+':'+name,name,project,group);
      }
    } else {
      const configs = add('group',root.id+':recent','Run Configurations',project,root);
      for (const task of recent.filter(item => item.projectId === project.id).slice(-20).reverse()) {
        add('recent',configs.id+':'+task.name,task.name,project,configs,{taskName:task.name});
      }
      const tasks = add('group',root.id+':tasks','Tasks',project,root);
      if (!observed.length) add('loadTasks',tasks.id+':load','Load Gradle tasks',project,tasks);
      else {
        const groups = new Map();
        for (const task of observed) {
          const label = task.group || 'Other';
          let group = groups.get(label);
          if (!group) { group = add('group',tasks.id+':group:'+label,label,project,tasks); groups.set(label,group); }
          add('task',group.id+':'+task.name,task.name,project,group,
            {taskName:task.name,taskId:task.id,detail:task.description || task.provenance});
        }
      }
    }
    const dependencies = add('group',root.id+':dependencies','Dependencies',project,root);
    for (const library of librariesOf(project)) {
      add('library',dependencies.id+':'+library.id,library.name,project,dependencies,
        {detail:library.unavailable ? 'Unavailable classpath metadata' : library.kind,libraryPath:library.path});
    }
    if (!dependencies.children.length) add('empty',dependencies.id+':empty','No imported classpath entries',project,dependencies);
  }
  return {tool,roots:rootsOut,nodes};
}

module.exports = {TOOLS, GONE, descriptor, profiles, existingTasks, buildWindowModel};
