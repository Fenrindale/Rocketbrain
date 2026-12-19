# Desktop 0.394.0: patch 파일 메뉴의 Apply Patch…

Project 창에서 patch 파일을 오른쪽 클릭하면 원본처럼 Paste 바로 다음에 Apply Patch…가 있다. 누르면 파일 고르기 창 없이 그 파일로 Apply Patch 창이 열린다.

## 원본에서 본 것

IntelliJ IDEA 2026.3의 격리 프로젝트 ps-observe에서 보았다. 0.381.0 때(docs/desktop-03810-git-patch.md)와 이번에 한 번 더, 프로젝트 안에 시험용 patch 파일을 직접 만들어 메뉴를 열었다. 메뉴는 Escape로 닫았고 만든 파일은 지웠다. 프로젝트의 Git 상태와 HEAD는 처음과 같다.

- patch 파일의 메뉴: New, 구분선, Cut, Copy, Copy Path/Reference…, Paste, Apply Patch…, 구분선, Find Usages … 순이다. Apply Patch…와 Paste 사이에는 구분선이 없다.
- Apply Patch…를 누르면 "Select Path" 창 없이 Apply Patch 창이 뜨고 "Patch file name:" 칸에 그 파일이 들어 있었다(0.381.0 때 본 것).
- .http, .gitignore, JAR 파일, lib 폴더의 메뉴에는 Apply Patch…가 없다.

## 바뀐 것

- src/project-tree.js: 이름이 .patch나 .diff로 끝나는 파일 행은 ".patch" 표시를 갖는다. 원본의 File Types에서 Patch 종류가 이 두 패턴이다.
- desktop/workbench/rocketbrainTitlebarMenu.ts: 그 행의 메뉴에서 Paste 다음에 Apply Patch…를 둔다.
- desktop/workbench/rocketbrainGitBranches.ts: 그 줄은 Project 창에서 포커스가 있는 행의 파일을 Apply Patch에 넘기고, 파일 고르기 창을 건너뛴다. 그 뒤는 Git ▸ Patch ▸ Apply Patch…와 같다.

## 원본과 다른 점과 내가 정한 것

- 원본에서는 .patch 파일만 열어 보았다. .diff 파일도 같은 Patch 종류라서 같은 줄을 둔다.
- Git 저장소가 없는 프로젝트에서 이 줄이 원본에 있는지는 보지 못했다. Rocketbrain은 줄을 두되 꺼 둔다. Apply Patch가 Git으로 patch를 붙이기 때문이다.
- Rocketbrain의 파일 메뉴에는 Paste 다음에 Add to Agent Context가 있다. 이번에 본 IntelliJ IDEA의 파일 메뉴에는 그 줄이 없었다. 이번 버전에서는 건드리지 않았다.

## 시험

- test/desktop-apply-patch-row.test.js: patch 파일 행의 줄 순서, Git이 없을 때 꺼지는 것, 다른 파일과 폴더에는 없는 것, 포커스가 있는 행의 파일이 Git 창에 넘어가는 것, .patch와 .diff 파일 행의 표시.
- test/desktop-git-window.test.js: 파일을 받은 Apply Patch가 고르기 창 없이 그 파일로 열리는 것.

## 설치본 결과

Windows 설치본 0.394.0(커밋 ec0cadd4)을 프로필 s160으로 띄워 내 시험용 Git 저장소 _local/qa-0389/pick에서 확인했다.

- 내 시험용 Git 저장소 _local/qa-0389/pick에 src/demo/Dates.java 끝에 한 줄을 더하는 patch 파일 probe.patch를 만들고 Dates.java는 되돌린 뒤 띄웠다.
- Project 창에서 probe.patch를 오른쪽 클릭하자 New, 구분선, Cut, Copy, Copy Path/Reference…, Paste 다음에 Apply Patch…가 있었고, 그 아래 Add to Agent Context(꺼짐), 구분선, Find Usages 순이었다.
- Apply Patch…를 누르자 파일 고르기 창 없이 Apply Patch 창이 열렸다. Patch file name 칸에 probe.patch의 경로가 들어 있고, 목록에 pick ▸ src\demo ▸ Dates.java Modified가 체크되어 있었다.
- OK를 누르자 창이 닫히고 Dates.java 끝에 그 줄이 붙었다(git status에 M src/demo/Dates.java).
- Dates.java의 메뉴에는 Apply Patch…가 없었다.
- 확인 뒤 Dates.java를 되돌리고 probe.patch를 지웠다. 저장소는 커밋 2d55fc0 그대로다.
- 주 메뉴의 켜진 행은 Java 422개(꺼짐 104), Database 255개(꺼짐 64)다. 두 모드를 합친 켜진 행은 673개로, 원본 메뉴 행 841개의 80.0%다.
