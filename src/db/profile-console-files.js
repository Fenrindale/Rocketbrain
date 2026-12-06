'use strict';

const fs = require('node:fs');
const { randomUUID } = require('node:crypto');
const {createProfileConsoleStore,maxBytes,maxFiles} = require('./profile-console-store');
const {localGlobalStorageUri} = require('./local-storage-uri');

const scheme = 'rocketbrain-profile-sql';
const isProfileConsole = document => document?.uri?.scheme === scheme;

function registerProfileConsoleFiles(vscode, context) {
  const files = new Map();
  const saved = createProfileConsoleStore(localGlobalStorageUri(context,vscode),vscode);
  const changes = new vscode.EventEmitter();
  const parent = vscode.Uri.from({ scheme, path: '/' });
  const item = uri => {
    const record = files.get(uri.toString()) || saved.load(uri);
    if (!record) throw vscode.FileSystemError.FileNotFound(uri);
    files.set(uri.toString(),record);
    return record;
  };
  const forbidden = uri => { throw vscode.FileSystemError.NoPermissions(uri); };
  const provider = {
    onDidChangeFile: changes.event,
    watch: () => ({ dispose() {} }),
    stat(uri) {
      if (uri.toString() === parent.toString()) return { type: vscode.FileType.Directory, ctime: 0, mtime: 0, size: 0 };
      const profile = /^\/([a-f\d-]{36})\/?$/i.exec(uri.path || '');
      if (profile) {
        if (!fs.existsSync(saved.profileDirectory(profile[1]))) {
          throw vscode.FileSystemError.FileNotFound(uri);
        }
        try { saved.list(profile[1]); }
        catch (problem) { if (problem.code === 'ENOENT') throw vscode.FileSystemError.FileNotFound(uri); throw problem; }
        return {type:vscode.FileType.Directory,ctime:0,mtime:0,size:0};
      }
      const { ctime, mtime, contents } = item(uri);
      return { type: vscode.FileType.File, ctime, mtime, size: contents.byteLength };
    },
    readDirectory(uri) {
      if (uri.toString() === parent.toString()) return [
        ...[...files.values()].filter(record=>!record.persistent)
          .map(({uri:file})=>[file.path.slice(1),vscode.FileType.File]),
        ...saved.profiles().map(profile=>[profile,vscode.FileType.Directory])
      ];
      const profile = /^\/([a-f\d-]{36})\/?$/i.exec(uri.path || '');
      if (!profile) throw vscode.FileSystemError.FileNotADirectory(uri);
      return saved.list(profile[1]).map(record=>[record.uri.path.split('/').at(-1),vscode.FileType.File]);
    },
    readFile: uri => Uint8Array.from(item(uri).contents),
    writeFile(uri, contents, options) {
      const record = item(uri);
      if (!options?.overwrite || !(contents instanceof Uint8Array) || contents.byteLength > maxBytes) {
        throw vscode.FileSystemError.NoPermissions(uri);
      }
      const next = {...record,contents:Buffer.from(contents),mtime:Math.max(Date.now(),record.mtime+1)};
      if (record.persistent) saved.write(next,record);
      files.set(uri.toString(),next);
      changes.fire([{ type: vscode.FileChangeType.Changed, uri }]);
    },
    createDirectory: forbidden,
    delete(uri) {
      const record=item(uri);
      if (!record.persistent) throw vscode.FileSystemError.NoPermissions(uri);
      saved.remove(record);
      files.delete(uri.toString());
      changes.fire([{type:vscode.FileChangeType.Deleted,uri}]);
    },
    rename: forbidden
  };
  context.subscriptions.push(changes, vscode.workspace.registerFileSystemProvider(scheme, provider, { isCaseSensitive: true }));
  return {
    create(label, text) {
      if (files.size >= maxFiles) throw Error('Close old profile console editors before opening more.');
      const name = label.replace(/[^\p{L}\p{N} _-]+/gu, ' ').trim().slice(0, 48) || 'SQL Console';
      const uri = vscode.Uri.from({ scheme, path: `/${name} ${randomUUID().slice(0, 12)}.sql` });
      const time = Date.now();
      const contents=Buffer.from(text);
      if (contents.byteLength > maxBytes) throw Error('The SQL console exceeds 256 KiB.');
      files.set(uri.toString(), { uri, contents, ctime: time, mtime: time });
      changes.fire([{ type: vscode.FileChangeType.Created, uri }]);
      return uri;
    },
    openOrCreate(profileId,database,label,text,activeUris) {
      const result=saved.openOrCreate(profileId,database,label,text,activeUris);
      files.set(result.record.uri.toString(),result.record);
      if (result.created) changes.fire([{type:vscode.FileChangeType.Created,uri:result.record.uri}]);
      return {uri:result.record.uri,created:result.created};
    },
    remove(uri) {
      if (files.delete(uri.toString())) changes.fire([{ type: vscode.FileChangeType.Deleted, uri }]);
    },
    deletePersistent(uri) { provider.delete(uri); },
    listPersistent(profileId) { return saved.list(profileId).map(record=>({
      uri:record.uri,profileId:record.profileId,database:record.database,ctime:record.ctime,mtime:record.mtime
    })); }
  };
}

module.exports = { isProfileConsole, registerProfileConsoleFiles };
