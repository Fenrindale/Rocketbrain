import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const file = path.join(root, 'docs/feature-status.json');
let raw = fs.readFileSync(file, 'utf8');
const excluded = ['IDEA-115', 'IDEA-116', 'IDEA-117', 'DG-089', 'DG-090', 'DG-091'];
const partial = ['IDEA-042', 'IDEA-071', 'IDEA-113', 'IDEA-118', 'DG-017', 'DG-058', 'DG-072', 'DG-096'];
const desktopExclusion = '현재 독립 Desktop 패키지에는 이 기능의 실행 경로가 포함되지 않는다.';

if (process.argv.includes('--fix')) {
  for (const [ids, status, label] of [
    [excluded, 'not-implemented', '미구현'],
    [partial, 'partial', '부분 구현'],
  ]) {
    for (const id of ids) {
      const marker = `"id": "${id}"`;
      const start = raw.indexOf(marker);
      const end = raw.indexOf('\n    {\n      "id":', start + marker.length);
      if (start < 0) throw Error(`Missing feature ${id}`);
      const slice = raw.slice(start, end < 0 ? undefined : end);
      const old = '"status": "implemented",\n      "label": "구현"';
      const target = `"status": "${status}",\n      "label": "${label}"`;
      if (!slice.includes(target) && !slice.includes(old)) throw Error(`Unexpected status for ${id}`);
      let changed = slice.replace(old, target);
      if (status === 'not-implemented' && !changed.includes(desktopExclusion)) {
        if (changed.includes('"remaining": []')) {
          changed = changed.replace('"remaining": []', `"remaining": ["${desktopExclusion}"]`);
        } else if (changed.includes('"remaining": [\n')) {
          changed = changed.replace('"remaining": [\n', `"remaining": [\n        "${desktopExclusion}",\n`);
        } else throw Error(`Unexpected remaining list for ${id}`);
      }
      raw = raw.slice(0, start) + changed + raw.slice(start + slice.length);
    }
  }
  const parsed = JSON.parse(raw);
  const statuses = ['implemented', 'partial', 'not-implemented', 'host-provided', 'unverified', 'platform-limited'];
  const counts = Object.fromEntries(statuses.map(status => [status,
    parsed.rows.filter(row => row.status === status).length]));
  const oldSummary = /  "summary": \{\r?\n    "implemented": \d+,\r?\n    "partial": \d+,\r?\n    "not-implemented": \d+,\r?\n    "host-provided": \d+,\r?\n    "unverified": \d+,\r?\n    "platform-limited": \d+\r?\n  \}/;
  if (!oldSummary.test(raw)) throw Error('Could not find the current feature summary.');
  raw = raw.replace(oldSummary, '  "summary": {\n' + statuses.map(status =>
    `    "${status}": ${counts[status]}`).join(',\n') + '\n  }');
  const oldScope = '"summaryScope": "기존 확장과 과거 범위 검사 이력의 합계다. 현재 독립 Desktop 설치본의 기능 완성률이나 원본 제품 동등성 지표가 아니다."';
  const targetScope = '"summaryScope": "현재 Desktop에서 명시적으로 제외되거나 부분 제공되는 14행을 상태에 반영했다. 나머지 구현 표시는 공개 소스와 과거 실행 근거이며 현행 설치본 또는 원본 제품 동등성 수치가 아니다."';
  if (!raw.includes(oldScope) && !raw.includes(targetScope)) throw Error('The feature summary scope changed; review it manually.');
  raw = raw.replace(oldScope, targetScope);
  const oldDefinition = '"definition": "Rocketbrain 자체 명령·화면·엔진 연결이 없다. 외부 확장 존재를 구현으로 세지 않는다."';
  const targetDefinition = '"definition": "현재 독립 Desktop 패키지에 해당 명령·화면·엔진 연결이 없다. 별도 소스 구현 이력은 검증란에 남긴다."';
  if (!raw.includes(oldDefinition) && !raw.includes(targetDefinition)) throw Error('The not-implemented definition changed; review it manually.');
  raw = raw.replace(oldDefinition, targetDefinition);
  fs.writeFileSync(file, raw);
}

const data = JSON.parse(fs.readFileSync(file, 'utf8'));
if (data.total !== 216 || data.rows.length !== 216) throw Error('Feature census changed.');
for (const row of data.rows) {
  const desktop = row.desktopAssessment?.status;
  if (desktop === 'not-provided' && row.status !== 'not-implemented') {
    throw Error(`Excluded Desktop feature is counted as delivered: ${row.id}`);
  }
  if ((desktop === 'partial' || desktop?.endsWith('-partial')) && row.status === 'implemented') {
    throw Error(`Partial Desktop feature is counted as complete: ${row.id}`);
  }
}
for (const id of excluded) {
  const row = data.rows.find(row => row.id === id);
  if (row?.desktopAssessment?.status !== 'not-provided' || row.status !== 'not-implemented') {
    throw Error(`Desktop-excluded feature is still counted as delivered: ${id}`);
  }
  if (!row.remaining.includes(desktopExclusion)) throw Error(`Desktop exclusion is absent from remaining scope: ${id}`);
}
for (const id of partial) {
  const row = data.rows.find(row => row.id === id);
  if (!row?.desktopAssessment || row.status !== 'partial') {
    throw Error(`Partial Desktop feature is still counted as complete: ${id}`);
  }
}
const counts = Object.fromEntries(Object.keys(data.summary).map(status => [status,
  data.rows.filter(row => row.status === status).length]));
if (Object.entries(counts).some(([status, count]) => data.summary[status] !== count) ||
    Object.values(counts).reduce((a, b) => a + b, 0) !== 216) {
  throw Error('Feature summary disagrees with its 216 rows.');
}
const table = new Map();
for (const line of fs.readFileSync(path.join(root, 'docs/FEATURES.md'), 'utf8').split(/\r?\n/)) {
  const id = /^\|\s*((?:IDEA|DG)-\d+)\s*\|/.exec(line)?.[1];
  if (!id) continue;
  if (table.has(id)) throw Error(`Duplicate feature table row: ${id}`);
  const label = /\|\s*([^|]+)\s*\|\s*$/.exec(line)?.[1]?.trim();
  table.set(id, label);
}
if (table.size !== data.rows.length) throw Error(`Feature table has ${table.size} rows; expected ${data.rows.length}.`);
for (const row of data.rows) {
  if (table.get(row.id) !== row.label) {
    throw Error(`Feature table status disagrees with JSON: ${row.id} (${table.get(row.id)} vs ${row.label})`);
  }
}
console.log(JSON.stringify({ rows: data.rows.length, counts, desktopExcluded: excluded.length,
  desktopPartialCorrected: partial.length }));
