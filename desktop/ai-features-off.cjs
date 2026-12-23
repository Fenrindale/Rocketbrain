'use strict';

const crypto = require('node:crypto');

// The AI features of Code OSS stay off (desktop/extension-profile.cjs sets chat.disableAIFeatures). The first window of a new profile does not
// know that default yet when it restores: it took the features for switched on and started the agent host with its Copilot program. The setting
// itself is therefore registered as switched on.
const sourcePath = 'src/vs/workbench/contrib/chat/browser/chat.shared.contribution.ts';
const sourceSha256 = '82d1aa2c2ae036fe95908522ed7478fcd163ab5747816d1cfe94e3c2273cdb4a';
const before = 'including chat and inline suggestions."),\n\t\t\tdefault: false,\n';
const after = 'including chat and inline suggestions."),\n\t\t\tdefault: true,\n';

function patchText(source) {
  const setting = source.indexOf('\t\t[ChatAIDisabledSettingId]: {\n'), first = source.indexOf(before);
  if (setting < 0 || first < setting || first - setting > 400 || source.indexOf(before, first + 1) >= 0) throw new Error('Pinned setting of the AI features is missing or repeated.');
  return source.slice(0, first) + after + source.slice(first + before.length);
}

function patchSource(source) {
  const normalized = source.replaceAll('\r\n', '\n');
  const received = crypto.createHash('sha256').update(normalized).digest('hex');
  if (received !== sourceSha256) throw new Error(`Unexpected original ${sourcePath} (SHA-256 ${received}).`);
  return patchText(normalized);
}

module.exports = { sourcePath, sourceSha256, patchText, patchSource };
