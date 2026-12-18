# Desktop 0.375.0 Commit 창의 Stash 탭과 DataGrip의 Commit 창

## 원본 기록

IntelliJ IDEA 2026.3과 DataGrip 2026.3의 시험 프로젝트에서 보았다. 커밋은 하지 않았고 HEAD가 그대로인 것을 확인했다. IntelliJ IDEA에서 stash를 보려고 git stash create와 store로 파일을 건드리지 않는 stash를 하나 넣었다가 확인 뒤 지웠다. Apply, Pop, Drop, Clear는 누르지 않았다.

- 저장소에 stash가 있으면 Commit 도구 창의 제목 자리에 Commit과 Stash 탭이 나온다. stash를 모두 지우고 디스크를 다시 읽게 하자 탭이 사라지고 이름 "Commit"만 남았다.
- Stash 탭:
  - 위에 Stashes 목록이 있고, 행마다 stash 메시지, 날짜와 시각, 오른쪽에 가지 표시("main")가 있다. 첫 행이 골라져 있다.
  - 그 아래 도구 막대: Show Diff, Group By | (오른쪽) Expand All, Collapse All.
  - 그 아래 Changes 트리: 고른 stash가 바꾼 파일이 모듈("ps-observe 1 file ps-observe") > 폴더("lib 1 file") > 파일 순으로 펼쳐져 있다. Git이 모르던 파일을 함께 넣은 stash는 "Untracked files on main 1 file" 행이 접힌 채로 있다.
  - 맨 아래에 Apply(기본), Pop, 도움말 표시가 있다. 도움말은 Apply가 stash를 남기고 Pop이 목록에서 지운다고 설명한다.
- stash 행의 오른쪽 클릭 메뉴: Pop, Apply, Unstash…, Drop(Delete), Clear | Show Diff(Ctrl+D), Show Diff in a New Tab. 열어만 보고 Escape로 닫았다.
- stash가 있을 때 Git ▸ Uncommitted Changes ▸ Unstash Changes…는 창을 띄우지 않고 Commit 도구 창의 Stash 탭을 열어 Stashes 목록에 초점을 준다. Project 창이 열려 있을 때도 같다.
- DataGrip에서 Git ▸ Commit…은 왼쪽 위의 Database Explorer 자리에 같은 크기로 Commit 도구 창을 연다. 제목은 "Commit"뿐이다(그 저장소에는 stash가 없다). 도구 막대, Changes와 Unversioned Files 트리, Amend 줄, 메시지 칸, Commit, Commit and Push…, 톱니는 IntelliJ IDEA와 같은 순서다. 메시지 칸은 창이 낮아 IntelliJ IDEA보다 낮다(103px). Hide로 닫으면 그 자리가 비고, 위 막대의 Database Explorer 단추로 돌아온다.

## 바뀐 것

- Commit 도구 창의 제목: stash가 없으면 이름 "Commit"만 보이고, stash가 있으면 그 자리에 Commit과 Stash 탭이 보인다. 0.374.0은 꺼진 Stash 탭을 늘 보였다.
- Stash 탭을 원본의 배치로 그렸다. Stashes 목록, Show Diff, Group By(꺼짐), Expand All, Collapse All, 고른 stash의 파일 트리, Apply, Pop, 도움말 표시가 있다.
  - Apply는 고른 stash의 변경을 작업 트리에 되돌리고 stash를 남긴다. Pop은 되돌린 뒤 stash를 목록에서 지운다. 마지막 stash를 Pop하면 탭이 사라지고 Commit 쪽으로 돌아간다.
  - Show Diff와 파일 행 두 번 누르기는 그 파일을 stash를 만든 커밋과 비교한다. Git이 모르던 파일은 빈 쪽과 비교한다.
  - stash 행 메뉴는 원본의 순서다. Pop, Apply, Show Diff, Show Diff in a New Tab이 켜지고 Unstash…, Drop, Clear는 꺼져 있다.
- Git ▸ Uncommitted Changes ▸ Unstash Changes…가 stash가 있을 때 켜진다. 탭 메뉴, 편집기 메뉴, Project 창과 Files 창 메뉴의 Git ▸, VCS Operations의 Unstash Changes…도 같다. 누르면 Stash 탭을 열고 목록에 초점을 준다.
- Database 모드의 Commit…(Ctrl+K, Git 메뉴, VCS Operations)이 Code OSS의 커밋 대신 Commit 도구 창을 연다. 창은 Database Explorer 자리에 열린다.
- Database 모드에서도 Git ▸ Current File, 탭 메뉴, 편집기 메뉴, Files 창 메뉴의 Commit File…과 Commit Directory…가 켜진다.
- 메시지 칸의 높이가 창 높이를 따른다. 창이 높으면 240px, 낮으면 72px까지 줄어든다.

## 원본과 다른 점과 내가 정한 것

- 날짜와 시각은 2026-12-19 6:41 AM처럼 쓴다. 원본은 컴퓨터의 언어로 썼다.
- 메시지가 "On <가지>: <메시지>"인 stash는 메시지만 보이고 그 가지를 표시한다. 가지가 적히지 않은 stash는 stash를 만든 커밋을 가리키는 가지를 표시한다. "WIP on …"으로 시작하는 stash는 그대로 보인다(원본에서 보지 못함).
- 가지 표시 앞의 꼬리표 그림은 없다.
- Drop, Clear, Unstash…는 원본에서 누르지 않아 무엇을 묻는지 몰라 꺼 두었다. Delete 키도 아무것도 하지 않는다.
- Apply와 Pop은 인덱스를 되살리지 않는다. 충돌이 나면 Git의 오류를 알린다.
- Apply와 Pop을 누를 때 목록이 그사이 바뀌었으면 되돌리지 않고 다시 보라고 알린다.
- Show Diff는 고른 파일이 없으면 stash의 파일을 20개까지 연다.
- stash 목록은 500개까지 읽는다.
- DataGrip의 Commit 창 Amend 줄에 있는 메시지 생성 단추들은 넣지 않았다.
- 메시지 칸 높이를 창 높이에서 정하는 식은 내가 정했다. 두 원본의 높이(240px, 103px)에 가깝게 맞췄다.

## 시험

- 브라우저 시험: stash가 없을 때 탭이 없고 이름이 보이는 것, stash가 둘일 때 Commit과 Stash 탭, Unstash Changes…가 Stash 탭과 초점을 주는 것, stash 행과 가지와 날짜, 파일 트리(work > web > index.html), Git이 모르던 파일의 행, 행 메뉴, Apply가 stash를 남기고 파일을 되돌리는 것, Pop이 stash를 지우는 것, 마지막 stash가 없어지면 탭이 사라지는 것.
- 확장 시험: stash가 생기고 없어질 때 Unstash Changes…를 켜고 끄는 값과 Commit 창에 다시 읽으라는 알림.
- 메뉴 시험: Database 모드 Commit…이 Commit 창을 여는 것, 두 모드의 Commit File…과 Commit Directory…, Unstash Changes…가 stash가 있을 때 켜지고 Stash 탭을 여는 것.
- 관련 시험 20개 파일(지난 19개에 git-issue-links.test.js를 더함) 581개가 통과했다.

## 설치본 결과

Windows 설치본 0.375.0(커밋 276c4fef)을 깨끗한 프로필 s160으로 띄워 시험 저장소 _local/qa-0364/work에서 눌러 보았다.

- Git ▸ Uncommitted Changes ▸ Unstash Changes…가 켜져 있었고, 누르자 Commit 창의 Stash 탭이 열리고 초점이 stash 목록에 갔다. 목록에는 "Try apply"(side)와 "Put aside"(main)가 최근 것부터 있었고 첫 행이 골라져 있었다. 아래 칸에 그 stash의 파일이 프로젝트 이름 아래에 나왔다.
- 시험 저장소에서 Apply를 누르자 first.sql의 변경이 돌아오고 stash는 남았다. Pop을 누르자 변경이 돌아오고 "Try apply"가 목록에서 빠졌다. 바뀐 파일 위에 다시 Apply를 눌렀을 때는 Git의 오류가 "Apply failed" 알림으로 나왔다.
- stash 행의 오른쪽 클릭 메뉴는 Pop, Apply, 꺼진 Unstash…, Drop, Clear, 선, Show Diff, Show Diff in a New Tab이었다. stash 파일을 두 번 누르자 stash를 만든 커밋 옆에 비교가 열렸다.
- stash를 모두 치우자 창 머리가 탭 없이 "Commit"으로 돌아갔다. stash를 되돌리자 Commit과 Stash 탭이 다시 나왔다.
- Database 모드에서 Ctrl+K를 누르자 Database Explorer 자리에 같은 Commit 창이 열렸다. Git ▸ Current File ▸ Commit File…은 바뀌지 않은 파일에서 꺼져 있고, 바뀐 파일에서 켜져 그 파일만 체크한 Commit 창을 열었다("1 modified").
- 빈 Commit을 누른 뒤 생긴 빨간 줄은 Commit File…로 파일이 체크되어도 남았다. 원본에서는 체크를 바꾸면 줄이 사라지는 것만 보았고, Commit File…로 열 때는 보지 못해 그대로 두었다.
- 메뉴를 하나씩 눌러 센 결과는 지난 버전과 같았다.
- 주 메뉴의 켜진 행은 Java 422개(꺼짐 104), Database 255개(꺼짐 64)다. 두 모드를 합친 켜진 행은 673개로, 원본 메뉴 행 841개의 80.0%다.
