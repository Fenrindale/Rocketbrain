'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),{SaxesParser}=require('saxes');
const M=require('./workbench-model'),{independentJavaExecutable}=require('./debug-runtime');
const {execute:executeProcess}=require('./testing/provision');
// As the Maven window of IntelliJ IDEA lists them (maven-window.js knows the basic ones).
const PHASES=['clean','validate','generate-sources','process-sources','generate-resources','process-resources','compile','process-classes','generate-test-sources','process-test-sources',
  'generate-test-resources','process-test-resources','test-compile','process-test-classes','test','prepare-package','package','pre-integration-test','integration-test','post-integration-test','verify','install','site','deploy'];
const gradle = require('./gradle-task-catalog');
const {mavenExecutionArgument}=require('./maven-source-execution');
function taskName(value,tool){if(typeof value!=='string'||value.length>256||!(tool==='gradle'?/^:?[A-Za-z0-9_.-]+(?::[A-Za-z0-9_.-]+)*$/:/^[A-Za-z0-9_.-]+(?::[A-Za-z0-9_.-]+){0,3}$/).test(value))throw M.fail('The discovered build task has an unsupported name.');return value;}
function mavenTasks(project){const file=path.join(project.root,'pom.xml'),st=fs.lstatSync(file);if(!st.isFile()||st.isSymbolicLink()||st.size>M.LIMITS.fileBytes)throw M.fail('Use a bounded regular Maven POM.');const source=fs.readFileSync(file,'utf8');if(/<!DOCTYPE|<!ENTITY/i.test(source))throw M.fail('POM entity/DTD declarations are unsupported.');const stack=[],plugins=[];let plugin,property=null;const properties={};const parser=new SaxesParser({xmlns:false});parser.on('opentag',tag=>{stack.push(tag.name);if(stack.slice(-3).join('/')==='build/plugins/plugin'){plugin={groupId:'',goals:[]};plugins.push(plugin);}if(stack.length===3&&stack[1]==='properties'){property=tag.name;properties[property]='';}});parser.on('text',text=>{if(property)properties[property]+=text;if(plugin){const name=stack.at(-1);if(['groupId','artifactId','version'].includes(name)&&stack.at(-2)==='plugin')plugin[name]=(plugin[name]||'')+text;else if(name==='goal'&&stack.slice(-3).join('/')==='execution/goals/goal')plugin.goal=(plugin.goal||'')+text;}});parser.on('closetag',()=>{if(plugin&&stack.at(-1)==='goal'&&plugin.goal!==undefined){plugin.goals.push(plugin.goal.trim());delete plugin.goal;}if(stack.at(-1)==='plugin')plugin=null;if(stack.at(-1)===property)property=null;stack.pop();});parser.write(source).close();const resolve=text=>String(text||'').trim().replace(/\$\{([^}]+)\}/g,(_all,name)=>properties[name]?.trim()??'${'+name+'}'),out=PHASES.map(name=>({name,group:'Lifecycle',description:'Standard Maven lifecycle phase',provenance:'maven-standard-phase'}));for(const p of plugins){const coordinate=[resolve(p.groupId)||'org.apache.maven.plugins',resolve(p.artifactId),resolve(p.version)];if(coordinate.some(v=>!v||v.includes('${')))continue;for(const goal of p.goals){const name=coordinate.concat(goal).join(':');try{taskName(name,'maven');}catch{continue;}out.push({name,group:'Declared plugin goals',description:'Declared in this POM; inherited profiles/plugins are not enumerated',provenance:'pom-declared-goal'});}}return out;}
function buildSpec(project,tools,names,{discovery,output,initFile,includeJavafxImages,declaredMavenExecution=false,times}={}){if(tools.mavenRunnerJavaHome!==undefined&&typeof tools.mavenRunnerJavaHome!=='string')throw M.fail('Maven runner JRE must be an absolute JDK path.');const runnerJdk=project.tool==='maven'?tools.mavenRunnerJavaHome?.trim():'';const jdk=runnerJdk||tools.javaHome||project.jdk;if(!jdk)throw M.fail('Configure an independent project JDK before running build tasks.');let command=independentJavaExecutable(path.join(jdk,'bin',process.platform==='win32'?'java.exe':'java'));const env={...process.env,JAVA_HOME:path.dirname(path.dirname(command))};for(const k of ['JAVA_TOOL_OPTIONS','JDK_JAVA_OPTIONS','_JAVA_OPTIONS'])delete env[k];let args;
 if(declaredMavenExecution&&(project.tool!=='maven'||names.length!==1||!mavenExecutionArgument(names[0])))throw M.fail('Choose one exact reviewed Maven execution goal.');
 if(project.tool==='gradle'){if(!tools.gradleHome||!path.isAbsolute(tools.gradleHome))throw M.fail('Set rocketbrain.java.gradleHome to an independent Gradle distribution.');const home=fs.realpathSync(tools.gradleHome),lib=path.join(home,'lib'),launchers=fs.readdirSync(lib).filter(n=>/^gradle-launcher-[\d.]+\.jar$/.test(n));if(launchers.length!==1)throw M.fail('The configured Gradle distribution has no unique launcher.');args=['-Dorg.gradle.java.home='+path.dirname(path.dirname(command)),...(discovery?['-D'+gradle.specification+'='+output,...(includeJavafxImages===true?['-D'+gradle.javafxImagesSpecification+'=true']:[])]:[]),'-cp',path.join(lib,launchers[0]),'org.gradle.launcher.GradleMain','--no-daemon','--console=plain','--max-workers=2',...(times&&!discovery?times(/^gradle-launcher-([\d.]+)\.jar$/.exec(launchers[0])[1]):[]),...(discovery?['--no-configuration-cache','--init-script',initFile]:[]),...names.map(n=>taskName(n,'gradle'))];}
 else if(project.tool==='maven'){
  const distribution=tools.mavenDistribution||'local';
  if(!['local','wrapper'].includes(distribution))throw M.fail('Choose a supported Maven build distribution.');
  const goals=declaredMavenExecution?names:names.map(n=>taskName(n,'maven'));
  const wrapperArgs=['--batch-mode','--no-transfer-progress',...goals];
  if(distribution==='wrapper'){
   const wrapper=path.join(project.root,process.platform==='win32'?'mvnw.cmd':'mvnw');
   const properties=path.join(project.root,'.mvn','wrapper','maven-wrapper.properties');
   for(const [file,label] of [[wrapper,'Maven wrapper script'],[properties,'Maven wrapper properties']]){
    const stat=fs.lstatSync(file,{throwIfNoEntry:false});
    if(!stat?.isFile()||stat.isSymbolicLink()||stat.size>64*1024)throw M.fail(`The project needs a physical ${label} before running wrapper build tasks.`);
   }
   if(process.platform==='win32'){
    command=path.win32.join(process.env.SystemRoot||'C:\\Windows','System32','WindowsPowerShell','v1.0','powershell.exe');
    if(!fs.statSync(command,{throwIfNoEntry:false})?.isFile())throw M.fail('Windows PowerShell is unavailable for the Maven wrapper.');
    const payload=Buffer.from(JSON.stringify({wrapper,args:wrapperArgs}),'utf8').toString('base64');
    const script=`$entry=[Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${payload}'))|ConvertFrom-Json;`+
     '$wrapper=[string]$entry.wrapper;$arguments=[string[]]$entry.args;& $wrapper @arguments;exit $LASTEXITCODE';
    args=['-NoLogo','-NoProfile','-NonInteractive','-EncodedCommand',Buffer.from(script,'utf16le').toString('base64')];
   }else{
    if(!(fs.statSync(wrapper).mode&0o111))throw M.fail('Make the project Maven wrapper executable before running build tasks.');
    command=wrapper;
    args=wrapperArgs;
   }
  }else{
   if(!tools.mavenHome||!path.isAbsolute(tools.mavenHome))throw M.fail('Set rocketbrain.java.mavenHome to an independent Apache Maven distribution.');
   const home=fs.realpathSync(tools.mavenHome),boot=path.join(home,'boot'),launchers=fs.readdirSync(boot).filter(n=>/^plexus-classworlds-[\d.]+\.jar$/.test(n));
   if(launchers.length!==1||!fs.existsSync(path.join(home,'bin','m2.conf')))throw M.fail('The configured Maven distribution has no unique classworlds launcher.');
   args=['-Dmaven.home='+home,'-Dclassworlds.conf='+path.join(home,'bin','m2.conf'),'-Dmaven.multiModuleProjectDirectory='+project.root,'-cp',path.join(boot,launchers[0]),'org.codehaus.plexus.classworlds.launcher.Launcher',...wrapperArgs];
  }
 }
 else throw M.fail('This project has no supported Maven or Gradle build file.');return{command,args,env,cwd:project.root,label:project.name+' · '+names.join(' '),tool:project.tool,projectUri:project.uri};}
async function executeReviewedSource(spec, { active, output, cancellation, timeoutMs, backgroundTasks }) {
  const controller = new AbortController();
  const stop = () => controller.abort();
  let subscription;
  if (cancellation?.onCancellationRequested) subscription = cancellation.onCancellationRequested(stop);
  else if (cancellation?.addEventListener) {
    cancellation.addEventListener('abort', stop, { once: true });
    subscription = { dispose: () => cancellation.removeEventListener('abort', stop) };
  }
  if (M.cancelled(cancellation)) stop();
  output?.appendLine?.(spec.label);
  output?.show?.(true);
  const pending = executeProcess(spec.command, spec.args, {
    cwd: spec.cwd, env: spec.env, timeoutMs, cancellation: controller.signal,
    onOutput: (value, stream) => output?.append?.(value, stream)
  });
  const record = { stop, pending };
  active.add(record);
  const lease = backgroundTasks?.track('java', {
    label: spec.label, isCurrent: () => active.has(record) && !controller.signal.aborted,
    cancel: stop, hasProgress: Boolean(cancellation)
  });
  try { return await pending; }
  finally {
    active.delete(record);
    lease?.dispose();
    subscription?.dispose();
  }
}

function nativeTaskRunner(vscode, { output, backgroundTasks } = {}) {
  const active = new Set();
  let disposed = false;

  // With onOutput the caller shows what the build writes, so no terminal opens.
  async function execute(spec, { cancellation, timeoutMs = M.LIMITS.buildMs, onOutput } = {}) {
    if (disposed || !vscode.workspace.isTrusted) throw M.fail('Trust the workspace before executing project build code.');
    if (M.cancelled(cancellation)) return { code: null, cancelled: true, terminationConfirmed: true };
    if (onOutput) {
      // A Java program writes to a pipe in the language of Windows, unless it is told otherwise.
      const args = /(?:^|[\\/])java(?:\.exe)?$/i.test(spec.command) ? ['stdout.encoding', 'stderr.encoding', 'sun.stdout.encoding', 'sun.stderr.encoding'].map(name => `-D${name}=UTF-8`) : [];
      return executeReviewedSource({ ...spec, args: [...args, ...spec.args] }, { active, output: { append: onOutput, appendLine: line => onOutput(line + '\n') }, cancellation, timeoutMs });
    }
    if (spec.reviewedSourceTarget === true) {
      return executeReviewedSource(spec, { active, output, cancellation, timeoutMs, backgroundTasks });
    }

    const nonce = crypto.randomUUID();
    const folder = vscode.workspace.getWorkspaceFolder(vscode.Uri.parse(spec.projectUri));
    const task = new vscode.Task({ type: 'rocketbrain-java-workbench', id: nonce, tool: spec.tool },
      folder || vscode.TaskScope.Workspace, spec.label, 'Rocketbrain',
      new vscode.ProcessExecution(spec.command, spec.args, { cwd: spec.cwd, env: spec.env }), []);
    // The editor keeps a panel of its own for each task, and with a new id this is always another one. A shared one is used again once it is free.
    task.presentationOptions = { reveal: vscode.TaskRevealKind.Always, panel: vscode.TaskPanelKind.Shared, clear: true };

    let execution, finish, timer, endTimer, subscription, lease;
    let settled = false, cancelled = false, timedOut = false;
    const pending = new Promise(resolve => { finish = resolve; });
    const record = { stop, pending };
    active.add(record);

    function close(code, extra = {}) {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      clearTimeout(endTimer);
      lease?.dispose();
      subscription?.dispose();
      processEnd.dispose();
      taskEnd.dispose();
      active.delete(record);
      finish({ code, cancelled, timedOut, ...extra });
    }

    function stop() {
      if (settled) return;
      cancelled = true;
      execution?.terminate();
      if (!settled && !endTimer) endTimer = setTimeout(() => close(null, { cancelled: true, terminationConfirmed: false }), 10000);
    }

    const belongs = event => event.execution === execution || event.execution?.task?.definition?.id === nonce;
    const processEnd = vscode.tasks.onDidEndTaskProcess(event => {
      if (belongs(event)) close(event.exitCode ?? null);
    });
    const taskEnd = vscode.tasks.onDidEndTask(event => {
      if (belongs(event) && !settled) endTimer = setTimeout(() => close(null, { terminationConfirmed: true }), 250);
    });
    if (cancellation?.onCancellationRequested) subscription = cancellation.onCancellationRequested(stop);
    else if (cancellation?.addEventListener) {
      cancellation.addEventListener('abort', stop, { once: true });
      subscription = { dispose: () => cancellation.removeEventListener('abort', stop) };
    }
    timer = setTimeout(() => { timedOut = true; stop(); }, timeoutMs);
    try {
      execution = await vscode.tasks.executeTask(task);
      if (cancelled || M.cancelled(cancellation) || disposed) stop();
      if (!settled && !cancelled) lease = backgroundTasks?.track('java', {
        // Who can cancel it from outside shows a progress for it.
        label: spec.label, isCurrent: () => active.has(record) && !cancelled, cancel: stop, hasProgress: Boolean(cancellation)
      });
      return await pending;
    } catch (error) {
      close(null, { startFailed: true });
      throw error;
    }
  }

  return {
    execute,
    async stop() {
      for (const record of active) record.stop();
      await Promise.allSettled([...active].map(record => record.pending));
    },
    async dispose() {
      disposed = true;
      await this.stop();
    }
  };
}
class BuildTasks {
  constructor({ runner, storagePath, tools, roots } = {}) {
    this.runner = runner;
    this.storagePath = storagePath;
    this.tools = tools;
    this.roots = roots || (project => [project.root]);
    this.catalog = new Map();
    this.running = false;
  }

  async discover(project, { allowProjectExecution = false, cancellation, includeJavafxImages = false, onOutput } = {}) {
    if (this.running) throw M.fail('Finish the current managed build operation first.');
    let tasks, guards = [], modules = [];
    if (project.tool === 'maven') {
      tasks = mavenTasks(project);
    } else if (project.tool === 'java') {
      tasks = [];
    } else {
      if (allowProjectExecution !== true) {
        throw M.fail('Task discovery executes this trusted Gradle project; choose Discover Build Tasks explicitly.');
      }
      this.running = true;
      try {
        const folder = path.join(this.storagePath, 'gradle-task-catalogs', crypto.randomUUID());
        const output = path.join(folder, 'model'), initFile = path.join(folder, 'discover.init.gradle');
        fs.mkdirSync(output, { recursive: true, mode: 0o700 });
        fs.writeFileSync(initFile, gradle.gradleInit, { flag: 'wx', mode: 0o600 });
        const spec = buildSpec(project, this.tools(project), [':help'], { discovery: true, output, initFile, includeJavafxImages });
        const result = await this.runner.execute(spec, { cancellation, timeoutMs: M.LIMITS.buildMs, ...(onOutput && { onOutput }) });
        if (result.code !== 0) {
          throw M.fail('Gradle task discovery did not finish successfully. Check its task terminal.');
        }
        ({ tasks, guards, modules } = gradle.loadCatalog(output, project, this.roots(project)));
      } finally {
        this.running = false;
      }
    }
    if (tasks.length > M.LIMITS.tasks) throw M.fail(`Discover at most ${M.LIMITS.tasks} build tasks per project.`);
    if (M.buildFingerprint(project.root) !== project.buildFingerprint) {
      throw M.fail('Build files changed during discovery; refresh the project and discover tasks again.');
    }
    const guardId = guards.length ? M.hash(guards) : null;
    const entries = tasks.map(task => ({
      id: M.id('task', [project.id, project.buildFingerprint, task.name, ...(task.buildName ? [guardId] : []),
        ...(includeJavafxImages === true && task.javafxImage ? [M.hash(task.javafxImage)] : [])]),
      projectId: project.id,
      projectUri: project.uri,
      tool: project.tool,
      name: taskName(task.name, project.tool),
      group: String(task.group || 'Other').slice(0, 100),
      description: String(task.description || '').slice(0, 512),
      provenance: task.provenance,
      ...(task.buildName && { buildName: task.buildName }),
      ...(includeJavafxImages === true && task.javafxImage && { javafxImage: structuredClone(task.javafxImage) })
    }));
    this.catalog.set(project.id, { entries, guards, modules, buildFingerprint: project.buildFingerprint });
    return structuredClone(entries);
  }

  list(project) {
    const catalog = this.catalog.get(project.id);
    return catalog && catalog.buildFingerprint === project.buildFingerprint ? structuredClone(catalog.entries) : [];
  }

  /** Whether the tasks were read from the build scripts as they are now, those of the modules as well. */
  isCurrent(project) {
    const catalog = this.catalog.get(project.id); if (!catalog || catalog.buildFingerprint !== project.buildFingerprint) return false;
    try { gradle.verifyInputs(catalog.guards, this.roots(project)); return true; } catch { return false; }
  }

  /**
   * The tasks that delete and compile the classes of a Gradle project: { clean, compile }. Every module has its own, and that of the root does not reach the others.
   * `folder`: only those of the module that is there. As the original, the modules of included builds are not among them unless something needs them.
   */
  compiling(project, folder) {
    const place = value => process.platform === 'win32' ? path.resolve(value).toLowerCase() : path.resolve(value);
    const module = folder === undefined ? undefined : this.catalog.get(project.id)?.modules?.find(item => place(item.root) === place(folder)), own = new Map();
    if (folder !== undefined && !module) return { clean: [], compile: [] };
    for (const task of this.list(project)) {
      const [, at, name] = /^(.*?):?([^:]+)$/u.exec(task.name), isWanted = module === undefined || at === (module.path === ':' ? '' : module.path);
      if (!task.buildName && isWanted && ['clean', 'classes', 'testClasses'].includes(name)) own.set(at, { ...own.get(at), [name]: task });
    }
    const compiled = [...own.values()].filter(tasks => tasks.testClasses ?? tasks.classes);
    return { clean: compiled.flatMap(tasks => tasks.clean ?? []), compile: compiled.map(tasks => tasks.testClasses ?? tasks.classes) };
  }

  // taskId: one, or several that run in this order. times(version): the arguments with which Gradle writes how long each task took (gradle-steps.js).
  async run(project, taskId, { allowProjectExecution = false, cancellation, onOutput, times } = {}) {
    if (allowProjectExecution !== true) throw M.fail('Run project build code only through an explicit trusted build action.');
    if (this.running) throw M.fail('A managed build task is already running.');
    return this.executePrepared(() => this.prepareTasks(project, [taskId].flat(), times), { allowProjectExecution, cancellation, onOutput });
  }

  prepareTasks(project, taskIds, times) {
    const catalog = this.catalog.get(project.id);
    if (catalog && catalog.buildFingerprint !== project.buildFingerprint) {
      throw M.fail('Build files changed after task discovery. Discover tasks and review the task again.');
    }
    const tasks = taskIds.map(id => catalog?.entries.find(item => item.id === id));
    if (tasks.some(task => !task)) throw M.fail('Choose a current observed build task.');
    if (M.buildFingerprint(project.root) !== project.buildFingerprint) {
      throw M.fail('Build files changed after task discovery. Refresh and review the task again.');
    }
    if (catalog.guards.length) gradle.verifyInputs(catalog.guards, this.roots(project));
    const names = tasks.map(task => task.name);
    return { spec: buildSpec(project, this.tools(project), names, times && { times }), task: names.join(' '), projectId: project.id };
  }

  // folder: only the module of a Gradle project that is there.
  async rebuild(project, { allowProjectExecution = false, cancellation, onOutput, times, folder } = {}) {
    return this.executePrepared(() => {
      if (project.tool === 'gradle') {
        const { clean, compile } = this.compiling(project, folder);
        if (!clean.length || !compile.length) throw M.fail('Rebuild requires the observed clean and test compilation tasks.');
        return this.prepareTasks(project, [...clean, ...compile].map(task => task.id), times);
      }
      const catalog = this.list(project);
      const clean = catalog.find(task => task.name === 'clean'), compile = catalog.find(task => task.name === 'test-compile');
      if (!clean || !compile) throw M.fail('Rebuild requires the observed clean and test compilation tasks.');
      return this.prepareTasks(project, [clean.id, compile.id], times);
    }, { allowProjectExecution, cancellation, onOutput });
  }

  async executePrepared(prepare, { allowProjectExecution = false, cancellation, onOutput } = {}) {
    if (allowProjectExecution !== true) throw M.fail('Run project build code only through an explicit trusted build action.');
    if (this.running) throw M.fail('A managed build task is already running.');
    if (M.cancelled(cancellation)) throw M.fail('The reviewed Java build was cancelled before launch.');
    this.running = true;
    try {
      const { spec, task, projectId } = prepare();
      const result = await this.runner.execute(spec, { cancellation, timeoutMs: M.LIMITS.buildMs, ...(onOutput && { onOutput }) });
      return {
        id: crypto.randomUUID(), task, projectId,
        state: result.code === 0 ? 'succeeded' : result.cancelled ? 'cancelled' : 'failed',
        exitCode: result.code, terminationConfirmed: result.terminationConfirmed !== false
      };
    } finally {
      this.running = false;
    }
  }

  async stop() { await this.runner.stop?.(); }
  async dispose() { await this.runner.dispose?.(); }
}

module.exports={PHASES,taskName,mavenTasks,buildSpec,nativeTaskRunner,BuildTasks};
