'use strict';

// Select source-level calls for a JDT definition probe. The selector only
// proposes candidates; the language server must confirm the exact target.
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { lexJava, parseJavaTokens } = require('../../src/spring/java');

const identifier = /^[A-Za-z_$][\w$]*$/;
const physical = value => process.platform === 'win32'
  ? path.resolve(value).toLowerCase() : path.resolve(value);

function sourceFiles(sourceRoots) {
  const files = [], seen = new Set();
  for (const source of sourceRoots) {
    const pending = [source.path];
    let examined = 0;
    while (pending.length && examined < 20000) {
      const directory = pending.pop();
      for (const entry of fs.readdirSync(directory, { withFileTypes: true })
        .sort((left, right) => left.name.localeCompare(right.name))) {
        examined++;
        if (entry.isSymbolicLink()) continue;
        const file = path.join(directory, entry.name);
        if (entry.isDirectory()) pending.push(file);
        else if (entry.isFile() && entry.name.endsWith('.java') && !seen.has(physical(file)) &&
          fs.statSync(file).size <= 1024 * 1024) {
          seen.add(physical(file));
          const text = fs.readFileSync(file, 'utf8');
          const lexical = lexJava(text);
          const parsed = parseJavaTokens({ text, uri: pathToFileURL(file).href }, lexical);
          files.push({ file, text, sourceRoot: source.path, parsed, tokens: lexical.tokens });
        }
      }
    }
  }
  return files;
}

function selectJavaCallCandidates(sourceRoots, limit = 40) {
  const files = sourceFiles(sourceRoots);
  const byFqn = new Map(), byPackage = new Map();
  for (const item of files) {
    const simple = path.basename(item.file, '.java');
    const type = item.parsed.types.find(value => value.name === simple &&
      ['class', 'interface', 'record'].includes(value.kind));
    if (!type) continue;
    const methods = new Set(type.methods.filter(method => !method.constructor &&
      !method.modifiers.includes('private') && identifier.test(method.name)).map(method => method.name));
    if (!methods.size) continue;
    const staticMethods = new Set(type.methods.filter(method => !method.constructor &&
      method.modifiers.includes('static') && !method.modifiers.includes('private') &&
      identifier.test(method.name)).map(method => method.name));
    const target = { ...item, name: simple, fqn: type.fqn,
      packageName: item.parsed.packageName, methods, staticMethods };
    if (byFqn.has(type.fqn)) byFqn.set(type.fqn, null);
    else byFqn.set(type.fqn, target);
  }
  for (const target of byFqn.values()) {
    if (!target) continue;
    const packageTargets = byPackage.get(target.packageName) || [];
    packageTargets.push(target);
    byPackage.set(target.packageName, packageTargets);
  }
  const candidates = [];
  for (const caller of files) {
    const imported = Object.values(caller.parsed.imports).map(fqn => byFqn.get(fqn)).filter(Boolean);
    const possible = [...new Set([...imported, ...(byPackage.get(caller.parsed.packageName) || [])])]
      .filter(target => target.file !== caller.file &&
        (!caller.parsed.imports[target.name] || caller.parsed.imports[target.name] === target.fqn));
    if (!possible.length) continue;
    const byName = new Map(), bindings = new Map();
    const assign = (name, target) => {
      if (!bindings.has(name)) bindings.set(name, target);
      else if (bindings.get(name) !== target) bindings.set(name, null);
    };
    for (const target of possible) {
      if (!byName.has(target.name)) byName.set(target.name, target);
      else byName.set(target.name, null);
    }
    for (const type of caller.parsed.types) {
      for (const field of type.fields) {
        const target = byFqn.get(field.type.name);
        if (target && possible.includes(target)) assign(field.name, target);
      }
    }
    const tokens = caller.tokens;
    for (let index = 0; index < tokens.length - 2; index++) {
      const target = byName.get(tokens[index].text);
      if (target && tokens[index + 1].kind === 'id' &&
          ['=', ';', ',', ')'].includes(tokens[index + 2].text) &&
          tokens[index - 1]?.text !== '.' && tokens[index - 1]?.text !== 'new') {
        assign(tokens[index + 1].text, target);
      }
    }
    for (let index = 0; index < tokens.length - 3; index++) {
      const receiver = tokens[index], method = tokens[index + 2];
      if (receiver.kind !== 'id' || tokens[index + 1].text !== '.' ||
          method.kind !== 'id' || tokens[index + 3].text !== '(' ||
          tokens[index - 1]?.text === '.') continue;
      const instance = bindings.get(receiver.text);
      const target = instance?.methods.has(method.text) ? instance :
        byName.get(receiver.text)?.staticMethods.has(method.text) ? byName.get(receiver.text) : null;
      if (!target) continue;
      candidates.push({ caller, target, method: method.text, offset: method.start,
        kind: instance === target ? 'instance' : 'static',
        crossSourceRoot: physical(caller.sourceRoot) !== physical(target.sourceRoot),
        samePackage: caller.parsed.packageName === target.packageName });
    }
  }
  return candidates.sort((left, right) => Number(right.crossSourceRoot) - Number(left.crossSourceRoot) ||
    Number(right.samePackage) - Number(left.samePackage) ||
    left.caller.file.localeCompare(right.caller.file) || left.offset - right.offset).slice(0, limit);
}

module.exports = { selectJavaCallCandidates };
