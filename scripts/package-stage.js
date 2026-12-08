'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const STAGE_PREFIX = 'rocketbrain-vsix-';

function relativePayloadPath(name) {
  if (typeof name !== 'string' || !name || path.isAbsolute(name)
    || name.split('/').some((part) => !part || part === '.' || part === '..' || part.includes('\\'))) {
    throw new Error(`Invalid VSIX payload path: ${name}`);
  }
  return name.split('/');
}

function removeVsixStage(stage, stagingBase = os.tmpdir()) {
  const resolvedBase = fs.realpathSync(stagingBase);
  const resolvedStage = fs.realpathSync(stage);
  if (path.dirname(resolvedStage) !== resolvedBase || !path.basename(resolvedStage).startsWith(STAGE_PREFIX)
    || !fs.lstatSync(stage).isDirectory()) {
    throw new Error(`Refusing to remove a path outside the owned VSIX staging area: ${stage}`);
  }
  fs.rmSync(stage, { recursive: true });
}

function stageVsixPayload(sourceRoot, payloads, stagingBase = os.tmpdir()) {
  const resolvedRoot = fs.realpathSync(sourceRoot);
  const stage = fs.mkdtempSync(path.join(stagingBase, STAGE_PREFIX));
  try {
    const ignore = path.join(sourceRoot, '.vscodeignore');
    if (!fs.lstatSync(ignore).isFile()) throw new Error('VSIX ignore rules are not a regular file.');
    fs.copyFileSync(ignore, path.join(stage, '.vscodeignore'), fs.constants.COPYFILE_EXCL);
    for (const name of payloads) {
      const parts = relativePayloadPath(name);
      if (parts.some((part) => part.toLowerCase() === '_local')) {
        throw new Error(`VSIX payload points into private _local data: ${name}`);
      }
      const source = path.join(sourceRoot, ...parts);
      if (!fs.lstatSync(source).isFile()) throw new Error(`VSIX payload is not a regular file: ${name}`);
      const resolvedSource = fs.realpathSync(source);
      const relativeSource = path.relative(resolvedRoot, resolvedSource);
      if (relativeSource === '..' || relativeSource.startsWith(`..${path.sep}`) || path.isAbsolute(relativeSource)) {
        throw new Error(`VSIX payload resolves outside the source tree: ${name}`);
      }
      if (relativeSource.split(path.sep).some((part) => part.toLowerCase() === '_local')) {
        throw new Error(`VSIX payload resolves into private _local data: ${name}`);
      }
      const target = path.join(stage, ...parts);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.copyFileSync(resolvedSource, target, fs.constants.COPYFILE_EXCL);
    }
    return stage;
  } catch (error) {
    removeVsixStage(stage, stagingBase);
    throw error;
  }
}

module.exports = { stageVsixPayload, removeVsixStage };
