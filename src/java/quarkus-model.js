'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { parseJavaFile,literal,rangeAt } = require('../spring/java');
const { parseProperties } = require('../spring/configuration');
const { mavenTasks } = require('./workbench-tasks');
const { fail,inside,cancelled,buildFingerprint } = require('./workbench-model');
const { analyzeConfigMappings,profileFile,KEY:PROPERTY,PROFILE } = require('./quarkus-config-mapping');
const { SAVED,readFolder,plainLines:normalized } = require('./framework-files');

const VERBS=['GET','POST','PUT','DELETE','PATCH','HEAD','OPTIONS'];
const CONFIG='org.eclipse.microprofile.config.inject.ConfigProperty';
const byName=(items,name) => items.find(item => item.name === name);
const MOST_FILE=512*1024, MOST_ENTRIES=10000;

function quarkusMavenProject(project) {
  if (project.tool !== 'maven') throw fail('Choose an imported Maven Quarkus application.');
  const candidates = mavenTasks(project).map(item =>
    /^((?:io\.quarkus\.platform|io\.quarkus):quarkus-maven-plugin:(3\.\d+\.\d+(?:\.\d+)?)):(?:build|generate-code|generate-code-tests|dev)$/.exec(item.name)
  ).filter(Boolean);
  const plugins=new Set(candidates.map(match => match[1]));
  if (plugins.size !== 1) throw fail('Observe one explicit Quarkus 3 Maven plugin coordinate in the module POM.');
  return {plugin:candidates[0][1],version:candidates[0][2],buildFingerprint:buildFingerprint(project.root),tool:'maven'};
}

const RELEASE=/^3\.\d+\.\d+(?:\.\d+)?$/u;
const QUARKUS_MARKER='io.quarkus';
function gradleSource(root,names) {
  const files=names.map(name=>path.join(root,name)).filter(file=>fs.existsSync(file));
  if(files.length>1)throw fail('Select one saved Gradle build or settings script.');
  if(!files.length)return '';
  const file=files[0], stat=fs.lstatSync(file);
  if(!stat.isFile()||stat.isSymbolicLink()||stat.size>512*1024||path.relative(file,fs.realpathSync(file)))
    throw fail('Read bounded physical Quarkus Gradle files.');
  return new TextDecoder('utf-8',{fatal:true}).decode(fs.readFileSync(file));
}

function quarkusPluginDeclarations(source,properties) {
  const visible=source.replace(/"""[\s\S]*?"""|'''[\s\S]*?'''|("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')|\/\*[\s\S]*?\*\/|\/\/[^\r\n]*/gu,
    (whole,quoted)=>quoted??whole.replace(/[^\r\n]/g,' '));
  const blocks=visible.matchAll(/(?:^|\n)[ \t]*plugins\s*\{((?:\$\{[A-Za-z0-9_.]+\}|[^{}])*)\}/gu);
  const declarations=[];
  for(const block of blocks)for(const line of block[1].split(/\r?\n/u)) {
    const match=/^\s*id\s*(?:\(\s*(['"])([^'"\\]*)\1\s*\)|(['"])([^'"\\]*)\3)(?:\s+version\s*(?:\(\s*(['"])([^'"\\]*)\5\s*\)|(['"])([^'"\\]*)\7))?\s*;?\s*$/u.exec(line);
    if(!match)continue;
    const resolve=value=>value?.replace(/^\$\{(quarkusPluginId|quarkusPluginVersion)\}$/u,(_value,key)=>properties[key]??'');
    if(resolve(match[2]??match[4])===QUARKUS_MARKER)declarations.push(resolve(match[6]??match[8]));
  }
  return declarations;
}

function quarkusGradleProject(project) {
  if(project.tool!=='gradle')throw fail('Choose an imported Gradle Quarkus application.');
  const properties=Object.create(null);
  for(const line of gradleSource(project.root,['gradle.properties']).split(/\r?\n/u)) {
    const item=/^\s*(quarkusPluginId|quarkusPluginVersion)\s*=\s*([A-Za-z0-9.]+)\s*$/u.exec(line);
    if(!item)continue;
    if(Object.hasOwn(properties,item[1]))throw fail('Observe one value for each Quarkus Gradle plugin property.');
    properties[item[1]]=item[2];
  }
  const applied=quarkusPluginDeclarations(gradleSource(project.root,['build.gradle','build.gradle.kts']),properties);
  const managed=quarkusPluginDeclarations(gradleSource(project.root,['settings.gradle','settings.gradle.kts']),properties);
  const version=applied[0]??managed[0];
  if(applied.length!==1||managed.length>1||!RELEASE.test(version??'')||
    (managed[0]!==undefined&&managed[0]!==version))
    throw fail('Observe one explicitly pinned Quarkus 3 Gradle plugin declaration.');
  return {plugin:QUARKUS_MARKER,version,buildFingerprint:buildFingerprint(project.root),tool:'gradle'};
}

function quarkusProject(project) {
  return project.tool==='gradle'?quarkusGradleProject(project):quarkusMavenProject(project);
}

function pathFragment(annotation) {
  const value = literal(annotation,'value',annotation ? undefined : '');
  return typeof value === 'string' && /^[A-Za-z0-9_{}./-]*$/.test(value) &&
    !value.split('/').some(part => part === '..' || part === '.') ? value : undefined;
}

function profileKey(text) {
  if (!text.startsWith('%')) return PROPERTY.test(text) ? {key:text,profile:''} : null;
  const dot=text.indexOf('.');
  const profile=text.slice(1,dot), key=text.slice(dot+1);
  return PROFILE.test(profile) && PROPERTY.test(key) ? {key,profile} : null;
}

// What is read from a file is kept with its object: who hands in the same objects again pays for the changed files alone.
const parsed=new WeakMap(), modelled=new WeakMap();
function parsedJava(source) {
  let entry=parsed.get(source);
  if (entry?.text!==source.text) {
    entry={text:source.text,file:parseJavaFile({...source,text:normalized(source.text)},{nestedTypes:true})};
    parsed.set(source,entry);
  }
  return entry.file;
}

/** What the sources say. A mapping leads from one file into others, so this belongs to all of them together. */
function modelSources(sources) {
  const files=sources.map(parsedJava), last=modelled.get(files[0]);
  if (last?.files.length===files.length&&last.files.every((file,index)=>file===files[index])) return last.model;
  const model=readSources(files);
  if (files.length) modelled.set(files[0],{files,model});
  return model;
}

function readSources(parsedFiles) {
  const {configuration,issues}=analyzeConfigMappings(parsedFiles),endpoints=[],templates=[];
  for (const file of parsedFiles) {
    const sourceOf = member => ({uri:file.uri,range:rangeAt(file.text,member.start,member.end)});
    const register = (member,annotated) => {
      const key=literal(annotated,'name');
      if (typeof key !== 'string' || !PROPERTY.test(key)) {
        issues.push({message:'MicroProfile ConfigProperty requires a literal name for navigation.',source:sourceOf(member)});
        return;
      }
      configuration.push({kind:'configProperty',key,type:member.type.raw,hasDefault:annotated.attributes.defaultValue!==undefined,
        source:sourceOf(member)});
    };
    for (const type of file.types) {
      for (const field of type.fields) {
        const property=byName(field.annotations,CONFIG);
        if (property) register(field,property);
        const location=byName(field.annotations,'io.quarkus.qute.Location'), name=literal(location,'value');
        if (location && field.type.name === 'io.quarkus.qute.Template' && typeof name === 'string' &&
            /^(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_-]+\.[A-Za-z0-9]+$/.test(name)) {
          templates.push({name,source:sourceOf(field)});
        }
      }
      const at=byName(type.annotations,'jakarta.ws.rs.Path');
      const base=pathFragment(at);
      for (const method of type.methods) {
        for (const parameter of method.parameters) {
          const property=byName(parameter.annotations,CONFIG);
          if (property) register(parameter,property);
        }
        const suffix=pathFragment(byName(method.annotations,'jakarta.ws.rs.Path'));
        const verb=VERBS.find(value => byName(method.annotations,'jakarta.ws.rs.'+value));
        if (!at || base===undefined || suffix===undefined || !verb) continue;
        endpoints.push({verb,path:('/'+base+'/'+suffix).replace(/\/{2,}/g,'/').replace(/\/$/,'') || '/',
          method:method.name,source:sourceOf(method)});
      }
    }
  }
  return {configuration:configuration.sort((a,b) => a.key.localeCompare(b.key)),endpoints,templates,issues};
}

function modelQuarkus(sources,properties) {
  const model=modelSources(sources), files=properties?(Array.isArray(properties)?properties:[properties]):[];
  const configured=[];
  for(const file of files)for(const item of parseProperties({...file,text:normalized(file.text)}).entries){
    const name=profileKey(item.key);
    if(name) configured.push({...name,profile:name.profile||file.profile||'',uri:item.uri,range:item.range});
    if(configured.length>10000)throw fail('Quarkus profile sources exceed their property count limit.');
  }
  return {...model,templates:model.templates.map(template=>({...template})),configured};
}

/** The settings, endpoints and templates of an application. `disk` gives its files where they are kept for the editor (framework-files.js). */
function inspectQuarkusProject(project,cancellation,disk=SAVED) {
  const root=project.root, model=disk.folder(root,'build '+project.tool,()=>quarkusProject(project));
  const base=path.join(root,'src/main/java'), propertiesFile=path.join(root,'src/main/resources/application.properties');
  const sources=[];
  let entries=0, size=0;
  function readPhysical(file) {
    const real=fs.realpathSync(file), stat=fs.lstatSync(file);
    if (!inside(root,real) || path.relative(file,real) || !stat.isFile() || stat.isSymbolicLink() || stat.size > MOST_FILE) {
      throw fail('Quarkus analysis uses bounded physical files inside the selected project.');
    }
    const data=fs.readFileSync(file);
    return {uri:pathToFileURL(file).href,text:new TextDecoder('utf-8',{fatal:true}).decode(data),bytes:data.length,profile:profileFile(path.basename(file))};
  }
  function counted(source) {
    if (source.bytes > MOST_FILE || (size+=source.bytes)>8*1024*1024) throw fail('Quarkus source inputs exceed their byte limit.');
    return source;
  }
  const sourceIn=file=>counted(disk.file(file,()=>readPhysical(file)));
  const entriesOf=directory=>disk.folder(directory,'entries',()=>readFolder(directory,MOST_ENTRIES+1));
  function walk(directory,depth) {
    const folder=entriesOf(directory);
    if (!folder) return;
    if (depth>32 || !folder.isPhysical) throw fail('Unsupported Quarkus source directory.');
    for (const item of folder.entries) {
      if (++entries>MOST_ENTRIES || cancelled(cancellation)) throw fail('Quarkus inspection exceeded its directory limit or was cancelled.');
      const file=path.join(directory,item.name);
      if (item.isSymbolicLink()) continue;
      if (item.isDirectory()) walk(file,depth+1);
      else if (item.isFile() && file.endsWith('.java')) {
        if (sources.length>=240) throw fail('Inspect at most 240 Quarkus Java sources.');
        sources.push(sourceIn(file));
      }
    }
  }
  walk(base,0);
  const resources=path.dirname(propertiesFile), properties=[], settings=entriesOf(resources);
  if (settings) {
    if(!settings.isPhysical)throw fail('Quarkus resources must be a physical project directory.');
    for(const item of settings.entries){
      if(++entries>MOST_ENTRIES||cancelled(cancellation))throw fail('Quarkus source inspection exceeded its directory limit or was cancelled.');
      if(profileFile(item.name)===null)continue;
      if(properties.length>=16)throw fail('Inspect at most 16 Quarkus application properties files.');
      properties.push(sourceIn(path.join(resources,item.name)));
    }
    properties.sort((left,right)=>left.profile.localeCompare(right.profile));
  }
  const report=modelQuarkus(sources,properties);
  for (const template of report.templates) {
    const file=path.join(root,'src/main/resources/templates',template.name);
    const source=disk.file(file,()=>fs.existsSync(file)?readPhysical(file):undefined);
    if (source) template.uri=counted(source).uri;
  }
  return {...model,...report,projectUri:project.uri,propertiesFile};
}

module.exports = { modelQuarkus,inspectQuarkusProject,quarkusMavenProject,quarkusGradleProject,quarkusProject,profileKey };
