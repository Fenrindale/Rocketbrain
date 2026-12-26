'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { zipArchive } = require('../../src/zip-writer');

// Stand-ins for a jar of Lombok and for the folders of an engine, for what is decided before any Java runs.

/** A jar with the manifest that Lombok has. `text` makes another file of the same version. */
const lombokJar = (version = '1.18.90', text = 'a stand-in') => zipArchive({ 'META-INF/MANIFEST.MF': `Manifest-Version: 1.0\r\nPremain-Class: lombok.launch.Agent\r\nLombok-Version: ${version}\r\n\r\n`,
  LICENSE: 'The license of the stand-in.\n', 'lombok/launch/Agent.class': text });
const sha256 = bytes => crypto.createHash('sha256').update(bytes).digest('hex');

function temporary(t, name = 'rb-lombok-') {
  const root = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), name)));
  t.after(() => fs.rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
  return root;
}
function write(root, files) {
  for (const [name, text] of Object.entries(files)) { const file = path.join(root, name); fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); }
  return root;
}

/** What resolveLaunch wants to see of a JDK and of Eclipse JDT LS: { javaHome, serverPath }. */
function engineFolders(root) {
  write(root, { 'jdk/release': 'JAVA_VERSION="25.0.5"\nIMPLEMENTOR="Eclipse Adoptium"\n', [`jdk/bin/${process.platform === 'win32' ? 'java.exe' : 'java'}`]: '',
    'jdtls/plugins/org.eclipse.equinox.launcher_1.0.0.jar': 'launcher', 'jdtls/plugins/org.eclipse.jdt.ls.core_1.0.0.jar': 'core',
    ...Object.fromEntries(['win', 'linux', 'linux_arm', 'mac', 'mac_arm'].map(name => [`jdtls/config_${name}/config.ini`, 'osgi.bundles=\n'])) });
  return { javaHome: path.join(root, 'jdk'), serverPath: path.join(root, 'jdtls') };
}

/** The engine has saved what it knows of the projects, a while `later` than now. */
function saved(data, later = 0) {
  const file = path.join(write(data, { '.metadata/.plugins/org.eclipse.core.resources/.safetable/org.eclipse.core.resources': '' }), '.metadata/.plugins/org.eclipse.core.resources/.safetable/org.eclipse.core.resources'), time = new Date(Date.now() + later);
  fs.utimesSync(file, time, time);
}

module.exports = { engineFolders, lombokJar, saved, sha256, temporary, write };
