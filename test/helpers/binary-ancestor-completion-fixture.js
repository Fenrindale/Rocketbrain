'use strict';

const fs=require('node:fs');
const path=require('node:path');
const {execFileSync}=require('node:child_process');

const packageName='fixture.binary.api';
const receiverPackage='fixture.binary.repo';
const callerPackage='fixture.binary.app';
const grandparent='BinaryGrandparent';
const middle='BinaryMiddle';
const receiver='BinaryReceiver';
const consumer='BinaryConsumerShortcut.java';
const binaryName='rocketbrain-binary-ancestor.jar';
const method='binaryExactMethod';
const field='binaryFieldHidden';
const methodCall='receiver.binaryEx(7)';
const fieldAccess='receiver.binaryFi';
const caller=[
  'package '+callerPackage+';',
  'import '+receiverPackage+'.'+receiver+';',
  'public class BinaryConsumerShortcut {',
  '    int call('+receiver+' receiver) { return '+methodCall+'; }',
  '    int read('+receiver+' receiver) { return '+fieldAccess+'; }',
  '}', ''
].join('\n');

function javaTool(javaHome,name,args) {
  const executable=path.join(javaHome,'bin',name+(process.platform==='win32'?'.exe':''));
  return execFileSync(executable,args,{encoding:'utf8',windowsHide:true,timeout:30000});
}

function seedBinaryAncestor(project,javaHome,{spring=false}={}) {
  const sourceRoot=path.join(project,'src','main','java');
  const callerFile=path.join(sourceRoot,...callerPackage.split('.'),consumer);
  const samePackageFile=path.join(sourceRoot,...packageName.split('.'),'SamePackageCompletion.java');
  const fixtureWork=path.join(project,'target','binary-fixture');
  const jar=path.join(project,'lib',binaryName);
  const archived=path.join(fixtureWork,...packageName.split('.'));
  const classes=path.join(fixtureWork,'classes');
  const parentFile=path.join(archived,grandparent+'.java'),middleFile=path.join(archived,middle+'.java');
  for (const directory of [archived,classes,path.dirname(jar),path.dirname(callerFile),path.dirname(samePackageFile)]) {
    fs.mkdirSync(directory,{recursive:true});
  }
  const parentSource=[
    'package '+packageName+';',
    'public class '+grandparent+' {',
    '    public int binaryExactVisible(int n) { return n; }',
    '    protected int '+method+'(int n) { return n*2; }',
    '    private int binaryExactPrivate(int n) { return n; }',
    '    protected static int binaryExactStatic(int n) { return n; }',
    '    protected int binaryExactShadowed(int n) { return n; }',
    '    protected int '+field+';',
    '    public int binaryFieldVisible;',
    '}', ''
  ].join('\n');
  fs.writeFileSync(parentFile,parentSource,{flag:'wx'});
  fs.writeFileSync(middleFile,[
    'package '+packageName+';', 'public class '+middle+' extends '+grandparent+' {',
    '    @Override public int binaryExactShadowed(int n) { return n; }',
    '}', ''
  ].join('\n'),{flag:'wx'});
  javaTool(javaHome,'javac',['-g','-proc:none','-d',classes,parentFile,middleFile]);
  javaTool(javaHome,'jar',['--create','--file',jar,'-C',classes,'.']);

  const productionReceiver=path.join(sourceRoot,...receiverPackage.split('.'),receiver+'.java');
  fs.mkdirSync(path.dirname(productionReceiver),{recursive:true});
  fs.writeFileSync(productionReceiver,'package '+receiverPackage+';\npublic class '+receiver+' extends '+
    packageName+'.'+middle+' {}\n',{flag:'wx'});
  const source=spring?caller.replace('public class','@org.springframework.stereotype.Component\npublic class'):caller;
  fs.writeFileSync(callerFile,source,{flag:'wx'});
  const samePackageSource='package '+packageName+';\nimport '+receiverPackage+'.'+receiver+';\n'+
    'public class SamePackageCompletion { int read('+receiver+' receiver) { return '+methodCall+'; } }\n';
  fs.writeFileSync(samePackageFile,samePackageSource,{flag:'wx'});
  const pomFile=path.join(project,'pom.xml'),pom=fs.readFileSync(pomFile,'utf8');
  const dependencies='<dependencies><dependency><groupId>fixture.binary</groupId><artifactId>ancestor</artifactId>'+
    '<version>1</version><scope>system</scope><systemPath>${project.basedir}/lib/'+binaryName+'</systemPath></dependency>'+
    (spring?'<dependency><groupId>org.springframework</groupId><artifactId>spring-context</artifactId>'+
      '<version>7.0.10</version></dependency>':'')+'</dependencies>';
  if (!/<\/project>\s*$/u.test(pom)||/<dependencies[>\s]/u.test(pom)) throw Error('Use the empty owned Maven fixture POM.');
  fs.writeFileSync(pomFile,pom.replace(/<\/project>\s*$/u,dependencies+'\n</project>\n'));
  return {sourceRoot,source,callerFile,samePackageFile,samePackageSource,productionReceiver,jar,parentFile,parentSource,classes};
}

module.exports={seedBinaryAncestor,javaTool,packageName,grandparent,consumer,method,field,methodCall,fieldAccess};
