'use strict';

// What Settings > Version Control > Git and > Confirmation say of the Git windows (docs/desktop-05810-git-settings.md).

const oneOf = (...values) => value => values.includes(value);
const isFlag = value => typeof value === 'boolean';
const whole = (least, most) => value => Number.isInteger(value) && value >= least && value <= most;
const names = value => Array.isArray(value) && value.length <= 200 && value.every(item => typeof item === 'string' && item.length <= 500);
// name: [the setting, what it is without one, what it may be]
const OPTIONS = Object.freeze({
  warnCrlf: ['rocketbrain.git.warnCrlf', true, isFlag],
  warnDetachedHead: ['rocketbrain.git.warnDetachedHead', true, isFlag],
  warnLargeFiles: ['rocketbrain.git.warnLargeFiles', true, isFlag],
  largeFileSize: ['rocketbrain.git.largeFileSize', 50, whole(1, 100000)],
  warnFileNames: ['rocketbrain.git.warnFileNames', true, isFlag],
  cherryPickSuffix: ['rocketbrain.git.cherryPickSuffix', true, isFlag],
  updateRejectedPush: ['rocketbrain.git.updateRejectedPush', false, isFlag],
  showPushDialog: ['rocketbrain.git.showPushDialog', true, isFlag],
  showPushDialogForProtected: ['rocketbrain.git.showPushDialogForProtected', false, isFlag],
  protectedBranches: ['rocketbrain.git.protectedBranches', Object.freeze(['master', 'main']), names],
  updateMethod: ['rocketbrain.git.updateMethod', 'merge', oneOf('merge', 'rebase')],
  cleanWorkingTree: ['rocketbrain.git.cleanWorkingTree', 'shelve', oneOf('stash', 'shelve')],
  fetchTags: ['rocketbrain.git.fetchTags', 'auto', oneOf('auto', 'sync', 'always', 'never')],
  stashDiff: ['rocketbrain.git.stashDiff', 'local', oneOf('local', 'parent')],
  confirmUpdate: ['rocketbrain.vcs.confirm.update', true, isFlag],
  confirmDrop: ['rocketbrain.vcs.confirm.dropCommits', true, isFlag],
  patchCreated: ['rocketbrain.vcs.confirm.patch', 'ask', oneOf('ask', 'nothing', 'explorer')],
  limitHistory: ['rocketbrain.vcs.history.limit', true, isFlag],
  historyRows: ['rocketbrain.vcs.history.rows', 1000, whole(1, 50000)],
  // Those of Advanced Settings (desktop/workbench/rocketbrainAdvancedSettings.ts registers them).
  safeForcePush: ['rocketbrain.git.safeForcePush', true, isFlag],
  warnForcePush: ['rocketbrain.git.warnForcePush', true, isFlag],
  skipHooks: ['rocketbrain.git.skipHooks', false, isFlag],
  windowsCertificates: ['rocketbrain.git.windowsCertificates', false, isFlag],
  openUpdateInfo: ['rocketbrain.git.openUpdateInfo', true, isFlag],
  branchNameSymbol: ['rocketbrain.git.branchNameSymbol', '-', value => typeof value === 'string' && value.length <= 20],
});
const DEFAULTS = Object.freeze(Object.fromEntries(Object.entries(OPTIONS).map(([name, [, usual]]) => [name, usual])));

/** The settings as they are now; what does not fit counts as not set. */
function gitSettings(vscode) {
  const all = vscode.workspace.getConfiguration?.();
  return Object.fromEntries(Object.entries(OPTIONS).map(([name, [key, usual, fits]]) => { const value = all?.get?.(key); return [name, fits(value) ? value : usual]; }));
}
/** Changes some of them, each where it is kept: the value of a project stands before the one of the user. */
async function changeGitSettings(vscode, changes) {
  const all = vscode.workspace.getConfiguration(), { Global, Workspace } = vscode.ConfigurationTarget ?? { Global: 1, Workspace: 2 };
  for (const [name, value] of Object.entries(changes ?? {})) {
    const [key, , fits] = Object.hasOwn(OPTIONS, name) ? OPTIONS[name] : [];
    if (!key || !fits(value)) throw Error('This is no option of the Git windows.');
    await all.update(key, value, all.inspect?.(key)?.workspaceValue === undefined ? Global : Workspace);
  }
  return gitSettings(vscode);
}

/** Whether a branch is one of the protected ones. Each of these is a name or a regular expression for whole names, as in the originals. */
function isProtectedBranch(name, patterns) {
  return patterns.some(pattern => {
    const text = pattern.trim(); if (!text) return false; if (text === name) return true;
    try { return new RegExp(`^(?:${text})$`).test(name); } catch { return false; }
  });
}
/** The branches of the remotes that are protected. refs: what readRefs of git-log-data.js answers. */
const protectedRemotes = (refs, patterns) => refs.remote.filter(({ name, remote }) => isProtectedBranch(name.slice(remote.length + 1), patterns));
/** What git fetch is told of tags. */
const tagFlags = Object.freeze({ auto: [], sync: ['--prune-tags'], always: ['--tags'], never: ['--no-tags'] });
/** git pull takes only these. */
const pullTagFlags = Object.freeze({ auto: [], sync: [], always: ['--tags'], never: ['--no-tags'] });

/** What git is told before its command so that it trusts what Windows trusts. */
const certificateFlags = ({ windowsCertificates }, platform = process.platform) => windowsCertificates && platform === 'win32' ? ['-c', 'http.sslBackend=schannel'] : [];

module.exports = { OPTIONS, DEFAULTS, certificateFlags, gitSettings, changeGitSettings, isProtectedBranch, protectedRemotes, tagFlags, pullTagFlags };
