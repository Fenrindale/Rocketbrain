'use strict';

// Whether a file of a project stands where its path says. The project itself may be opened over a junction, a mapped folder or a short name such as
// C:\Users\RUNNER~1; below it nothing may lead to another place.

const fs = require('node:fs/promises');
const path = require('node:path');

async function standsInProject(root, file) {
  const own = path.relative(root, file);
  if (path.isAbsolute(own) || own.split(path.sep)[0] === '..') return false;
  const [base, real] = await Promise.all([fs.realpath(root), fs.realpath(file)]);
  return path.relative(path.join(base, own), real) === '';
}

module.exports = { standsInProject };
