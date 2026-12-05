import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const read = name => JSON.parse(fs.readFileSync(path.join(root, name), 'utf8'));
const overlay = read('docs/datagrip-official-topic-overlay-20261205.json');
const requirements = read('docs/reference-requirements-20261201.json');
const inventory = read('docs/datagrip-functional-inventory-20261202.json');
const triage = read('docs/datagrip-p0-topic-triage-20261202.json');
const prior = ['106', '107', '108', '109'].map(v => read('docs/datagrip-requirement-link-proposals-' + v + '.json'));
const screens = read('docs/datagrip-ui-reference-screen-candidates-104.json');
const flows = read('docs/datagrip-priority-screen-flow-dedupe-20261205.json');
const V = 'DG-GAP-VCS-FULL-001';
const R = 'DG-GAP-REMOTE-VCS-001';
const P = 'DG-GAP-PROJECT-FILES-001';
const s = (slug, ids, entry, input, result, finding, newCandidates = []) =>
  ({slug: slug + '.html', ids, entry, input, result, finding, newCandidates});
const selected = [
  s('manage-projects-hosted-on-github', [R, V], 'Git | Clone > GitHub', 'Log in, choose an account or organization repository, target directory and optional shallow history.', 'Clone creates the local repository; opening it maps its Git root.', 'The remote VCS gap owns clone and project open. The organization list is documented, but this page alone does not prove GitHub Enterprise Server authentication.'),
  s('github-add-cloned-repositories-and-share-directories', [R, P, V], 'Git | Clone > URL, then Files > Attach Directory', 'Clone into a folder, choose the trust/open branch, attach the folder and register its Git directory mapping; sharing can instead create a local Git root and remote.', 'Files displays the attached directory and Git controls target that root.', 'This is a distinct URL clone and attach workflow from account-list clone; the three existing gaps cover each stage.'),
  s('fork-github-projects', [V, R], 'Git | GitHub | Sync Fork', 'With origin pointing to a GitHub fork, select an account if prompted and sync against upstream.', 'DataGrip adds or reuses upstream, fetches and rebases; mismatched remotes or unsupported multiple roots give an error.', 'The VCS gap already has DG-VCS-GITHUB-FORK acceptance.'),
  s('settings-version-control-github', [R, V], 'Settings > Version Control > GitHub', 'Add accounts, choose project default, SSH clone, connection timeout and pull-request viewed/unread options.', 'Subsequent clone and review actions use the chosen account and settings.', 'Account/clone belongs to remote VCS; review presentation belongs to full VCS.'),
  s('settings-version-control-git', [V, R], 'Settings > Version Control > Git', 'Test Git executable; select staging, update, fetch, push, protected branch, credential helper and signing options.', 'Git commands and their confirmation dialogs follow those settings.', 'The VCS gap already includes commit, push, update and signing states; credential helper is relevant to remote clone authentication.'),
  s('settings-version-control-directory-mappings', [V, R], 'Settings > Version Control > Directory Mappings', 'Add, edit or remove a directory-to-VCS mapping and inspect grey unregistered or red invalid roots.', 'The selected root receives Git actions; unmapped or invalid roots do not.', 'DG-VCS-MAP-02 and DG-VCS-BACKEND-01 already cover this exact mapping dialog.'),
  s('settings-version-control-gitlab', [V], 'Settings > Version Control > GitLab', 'Add an account, choose SSH clone and mark opened merge-request files as viewed.', 'GitLab clone and review use the chosen settings when the separate plugin is enabled.', 'The full VCS gap owns GitLab account and review; do not infer built-in availability.'),
  s('set-up-a-gitlab-account', [V], 'Settings > Version Control > GitLab > Add', 'Install the GitLab plugin, enter a token, choose the default account and renew an expired token.', 'Authenticated GitLab projects and merge requests become available or show a token warning.', 'DG-VCS-GITLAB and backend/plugin conditions already cover this account flow.'),
  s('adding-files-to-version-control', [DG('088'), V], 'Commit Alt+0 > Unversioned Files > Add to VCS', 'Select files or a changelist and press Ctrl+Alt+A; inspect tracked, untracked and ignored state.', 'The files become tracked, with status and editor gutter changes visible.', 'DG-VCS-ADD-STATUS names this action; DG-088 covers SQL file versioning.'),
  s('commit-and-push-changes', [DG('088'), V], 'Commit Alt+0 or Ctrl+K; Git > Push', 'Select files, hunks or a changelist, enter message/checks, optionally amend, then review remote/branch in Push.', 'A local commit is created; push publishes it or shows rejection and update choices.', 'DG-VCS-COMMIT and DG-VCS-PUSH already separate local commit from remote push.'),
  s('manage-branches', [V], 'Header VCS widget or Git tool window > Branches', 'Create, checkout, rename, favorite, compare or delete branches; handle dirty checkout and multi-root choices.', 'Branch state and incoming/outgoing indicators update, with rollback paths if checkout fails.', 'DG-VCS-BRANCH-DIRTY and DG-VCS-MULTIROOT already specify the stateful branch flow.'),
  s('resolve-conflicts', [DG('088'), V], 'Conflicts dialog after merge, rebase, pull, cherry-pick or patch', 'Accept Yours/Theirs or use three-pane Merge, Apply Changes, Save and Close or Abort.', 'Resolved files leave the conflict list; aborted or incomplete merges retain their distinct Git states.', 'DG-VCS-MERGE-RESOLVE already specifies this dialog, not just a generic diff.'),
  s('sync-with-a-remote-repository', [V], 'Git > Fetch, Pull or Update Project Ctrl+T', 'Choose remote/branch and merge or rebase options; inspect Update Info afterward.', 'Fetch leaves local files unchanged; Pull/Update integrate changes and may show conflicts.', 'DG-VCS-REMOTE and DG-VCS-UPDATE-INFO already distinguish these outcomes.'),
  s('undo-changes', [DG('088'), V], 'Commit > Rollback, or Git Log > Undo/Revert/Drop/Reset', 'Choose files, target changelist or reset mode; respect protected branch limits.', 'Uncommitted files revert or commits are undone, reversed or rewritten according to the selected action.', 'The full VCS gap includes history editing and rollback, while DG-088 scopes SQL files.'),
  s('version-control-tool-window', [V, DG('095')], 'View > Tool Windows > Version Control, Alt+9', 'Switch Console, Local Changes, History, Log and Update Info tabs when supported by backend.', 'Each tab shows its own command result, changed files or history; the window can move/hide.', 'The full VCS gap lists backend-specific tabs; DG-095 covers tool-window placement, not VCS behavior.'),
  s('version-control-tool-window-console-tab', [V], 'Version Control > Console after a VCS command', 'Inspect generated command and output, toggle wrapping or clear/close the tab.', 'The output is visible until cleared or closed; closing loses previous input.', 'DG-VCS-BACKEND-04 already captures the transient console result.'),
  s('log-tab', [V], 'Git tool window Alt+9 > Log', 'Filter roots/branches, select commits, inspect Changed Files and Commit Details, then use branch actions.', 'The graph and right-side panes update for the selected history and root.', 'DG-VCS-LOG-SCREEN already defines the four-pane result.'),
  s('differences-viewer', [DG('088'), V], 'Files > select two files > Ctrl+D, or Commit > Show Diff', 'Switch side-by-side/unified, navigate F7/Shift+F7, change whitespace granularity and accept or append changes.', 'Diff shows additions, modifications and deletions; editable local side receives accepted changes.', 'DG-088 covers SQL-file diff; full VCS covers repository diffs, with this page specifying the viewer controls.'),
  s('comparing-files-and-folders', [DG('088'), P], 'Files > two files or directories > Ctrl+D', 'Compare files or folder content/timestamps; filter differences and choose left/right copy actions.', 'The viewer displays differences and optional folder synchronization copies the selected files.', 'DG-088 covers SQL/DDL diff, not arbitrary directory comparison and synchronization; add a separate candidate.', ['DG-REQ-CAND-110-FOLDER-COMPARE-SYNC']),
  s('commit-dialog', [V], 'Settings > Version Control > Commit', 'Choose message inspection and reformat, cleanup, TODO or advanced post-commit checks.', 'Commit flow applies the selected checks; post-commit checks do not undo an already created commit.', 'DG-VCS-COMMIT already includes checks and advanced options.'),
  s('settings-version-control-confirmation', [V], 'Settings > Version Control > Confirmation', 'Choose prompts for created/deleted files, update strategy, read-only unlock and change markers.', 'Subsequent VCS actions show a prompt or proceed silently according to policy.', 'DG-VCS-CONFIRM already records create/delete/update/patch/unlock distinctions.'),
  s('settings-version-control-changelist-conflicts', [V], 'Settings > Version Control > Changelists', 'Enable per-file split changes and inactive-list conflict prompts; choose shelf, move, switch or ignore.', 'Editing a file in an inactive changelist follows the selected conflict route.', 'The full VCS gap includes changelist behavior; this page provides the specific conflict dialog branches.'),
  s('managing-changelists', [V], 'Commit Alt+0 > Changes > New Changelist', 'Name a list, mark it active, move files with Alt+Shift+M and optionally track context.', 'New edits join the active list; moved changes commit independently.', 'DG-VCS-CHANGESET already distinguishes changelists from Git staging.'),
  s('shelving-and-unshelving-changes', [V], 'Commit Alt+0 > Shelve or Stash', 'Shelve selected tracked changes or stash all; unshelve to a chosen list and resolve patch conflicts.', 'Changes leave or re-enter the working tree; shelf and Git stash remain separate stores.', 'DG-VCS-SHELF-STASH already states the distinct semantics.'),
  s('using-patches', [V], 'Commit/Log/History > Create Patch; Git > Patch > Apply', 'Choose file/clipboard, base path, reverse/encoding; preview conflicts and map target path/changelist.', 'Patch is exported or applied to pending changes, with conflicts presented before commit.', 'DG-VCS-PATCH already covers create/apply and path mapping.'),
  s('work-with-github-pull-requests', [V], 'Git > GitHub > View Pull Requests', 'Filter and open a request, checkout branch or worktree, review diff and submit comments.', 'Review status, comments and merge/close state update in the Pull Requests window.', 'The full VCS gap covers PR lifecycle; this page documents the reviewer branch and inline review mode.'),
  s('work-with-gitlab-merge-requests', [V], 'Git > GitLab > View Merge Requests', 'Filter, open, checkout or worktree, inspect timeline and submit review comments.', 'Review mode and merge-request state update, conditional on the GitLab plugin/account.', 'DG-VCS-GITLAB-REVIEW already covers this plugin-dependent reviewer flow.'),
  s('create-and-merge-gitlab-merge-requests', [V], 'GitLab Merge Requests window > Create Merge Request', 'Choose base/head repository and branch, title, description, reviewers and squash/delete options.', 'A draft becomes a merge request and can be reviewed, merged or closed.', 'DG-VCS-GITLAB and DG-VCS-GITLAB-REVIEW cover author and reviewer paths.'),
  s('edit-project-history', [V], 'Git Log Alt+9 > commit context', 'Edit message, amend, fixup/squash, drop or extract selected changes, respecting protected branches.', 'History rewrites only where allowed and changed commits receive new hashes.', 'DG-VCS-HISTORY already names these operations and protected-branch restrictions.'),
  s('investigate-changes', [V, DG('088')], 'Git Log Alt+9 or file > Show History', 'Filter commits, compare revisions, open a repository snapshot or inspect blame/affected files.', 'Log, History or diff shows the chosen revision and file changes.', 'DG-VCS-HISTORY-VIEW covers the separate investigation panes; DG-088 covers SQL-file change review.'),
  s('use-tags-to-mark-specific-commits', [V], 'Git Log > New Tag or header VCS widget > Tags', 'Name an ordinary/annotated tag, checkout or push it; select fetch-tag policy.', 'The tag labels a commit and can be searched, pushed or checked out in detached HEAD.', 'The full VCS gap includes tags as history actions.'),
  s('handling-issues', [V], 'Settings > Version Control > Issue Navigation', 'Map an issue-ID regex to a URL replacement expression; click a matching ID in Git Log.', 'The matching commit message segment opens the issue in a browser.', 'The full VCS gap covers Git history but not configurable external issue links; add a separate candidate.', ['DG-REQ-CAND-110-ISSUE-NAVIGATION']),
  s('opening-files-from-command-line', ['DG-NEW-GENERAL-CLI', P], 'DataGrip command-line launcher', 'Pass a folder or file path and optional --line/--column values.', 'A project folder opens; a standalone file opens in LightEdit unless already in a project.', 'The existing general CLI candidate and project-files gap cover the path and open outcome.'),
  s('recent-files-and-changes', [DG('094')], 'Ctrl+E, Ctrl+Shift+E or View > Recent Changes', 'Search recently opened/edited files or locations; select a local change and open its diff.', 'The target file/location opens and a local revision can be inspected or reverted.', 'DG-094 explicitly covers recent files and Local History recovery.'),
  s('main-version-control-shortcuts', [V, DG('095')], 'Git > VCS Operations Popup or Alt+Backtick', 'Invoke Commit, Update, Rollback, Push or VCS windows using the documented Windows shortcuts.', 'The context action or VCS window opens; available popup commands depend on enabled VCS.', 'The full VCS gap owns actions; DG-095 covers their menu/popup surface.'),
  s('settings-version-control-log', [V], 'Settings > Version Control > Log', 'Set references/tags, diff preview, columns, indexing and file-history layout.', 'The Log and History panes display commits using those preferences.', 'DG-VCS-LOG-SCREEN and DG-VCS-HISTORY-VIEW already cover these panes.'),
  s('apply-changes-from-one-branch-to-another', [V], 'Git > Merge/Rebase or Log > Cherry-pick', 'Choose branches/commits and options; continue or abort conflicts and inspect the result.', 'Merge preserves commits, rebase rewrites hashes and cherry-pick applies selected changes.', 'DG-VCS-MERGE, DG-VCS-REBASE and DG-VCS-CHERRY-PICK already separate these operations.'),
  s('set-up-GPG-commit-signing', [V], 'Settings > Version Control > Git > Configure GPG Key', 'Select a key available through external GPG and enable commit signing.', 'New commits are signed and Log Commit Details displays signature state.', 'DG-VCS-GPG already specifies the IDE control and external-key condition.'),
  s('version-control-tool-window-update-info-tab', [V], 'Git > Update Project, then Git tool window > Update Info', 'Filter new commits, select all for changed files, inspect diff or cherry-pick.', 'The tab lists commits and affected files since the last synchronization.', 'DG-VCS-UPDATE-INFO already specifies the post-update tab.'),
  s('version-control-tool-window-history-tab', [V, DG('088')], 'File/directory context > Git > Show History', 'Filter branch, choose revision, open diff, affected paths or renamed-file trail.', 'A History tab for the selected path shows revisions and preview.', 'DG-VCS-HISTORY-VIEW covers this tab; DG-088 covers SQL-file history.')
];
function DG(number) { return 'DG-' + number; }
const newCandidates = [
  {id:'DG-REQ-CAND-110-FOLDER-COMPARE-SYNC', sourceSlug:'comparing-files-and-folders.html',
    entry:'Files > select two directories > Compare Directories or Ctrl+D.',
    input:'Choose content, size or timestamp comparison; filter paths and choose copy direction per file.',
    result:'A folder-diff list appears and selected files synchronize from left to right or right to left.',
    boundary:'DG-088 is SQL/DDL version diff and merge; DG-GAP-PROJECT-FILES-001 is project file lifecycle, neither specifies arbitrary folder synchronization.'},
  {id:'DG-REQ-CAND-110-ISSUE-NAVIGATION', sourceSlug:'handling-issues.html',
    entry:'Settings > Version Control > Issue Navigation.',
    input:'Map an issue identifier regular expression to an issue URL replacement expression.',
    result:'Matching commit-message IDs in Git Log become links to the external issue tracker.',
    boundary:'DG-GAP-VCS-FULL-001 covers Git history inspection, without issue-pattern configuration or external issue navigation.'}
];

const topics = new Map(overlay.topics.map(t => [t.slug, t]));
const validIds = new Set([
  ...requirements.rows.filter(r => r.product === 'DataGrip').map(r => r.id),
  ...inventory.gaps.map(g => g.id),
  ...triage.newIndependentCandidates.map(c => c.id),
  ...prior.flatMap(batch => batch.newCandidates.map(c => c.id))
]);
const slugFromUrl = url => new URL(url).pathname.split('/').at(-1);
const screenSlugs = new Set(screens.candidates.map(r => slugFromUrl(r.officialUrl)));
const flowSlugs = new Set(flows.rows.map(r => slugFromUrl(r.url)));
const priorSlugs = new Set(prior.flatMap(batch => batch.rows.map(r => r.slug)));
const seen = new Set();
for (const row of selected) {
  if (seen.has(row.slug)) throw Error('Duplicate: ' + row.slug);
  seen.add(row.slug);
  const topic = topics.get(row.slug);
  if (!topic || topic.directRequirementIds.length || topic.screenCandidateIds.length ||
      screenSlugs.has(row.slug) || flowSlugs.has(row.slug) || priorSlugs.has(row.slug)) {
    throw Error('Not remaining unlinked non-screen topic: ' + row.slug);
  }
  if (!topic.priorBodyReview?.officialHtmlSha256) throw Error('Missing recorded body hash: ' + row.slug);
  if ((!row.ids.length && !row.newCandidates.length) || row.ids.some(id => !validIds.has(id))) {
    throw Error('Unknown requirement/gap link: ' + row.slug);
  }
  for (const key of ['entry','input','result','finding']) if (!row[key]) throw Error('Missing ' + key + ': ' + row.slug);
}
if (selected.length !== 40) throw Error('Expected 40 selected topics, got ' + selected.length);
const candidateIds = new Set();
for (const candidate of newCandidates) {
  if (candidateIds.has(candidate.id) || validIds.has(candidate.id) || !seen.has(candidate.sourceSlug)) {
    throw Error('Duplicate or detached candidate: ' + candidate.id);
  }
  candidateIds.add(candidate.id);
}
for (const row of selected) for (const id of row.newCandidates) if (!candidateIds.has(id)) throw Error('Undefined candidate: ' + id);
for (const candidate of newCandidates) if (!selected.some(row => row.newCandidates.includes(candidate.id))) throw Error('Unreferenced candidate: ' + candidate.id);
const rows = selected.map(item => {
  const topic = topics.get(item.slug);
  return {
    slug:item.slug, url:topic.url, title:topic.title,
    priorWorkGroup:topic.category.workGroup, priorTriageTarget:topic.triageTarget,
    recordedOfficialHtmlSha256:topic.priorBodyReview.officialHtmlSha256,
    proposedRequirementIds:item.ids, newCandidateIds:item.newCandidates,
    documentedEntry:item.entry, documentedInput:item.input, documentedResult:item.result,
    reviewFinding:item.finding,
    originalInstalledObserved:false, rocketbrainInstalledObserved:false, rocketbrainSourceReassessed:false
  };
});
const priorCount = prior.reduce((n,b) => n+b.rows.length,0);
const output = {
  schemaVersion:1, asOf:'2026-12-05', product:'DataGrip 2026.3',
  baseOverlay:'docs/datagrip-official-topic-overlay-20261205.json',
  priorProposals:['106','107','108','109'].map(v => 'docs/datagrip-requirement-link-proposals-' + v + '.json'),
  sourceMethod:'A fifth bounded review of official help page bodies without direct requirement URLs, concentrated on clone/account, VCS actions and their windows. Recorded HTML hashes come from the prior census. No original or Rocketbrain installed interaction was observed.',
  counts:{
    previouslyUnlinkedOfficialTopics:overlay.counts.topicsWithoutDirectRequirementLink,
    priorProposalTopics:priorCount,
    remainingBeforeThisBatch:overlay.counts.topicsWithoutDirectRequirementLink-priorCount,
    selectedTopics:rows.length,
    remainingAfterThisBatch:overlay.counts.topicsWithoutDirectRequirementLink-priorCount-rows.length,
    existingRequirementGapOrCandidateLinksProposed:rows.reduce((n,r) => n+r.proposedRequirementIds.length,0),
    newRequirementCandidates:newCandidates.length,
    originalInstalledObserved:0, rocketbrainInstalledObserved:0
  },
  rows,
  newCandidates:newCandidates.map(c => ({...c,evidenceUrl:topics.get(c.sourceSlug).url}))
};
const md = [
  '# DataGrip 공식 문서 요구사항 연결 제안: 다섯 번째 묶음','',
  '2026-12-05. 공식 주제 ' + rows.length + '개를 추가 검토했다. 누적 ' + (priorCount+rows.length) + '/' + output.counts.previouslyUnlinkedOfficialTopics + '개이며 아직 직접 연결 제안이 없는 주제는 ' + output.counts.remainingAfterThisBatch + '개다. 기존 216행 원장은 수정하지 않는다.','',
  '기존 요구사항·갭·후보 연결 ' + output.counts.existingRequirementGapOrCandidateLinksProposed + '건, 새 후보 ' + newCandidates.length + '건이다. 원본 및 Rocketbrain 설치본 입력 검증은 각각 0/' + rows.length + '건이다.','',
  '| 공식 주제 | 제안 연결 | 진입·입력·결과와 판단 |','| --- | --- | --- |',
  ...rows.map(r => '| ['+r.title.replace(' | DataGrip Documentation','').replaceAll('|','\\|')+']('+r.url+') | '+[...r.proposedRequirementIds,...r.newCandidateIds].join(', ')+' | '+[r.documentedEntry,r.documentedInput,r.documentedResult,r.reviewFinding].join(' ')+' |'),
  '','## 신규 후보','',
  '| 후보 | 진입·입력·결과 | 기존 범위와 경계 |','| --- | --- | --- |',
  ...output.newCandidates.map(c => '| ['+c.id+']('+c.evidenceUrl+') | '+[c.entry,c.input,c.result].join(' ')+' | '+c.boundary+' |'),
  '','## 분류 보정과 제한','',
  '- [GitHub clone](https://www.jetbrains.com/help/datagrip/2026.3/manage-projects-hosted-on-github.html)의 계정/조직 목록 복제와 [URL clone 후 Attach](https://www.jetbrains.com/help/datagrip/2026.3/github-add-cloned-repositories-and-share-directories.html)의 디렉터리·VCS 루트 등록은 서로 다른 경로다. 둘 다 DG-GAP-REMOTE-VCS-001에 연결한다.',
  '- [GitHub settings](https://www.jetbrains.com/help/datagrip/2026.3/settings-version-control-github.html)은 계정·SSH·시간 제한·PR 표시 설정을 기술한다. GitHub Enterprise Server의 실제 인증 성공과 Rocketbrain의 해당 흐름은 이 문서만으로 판정할 수 없다.',
  '- [GitLab account](https://www.jetbrains.com/help/datagrip/2026.3/set-up-a-gitlab-account.html), [GitLab review](https://www.jetbrains.com/help/datagrip/2026.3/work-with-gitlab-merge-requests.html)는 별도 플러그인 조건을 유지한다.',
  '- [Compare files and folders](https://www.jetbrains.com/help/datagrip/2026.3/comparing-files-and-folders.html)의 임의 폴더 동기화와 [Issue Navigation](https://www.jetbrains.com/help/datagrip/2026.3/handling-issues.html)의 정규식 링크는 SQL 파일 Git/diff와 일반 Git 히스토리 범위를 넘어 신규 후보로 둔다.','',
  '이번 제안은 공식 문서 본문과 기존 요구사항의 의미 대조이다. 앱 화면·버튼 입력·Rocketbrain 소스 구현 여부는 검증하지 않았다. 재생성 검사는 node scripts/build-datagrip-requirement-links-110.mjs --check.',''
].join('\n');
const jsonPath = path.join(root,'docs/datagrip-requirement-link-proposals-110.json');
const mdPath = path.join(root,'docs/datagrip-requirement-link-proposals-110.md');
const json = JSON.stringify(output,null,2)+'\n';
if (process.argv.includes('--check')) {
  if (fs.readFileSync(jsonPath,'utf8')!==json || fs.readFileSync(mdPath,'utf8')!==md) throw Error('DataGrip 110 proposal differs from deterministic source.');
} else {
  fs.writeFileSync(jsonPath,json);
  fs.writeFileSync(mdPath,md);
}
console.log(JSON.stringify(output.counts));
