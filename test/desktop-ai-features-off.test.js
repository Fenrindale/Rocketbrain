'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { sourcePath, patchText, patchSource } = require('../desktop/ai-features-off.cjs');
const { applyDesktopExtensionProfile } = require('../desktop/extension-profile.cjs');

const setting = "\t\t[ChatAIDisabledSettingId]: {\n\t\t\ttype: 'boolean',\n\t\t\tdescription: nls.localize('chat.disableAIFeatures', \"Disable and hide built-in AI features provided by GitHub Copilot, including chat and inline suggestions.\"),\n\t\t\tdefault: false,\n\t\t\tscope: ConfigurationScope.WINDOW,\n\t\t},\n";
const other = "\t\t'chat.other': {\n\t\t\ttype: 'boolean',\n\t\t\tdefault: false,\n\t\t},\n";

test('the AI features of Code OSS are registered as switched off, so that a new profile starts no agent host', () => {
  assert.equal(sourcePath, 'src/vs/workbench/contrib/chat/browser/chat.shared.contribution.ts');
  const patched = patchText(other + setting + other);
  assert.equal(patched, other + setting.replace('default: false', 'default: true') + other);
  assert.throws(() => patchText(other), /missing or repeated/);
  assert.throws(() => patchText(setting + setting), /missing or repeated/);
  assert.throws(() => patchSource(other + setting), /Unexpected original/);
  const patcher = fs.readFileSync(path.join(__dirname, '..', 'desktop', 'patch-workbench.cjs'), 'utf8');
  assert.match(patcher, /verify\(aiFeaturesPath, digest\(aiFeatures\), aiFeaturesSha256\);/);
  assert.match(patcher, /fs\.writeFileSync\(aiFeaturesFile, patchAiFeaturesSource\(aiFeatures\)\);/);
  const manifest = applyDesktopExtensionProfile(JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8')));
  assert.equal(manifest.contributes.configurationDefaults['chat.disableAIFeatures'], true);
});
