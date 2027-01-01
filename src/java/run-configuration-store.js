'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { fileURLToPath } = require('node:url');
const Model = require('./run-configuration-model');
const Xml = require('./run-configuration-xml');
const { moduleNameOf } = require('./compiler-settings-vscode');
const { packagePattern } = require('./coverage-report');

// All run configurations of a project in one shape: { id, type, name, folder, shared, temporary, values }. Those of Java programs
// live with the Java projects, the temporary ones with the sources they came from, and the others here. A shared one is also a
// file of the project, and the file is right when the two differ.

const OTHERS_KEY = 'rocketbrain.runConfigurations.v1', FIRST_KEY = 'rocketbrain.java.runDialog.templates.v1', TEMPLATES_KEY = 'rocketbrain.runConfigurations.templates.v1';
// The templates of File > New Projects Setup, which a project takes over when it is opened the first time.
const NEW_PROJECTS_KEY = 'rocketbrain.runConfigurations.newProjects.v1', BEGUN_KEY = 'rocketbrain.runConfigurations.begun.v1';
const ORDER_KEY = 'rocketbrain.runConfigurations.order.v1', SECRET = 'rocketbrain.runConfigurations.environment.';
const LIMIT = 200, CALLED_FOR = 1000, SHARED_FOLDERS = ['.run', path.join('.idea', 'runConfigurations')];
const programs = type => type === 'application' || type === 'spring-boot';
const fail = message => Object.assign(Error(message), { code: 'ROCKETBRAIN_RUN_CONFIGURATION' });
const digest = source => crypto.createHash('sha256').update(source).digest('hex');
const text = value => typeof value === 'string' ? value : '';

const shaped = templates => Object.fromEntries(Object.entries(templates).filter(([type]) => Model.known(type)).map(([type, values]) => [type, Model.shape(type, values)]));

function createRunConfigurationStore({ workspaceState, globalState, secrets, workbench, temporary = null, root = () => undefined, trusted = () => true }) {
  const listeners = new Set();
  let writing = Promise.resolve();
  const changed = () => { for (const listener of [...listeners]) listener(); };
  temporary?.onDidChange?.(changed);
  const serial = action => { const result = writing.then(action); writing = result.catch(() => {}); return result; };
  const projects = () => workbench.getSnapshot().projects || [];
  const ensureTrusted = () => { if (!trusted()) throw fail('Trust this workspace before changing its run configurations.'); };

  // The modules by the names of IntelliJ IDEA, which are those of their builds and not of their folders. A name that two of them have says
  // nothing. A source set of Gradle is a module there, as in shop.web.main. A list of configurations asks for each of them: the build files are read once for it.
  let called;
  function calledModule(all, name) {
    const key = JSON.stringify(all.map(item => item.root)); if (called?.key !== key || Date.now() - called.at > CALLED_FOR) { const names = new Map(); for (const item of all) { const own = moduleNameOf(item); names.set(own, names.has(own) ? null : item.uri); } called = { key, at: Date.now(), names }; }
    const uri = called.names.get(name), own = uri ? all.find(item => item.uri === uri) : uri, plain = name.replace(/\.(?:main|test)$/u, ''), last = all.filter(item => item.tool === 'gradle' && [plain, plain.split('.').at(-1)].includes(item.name));
    return own ?? (own === undefined && last.length === 1 ? last[0] : undefined);
  }
  // A module is known by its name until its project is imported.
  function settled(values) {
    if (!('module' in values)) return values;
    const all = projects(), found = all.find(item => item.uri === values.projectUri) ?? (values.module ? all.find(item => item.name === values.module) ?? calledModule(all, values.module) : undefined);
    return found ? { ...values, projectUri: found.uri, module: found.name } : values;
  }
  // The configurations of earlier versions for tests and builds.
  function convert(row) {
    const { id, type, name, projectUri } = row;
    let folder = '';
    try { folder = fileURLToPath(projectUri); } catch { /* Chosen again in the dialog. */ }
    return { id, type, name, folder: '', values: ['junit', 'testng'].includes(type) ? Model.shape(type, row) : { ...Model.defaults(type), command: text(row.taskName), workingDirectory: folder } };
  }
  function others() {
    const saved = workspaceState.get(OTHERS_KEY);
    if (Array.isArray(saved)) return saved.filter(row => row && Model.known(row.type) && !programs(row.type) && typeof row.id === 'string' && typeof row.name === 'string').slice(0, LIMIT);
    const old = workspaceState.get(FIRST_KEY);
    return (Array.isArray(old) ? old : []).filter(row => row && ['junit', 'testng', 'maven', 'gradle'].includes(row.type) && typeof row.id === 'string' && typeof row.name === 'string').map(convert);
  }
  const keep = rows => workspaceState.update(OTHERS_KEY, rows);

  function fromRecord(record) {
    const type = record.springBoot ? 'spring-boot' : 'application', { options } = record, project = projects().find(item => item.uri === record.projectUri);
    const values = Model.shape(type, options ? { ...options.values } : { args: Model.join(record.args), vmArgs: Model.join(record.vmArgs),
      jre: project?.jdk && path.relative(project.jdk, record.javaHome || project.jdk) === '' ? '' : record.javaHome, workingDirectory: project?.root,
      steps: [...(record.prelaunch ? [{ kind: record.prelaunch.tool, workingDirectory: project?.root ?? '', command: record.prelaunch.name }] : []), { kind: 'build' }] });
    Object.assign(values, { projectUri: record.projectUri, mainClass: record.mainClass, projectName: record.projectName || '', module: values.module || project?.name || '' });
    if (record.springBoot) {
      values.profiles = (record.springBoot.profiles ?? []).join(','); values.profileSource = record.springBoot.profileSource || values.profileSource;
      const kept = values.properties;
      values.properties = [...(record.springBoot.properties ?? []).map(item => ({ key: item.key, value: item.value ?? '', enabled: true })), ...kept.filter(item => !item.enabled)];
    }
    return { id: record.id, type, name: record.name, folder: text(options?.folder), shared: text(options?.shared) || null, values: settled(values) };
  }
  const bare = row => ({ id: row.id, type: row.type, name: row.name, folder: text(row.folder), shared: text(row.shared) || null, values: settled(Model.shape(row.type, row.values)) });
  // One made from a class measures the coverage of its package.
  const fromTemporary = row => ['http', 'database-script'].includes(row.type) ? { id: row.id, type: row.type, name: row.name, folder: '', shared: null, temporary: true, values: Model.shape(row.type, row.values) } : ({ id: row.id, type: 'application', name: row.name, folder: '', shared: null, temporary: true, values: settled(Model.shape('application', {
    workingDirectory: root(), coverageInclude: packagePattern(row.mainClass), ...row.values, projectUri: row.projectUri, mainClass: row.mainClass, projectName: row.projectName })) });

  // By kind and without the environments, which are kept apart.
  function list() {
    const rows = [...workbench.listRunConfigurations().map(fromRecord), ...others().map(bare), ...(temporary?.list() ?? []).map(fromTemporary)];
    const order = workspaceState.get(ORDER_KEY), place = new Map((Array.isArray(order) ? order : []).map((id, index) => [id, index])), at = row => place.get(row.id) ?? Infinity;
    const last = row => Number(row.temporary === true), label = row => Model.TYPES[row.type].label;
    // By kind, then as they were put in the dialog; the others by name.
    return rows.sort((a, b) => label(a).localeCompare(label(b)) || last(a) - last(b) || (at(a) === at(b) ? a.name.localeCompare(b.name) : at(a) - at(b)));
  }
  const get = id => list().find(row => row.id === id);
  // Those of one mode (run-configuration-model.js).
  function listFor(mode) { const rows = list(), byId = new Map(rows.map(row => [row.id, row])); return rows.filter(row => Model.inMode(row, mode, id => byId.get(id))); }
  async function read(id) {
    const row = get(id);
    if (!row || row.temporary && !temporary.get(id).values?.secret) return row;
    if (!row.temporary && programs(row.type)) {
      const whole = await workbench.readRunConfiguration?.(id);
      return whole ? { ...fromRecord(whole), values: { ...fromRecord(whole).values, env: whole.env } } : row;
    }
    if (!row.temporary && !others().find(item => item.id === id)?.secret) return row;
    let env;
    try { env = JSON.parse(await secrets.get(SECRET + id)); } catch { /* Asked for again by the dialog. */ }
    return { ...row, values: { ...row.values, env: Model.environment(env) } };
  }
  const all = () => Promise.all(list().map(row => read(row.id)));

  const at = () => ({ root: root(), home: os.homedir(), configurations: list() });
  const fileName = name => name.replace(/[^\p{L}\p{N}_.-]/gu, '_');
  // The file goes on calling its module as it did, for the original knows it by that name.
  function asCalled(row, source) {
    let module; try { module = source && Xml.readFile(source, at()).rows.find(item => item.type === row.type)?.values.module; } catch { /* Written anew. */ }
    const all = projects(); return module && all.find(item => item.uri === row.values.projectUri) === (all.find(item => item.name === module) ?? calledModule(all, module) ?? null) ? { ...row, values: { ...row.values, module } } : row;
  }
  function writeShared(row, old) {
    const folder = root();
    if (!folder) throw fail('Open a project to keep a configuration as its file.');
    const file = path.resolve(folder, text(row.shared) || path.join('.run', `${fileName(row.name)}.run.xml`));
    if (!Model.inside(folder, file) || !/\.xml$/iu.test(file)) throw fail('Keep the configuration in a file of this project.');
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const before = [file, old && path.resolve(folder, old)].filter(Boolean).find(item => fs.existsSync(item)), written = before && fs.readFileSync(before, 'utf8'), source = Xml.writeFile(asCalled(row, written), at(), written);
    fs.writeFileSync(file, source);
    if (old && path.resolve(folder, old) !== file) removeShared(old);
    return { shared: path.relative(folder, file).replaceAll('\\', '/'), hash: digest(source) };
  }
  function removeShared(shared) {
    const folder = root(), file = folder && path.resolve(folder, shared);
    if (file && Model.inside(folder, file) && /\.xml$/iu.test(file)) fs.rmSync(file, { force: true });
  }

  async function keepRow({ id, type, name, folder, values }, kept) {
    const clean = settled(Model.shape(type, values)), { env = {}, ...rest } = clean;
    if (programs(type)) {
      const { mainClass, projectUri, projectName, profiles, profileSource, properties = [], ...plain } = rest, project = projects().find(item => item.uri === projectUri);
      const names = (profiles ?? '').split(',').map(item => item.trim()).filter(Boolean), words = value => { try { return Model.split(value); } catch { return value ? [value] : []; } };
      const used = properties.filter(item => item.enabled).map(({ key, value }) => ({ key, value, source: profileSource }));
      return workbench.storeRunConfiguration({ id, name, projectUri, mainClass, projectName: project && project.uri === projectUri ? projectName : '', javaHome: rest.jre || project?.jdk || '', args: words(rest.args), vmArgs: words(rest.vmArgs), env,
        springBoot: type === 'spring-boot' ? { profiles: names, profileSource, properties: used } : null,
        options: { values: { ...plain, ...(type === 'spring-boot' && { profileSource, properties: properties.filter(item => !item.enabled) }) }, folder, ...kept } });
    }
    const secret = Object.keys(env).length > 0, rows = others(), index = rows.findIndex(row => row.id === id);
    if (index < 0 && rows.length >= LIMIT) throw fail(`A project keeps up to ${LIMIT} run configurations.`);
    if (secret) await secrets.store(SECRET + id, JSON.stringify(env)); else if (rows[index]?.secret) await secrets.delete(SECRET + id);
    const next = { id, type, name, folder, ...kept, ...(secret && { secret: true }), values: { ...rest, ...('env' in clean && { env: {} }) } };
    await keep(index < 0 ? [...rows, next] : rows.with(index, next));
    return next;
  }
  const keptOf = id => workbench.listRunConfigurations().find(item => item.id === id)?.options ?? others().find(item => item.id === id) ?? {};
  async function drop(id) {
    const made = temporary?.get(id);
    if (made) { temporary.remove(id); if (made.values?.secret) await secrets.delete(SECRET + id); return; }
    const rows = others(), row = rows.find(item => item.id === id);
    if (!row) { await workbench.deleteRunConfiguration(id); return; }
    await keep(rows.filter(item => item !== row));
    if (row.secret) await secrets.delete(SECRET + id);
  }

  async function changeTemporary(id, name, input) {
    const kind = temporary.get(id)?.type;
    if (kind === 'http' || kind === 'database-script') { temporary.change(id, { name, values: Model.shape(kind, input) }); return id; }
    const { mainClass, projectUri, projectName, env, ...values } = settled(Model.shape('application', input)), secret = Object.keys(env).length > 0;
    if (secret) await secrets.store(SECRET + id, JSON.stringify(env));
    temporary.change(id, { name, mainClass, projectUri, projectName, values: { ...values, ...(secret && { secret }) } });
    return id;
  }
  // A row without an id is a new one. A temporary one stays temporary until it is saved as a usual one.
  async function saveRow(row, newId = crypto.randomUUID()) {
    ensureTrusted();
    if (!Model.known(row.type)) throw fail('This kind of configuration cannot be kept.');
    if (!Model.validName(row.name)) throw fail('Give the configuration a name.');
    const before = row.id && get(row.id), name = row.name.trim(), folder = text(row.folder).trim();
    if (before && before.type !== row.type) throw fail('The kind of a configuration cannot be changed.');
    if (row.temporary && before?.temporary) { return changeTemporary(row.id, name, row.values); }
    const id = before && !before.temporary ? before.id : newId, old = before?.shared || null;
    let kept = {};
    if (row.shared) kept = writeShared({ ...row, id, name, folder, values: settled(Model.shape(row.type, row.values)) }, old); else if (old) removeShared(old);
    await keepRow({ id, type: row.type, name, folder, values: row.values }, kept);
    if (before?.temporary) await drop(before.id);
    return id;
  }
  const save = row => serial(async () => { const id = await saveRow(row); changed(); return id; });
  const remove = id => serial(async () => {
    ensureTrusted();
    const row = get(id);
    if (!row) return;
    if (row.shared) removeShared(row.shared);
    await drop(id); changed();
  });
  // Everything the dialog changed. `order` names rows by their key there; new ones get their id, and the ids by key come back.
  const apply = ({ rows = [], removed = [], order = [], templates }) => serial(async () => {
    ensureTrusted();
    const ids = Object.fromEntries(rows.map(row => { const before = row.id && get(row.id); return [row.key ?? row.id, before && (!before.temporary || row.temporary) ? before.id : crypto.randomUUID()]; })), seen = new Set();
    for (const row of rows) if (!Model.validName(row.name)) throw fail('Give the configuration a name.');
    const next = [...list().filter(item => !removed.includes(item.id) && !rows.some(row => row.id === item.id)), ...rows], byId = new Map(next.map(row => [row.id ?? row.key, row]));
    // The two modes may use a name each.
    for (const mode of ['intellij', 'datagrip']) for (const row of next.filter(item => Model.inMode(item, mode, id => byId.get(id)))) {
      const key = `${mode}\n${row.type}\n${row.name.trim()}`;
      if (seen.has(key)) throw fail(`There are two configurations named ${row.name.trim()}.`);
      seen.add(key);
    }
    for (const id of removed) { const row = get(id); if (!row) continue; if (row.shared) removeShared(row.shared); await drop(id); }
    const named = id => ids[id] ?? id;
    for (const row of rows) {
      const values = { ...row.values, ...(row.values?.configurations && { configurations: row.values.configurations.map(named) }), ...(row.values?.steps && { steps: row.values.steps.map(step => step.kind === 'configuration' ? { ...step, id: named(step.id) } : step) }) };
      await saveRow({ ...row, values }, ids[row.key ?? row.id]);
    }
    // The dialog tells the order of the rows it shows. Those of the other mode keep theirs.
    if (order.length) { const told = order.map(named), old = workspaceState.get(ORDER_KEY); await workspaceState.update(ORDER_KEY, [...told, ...(Array.isArray(old) ? old : []).filter(id => !told.includes(id) && get(id))].slice(0, LIMIT * 2)); }
    if (templates) await workspaceState.update(TEMPLATES_KEY, shaped(templates));
    changed();
    return ids;
  });

  const newTemplates = () => globalState?.get(NEW_PROJECTS_KEY) ?? {};
  async function applyNewProjects(templates) {
    if (!globalState) throw fail('Settings for new projects are unavailable.');
    await globalState.update(NEW_PROJECTS_KEY, shaped(templates ?? {}));
  }
  // A project that was never open before begins with them.
  const begin = () => serial(async () => {
    if (!globalState || !root() || workspaceState.get(BEGUN_KEY)) return;
    const given = newTemplates();
    if (Object.keys(given).length && !workspaceState.get(TEMPLATES_KEY)) await workspaceState.update(TEMPLATES_KEY, given);
    await workspaceState.update(BEGUN_KEY, true);
  });

  // What a new configuration starts with: the template when one was changed, and the folder of the project.
  function template(type) {
    const saved = workspaceState.get(TEMPLATES_KEY), values = Model.shape(type, saved?.[type]), all = projects();
    if (!saved?.[type] && 'workingDirectory' in values && !['junit', 'testng', 'maven', 'gradle', 'spring-boot'].includes(type)) values.workingDirectory = root() ?? '';
    if (!saved?.[type] && 'module' in values && all.length === 1 && !all[0].buildOnly) Object.assign(values, { projectUri: all[0].uri, module: all[0].name });
    return values;
  }

  // Takes the files of the project in, and forgets the configurations whose file is gone.
  const sync = () => serial(async () => {
    const folder = root();
    if (!folder || !trusted()) return false;
    const found = [], known = () => [...workbench.listRunConfigurations().map(item => ({ id: item.id, ...item.options })), ...others()].filter(item => item.shared);
    for (const name of SHARED_FOLDERS) {
      let files = [];
      try { files = fs.readdirSync(path.join(folder, name)).filter(file => /\.xml$/iu.test(file)).slice(0, LIMIT); } catch { continue; }
      for (const file of files) {
        const shared = path.join(name, file).replaceAll('\\', '/');
        try { const source = fs.readFileSync(path.join(folder, shared), 'utf8'); found.push({ shared, hash: digest(source), source }); }
        catch { /* Read again when it changes. */ }
      }
    }
    let any = false;
    const links = [];
    for (const { shared, hash, source } of found) {
      const before = known().find(item => item.shared === shared);
      if (before?.hash === hash) continue;
      let rows;
      try { ({ rows } = Xml.readFile(source, at())); } catch { continue; }
      const [row] = rows;
      if (!row) continue;
      const id = before && get(before.id)?.type === row.type ? before.id : crypto.randomUUID();
      if (before && before.id !== id) await drop(before.id);
      await keepRow({ ...row, id }, { shared, hash }); any = true;
      if (row.type === 'compound' || row.values.steps.some(step => step.kind === 'configuration')) links.push(id);
    }
    for (const item of known()) if (!found.some(file => file.shared === item.shared)) { await drop(item.id); any = true; }
    // In the files the others are told by kind and name.
    const named = wanted => list().find(row => `${row.type}:${row.name}` === wanted)?.id ?? wanted;
    for (const id of links) {
      const row = await read(id), { shared, hash } = keptOf(id);
      await keepRow({ ...row, values: { ...row.values, ...(row.values.configurations && { configurations: row.values.configurations.map(named) }), steps: row.values.steps.map(step => step.kind === 'configuration' ? { ...step, id: named(step.id) } : step) } }, { shared, hash });
    }
    if (any) changed();
    return any;
  });

  return { list, listFor, get, read, all, save, remove, apply, template, sync, begin, applyNewProjects, projects, root,
    newProjectTemplates: () => Object.fromEntries(Object.keys(Model.TYPES).map(type => [type, Model.shape(type, newTemplates()[type])])),
    templates: () => Object.fromEntries(Object.keys(Model.TYPES).map(type => [type, template(type)])),
    onDidChange(listener) { listeners.add(listener); return { dispose: () => listeners.delete(listener) }; } };
}

module.exports = { ORDER_KEY, OTHERS_KEY, TEMPLATES_KEY, createRunConfigurationStore };
