'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { inspectJdk } = require('./new-project-core');

function physicalPath(value, kind, label) {
  if (typeof value !== 'string' || !path.isAbsolute(value) || value.length > 4096) {
    throw Error(`${label} must be an absolute local path.`);
  }
  const stat = fs.lstatSync(value);
  if (stat.isSymbolicLink() || (kind === 'file' ? !stat.isFile() : !stat.isDirectory())) {
    throw Error(`${label} must be a physical ${kind}.`);
  }
  return fs.realpathSync.native(value);
}

async function reviewBuildImportSettings(model, choice) {
  if (!choice || choice.status !== 'continue') throw Error('Choose build import settings before continuing.');
  if (model === 'maven') {
    const userSettings = String(choice.userSettings || '').trim();
    const localRepository = String(choice.localRepository || '').trim();
    return { 'maven.userSettings': userSettings
      ? physicalPath(userSettings, 'file', 'Maven user settings') : '',
    'maven.localRepository': localRepository
      ? physicalPath(localRepository, 'directory', 'Maven local repository') : '' };
  }
  if (model === 'gradle') {
    const distribution = choice.distribution;
    if (!['wrapper', 'local'].includes(distribution)) throw Error('Choose a supported Gradle distribution.');
    const javaHome = String(choice.javaHome || '').trim();
    const selectedJdk = javaHome ? physicalPath(javaHome, 'directory', 'Gradle JVM') : '';
    if (selectedJdk) await inspectJdk(selectedJdk);
    const userHome = String(choice.userHome || '').trim();
    const selectedUserHome = userHome ? physicalPath(userHome, 'directory', 'Gradle user home') : '';
    const gradleHome = distribution === 'local'
      ? physicalPath(String(choice.gradleHome || '').trim(), 'directory', 'Gradle distribution') : '';
    if (gradleHome) {
      const lib = path.join(gradleHome, 'lib');
      const launchers = fs.readdirSync(lib).filter(name => /^gradle-launcher-[\d.]+\.jar$/.test(name));
      if (launchers.length !== 1) throw Error('The Gradle distribution needs one launcher JAR in lib.');
    }
    return { gradleDistribution: distribution, gradleImportHome: gradleHome,
      gradleJavaHome: selectedJdk, gradleUserHome: selectedUserHome };
  }
  throw Error('Build import settings are available for Maven and Gradle projects.');
}

module.exports = { reviewBuildImportSettings };
