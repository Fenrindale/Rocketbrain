'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

// Minimum Gradle release that can run on each Java major, from Gradle's
// published compatibility matrix. Keep this table bounded to tested releases.
const minGradleForJava = new Map([
  [17, [7, 3]], [18, [7, 5]], [19, [7, 6]], [20, [8, 3]],
  [21, [8, 5]], [22, [8, 8]], [23, [8, 10]], [24, [8, 14]],
  [25, [9, 1]], [26, [9, 4]], [27, [9, 8]]
]);

const versionParts = value => {
  const match = /^(\d+)\.(\d+)(?:\.(\d+))?$/.exec(String(value || ''));
  return match ? [Number(match[1]), Number(match[2]), Number(match[3] || 0)] : undefined;
};
const atLeast = (version, threshold) => version[0] > threshold[0] ||
  version[0] === threshold[0] && version[1] >= threshold[1];

function maxJavaForGradle(version) {
  const parts = versionParts(version);
  if (!parts || parts[0] < 7 || parts[0] > 9) return undefined;
  let max;
  for (const [major, minimum] of minGradleForJava) {
    if (atLeast(parts, minimum)) max = major;
  }
  return max;
}

function inspectJdk(home) {
  if (!home || typeof home !== 'string' || !path.isAbsolute(home)) return undefined;
  try {
    const resolved = fs.realpathSync(home);
    if (!fs.statSync(path.join(resolved, 'bin', process.platform === 'win32' ? 'java.exe' : 'java')).isFile()) return undefined;
    const release = fs.readFileSync(path.join(resolved, 'release'), 'utf8');
    const version = /^JAVA_VERSION="?(\d+)(?:[.\-+_"]|$)/m.exec(release)?.[1];
    const major = Number(version);
    return Number.isSafeInteger(major) && major >= 17 ? { home: resolved, major } : undefined;
  } catch { return undefined; }
}

function candidateJdks(engineJavaHome, candidateHomes) {
  if (candidateHomes !== undefined) return [...new Set([engineJavaHome, ...candidateHomes].filter(Boolean))];
  const homes = [engineJavaHome, process.env.JAVA_HOME];
  const parents = [
    path.join(os.homedir(), '.jdks'),
    process.env.ProgramFiles && path.join(process.env.ProgramFiles, 'Java'),
    process.env.ProgramFiles && path.join(process.env.ProgramFiles, 'Eclipse Adoptium'),
    process.env.ProgramFiles && path.join(process.env.ProgramFiles, 'Microsoft')
  ].filter(Boolean);
  for (const parent of parents) {
    try {
      for (const entry of fs.readdirSync(parent, { withFileTypes: true })) {
        if (entry.isDirectory()) homes.push(path.join(parent, entry.name));
      }
    } catch { /* The JDK location is optional. */ }
  }
  return [...new Set(homes.filter(Boolean))];
}

function wrapperVersion(root) {
  try {
    const properties = fs.readFileSync(path.join(root, 'gradle', 'wrapper', 'gradle-wrapper.properties'), 'utf8');
    const url = /^distributionUrl\s*=\s*(.+)$/m.exec(properties)?.[1] || '';
    return /(?:^|[/\\])gradle-(\d+\.\d+(?:\.\d+)?)-(?:bin|all)\.zip(?:\?.*)?$/i.exec(url)?.[1];
  } catch { return undefined; }
}

function rootPath(folder) {
  return typeof folder === 'string' ? folder : folder?.uri?.fsPath || folder?.fsPath;
}

function projectJvmOverride(root) {
  try {
    const properties = fs.readFileSync(path.join(root, 'gradle.properties'), 'utf8');
    if (/^\s*org\.gradle\.java\.home\s*=/m.test(properties)) return 'gradle.properties';
  } catch { /* No project Gradle properties. */ }
  if (fs.existsSync(path.join(root, 'gradle', 'gradle-daemon-jvm.properties'))) return 'daemon criteria';
  return undefined;
}

function resolveGradleImportJdk({ workspaceFolders = [], engineJavaHome, configuredGradleJavaHome,
  candidateHomes } = {}) {
  const findings = [];
  for (const folder of workspaceFolders) {
    const root = rootPath(folder);
    if (!root || !fs.existsSync(path.join(root, 'gradlew')) && !fs.existsSync(path.join(root, 'gradlew.bat'))) continue;
    const version = wrapperVersion(root);
    if (!version) continue;
    findings.push({ root, gradleVersion: version, maxJava: maxJavaForGradle(version),
      projectJvmOverride: projectJvmOverride(root) });
  }
  if (configuredGradleJavaHome) {
    const configured = inspectJdk(configuredGradleJavaHome);
    const incompatible = configured && findings.find(item => item.maxJava && configured.major > item.maxJava);
    return { javaHome: configuredGradleJavaHome, findings, selectedAutomatically: false,
      ...(!configured ? { issue: 'The configured Gradle JVM is not an installed Java 17 or newer JDK.' } :
        incompatible ? { issue: `Gradle ${incompatible.gradleVersion} cannot run on the configured Java ${configured.major} JVM. Choose Java 17–${incompatible.maxJava}.` } : {}) };
  }
  if (!findings.length || findings.some(item => item.projectJvmOverride)) {
    return { javaHome: undefined, findings, selectedAutomatically: false };
  }
  if (findings.some(item => !item.maxJava)) {
    return { javaHome: undefined, findings, selectedAutomatically: false,
      issue: 'The Gradle wrapper version is outside Rocketbrain’s tested Java runtime compatibility table.' };
  }
  const maxJava = Math.min(...findings.map(item => item.maxJava));
  const engine = inspectJdk(engineJavaHome);
  if (engine && engine.major <= maxJava) {
    return { javaHome: undefined, findings, selectedAutomatically: false };
  }
  const candidates = candidateJdks(engineJavaHome, candidateHomes).map(inspectJdk).filter(Boolean)
    .filter(item => item.major <= maxJava).sort((a, b) => b.major - a.major || a.home.localeCompare(b.home));
  if (candidates.length) {
    return { javaHome: candidates[0].home, findings, selectedAutomatically: true };
  }
  return { javaHome: undefined, findings, selectedAutomatically: false,
    issue: `Gradle ${findings.map(item => item.gradleVersion).join(', ')} cannot run on the Java ${engine?.major || 'engine'} runtime. Configure a separate Gradle JVM (Java 17–${maxJava}).` };
}

module.exports = { maxJavaForGradle, inspectJdk, wrapperVersion, resolveGradleImportJdk };
