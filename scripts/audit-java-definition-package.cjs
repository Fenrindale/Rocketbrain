'use strict';

// Static installation check only. This script does not start the application,
// inspect a user profile, send input, or request a definition from a project.
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');

const gesture = /getLanguageId\(\)==="java"&&!vt\?"altKey"/g;
const definitionMessage = /muteMessage:this\.editor\.getModel\(\)\?\.getLanguageId\(\)!=="java"/g;
const trace = /__rocketbrainRecordJavaNavigation/g;

function readLimited(file, maximum = 64 * 1024 * 1024) {
  const size = fs.statSync(file).size;
  if (size > maximum) throw Error('The installation file exceeds the static audit limit.');
  return fs.readFileSync(file, 'utf8');
}

function inspectInstallation(root) {
  const app = path.join(fs.realpathSync(root), 'resources', 'app');
  const product = JSON.parse(readLimited(path.join(app, 'product.json'), 256 * 1024));
  const extension = JSON.parse(readLimited(path.join(app, 'extensions', 'rocketbrain', 'package.json'), 512 * 1024));
  if (product.nameShort !== 'Rocketbrain' || extension.publisher !== 'rocketbrain-local' ||
      extension.name !== 'rocketbrain') throw Error('Choose a Rocketbrain Desktop installation.');
  const bundleFile = path.join(app, 'out', 'vs', 'workbench', 'workbench.desktop.main.js');
  const bundle = readLimited(bundleFile);
  const entry = path.join(app, 'extensions', 'rocketbrain', extension.main || 'dist/extension.js');
  const desktop = product.rocketbrainDesktop || {};
  return {
    desktopVersion: desktop.version || null,
    extensionVersion: extension.version,
    embeddedVersionMatches: desktop.extensionVersion === extension.version,
    activation: {
      startup: extension.activationEvents?.includes('onStartupFinished') === true,
      java: extension.activationEvents?.includes('onLanguage:java') === true,
      entryPresent: fs.existsSync(entry)
    },
    javaCtrlGestureReads: [...bundle.matchAll(gesture)].length,
    javaDefinitionMessageReads: [...bundle.matchAll(definitionMessage)].length,
    javaNavigationTraceReads: [...bundle.matchAll(trace)].length,
    workbenchSha256: createHash('sha256').update(bundle).digest('hex')
  };
}

if (require.main === module) {
  const [registered, candidate] = process.argv.slice(2);
  if (!registered || !candidate) {
    process.stderr.write('Usage: node scripts/audit-java-definition-package.cjs <registered install root> <isolated candidate root>\n');
    process.exitCode = 2;
  } else {
    try {
      const result = { registered: inspectInstallation(registered),
        candidate: inspectInstallation(candidate) };
      process.stdout.write(JSON.stringify(result, null, 2) + '\n');
    } catch (error) {
      process.stderr.write('Static Java package audit failed: ' + error.message + '\n');
      process.exitCode = 1;
    }
  }
}

module.exports = { inspectInstallation };
