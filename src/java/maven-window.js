'use strict';

// What the Maven tool window of IntelliJ IDEA shows of a project, and the choices of its Options button (docs/desktop-06020-tool-windows-apart.md):
// Group Modules, Show Ignored Projects, Show Basic Phases Only, Always Show ArtifactId and the version next to the name.

const path = require('node:path');

const BASIC = new Set(['clean', 'validate', 'compile', 'test', 'package', 'verify', 'install', 'site', 'deploy']);
const DEFAULTS = Object.freeze({ group: true, ignored: true, basic: true, artifact: false, version: false });
const OPTION = 'rocketbrain.java.maven.option.', KEY = 'rocketbrain.java.maven.view.v1', IGNORED = 'rocketbrain-maven-ignored';
const same = file => process.platform === 'win32' ? path.normalize(file).toLowerCase() : path.normalize(file);

/** The name, the artifact, the version and the modules that a POM gives its project. A property that only another POM knows leaves its value out. */
function identity(tree, root) {
  const child = (node, name) => node?.children.find(item => item.name === name && item.namespace === tree.namespace), text = (node, name) => { const own = child(node, name); return own && !own.children.length ? own.text.trim() : ''; };
  const parent = child(tree, 'parent'), properties = child(tree, 'properties'), inherited = name => text(tree, name) || (name === 'version' || name === 'groupId' ? text(parent, name) : '');
  const resolve = (value, depth = 0) => depth > 4 ? value : value.replace(/\$\{([^{}]+)\}/gu, (all, name) => {
    const key = name.replace(/^(?:project|pom)\./u, ''), found = key === name ? text(properties, name) : key.startsWith('parent.') ? text(parent, key.slice(7)) : inherited(key);
    return found && found !== all ? resolve(found, depth + 1) : all;
  });
  const known = value => { const found = resolve(value); return found.includes('${') ? '' : found; }, artifact = known(text(tree, 'artifactId'));
  const modules = (child(tree, 'modules')?.children ?? []).filter(item => item.name === 'module' && !item.children.length && item.text.trim() && !item.text.includes('${')).map(item => path.resolve(root, item.text.trim())).map(file => /\.xml$/iu.test(file) ? path.dirname(file) : file);
  return { artifact, name: known(text(tree, 'name')) || artifact, version: known(inherited('version')), modules };
}

/**
 * The projects in the order of the window: { project, label, isIgnored, children }. `known` gives the identity of each, `view` the choices and the
 * ignored folders.
 */
function arrange(projects, known, view) {
  const byRoot = new Map(projects.map(project => [same(project.root), project])), above = new Map();
  for (const project of projects) for (const folder of known.get(project)?.modules ?? []) { const module = byRoot.get(same(folder)); if (module && module !== project && !above.has(module)) above.set(module, project); }
  const label = project => {
    const { artifact, name, version } = known.get(project) ?? {}, own = (view.artifact ? artifact : name) || project.name;
    return own + (view.version && version ? `:${version}` : '') + (!view.group && above.size && !above.has(project) ? ' (root)' : '');
  };
  const isIgnored = project => view.ignoredRoots?.has(same(project.root)) === true, seen = new Set();
  const below = project => view.group ? projects.filter(item => above.get(item) === project && !seen.has(item)) : [];
  const row = project => { seen.add(project); return { project, label: label(project), isIgnored: isIgnored(project), children: rows(below(project)) }; };
  // The modules of a hidden project that are not ignored themselves stand in its place.
  const shown = list => list.flatMap(project => { if (view.ignored || !isIgnored(project)) return [project]; seen.add(project); return shown(below(project)); });
  const rows = list => shown(list).map(row).sort((a, b) => { const [left, right] = [a.label.toLowerCase(), b.label.toLowerCase()]; return left < right ? -1 : left > right ? 1 : 0; });
  const made = rows(projects.filter(project => !view.group || !above.has(project)));
  // Two that name each other have no one above them.
  return view.group ? [...made, ...rows(projects.filter(project => !seen.has(project) && inCircle(project, above)))] : made;
}
function inCircle(project, above) { const seen = new Set(); for (let at = project; at; at = above.get(at)) { if (seen.has(at)) return true; seen.add(at); } return false; }

/** maven-clean-plugin and spring-boot-maven-plugin are called clean and spring-boot, as in their goals. */
const pluginName = coordinate => { const artifact = coordinate.split(':')[1] ?? coordinate; return /^maven-(.+)-plugin$/u.exec(artifact)?.[1] ?? /^(.+)-maven-plugin$/u.exec(artifact)?.[1] ?? artifact; };

/** The choices of this project: commands that are the keys of their marks too. Ignored projects have a grey name. */
function registerMavenView(vscode, context, changed) {
  const saved = context?.workspaceState?.get?.(KEY, {}) ?? {}, view = { ...DEFAULTS }, subscriptions = [], ignored = new Map();
  for (const name of Object.keys(DEFAULTS)) if (typeof saved[name] === 'boolean') view[name] = saved[name];
  for (const root of Array.isArray(saved.roots) ? saved.roots.slice(0, 1000) : []) if (typeof root === 'string' && path.isAbsolute(root)) ignored.set(same(root), root);
  const keep = () => Promise.resolve(context?.workspaceState?.update?.(KEY, { ...view, roots: [...ignored.values()] })).catch(() => undefined), tell = name => void vscode.commands.executeCommand?.('setContext', OPTION + name, view[name]);
  const told = vscode.EventEmitter && new vscode.EventEmitter(); if (told) subscriptions.push(told);
  for (const name of Object.keys(DEFAULTS)) { tell(name); subscriptions.push(vscode.commands.registerCommand(OPTION + name, async () => { view[name] = !view[name]; tell(name); await keep(); changed(); })); }
  if (vscode.window.registerFileDecorationProvider && vscode.ThemeColor) subscriptions.push(vscode.window.registerFileDecorationProvider({ onDidChangeFileDecorations: told?.event, provideFileDecoration: uri => uri.scheme === IGNORED ? { color: new vscode.ThemeColor('disabledForeground') } : undefined }));
  return {
    get view() { return { ...view, ignoredRoots: new Set(ignored.keys()) }; },
    isIgnored: root => ignored.has(same(root)),
    async ignore(root, isOn) { if (isOn) ignored.set(same(root), root); else ignored.delete(same(root)); await keep(); changed(); },
    uri: root => vscode.Uri.from?.({ scheme: IGNORED, path: `/${root.replaceAll('\\', '/').replace(/^\/+/u, '')}` }),
    dispose() { for (const item of subscriptions) item.dispose(); },
  };
}

module.exports = { BASIC, DEFAULTS, OPTION, identity, arrange, pluginName, registerMavenView };
