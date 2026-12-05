import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const source = JSON.parse(readFileSync(join(root, 'docs/datagrip-ui-reference-controls-20261203.json'), 'utf8'));
const topicSource = JSON.parse(readFileSync(join(root, 'docs/datagrip-official-topic-census-20261202.json'), 'utf8'));

// These are proposed input contracts, not observations or implementation verdicts.
const contracts = {
  'add-edit-filter': ['base', 'TODO filter editor', 'TODO settings filter Add/Edit', 'Name the filter and select patterns', 'Dismiss the editor and reopen its list', 'Save and filter TODO results by the chosen patterns'],
  'add-edit-pattern-dialog': ['base', 'TODO pattern editor', 'TODO settings pattern Add/Edit', 'Enter a regular expression and choose case/style', 'Dismiss the editor and reopen its list', 'Save and find matching comments in the TODO window'],
  'code-folding-settings': ['base', 'Editor code folding settings', 'Open Code Folding from Settings', 'Change gutter arrow and fold-by-default choices', 'Cancel Settings and reopen an SQL file', 'Apply the choice and reopen the SQL file to inspect folding'],
  'code-style-markdown': ['file-type: Markdown', 'Markdown code style settings', 'Open Markdown Code Style settings for an available Markdown file', 'Change wrapping or indentation for a sample document', 'Cancel Settings and compare formatting', 'Apply and format the sample, then reopen Settings'],
  'custom-plugin-repositories': ['base', 'Plugin repository editor', 'From Plugins settings open Manage Plugin Repositories', 'Add or edit a repository URL and run Check Now', 'Dismiss URL edit and repository dialog', 'Save the repository and inspect its list and plugin filtering'],
  'documentation-tool-window': ['base', 'Documentation tool window', 'Open Quick Documentation, then its tool window or press Ctrl+Q twice', 'Navigate history and change a Documentation option', 'Close or remove the window and restore editor focus', 'Reopen and verify symbol or cell documentation follows the chosen option'],
  'inlay-hints': ['base: SQL console; plugin-dependent hint groups', 'SQL inlay hint settings', 'Open Editor > Inlay Hints or the menu on a visible hint', 'Toggle a SQL hint group and inspect parameter or JOIN hints', 'Cancel Settings or dismiss the hint menu', 'Apply, reopen a query console, and compare visible hint groups'],
  'menus-and-toolbars-appearance-settings': ['base', 'Menu and toolbar customizer', 'Open Menus and Toolbars from Settings', 'Add or move an action in a chosen menu or toolbar', 'Cancel the child dialog and Settings', 'Apply, inspect the actual menu position, then restore defaults'],
  'plugins-settings': ['base; gallery availability depends on distribution', 'Plugin management', 'Open Plugins from Settings', 'Filter installed plugins and open the plugin settings menu', 'Cancel a plugin action or leave Settings', 'Apply an allowed enable/disable or local install and inspect restart state'],
  'run-debug-configuration-xslt': ['bundled-plugin: XSLT', 'XSLT run configuration editor', 'Open Run/Debug Configurations and select XSLT', 'Set input, output and execution parameters', 'Cancel the configuration editor', 'Save and run against a local fixture, then inspect output'],
  'settings-accessibility': ['base; OS-dependent controls', 'Accessibility settings', 'Open Accessibility from Settings', 'Change an available zoom, contrast, reader or sound option', 'Cancel Settings and inspect the prior UI state', 'Apply and restart where required, then inspect the affected UI or event'],
  'settings-code-style-html': ['file-type: HTML', 'HTML code style settings', 'Open HTML Code Style settings for an available HTML file', 'Change indentation, wrapping or tag spacing', 'Cancel Settings and compare formatting', 'Apply and format a sample, then reopen Settings'],
  'settings-code-style-other-file-types': ['file-type: other text', 'Other File Types code style', 'Open Other File Types Code Style settings', 'Change scheme or indentation for a supported text file', 'Cancel Settings and compare formatting', 'Apply and format the sample, then reopen Settings'],
  'settings-code-style-xml': ['file-type: XML', 'XML code style settings', 'Open XML Code Style settings for an available XML file', 'Change indentation, wrapping or a CDATA rule', 'Cancel Settings and compare formatting', 'Apply and format a sample, then reopen Settings'],
  'settings-file-colors': ['base; Files tool window and project scopes', 'File Colors settings', 'Open File Colors from Settings', 'Associate an existing scope with a color and editor or Files visibility', 'Cancel Settings and inspect prior tabs and Files colors', 'Apply and inspect color placement and persistence'],
  'settings-quick-lists': ['base', 'Quick Lists editor and popup', 'Open Quick Lists from Settings', 'Add a list, action and separator, then assign an available shortcut', 'Cancel list editing and check the saved list', 'Apply, invoke the popup and inspect action order'],
  'settings-required-plugins': ['base; project plugin dependencies', 'Required Plugins settings', 'Open Required Plugins in project Settings', 'Add a plugin with minimum and maximum versions', 'Cancel Add/Edit and inspect the prior list', 'Apply and reopen the project to inspect the requirement notice'],
  'settings-scopes': ['base; attached project files', 'File Scopes editor', 'Open Scopes from Settings', 'Create local or shared scope with pattern and tree inclusion', 'Cancel or enter an invalid pattern and inspect list state', 'Apply and use the scope in Files or a supported search'],
  'settings-smart-keys': ['base', 'Editor Smart Keys settings', 'Open Editor > General > Smart Keys', 'Change one caret, pairing, paste or reformat option', 'Cancel Settings and type in a disposable editor', 'Apply and type the same input, then reopen Settings'],
  'settings-smart-keys-html-css': ['file-type: HTML/CSS', 'HTML/CSS Smart Keys settings', 'Open HTML/CSS Smart Keys settings', 'Change tag or attribute completion on an HTML fixture', 'Cancel Settings and type the same input', 'Apply and compare the resulting tag or attribute'],
  'settings-smart-keys-json': ['file-type: JSON', 'JSON Smart Keys settings', 'Open JSON Smart Keys settings', 'Change comma, quote or colon behavior in a JSON fixture', 'Cancel Settings and type the same input', 'Apply and compare the resulting JSON'],
  'settings-smart-keys-markdown': ['file-type: Markdown', 'Markdown Smart Keys settings', 'Open Markdown Smart Keys settings', 'Change table, list or link typing behavior in a Markdown fixture', 'Cancel Settings and type the same input', 'Apply and compare the resulting Markdown'],
  'settings-todo': ['base', 'TODO patterns and filters settings', 'Open TODO from Settings or the TODO window filter control', 'Add a pattern and filter through their child dialogs', 'Cancel a child dialog and then Settings', 'Apply, reopen Settings and filter a TODO window result'],
  'settings-updates': ['standalone distribution', 'Updates settings', 'Open Updates from Settings', 'Choose an available check channel and use Check Now or ignored updates', 'Cancel Settings or the ignored-updates editor', 'Apply and inspect subsequent check and ignored-version behavior'],
  'todo-tool-window': ['base; VCS tab depends on integration', 'TODO tool window', 'Open View > Tool Windows > TODO', 'Switch Project/Current File/Scope tabs and use filter or navigation', 'Close the window and restore editor focus', 'Reopen, select a TODO and use F4 or preview source'],
};

const pages = source.pages.filter(page => page.priorDocumentVerdict === 'new-independent-flow');
if (pages.length !== 25 || Object.keys(contracts).length !== 25) throw Error('Expected 25 DataGrip UI Reference candidates.');
const slugs = new Set(pages.map(page => page.slug));
if (slugs.size !== pages.length || Object.keys(contracts).some(slug => !slugs.has(slug))) {
  throw Error('The curated contracts no longer match the official-page review.');
}
const topics = new Map(topicSource.topics.map(topic => [topic.url, topic]));
const candidates = pages.sort((a, b) => a.slug.localeCompare(b.slug, 'en')).map(page => {
  const topic = topics.get(page.officialUrl);
  if (!topic || topic.manualTriage?.verdict !== 'new-independent-flow' ||
      topic.manualTriage.target !== page.priorDocumentTarget) {
    throw Error(`Prior body review differs for ${page.slug}.`);
  }
  const [condition, flow, entry, input, cancel, result] = contracts[page.slug];
  return {
    id: `DG-UIREF-SCREEN-104-${page.slug.toUpperCase().replaceAll('-', '_')}`,
    title: page.title,
    officialUrl: page.officialUrl,
    cachedOfficialHtmlSha256: page.officialHtmlSha256,
    priorBodyReview: { verdict: page.priorDocumentVerdict, target: page.priorDocumentTarget,
      basis: topic.manualTriage.reviewBasis },
    condition, flow,
    gatesToObserve: { entry, input, cancel, result },
    state: 'candidate-original-installed-unobserved',
    sourceImplementationAssessment: 'not-audited-in-this-ledger',
    countedInP0ScreenGates: false,
  };
});
if (new Set(candidates.map(item => item.id)).size !== candidates.length ||
    new Set(candidates.map(item => item.officialUrl)).size !== candidates.length ||
    candidates.some(item => Object.values(item.gatesToObserve).some(value => !value))) {
  throw Error('Duplicate candidate or incomplete observation gate.');
}
const data = {
  schemaVersion: 1,
  asOf: '2026-12-05',
  product: 'DataGrip 2026.3',
  source: 'docs/datagrip-ui-reference-controls-20261203.json',
  relatedOfficialBodyReview: 'docs/datagrip-official-topic-census-20261202.json',
  purpose: 'Initial distinct screen-flow candidates inside previously reviewed UI Reference pages; gates are future tests, not observed outcomes.',
  sourcePageCount: 141,
  candidatePageCount: candidates.length,
  baseOrGeneralCandidates: candidates.filter(item => !item.condition.startsWith('file-type:') && !item.condition.startsWith('bundled-plugin:')).length,
  fileTypeOrPluginCandidates: candidates.filter(item => item.condition.startsWith('file-type:') || item.condition.startsWith('bundled-plugin:')).length,
  originalInstalledObserved: 0,
  rocketbrainInstalledObserved: 0,
  pairedAccepted: 0,
  canonicalP0ScreenGateIncrease: 0,
  candidates,
};
const jsonPath = join(root, 'docs/datagrip-ui-reference-screen-candidates-104.json');
const mdPath = join(root, 'docs/datagrip-ui-reference-screen-candidates-104.md');
const json = JSON.stringify(data, null, 2) + '\n';
const md = [
  '# DataGrip UI Reference 화면 흐름 후보',
  '',
  '2026-12-05. 공식 DataGrip 2026.3 UI Reference 141페이지의 기존 본문 판정 중 `new-independent-flow` 25페이지를 별도 화면 입력 계약 후보로 정리했다. [기계 판독 원장](datagrip-ui-reference-screen-candidates-104.json)에 각 페이지의 공식 URL·저장된 HTML 해시·이전 판정·조건과 진입/입력/취소/결과 관문을 연결했다.',
  '',
  `일반 화면 후보 **${data.baseOrGeneralCandidates}개**, 파일 형식·번들 플러그인 조건 후보 **${data.fileTypeOrPluginCandidates}개**다. 이 숫자는 새 미구현 기능이나 완성률이 아니다. 원본 DataGrip과 Rocketbrain 설치본의 직접 관찰 및 동일 입력 수락은 각각 **0/25**이며 기존 P0 **46화면·322관문** 분모를 늘리지 않는다. Rocketbrain 소스 구현 상태는 이 원장에서 판정하지 않았다.`,
  '',
  '| 화면 후보 | 조건 | 기존 분류 |',
  '| --- | --- | --- |',
  ...candidates.map(item => `| [${item.title}](${item.officialUrl}) | ${item.condition} | \`${item.priorBodyReview.target}\` |`),
  '',
  '다음에는 같은 파일·프로필·데이터 소스 조건에서 Craft Anything CLI로 원본의 진입, 활성 조건, 팝업·도구창 위치, 취소, 오류, 성공, 재시작 결과를 기록한다. 그 뒤 Rocketbrain 설치본을 같은 입력으로 대조하고 소스 구현 상태를 별도 감사한다. 이 원장은 25페이지의 저장된 공식 본문 분류를 재사용했으며 현재 본문 변경 여부와 DataGrip 전체 557주제 중 다른 화면 후보는 후속 조사 대상이다.',
  '',
  '재생성: `node scripts/build-datagrip-screen-candidates-104.mjs` / 대조: `node scripts/build-datagrip-screen-candidates-104.mjs --check`.',
  '',
].join('\n');
if (process.argv.includes('--check')) {
  if (readFileSync(jsonPath, 'utf8') !== json || readFileSync(mdPath, 'utf8') !== md) {
    throw Error('DataGrip screen candidate artifacts differ from the source review.');
  }
} else {
  writeFileSync(jsonPath, json);
  writeFileSync(mdPath, md);
}
console.log(`DataGrip UI Reference candidates: ${candidates.length}; base/general ${data.baseOrGeneralCandidates}; file-type/plugin ${data.fileTypeOrPluginCandidates}; paired 0`);
