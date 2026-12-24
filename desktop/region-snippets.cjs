'use strict';

const fs = require('node:fs');
const path = require('node:path');

// The languages that Code OSS brings have two templates each that write the comments of a folding region. The originals list no such rows; their
// comments come with Surround With. In a string and in a comment they were the only rows, and because their names begin with #, a typed # opened
// the list with them wherever a language names it among its signs: Enter wrote //#endregion behind {@link #.
const isRegion = template => [template?.prefix].flat().every(name => /^#(?:end ?)?region$/iu.test(name ?? ''));

/** Takes them out of the extensions in a folder. Answers the languages that had them. */
function removeRegionSnippets(extensions) {
  const languages = new Set();
  for (const name of fs.readdirSync(extensions)) {
    const manifestFile = path.join(extensions, name, 'package.json'); if (!fs.existsSync(manifestFile)) continue;
    const manifest = JSON.parse(fs.readFileSync(manifestFile, 'utf8')), given = manifest.contributes?.snippets; if (!Array.isArray(given)) continue;
    const kept = given.filter(({ language, path: file }) => {
      const source = path.join(extensions, name, file), templates = Object.entries(JSON.parse(fs.readFileSync(source, 'utf8'))), others = templates.filter(([, template]) => !isRegion(template));
      // Two languages can share a file, which has none of them any more for the second one.
      if (others.length < templates.length) { languages.add(language); fs.writeFileSync(source, JSON.stringify(Object.fromEntries(others))); }
      if (!others.length) languages.add(language); return others.length > 0;
    });
    if (kept.length === given.length) continue;
    if (kept.length) manifest.contributes.snippets = kept; else delete manifest.contributes.snippets;
    fs.writeFileSync(manifestFile, JSON.stringify(manifest));
  }
  return [...languages];
}

if (require.main === module) {
  try {
    const [folder, ...extra] = process.argv.slice(2); if (!folder || extra.length) throw new Error('Usage: node desktop/region-snippets.cjs <folder of the built-in extensions>');
    const languages = removeRegionSnippets(folder); if (!languages.includes('java')) throw new Error('The templates of the Java extension are not the ones that were expected.');
    console.log(JSON.stringify({ regionSnippetsRemoved: languages }));
  } catch (error) { console.error(error.message); process.exitCode = 1; }
}

module.exports = { removeRegionSnippets };
