'use strict';

// A command that is registered twice ends the start of the extension in the app, while the fakes of the tests only keep the later one.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('no two places of the extension register a command of the same name', () => {
  const root = path.resolve(__dirname, '../src'), places = new Map();
  for (const name of fs.readdirSync(root, { recursive: true })) {
    if (!/\.js$/u.test(name)) continue;
    const text = fs.readFileSync(path.join(root, name), 'utf8'), names = new Map([...text.matchAll(/\bconst\s+(\w+)\s*=\s*'(rocketbrain\.[\w.]+)'/gu)].map(([, key, value]) => [key, value]));
    for (const [, id = '', key = ''] of text.matchAll(/\b(?:registerCommand|registerTextEditorCommand|command|register)\(\s*(?:'(rocketbrain\.[\w.]+)'|([A-Z_]+))\s*,/gu)) {
      const command = id || names.get(key); if (command) places.set(command, [...places.get(command) ?? [], name.replaceAll('\\', '/')]);
    }
  }
  assert.ok(places.size > 500, `only ${places.size} were found`);
  // extension.js registers this one early in the desktop app and tells navigation.js, which then leaves it out.
  const known = new Set(['rocketbrain.goToDeclarationOrUsages']);
  assert.deepEqual([...places].filter(([command, at]) => at.length > 1 && !known.has(command)), []);
});
