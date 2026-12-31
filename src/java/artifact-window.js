'use strict';

// Maven Artifact Search (docs/desktop-05770-build-files.md): the window that looks for an artifact on this computer, by its coordinates or by a
// class in its JAR. The JAR files are read while the window is open, and what was found so far is shown meanwhile.

const { jarOf } = require('./local-artifacts');
const { wantedClass } = require('./jar-classes');

const CHECK = 'rocketbrain.java.buildFiles.check', WINDOW = 'rocketbrain.desktop.refactoring.window';
const MOST = 200, FEW = 4, AGAIN = 300;
const split = text => text.trim().toLowerCase().split(/[\s:*]+/u).filter(Boolean);

/** Artifacts whose coordinates have all the words. The newest version of each, and every version when only a few are left. */
function artifactRows(artifacts, text) {
  const words = split(text), found = [];
  for (const { group, artifact, versions } of artifacts.all()) { const name = `${group}:${artifact}`.toLowerCase(); if (words.every(word => name.includes(word) || [...versions.keys()].some(version => version.toLowerCase().startsWith(word)))) found.push([group, artifact]); }
  const order = ([group, artifact]) => words.some(word => artifact.toLowerCase() === word) ? 0 : words.some(word => artifact.toLowerCase().startsWith(word)) ? 1 : words.some(word => group.toLowerCase().startsWith(word)) ? 2 : 3;
  found.sort((a, b) => order(a) - order(b) || (a.join(':') < b.join(':') ? -1 : 1));
  const rows = found.slice(0, MOST).flatMap(([group, artifact]) => (found.length <= FEW ? artifacts.versionsOf(group, artifact) : [artifacts.newestOf(group, artifact)]).map(version => ({ group, artifact, version })));
  return { rows, isCut: found.length > MOST };
}
const idOf = ({ group, artifact, version, name = '' }) => [group, artifact, version, name].join('|');
const labelOf = ({ group, artifact, version, name }) => name ? `${name.slice(name.lastIndexOf('.') + 1)}  (${name.slice(0, Math.max(0, name.lastIndexOf('.')))})  ${group}:${artifact}:${version}` : `${group}:${artifact}:${version}`;

/**
 * artifacts(from): what is on this computer for Maven or for Gradle, as a promise. classes: the names in JAR files (jar-classes.js). Answers search(values), which begins
 * looking for what is typed and says what is there by now.
 */
function createArtifactSearch({ artifacts, classes }, from = 'maven') {
  let now;
  /** The JARs of the newest versions, as { file → coordinates }. A class that was there in an old version alone is not found. */
  async function jars(index) {
    const found = new Map();
    for (const { group, artifact } of index.all()) { const version = index.newestOf(group, artifact), file = await jarOf(artifact, version, index.get(group, artifact, version)); if (file) found.set(file, { group, artifact, version }); }
    return found;
  }
  function begin(text) {
    const wanted = wantedClass(text), own = { text, rows: [], done: 0, all: 0, isOver: !wanted }; if (!wanted) return own;
    own.work = (async () => {
      const files = await jars(await artifacts(from));
      const { isCut } = await classes.find([...files.keys()], wanted, (file, names) => { for (const name of names) own.rows.push({ ...files.get(file), name }); }, { isOver: () => own !== now, progress: (done, all) => { own.done = done; own.all = all; } });
      own.isCut = isCut;
    })().catch(error => { own.error = error.message; }).finally(() => { own.isOver = true; });
    return own;
  }
  async function search({ kind, text }) {
    if (kind !== 'class') { now = undefined; const { rows, isCut } = artifactRows(await artifacts(from), text); return { rows, isOver: true, isCut }; }
    if (now?.text !== text.trim()) now = begin(text.trim());
    // The first answer waits a moment: what was read before is there at once.
    await Promise.race([now.work, new Promise(resolve => { setTimeout(resolve, 60); })]);
    const { exact } = wantedClass(text) ?? {}, short = row => row.name.slice(row.name.lastIndexOf('.') + 1), order = row => short(row) === exact ? 0 : 1;
    const rows = [...now.rows].sort((a, b) => order(a) - order(b) || (short(a) < short(b) ? -1 : short(a) > short(b) ? 1 : a.name < b.name ? -1 : a.name > b.name ? 1 : a.artifact < b.artifact ? -1 : 1));
    return { rows: rows.slice(0, MOST), isOver: now.isOver, isCut: now.isCut || rows.length > MOST, done: now.done, all: now.all, error: now.error };
  }
  return { search, stop() { now = undefined; } };
}

function createArtifactWindow(vscode, search) {
  const checks = new Map(); let number = 0;
  const command = vscode.commands.registerCommand(CHECK, (token, values) => checks.get(String(token))?.(values));
  async function ask(request, check) { const token = String(++number); checks.set(token, check); try { return await vscode.commands.executeCommand(WINDOW, { ...request, check: CHECK, token }) ?? undefined; } finally { checks.delete(token); } }
  const list = (id, label, from) => ({ kind: 'choices', id, label, value: '', options: [], height: 300, from });
  /** Answers { group, artifact, version, name }, undefined when nothing was chosen. */
  async function choose({ title = 'Maven Artifact Search', kind = 'artifact', text = '', from = 'maven' } = {}) {
    let shown = new Map(); const found = createArtifactSearch(search, from);
    const check = async values => {
      const { rows, isOver, isCut, done, all, error } = await found.search(values), typed = values.text.trim(); shown = new Map([...shown, ...rows.map(row => [idOf(row), row])]);
      const said = error ?? (!isOver ? `Reading the JAR files of this computer${all ? `: ${done} of ${all}` : ''}` : !rows.length ? typed ? 'Nothing on this computer has this name. Artifacts that were never downloaded are not found.' : values.kind === 'class' ? 'Enter the name of a class.' : 'There are no artifacts on this computer.' : isCut ? 'There are more. Enter more of the name.' : undefined);
      return { options: { found: rows.map(row => ({ id: idOf(row), label: labelOf(row) })) }, block: !rows.length, ...said && { notices: { state: { text: said, isBusy: !isOver, hasButton: false } } }, ...!isOver && { again: AGAIN } };
    };
    try {
      const answer = await ask({ title, width: 680, height: 470, ok: 'Add', help: false, focus: 'text', items: [
        { kind: 'radio', id: 'kind', row: true, value: kind, options: [{ id: 'artifact', label: 'Search for artifact' }, { id: 'class', label: 'Search for class' }] },
        { kind: 'field', id: 'text', label: 'Name:', beside: 48, value: text }, list('found', 'Artifacts', 'text'), { kind: 'notice', id: 'state', button: '' }] }, check);
      return answer?.action === 'refactor' ? shown.get(answer.values.found) : undefined;
    } finally { found.stop(); }
  }
  /** The same list for what the POM manages: [{ group, artifact, version }]. */
  async function chooseManaged(rows) {
    const label = ({ group, artifact, version, type }) => `${group}:${artifact}${type && type !== 'jar' ? `:${type}` : ''}${version ? `:${version}` : ''}`, options = rows.map((row, index) => ({ id: String(index), label: label(row) }));
    const answer = await ask({ title: 'Managed Dependencies', width: 560, height: 420, ok: 'Add', help: false, focus: 'text', items: [{ kind: 'field', id: 'text', label: 'Name:', beside: 48, value: '' }, list('found', 'Managed dependencies', 'text')] },
      ({ text }) => { const words = split(text), fits = options.filter(option => words.every(word => option.label.toLowerCase().includes(word))); return { options: { found: fits }, block: !fits.length }; });
    return answer?.action === 'refactor' ? rows[Number(answer.values.found)] : undefined;
  }
  return { choose, chooseManaged, dispose: () => command.dispose() };
}

module.exports = { CHECK, WINDOW, artifactRows, createArtifactSearch, createArtifactWindow };
