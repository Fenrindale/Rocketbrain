'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('the Windows titlebar reserves the native caption hit area outside its DOM controls', () => {
  const css = fs.readFileSync(path.join(__dirname, '..', 'desktop', 'workbench', 'rocketbrainWorkbench.css'), 'utf8');
  const titlebar = /\.monaco-workbench\.rb-workbench \.part\.titlebar > \.titlebar-container\s*\{([^}]+)\}/u.exec(css)?.[1];
  const reserve = /grid-template-columns:\s*max-content\s+minmax\(0,\s*1fr\)\s+minmax\((\d+)px,\s*max-content\)/u.exec(titlebar || '');
  assert.ok(reserve, 'the native titlebar needs a dedicated right-hand grid track');
  // The installed 1400 px window reported caption controls beginning 122 px before its right edge.
  assert.ok(Number(reserve[1]) >= 122, 'the custom controls must end before the native caption hit area');
  assert.match(css, /\.monaco-workbench\.rb-workbench \.rb-workbench-header\s*\{[^}]*grid-column:\s*2;/us,
    'the custom toolbar must remain in the bounded middle track');
});
