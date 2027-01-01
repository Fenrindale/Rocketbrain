'use strict';

// Configure GPG Key… of Settings > Version Control > Git (docs/desktop-05810-git-settings.md): whether Git signs the commits of a repository, and
// with which key. Both are kept in the config of the repository, where Git reads them.

/** The keys that can sign: [{ id, name }]. text: what gpg --with-colons says; a key has the user IDs that follow it. */
function secretKeys(text) {
  const keys = []; let own;
  for (const line of String(text).split(/\r?\n/)) {
    const fields = line.split(':');
    // r and e: revoked and expired; S among the last capabilities: some part of the key signs.
    if (fields[0] === 'sec') { own = /[rend]/.test(fields[1]) || !/[sS]/.test(fields[11] ?? '') ? undefined : { id: fields[4], name: '' }; if (own) keys.push(own); }
    else if (fields[0] === 'uid' && own && !own.name && !/[re]/.test(fields[1])) own.name = fields[9].replace(/\\x([0-9a-f]{2})/gi, (_all, code) => String.fromCharCode(parseInt(code, 16)));
  }
  return keys;
}

/** actions: those of the Git window. */
function createSigning({ actions }) {
  const read = async (root, key) => (await actions.git(root, ['config', '--get', key], { allow: [1], quiet: true })).out.trim();
  async function state(root) {
    const on = /^(?:true|yes|on|1)$/i.test(await read(root, 'commit.gpgSign')), format = await read(root, 'gpg.format');
    return { on, key: await read(root, 'user.signingKey'), ...format && format !== 'openpgp' ? { format } : {} };
  }
  /** Git starts the program it would sign with, so that the same keys are found. */
  async function keys(root) {
    const own = await read(root, 'gpg.program'), name = own ? `'${own.replace(/\\/g, '/').replace(/'/g, `'\\''`)}'` : 'gpg';
    const { out, code } = await actions.git(root, ['-c', `alias.rocketbrain-keys=!${name} --batch --list-secret-keys --with-colons`, 'rocketbrain-keys'], { allow: [1, 2, 126, 127, 128], quiet: true });
    return code === 0 ? secretKeys(out) : [];
  }
  /** roots: every repository of the project. */
  async function set(roots, { on, key }) {
    if (on && !/^[0-9A-Fa-f]{8,64}$/.test(key ?? '')) throw Error('Select a key.');
    for (const root of roots) {
      await actions.git(root, ['config', '--local', 'commit.gpgSign', on ? 'true' : 'false']);
      if (on) await actions.git(root, ['config', '--local', 'user.signingKey', key]);
    }
  }
  return { state, keys, set };
}

module.exports = { secretKeys, createSigning };
