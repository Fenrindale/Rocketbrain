import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const names = [
  'idea-official-provisional-body-review-20261202.json',
  'idea-priority-residual-body-review-20261202.json',
  'idea-residual-nonui-body-review-20261202.json',
  'idea-ui-reference-body-review-20261202.json',
];
let removed = 0;
for (const name of names) {
  const file = path.join(root, 'docs', name);
  const data = JSON.parse(readFileSync(file, 'utf8'));
  for (const entry of data.entries) {
    for (const evidence of [entry.evidence, entry.bodyEvidence]) {
      if (!evidence) continue;
      for (const key of ['opening', 'conditionLines']) {
        if (Object.hasOwn(evidence, key)) {
          delete evidence[key];
          removed += 1;
        }
      }
    }
  }
  writeFileSync(file, `${JSON.stringify(data, null, 2)}\n`);
}
console.log(`Removed ${removed} raw official-document excerpt fields; URL, SHA and decisions retained.`);
