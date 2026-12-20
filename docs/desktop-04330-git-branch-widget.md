# Desktop 0.433.0: 상태 표시줄의 Git Branch 위젯

IntelliJ IDEA 모드의 View ▸ Appearance ▸ Status Bar Widgets와 상태 표시줄 메뉴에 Git Branch 줄이 생긴다. 처음에는 꺼져 있고, 켜면 상태 표시줄 오른쪽 Indentation 뒤에 현재 브랜치 이름이 서며, 누르면 Branches 팝업이 열린다. DataGrip 모드에는 이 줄과 위젯이 없다.

## 원본에서 본 것

IntelliJ IDEA 2026.3의 격리 프로젝트 ps-observe(Git 저장소)에서 2026-12-20에 보았다.

- 상태 표시줄을 오른쪽 단추로 누르면 나오는 메뉴에서 Git Branch는 MCP Server와 Read-Only Attribute 사이에 있고, 처음에는 꺼져 있었다. 주 메뉴의 Status Bar Widgets에서는 JSON Schema와 Read-Only Attribute 사이다. DataGrip 2026.3의 목록에는 이 줄이 없고 그 자리에 Encoding이 있다.
- Git Branch를 켜자 상태 표시줄에서 들여쓰기("4 spaces") 바로 뒤, 읽기 전용 자물쇠 앞에 브랜치 아이콘과 "main"이 섰다. 위젯 위에 머물면 "Git Branch: main"과 앞선 커밋 수("3 outgoing commits")가 보였다.
- 위젯을 누르자 도구 모음의 브랜치 단추와 같은 Branches 팝업이 열렸다. 검색 칸, Fetch와 Settings 단추, Update Project…, Commit…, Push…, New Branch…, New Worktree…, Checkout Tag or Revision…, Recent, Local, Remote, Tags 순이었다. 위젯 밑에는 자리가 없어서 팝업은 화면 안으로 밀려 위젯 위쪽에 섰다. Escape로 닫았다.
- 다시 Git Branch를 눌러 위젯을 껐다.

## 바뀐 것

- desktop/workbench/rocketbrainToolWindowLayouts.ts: IntelliJ IDEA 모드의 위젯 줄에 Git Branch를 더하고, 상태 표시줄 항목 rocketbrain.gitBranch에 잇는다.
- desktop/workbench/rocketbrainTitlebar.ts: 도구 모음 브랜치 단추를 새로 그릴 때 상태 표시줄 위젯도 같은 이름과 도움말로 맞춘다. 저장소가 없거나 DataGrip 모드이면 위젯을 치운다. 위젯은 처음 한 번 꺼 두고, 그 뒤로는 고른 대로 둔다. 위젯을 누르면 Branches 팝업이 위젯 자리에서 열린다.
- desktop/workbench/rocketbrainGitBranches.ts: Branches 팝업을 연 단추 밑에 자리가 없으면 창 안으로 밀어 올린다.
- desktop/workbench/rocketbrainWorkbench.css: 위젯 차례를 JSON Schema 뒤, Read-Only Attribute 앞에 둔다.

## 원본과 다른 점과 내가 정한 것

- 위젯 글자는 도구 모음 단추와 같다. 병합이나 리베이스 중에는 단추처럼 "Merging main", "Rebasing main" 같은 글이 선다. 원본에서 이 상태의 위젯은 보지 못했다.
- 화살표(앞선 커밋, 뒤진 커밋)는 위젯에 그리지 않고 도움말에만 센다. 원본 위젯에도 화살표가 보이지 않았다.
- 원본은 팝업을 화면 안으로 밀었고, Rocketbrain은 창 안으로 민다.
- 위젯 아이콘은 Code OSS의 git-branch 아이콘이다.

## 시험

- test/desktop-git-branch-widget.test.js: 처음에 꺼진 것, 이름과 도움말, 한 번 켜면 그대로인 것, 아이콘처럼 읽힐 글자가 든 브랜치 이름, 저장소가 없을 때와 DataGrip 모드에서 위젯이 없는 것, 상태 표시줄의 차례.
- test/desktop-workbench.test.js: 주 메뉴와 상태 표시줄 메뉴의 줄 차례, 주 메뉴 Git Branch가 위젯을 켜는 것.
- test/desktop-git-window.test.js: 창 아래 끝의 단추에서 연 Branches 팝업이 창 안, 단추 위에 서는 것.

## 설치본 결과

설치본 확인 전.
