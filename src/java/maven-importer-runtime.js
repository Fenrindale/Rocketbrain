'use strict';

const { inspectJavaHome } = require('./runtime');

// JDT LS runs m2e in its own JVM. This resolver deliberately selects that
// JVM, rather than claiming a Maven CLI preflight changes the JDT model.
function resolveMavenImporterRuntime({ source = 'engine', customJavaHome = '', engineJavaHome,
  projectJdks = [], environment = process.env, vmOptions = '' } = {}) {
  if (!['engine', 'project-default', 'environment', 'custom'].includes(source)) {
    throw Error('Choose a supported Maven importer JDK source.');
  }
  let selected = engineJavaHome;
  if (source === 'project-default') {
    if (!Array.isArray(projectJdks)) throw Error('Project JDKs must be a list.');
    const defaults = projectJdks.filter(item => item?.default === true);
    if (defaults.length !== 1) throw Error('Choose exactly one default Project JDK before selecting it for Maven import.');
    selected = defaults[0].path;
  } else if (source === 'environment') {
    selected = environment.JAVA_HOME;
    if (!selected) throw Error('JAVA_HOME is not set for Maven import.');
  } else if (source === 'custom') {
    selected = customJavaHome;
    if (!selected) throw Error('Choose an absolute Maven importer JDK path.');
  }
  // JDT LS 1.63 needs JDK 25. A project JDK can be older; using it here is
  // rejected before the existing language model is stopped.
  const runtime = inspectJavaHome(selected);
  return { javaHome: runtime.javaHome, command: runtime.command,
    vmOptions: parseMavenImporterVmOptions(vmOptions), coupledToLanguageServer: true };
}

function parseMavenImporterVmOptions(value) {
  if (typeof value !== 'string' || value.length > 4096 || /[\r\n\0]/u.test(value)) {
    throw Error('Maven importer VM options must be one bounded line.');
  }
  const tokens = [];
  let current = '', quoted = false, started = false;
  for (const char of value) {
    if (char === '"') { quoted = !quoted; started = true; }
    else if (/\s/u.test(char) && !quoted) {
      if (started) { tokens.push(current); current = ''; started = false; }
    } else { current += char; started = true; }
  }
  if (quoted) throw Error('Maven importer VM options contain an unmatched quote.');
  if (started) tokens.push(current);
  if (tokens.length > 32 || tokens.some(token => !token || token.length > 512)) {
    throw Error('Maven importer VM options exceed supported limits.');
  }
  const memory = new Set();
  const sizes = new Map();
  for (const token of tokens) {
    const size = /^-(Xmx|Xms)(\d+)([kKmMgG])$/u.exec(token) ||
      /^-XX:(MaxMetaspaceSize)=(\d+)([kKmMgG])$/u.exec(token);
    const kind = size?.[1] || '';
    if (kind) {
      if (memory.has(kind)) throw Error('Maven importer VM options contain duplicate memory settings.');
      memory.add(kind);
      const units = { k: 1024, m: 1024 ** 2, g: 1024 ** 3 };
      const bytes = Number(size[2]) * units[size[3].toLowerCase()];
      if (!Number.isSafeInteger(bytes) || bytes < 1024 ** 2 || bytes > 64 * 1024 ** 3) {
        throw Error('Maven importer VM memory setting must be between 1 MiB and 64 GiB.');
      }
      sizes.set(kind, bytes);
      continue;
    }
    if (/^-D[A-Za-z_][A-Za-z0-9_.-]{0,120}=[^\0\r\n]*$/u.test(token) &&
      !/^-D(?:eclipse\.|osgi\.|java\.|jdk\.|maven\.home=|classworlds\.|user\.dir=)/u.test(token) &&
      !/^-D[^=]*(?:password|passwd|secret|token|credential|api.?key|auth)[^=]*=/iu.test(token)) continue;
    throw Error('Maven importer VM option is unsupported by the shared JDT process.');
  }
  if (sizes.has('Xms') && sizes.has('Xmx') && sizes.get('Xms') > sizes.get('Xmx')) {
    throw Error('Maven importer initial heap cannot exceed its maximum heap.');
  }
  return tokens;
}

module.exports = { resolveMavenImporterRuntime, parseMavenImporterVmOptions };
