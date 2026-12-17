'use strict';

const path = require('node:path');

// The environments of request files: http-client.env.json for everybody and http-client.private.env.json for oneself. A request
// file sees the nearest file of each kind, in its own folder or above it, that names the environment; the private one goes first.

const PUBLIC = 'http-client.env.json', PRIVATE = 'http-client.private.env.json';
const object = value => !!value && typeof value === 'object' && !Array.isArray(value);

function parseEnvironments(text, file = PUBLIC) {
  let value; try { value = JSON.parse(text.replace(/^\uFEFF/u, '') || '{}'); } catch (error) { throw Error(`${path.basename(file)} is no valid JSON: ${error.message}`, { cause: error }); }
  if (!object(value)) throw Error(`${path.basename(file)} needs an object with an environment for each name`);
  return Object.fromEntries(Object.entries(value).filter(([, values]) => object(values)));
}

// The folders a request file looks into, its own first; never above the project.
function foldersAbove(folder, root) {
  const folders = [], inside = path.relative(root ?? folder, folder);
  if (inside.startsWith('..') || path.isAbsolute(inside)) return [folder];
  for (let now = folder; ; now = path.dirname(now)) { folders.push(now); if (path.relative(root ?? folder, now) === '' || path.dirname(now) === now) return folders; }
}

// `read(file)` gives the text of a file or undefined.
function createEnvironments(read) {
  const load = async (folder, name) => { const file = path.join(folder, name), text = await read(file); return text === undefined ? undefined : { file, environments: parseEnvironments(text, file) }; };
  const pair = async folder => ({ folder, public: await load(folder, PUBLIC), private: await load(folder, PRIVATE) });
  const names = item => [...new Set([...Object.keys(item.public?.environments ?? {}), ...Object.keys(item.private?.environments ?? {})])];
  return {
    // `folders` are the other places of the project that hold such files.
    async list(file, root, folders = []) {
      const above = foldersAbove(path.dirname(file), root), near = await Promise.all(above.map(pair)), own = [...new Set(near.flatMap(names))];
      const far = await Promise.all(folders.filter(folder => !above.some(item => path.relative(item, folder) === '')).map(pair)), others = [];
      for (const item of far) for (const name of names(item)) if (!own.includes(name) && !others.some(other => other.name === name)) others.push({ name, folder: item.folder });
      return { own, others };
    },
    async values(name, file, root, folders = []) {
      if (!name) return { values: {}, files: {} };
      const above = foldersAbove(path.dirname(file), root), places = [...above, ...folders.filter(folder => !above.some(item => path.relative(item, folder) === ''))];
      const find = async kind => { for (const folder of places) { const found = await load(folder, kind); if (found && Object.hasOwn(found.environments, name)) return { file: found.file, values: found.environments[name] }; } return undefined; };
      const open = await find(PUBLIC), own = await find(PRIVATE);
      if (!open && !own) throw Error(`The environment ${name} is in no environment file of this request`);
      const { SSLConfiguration: secure, ...hidden } = own?.values ?? {}, { SSLConfiguration: ignored, ...shown } = open?.values ?? {}, security = object(hidden.Security) || object(shown.Security) ? { ...shown.Security, ...hidden.Security, Auth: { ...shown.Security?.Auth, ...hidden.Security?.Auth } } : undefined;
      return { values: { ...shown, ...(ignored !== undefined && { SSLConfiguration: ignored }), ...hidden, ...(security && { Security: security }) }, files: { public: open?.file, private: own?.file }, ...(object(secure) && { secure }) };
    },
  };
}

module.exports = { PRIVATE, PUBLIC, createEnvironments, foldersAbove, parseEnvironments };
