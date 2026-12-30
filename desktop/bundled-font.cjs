'use strict';

// JetBrains Mono 2.304, the editor font of the originals, as its authors published it under the SIL Open Font License 1.1
// (third-party/licenses/JetBrainsMono-2.304-OFL.txt). The files are the web fonts of
// https://github.com/JetBrains/JetBrainsMono/releases/download/v2.304/JetBrainsMono-2.304.zip, whose SHA-256 is
// 6f6376c6ed2960ea8a963cd7387ec9d76e3f629125bc33d1fdcd7eb7012f7bbf. Nothing in them was changed.
//
// The app doesn't install a font on the computer. The window gets the bytes with its code (rocketbrainFonts.ts) and every web view with
// the page around it (webview-frame.cjs): a font that has to be fetched first would come after the editor has measured its letters, and a
// web view may not fetch one at all.

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const folder = path.join(__dirname, 'fonts');
const files = Object.freeze([
  { name: 'JetBrainsMono-Regular.woff2', weight: '400', style: 'normal', sha256: 'a9cb1cd82332b23a47e3a1239d25d13c86d16c4220695e34b243effa999f45f2' },
  { name: 'JetBrainsMono-Bold.woff2', weight: '700', style: 'normal', sha256: 'c503cc5ec5f8b2c7666b7ecda1adf44bd45f2e6579b2eba0fc292150416588a2' },
  { name: 'JetBrainsMono-Italic.woff2', weight: '400', style: 'italic', sha256: 'cb6a1b246318ed3885d7dffa14a2609297fe80e9b8e500bea33b52fa312a36a4' },
  { name: 'JetBrainsMono-BoldItalic.woff2', weight: '700', style: 'italic', sha256: '3a013466c0eee979fb9d42c2d7a8887cd3645dc8b897cfc5b71781cf982efc5a' },
]);
const family = 'JetBrains Mono';
const fontAnchor = 'const fontFiles: readonly FontFile[] = []; // ROCKETBRAIN FONT FILES';

/** What a page needs to make the faces: their weight, their style and the file in Base64. */
function fontFiles(wanted = files) {
  return wanted.map(({ name, weight, style, sha256 }) => {
    const bytes = fs.readFileSync(path.join(folder, name));
    if (crypto.createHash('sha256').update(bytes).digest('hex') !== sha256) throw new Error(`The font file ${name} is not the pinned one.`);
    return { weight, style, data: bytes.toString('base64') };
  });
}

/** The source of rocketbrainFonts.ts with the files in it. */
function withFontFiles(source) {
  if (source.split(fontAnchor).length !== 2) throw new Error('The place of the font files changed.');
  return source.replace(fontAnchor, () => `const fontFiles: readonly FontFile[] = ${JSON.stringify(fontFiles())};`);
}

module.exports = { family, files, fontAnchor, fontFiles, withFontFiles };
