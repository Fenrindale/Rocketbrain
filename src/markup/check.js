'use strict';

const { execFile } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { fileURLToPath } = require('node:url');
const { toolJavaHome } = require('../java/bundled-engine');
const CHECKER = require('./markup-check-source.json');

// Checks an XML document or an XML Schema with the validator of a JDK (runtime/java-markup/MarkupCheck.java).

const java = process.platform === 'win32' ? 'java.exe' : 'java', spoken = /^(?:_JAVA_OPTIONS|JAVA_TOOL_OPTIONS|JDK_JAVA_OPTIONS|CLASSPATH)$/iu;
// The JDK that Rocketbrain brings, or the one of the settings or the system.
function javaHome(vscode) {
  const own = toolJavaHome(vscode) || process.env.JAVA_HOME;
  if (!own || !fs.existsSync(path.join(own, 'bin', java))) throw Error('A JDK is needed to check XML. Choose one under Settings > Java.');
  return own;
}

// The lines of the checker: the weight, the line, the column, the file and the message.
function readFindings(text) {
  const lines = text.split(/\r?\n/u); if (!lines.includes('end')) throw Error('The check ended before it was done.');
  return lines.slice(0, lines.indexOf('end')).map(line => {
    const [weight, row, column, address, ...message] = line.split('\t'); let file;
    try { file = address ? fileURLToPath(address) : undefined; } catch { file = undefined; }
    return { weight: weight === 'warning' ? 'warning' : 'error', line: Number(row) || 1, column: Number(column) || 1, file, message: message.join('\t') };
  });
}

async function checkMarkup(kind, file, { home, signal, run = execFile, folder = os.tmpdir(), more = [] }) {
  const work = await fs.promises.mkdtemp(path.join(folder, 'rb-markup-'));
  try {
    const request = path.join(work, 'request.txt'), source = path.join(work, 'MarkupCheck.java');
    await fs.promises.writeFile(request, [kind, path.resolve(file), ...more.map(item => path.resolve(item)), ''].join('\n')); await fs.promises.writeFile(source, CHECKER);
    const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !spoken.test(name)));
    const text = await new Promise((resolve, reject) => run(path.join(home, 'bin', java), ['-Xmx256m', '-Dfile.encoding=UTF-8', '-Duser.language=en', source, request],
      { cwd: work, env, windowsHide: true, encoding: 'utf8', timeout: 120_000, maxBuffer: 32 * 1024 * 1024, signal },
      (error, stdout, stderr) => error ? reject(signal?.aborted ? error : Error(`The check did not run. ${String(stderr || error.message).trim().split(/\r?\n/u)[0]}`)) : resolve(stdout)));
    return readFindings(text);
  } finally { await fs.promises.rm(work, { recursive: true, force: true }).catch(() => {}); }
}

/** Writes `target` from `file` with an XSL template. The message of the first problem is thrown. */
async function transformMarkup(file, template, target, options) {
  // What was written up to a problem is not left behind.
  const folder = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'rb-transform-')), made = path.join(folder, 'made');
  try {
    const [problem] = await checkMarkup('transform', file, { ...options, more: [template, made] });
    if (!problem) return void await fs.promises.copyFile(made, target);
    throw Error(problem.file && path.resolve(problem.file) === path.resolve(template) ? `Line ${problem.line} of the template: ${problem.message}` : problem.message);
  } finally { await fs.promises.rm(folder, { recursive: true, force: true }).catch(() => undefined); }
}

module.exports = { checkMarkup, transformMarkup, javaHome, readFindings };
