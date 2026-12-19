# Desktop 0.381.0 Git ▸ Worktrees…

## 원본 기록

2026-12-19에 IntelliJ IDEA 2026.3(ps-observe, worktree는 프로젝트 폴더 하나)에서 Git ▸ Worktrees…를 열어 보았다. 안에서는 아무것도 누르지 않았다.

- 주 메뉴 Git에서 New Worktree… 다음, Show Git Log 앞에 있고 켜져 있었다.
- 누르면 Git 도구 창에 닫을 수 있는 "Worktrees" 탭이 Console 다음에 생기고 포커스가 목록으로 간다.
- 왼쪽 세로 도구 줄: New Worktree…, Refresh, Delete…, Prune, 구분선, Help. 지금 worktree가 골라진 상태에서 Delete…와 Prune은 꺼져 있었다.
- 목록 행은 두 줄이다. 첫 줄은 체크 표시와 굵은 폴더 이름("ps-observe"), 둘째 줄은 브랜치 아이콘과 브랜치 이름("main")이다. 지금 worktree가 골라져 있었다.
- 지금 worktree의 행 메뉴: Open Worktree(꺼짐), Lock(꺼짐), 구분선, Delete…(Delete 키, 꺼짐).
- 탭은 ×로 닫았고 창은 Shift+Escape로 숨겼다.

## 바뀐 것

- 주 메뉴 Git ▸ Worktrees…와 VCS Operations 팝업(Alt+`)의 Worktrees… 행이 켜졌다. 누르면 Git 도구 창을 열고 Worktrees 탭을 Console 다음에 연다. 탭이 이미 있으면 그 탭을 고른다.
- 목록은 git worktree list의 순서다. 주 worktree가 맨 위이고, 이 창이 연 worktree에 체크 표시가 붙고 처음에 골라진다. 둘째 줄은 브랜치 이름이고, 브랜치가 없으면(detached) 커밋의 짧은 번호다.
- 도구 줄:
  - New Worktree…: Git ▸ New Worktree…와 같은 창을 연다.
  - Refresh: 목록을 다시 읽는다.
  - Delete…: 고른 worktree를 지울지 묻고 Delete를 누르면 git worktree remove로 그 폴더를 지운다. 주 worktree와 지금 worktree에서는 꺼진다.
  - Prune: 폴더가 사라진 worktree가 있을 때만 켜지고 git worktree prune을 돌린다.
  - Help는 꺼져 있다.
- 행 메뉴: Open Worktree(그 폴더를 새 창으로 연다), Lock 또는 Unlock, 구분선, Delete…(Delete 키). 지금 worktree에서는 모두 꺼지고, 주 worktree에서는 Open Worktree만 켜진다.
- 저장소가 바뀌었다는 알림이 오면 목록을 다시 읽는다.

## 원본과 다른 점과 내가 정한 것

- 원본에서는 지금 worktree 하나만 있는 상태를 보았다. 다른 worktree가 있을 때 행 메뉴와 도구 줄이 어떻게 켜지는지, Delete…가 무엇을 묻는지는 보지 못했다. Rocketbrain은 주 worktree와 지금 worktree는 잠그거나 지울 수 없고, 다른 worktree는 열고 잠그고 지울 수 있게 했다.
- 지우기 전에 묻는 창(Delete Worktree)의 글은 내가 정했다. 바뀐 파일이 있는 worktree는 Git이 지우기를 거절하고, 그 말을 알림으로 보인다.
- 잠긴 worktree와 폴더가 사라진 worktree의 표시를 원본에서 보지 못했다. 잠긴 행은 따로 표시하지 않고 행 메뉴가 Unlock으로 바뀐다. 폴더가 사라진 행은 이름을 흐리게 쓴다.
- Help는 Rocketbrain에 도움말이 없어서 꺼 두었다.

## 시험

- test/git-worktrees.test.js: 주 worktree가 맨 위이고 지금 worktree가 표시되는지, 다른 worktree에서 열었을 때 그쪽이 지금 worktree인지, Lock과 Unlock, 주 worktree와 지금 worktree의 거절, 폴더가 사라진 worktree의 Prune, Delete와 이미 없는 worktree의 거절.
- test/desktop-git-window.test.js: Worktrees 탭의 탭 이름과 순서, 행 두 줄, 체크 표시와 처음 고름, 도구 줄과 행 메뉴가 켜지고 꺼지는 모양, Open Worktree, Lock과 Unlock, Delete 키로 연 Delete Worktree 창과 지우기.
- test/desktop-workbench.test.js: 주 메뉴 Git의 Worktrees… 행과 VCS Operations 팝업의 행이 켜져 있고 Git 창의 worktrees 일을 부르는지.

## 설치본 결과

Windows 설치본 0.381.0(커밋 98009034)을 프로필 s160으로 띄워 시험 저장소 _local/qa-0364/work에서 눌러 보았다.

- Git ▸ Worktrees…는 Git 도구 창에 Worktrees 탭을 열었다. 현재 작업 트리 work(체크, side)와 명령줄로 만든 work-wt(wt-probe)가 두 줄로 보였다.
- work-wt 행 메뉴는 Open Worktree, Lock, 구분선, Delete…(Delete) 순서였다. Lock을 누르자 Git이 그 작업 트리를 잠갔고 메뉴 줄이 Unlock으로 바뀌었다. Unlock으로 다시 풀렸다.
- Delete…는 "Delete Worktree" 확인 창(Delete, Cancel)을 열었고, Delete를 누르자 폴더가 지워지고 목록에서 빠졌다. 브랜치 wt-probe는 남았다. Open Worktree는 새 창이 열리므로 누르지 않았다.
- VCS Operations 팝업(Alt+`)에 Worktrees… 줄이 Unstash Changes… 아래에 있었다.
- 주 메뉴의 켜진 행은 Java 422개(꺼짐 104), Database 255개(꺼짐 64)다. 두 모드를 합친 켜진 행은 673개로, 원본 메뉴 행 841개의 80.0%다.
