# Desktop 0.382.0 Git 충돌 해결: Conflicts 창과 병합 창

## 원본 기록

2026-12-19에 IntelliJ IDEA 2026.3(ps-observe)에서 명령줄로 브랜치 long을 main에 합쳐 src/demo/Dates.java에 충돌을 만들고 살펴보았다. 두 번 보았고, 볼 때마다 git merge --abort로 저장소를 처음 상태로 돌렸다. Accept, Apply, 저장 같은 버튼은 누르지 않았다.

- 합치는 동안 제목 줄의 브랜치 위젯은 경고 표시와 "Merging main"을 보이고, 그 뒤에 초록 >> 버튼(Resolve Conflicts…)과 빨간 × 버튼(Abort Merge)이 섰다.
- 충돌난 파일을 연 편집기 위에는 "File has unresolved merge conflicts"와 오른쪽 "Resolve conflicts…" 링크가 있는 띠가 섰다.
- 주 메뉴 Git에서 Merge… 자리에 Abort Merge가 오고, Rebase…는 꺼지고, Rebase… 다음에 Resolve Conflicts…가 생겼다.
- Resolve Conflicts…는 "Conflicts" 창(890×527)을 연다.
  - 맨 위 글: "Merging branch **long** into branch **main**".
  - 그 아래 마법봉 아이콘의 "Resolve All Simple Conflicts" 버튼, 오른쪽 끝에 눈 아이콘 View Options(행 하나 "Group by directory").
  - 표: 이름 열, "Yours (main)" 열, "Theirs (long)" 열. 묶음 행은 빨간 ×와 굵은 "Unresolved", 흐린 "1 file". 파일 행은 아이콘, 이름, 흐린 폴더, 양쪽 열에 "Modified"와 "Accept" 버튼.
  - 아래 오른쪽: Close, Accept and Finish(꺼짐), Resolve Manually(기본 버튼).
- Resolve Manually는 "Merge Revisions for <파일 전체 경로>" 창(1000×700)을 연다. Conflicts 창은 그 아래에 남는다.
  - 도구 줄: Previous Difference(꺼짐), Next Difference, Compare Contents, Collapse Unchanged Fragments, "Apply non-conflicting changes:" Left, All, Right(모두 꺼짐), Resolve Simple Conflicts(꺼짐), Revert Conflict Resolution(꺼짐). 오른쪽에 "No changes, 1 conflict"와 Settings 톱니.
  - 머리 줄: 자물쇠와 "Changes from **main**"과 Show Details 링크 | "Result"와 흐린 경로 | 자물쇠와 "Changes from **long**"과 Show Details 링크.
  - 편집기 셋: 왼쪽은 우리 쪽(읽기 전용), 가운데는 결과(고칠 수 있고 공통 글에서 시작), 오른쪽은 상대 쪽(읽기 전용). 왼쪽 편집기의 줄 번호는 오른쪽 끝에 섰다.
  - 충돌 줄은 양쪽에서 칠해져 있고, 편집기 사이 틈에 "× >>"(왼쪽)와 "<< ×"(오른쪽) 버튼과 덩어리를 결과로 잇는 굽은 띠가 있었다. 왼쪽 ×에 마우스를 올리면 "Ignore"와 둘째 줄 "Ctrl+click to resolve conflict"가 떴다.
  - 아래: 왼쪽에 Accept Left, Accept Right, 오른쪽에 Apply Changes(기본 버튼), Save and Close.
  - Settings 메뉴: ✓ Synchronize Scrolling; Ignore Differences(✓ None, Trim whitespaces, Ignore whitespaces); Highlighting Differences(Lines, ✓ Words); Appearance ▸(Show Whitespaces, ✓ Show Line Numbers, Show Indent Guides, Soft-Wrap; Breadcrumbs: Top, Bottom, ✓ Don't Show); Help F1.
  - 결과 편집기의 오른쪽 클릭: Compare with Clipboard, 구분선, Collapse Unchanged Fragments, ✓ Synchronize Scrolling.
- Commit 도구 창의 Changes 아래에 굵은 "Merge Conflicts"와 "Resolve" 링크, 그 아래 빨간 Dates.java가 있었고, 커밋 메시지는 Git이 남긴 합치기 메시지로 채워져 있었다.

## 바뀐 것

- 주 메뉴 Git(IntelliJ IDEA와 DataGrip 모드 둘 다): 합치는 동안 Merge… 자리에 Abort Merge가 서고 Rebase…는 꺼진다. 합쳐지지 않은 파일이 있으면 Rebase… 다음에 Resolve Conflicts…가 선다. 확장은 저장소의 MERGE_HEAD와 git ls-files -u를 보고 이 둘을 정한다.
- Resolve Conflicts…와 합치기가 충돌에서 멈췄을 때 뜨는 알림의 "Resolve…" 링크가 Conflicts 창을 연다. 예전에 있던 Rocketbrain 자체 충돌 목록과 Code OSS 병합 편집기로 넘기던 길은 없앴다.
- Conflicts 창은 원본의 자리와 순서를 따른다.
  - 맨 위 글은 합치는 동안에만 보인다. 열 이름은 "Yours (지금 브랜치)"와 "Theirs (합치는 브랜치)"이고, 합치는 브랜치는 Git의 MERGE_MSG 첫 줄에서, 없으면 MERGE_HEAD의 짧은 번호에서 읽는다.
  - 각 쪽은 그 쪽이 파일을 고쳤으면 Modified, 지웠으면 Deleted다.
  - Accept는 그 쪽 파일을 작업 트리와 인덱스에 놓고(git checkout --ours/--theirs와 git add), 그 쪽이 지웠으면 git rm으로 지운다.
  - Resolve All Simple Conflicts는 파일마다 한쪽만 바꾼 덩어리를 받아들이고, 충돌 덩어리는 두 쪽이 같은 줄의 다른 낱말을 바꾼 경우에만 낱말 단위로 합친다. 모든 덩어리가 풀린 파일만 쓰고 git add 한다. 나머지는 그대로 둔다.
  - View Options의 Group by directory는 폴더 행 아래로 파일을 묶는다. IDE가 켜져 있는 동안 기억한다.
  - Resolve Manually(더블 클릭도)는 고른 파일의 병합 창을 연다. 한쪽이 지운 파일에서는 꺼진다. 창이 닫히면 목록을 다시 읽고, 남은 파일이 없으면 Conflicts 창도 닫힌다.
  - Accept and Finish는 꺼 두었다.
- 병합 창은 Local History 창처럼 따로 뜨는 창이다. 제목은 "Merge Revisions for <파일 전체 경로>"이고 크기는 1000×700이다.
  - 세 편집기와 틈의 버튼, 굽은 띠, 칠한 줄은 원본의 자리를 따른다. 결과 편집기는 공통 글에서 시작한다. 두 쪽이 모두 새로 더한 파일은 공통 글이 없어서, 두 쪽에 다 있는 줄을 공통 글로 쓴다.
  - 틈의 >>(오른쪽 틈은 <<)는 그 쪽 덩어리를 결과에 넣고, ×는 그 쪽을 무시한다. 충돌에서 한쪽을 넣은 뒤 다른 쪽의 >>는 그 글을 뒤에 덧붙인다(버튼 설명 "Append"). Ctrl을 누르고 ×를 누르면 충돌 전체를 푼 것으로 한다.
  - Apply non-conflicting changes의 Left, All, Right는 충돌이 아닌 덩어리를 그 쪽에서 한꺼번에 받는다. Resolve Simple Conflicts는 낱말 단위로 풀리는 충돌을 푼다.
  - Previous Difference와 Next Difference(Shift+F7, F7)는 결과 편집기의 커서를 앞뒤의 남은 덩어리로 옮긴다.
  - 오른쪽 글은 남은 일이다: "No changes, 1 conflict", "2 changes, no conflicts".
  - Accept Left와 Accept Right는 파일 전체를 그 쪽으로 하고 창을 닫는다. Apply Changes는 결과를 파일에 쓰고 git add 한 뒤 닫는다. Save and Close는 결과를 파일에 쓰기만 하고, 파일은 아직 합쳐지지 않은 채로 둔다.
  - Settings 메뉴와 편집기 오른쪽 클릭 메뉴는 원본의 행을 같은 순서로 보인다. Synchronize Scrolling과 Appearance의 네 행은 동작한다.
  - Escape는 창을 닫는다. 결과를 바꾸었으면 먼저 묻는다.

## 원본과 다른 점과 내가 정한 것

- 원본에서 누르지 않은 버튼의 결과는 내가 정했다: Accept, Resolve All Simple Conflicts, 틈의 버튼, Apply Changes, Save and Close, Accept Left와 Accept Right, Abort Merge. 원본의 >> 버튼 설명은 읽지 못해서 "Accept"로 썼다.
- "간단한 충돌"은 두 쪽이 같은 줄들의 서로 다른 낱말을 바꾼 충돌로 정했다. 줄이 나란히 붙은 두 쪽의 변경은 Git처럼 한 충돌로 본다.
- 무엇을 비교할지는 줄 단위이고 아무것도 무시하지 않는다. 그래서 Settings의 Trim whitespaces, Ignore whitespaces, Words는 꺼져 있고 None과 Lines에 표시가 있다. 원본은 Words에 표시가 있었다.
- 동작이 없는 것은 표시를 그대로 두고 껐다: Compare Contents, Collapse Unchanged Fragments, Revert Conflict Resolution, Show Details 링크, Compare with Clipboard, Breadcrumbs의 Top과 Bottom, Help, Accept and Finish.
- Apply Changes를 누를 때 덩어리가 남아 있으면 묻는다. 결과를 바꾼 뒤 Escape로 닫을 때도 묻는다. 두 창의 글은 내가 정했다. Abort Merge도 먼저 묻고, 그 글도 내가 정했다.
- 결과 편집기에서 Ctrl+Z로 되돌리면 글은 돌아가지만 덩어리의 처리 표시는 그대로다.
- 왼쪽 편집기의 줄 번호는 원본처럼 오른쪽 끝이 아니라 왼쪽에 선다.
- 0.382.0에는 제목 줄의 합치기 표시와 두 버튼, 편집기 위의 띠, Commit 창의 Merge Conflicts 묶음이 아직 없다. 다음 버전에서 한다.

## 시험

- test/merge3.test.js: 공통 줄 찾기, 한쪽 변경과 같은 변경과 충돌의 구분, 낱말 단위 풀기, 두 쪽이 더한 파일의 공통 글, 긴 글.
- test/git-conflicts.test.js: 실제 저장소에서 합치기가 멈췄을 때 파일 목록과 양쪽 상태, 브랜치 이름, 세 판과 덩어리, Resolve All Simple Conflicts, 양쪽 Accept(지운 쪽 포함), 결과 저장과 git add, 이미 풀린 파일의 거절.
- test/desktop-git-conflicts.test.js: 남은 일 글, 덩어리 모양, 편집기 사이 줄 맞춤, 열 이름. 브라우저에서 Conflicts 창의 글과 열과 버튼, View Options, Resolve All Simple Conflicts, Theirs의 Accept, Resolve Manually로 연 병합 창의 제목과 머리 줄과 버튼, 칠한 줄, All과 틈의 버튼, Append, Settings 메뉴, Apply Changes 뒤 저장소 상태.
- test/desktop-workbench.test.js: 주 메뉴 Git의 Abort Merge와 Resolve Conflicts…가 합치는 동안과 충돌이 있을 때만 서고, Rebase…가 꺼지고, 각 행이 Git 창의 일을 부르는지. Resolve Conflicts… 명령이 Conflicts 창을 여는지.

## 설치본 결과

Windows 설치본 0.382.0(커밋 ce38a925)을 프로필 s160으로 띄워 충돌난 시험 저장소 _local/qa-0382/conf에서 눌러 보았다.

- 시험 저장소 _local/qa-0382/conf(main과 long이 src/demo/Dates.java와 notes.txt를 서로 다르게 바꿈)에서 명령줄로 long을 합쳐 충돌을 만들었다. 이 저장소에는 시험용 작성자 Solo를 넣어 두었다.
- 주 메뉴 Git에 Merge… 대신 Abort Merge가 서고, Rebase…가 꺼지고, 그 아래 Resolve Conflicts…가 섰다.
- Resolve Conflicts…는 Conflicts 창을 열었다. "Merging branch long into branch main", Resolve All Simple Conflicts와 View Options, Yours (main)과 Theirs (long) 열, Unresolved 2 files 묶음 아래 notes.txt와 Dates.java(src\demo), 각 쪽의 Modified와 Accept, 아래의 Close, 꺼진 Accept and Finish, Resolve Manually가 보였다. 파일 줄에 파일 아이콘이 없었다.
- Dates.java의 Resolve Manually는 "Merge Revisions for <파일 전체 경로>" 창을 바깥 크기 1000×700으로 열었다. 세 편집기에 글이 색과 함께 보였고, 충돌 줄이 양쪽과 결과에서 칠해졌으며, 틈에 × >>와 << ×가 섰다. 오른쪽 위 글은 "No changes, 1 conflict"였다.
- 왼쪽 >>는 결과에 main의 줄을 넣었고, 그 뒤 오른쪽 << 버튼의 설명은 "Append"였다. 누르자 long의 줄이 그 뒤에 붙고 글이 "No changes, no conflicts"로 바뀌었다. Settings 메뉴는 Synchronize Scrolling부터 Help까지 원본의 행 순서였다.
- Apply Changes는 결과를 파일에 쓰고 git add 했다. Conflicts 창은 notes.txt만 남겼고, Theirs의 Accept는 long의 notes.txt를 놓고 git add 했다. 남은 파일이 없어지자 Conflicts 창이 닫혔다.
- 합치는 중 Commit 창에서 Changes를 체크하고 메시지를 넣어 Commit을 누르자 "Commit failed: fatal: cannot do a partial commit during a merge."가 떴다. 0.382.0의 Commit 창은 합치기 커밋을 만들지 못한다. 0.383.0에서 고친다.
- Git ▸ Abort Merge는 묻는 창(Abort, Cancel)을 열었고 Abort를 누르자 합치기가 그만두어지고 저장소가 합치기 전 상태로 돌아갔다. 메뉴는 다시 Merge…를 보였다.
- Git ▸ Merge…로 long을 다시 합치자 충돌에서 멈추고 "Merge stopped" 알림(Resolve…, Continue, Abort)이 떴다. Resolve…는 Conflicts 창을 열었다. 원본이 합치기 뒤 Conflicts 창을 스스로 여는지는 보지 못했다(원본 관찰은 명령줄로 만든 충돌이었다).
- Resolve All Simple Conflicts는 서로 다른 낱말을 바꾼 notes.txt를 "ONE two THREE"로 풀고 git add 했으며, 목록은 2초쯤 뒤에 Dates.java만 남겼다.
- 병합 창에서 왼쪽을 받은 뒤 Save and Close는 파일을 쓰기만 하고 Dates.java를 합쳐지지 않은 채로 두었다. 다시 연 병합 창에서 결과를 고치고 Escape를 누르자 "Close Merge" 창이 물었고, Cancel 뒤 Accept Right는 long의 Dates.java를 놓고 git add 했다. Conflicts 창이 닫혔다.
- 주 메뉴의 켜진 행은 Java 422개(꺼짐 104), Database 255개(꺼짐 64)다. 두 모드를 합친 켜진 행은 673개로, 원본 메뉴 행 841개의 80.0%다.
