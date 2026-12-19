# Desktop 0.386.0: 브랜치 위젯의 화살표와 Git 창의 파일 아이콘

제목 줄의 브랜치 위젯이 원격 브랜치보다 앞선 커밋을 화살표로 보이고 풍선 도움말에서 그 수를 센다. Git 창들의 파일 줄이 편집기 탭과 같은 파일 아이콘을 보인다. 상태 줄에서 Code OSS의 Source Control 브랜치와 동기화 단추를 뺀다. 리베이스가 멈춘 동안 Conflicts 창의 Yours와 Theirs를 원본과 같은 쪽으로 바로잡는다.

## 원본에서 본 것

IntelliJ IDEA 2026.3의 격리 프로젝트 ps-observe(main이 origin/main보다 커밋 3개 앞섬)에서 위젯을 읽기만 했다.

- 위젯은 "main" 다음에 초록 ↗ 화살표를 보이고, 그 뒤에 펼침 표시가 있었다. 화살표에는 수가 없었다.
- 위젯 위에 마우스를 올리면 풍선 도움말이 두 줄로 "Git Branch: main"과 "3 outgoing commits"를 보였다.
- 리베이스가 멈춘 동안에도 "Rebasing main" 다음에 같은 화살표가 있었다(docs/desktop-03850-git-rebase-state.md).
- 브랜치 팝업의 main 줄에는 이미 우리 앱처럼 "↗3"이 있었다.
- 리베이스가 멈춘 동안(0.385.0 설치본 확인 뒤, ps-observe에서 명령줄로 main을 long 위에 리베이스해 멈추고 주 메뉴 동작 Git.ResolveConflicts로 Conflicts 창만 연 뒤 Close로 닫고 리베이스를 그만둠): 표 위에 "Rebasing branch **main** onto branch **long**, revision 3fe48da6. Current commit f8e19d53 made by <작성자>:"와 그 아래 고정폭 글꼴의 커밋 제목이 있었다. 열 이름은 "Yours (main)"과 "Theirs (long)"이었다. 원본의 Yours는 다시 적용하는 커밋(리베이스하는 브랜치) 쪽이다.

## 바뀐 것

- Git 확장이 위젯에 주는 브랜치 정보에 원격 브랜치보다 앞선 커밋 수(ahead)와 뒤진 커밋 수(behind)를 더했다. 0이면 넣지 않는다.
- 위젯은 이름 다음에 뒤진 커밋이 있으면 파란 ↙, 앞선 커밋이 있으면 초록 ↗를 보인다. 브랜치 팝업의 줄과 같은 차례와 색이다.
- 풍선 도움말은 "Git Branch: <브랜치>"이고, 커밋이 있으면 그 아래 "N incoming commits", "N outgoing commits" 줄이 붙는다.
- 합치는 동안에도 화살표는 남는다. 위젯의 이름은 화살표가 아니라 이름 칸에만 다시 쓴다.
- Git 창들(Commit, Changes, Conflicts, Shelf 같은 창의 파일 줄과 Find 창의 파일 이름)의 파일 아이콘 클래스를 Code OSS가 자기 이름표에 붙이는 방식대로 만든다. 이름과 확장자는 점을 그대로 두고, 확장자나 이름에서 정한 언어 클래스를 더한다. 아이콘 테마가 Java 파일을 언어로만 그리기 때문에 0.384.0 설치본의 Commit 창과 Conflicts 창에서 Dates.java가 일반 파일 아이콘으로 나왔다. 원본의 Commit 창은 이 파일을 클래스 아이콘으로 보인다.
- 상태 줄 왼쪽의 Code OSS Source Control 항목(브랜치 이름과 동기화 단추)을 숨긴다. 0.385.0 설치본에서 리베이스 중에 "372a5d3c! (Rebasing)", 끝난 뒤 "main*"이 보였다. 원본 두 IDE의 상태 줄에는 브랜치가 없고 브랜치는 제목 줄의 위젯에만 있다.
- 리베이스가 멈춘 동안 Conflicts 창의 Yours는 다시 적용하는 커밋(Git의 --theirs, 3번 단계), Theirs는 리베이스가 올라가는 쪽(Git의 --ours, 2번 단계)이다. Accept, Resolve All Simple Conflicts, 병합 창의 왼쪽과 오른쪽이 모두 이 쪽을 따른다. 0.385.0 설치본은 Git의 이름 그대로여서 원본과 반대였다.
- 리베이스가 멈춘 동안 표 위에 원본과 같은 짜임으로 리베이스하는 브랜치, 올라가는 브랜치와 그 커밋, 멈춘 커밋과 그 작성자, 그 아래 커밋 제목을 보이고, 열 이름을 "Yours (<리베이스하는 브랜치>)"와 "Theirs (<올라가는 브랜치>)"로 한다.

## 원본과 다른 점과 내가 정한 것

- 리베이스가 올라가는 커밋을 가리키는 브랜치가 없으면 브랜치 대신 "revision <커밋 앞 8자리>"라고 쓰고 열 이름에도 그 번호를 쓴다. 가리키는 브랜치가 여럿이면 로컬 브랜치를 먼저 고른다. 원본에서 이런 경우는 보지 않았다.
- 원본에서 본 커밋 제목은 한 줄이었다. 여러 줄 메시지의 커밋은 보지 않아 제목 줄만 보인다.
- 원본에서 본 것은 앞선 커밋뿐이다. 뒤진 커밋의 ↙ 화살표와 "incoming commits" 줄, 커밋이 하나일 때의 "1 outgoing commit"은 내가 정했다.
- 리베이스가 멈춘 동안에는 HEAD가 브랜치를 떠나 있어 Git 확장이 앞선 커밋 수를 주지 않는다. 그동안은 화살표를 보이지 않는다.
- 합치거나 리베이스하는 동안의 풍선 도움말은 원본에서 보지 않았다. 그동안은 위젯의 글("Merging main" 같은)을 그대로 보인다.
- Git 창에는 Code OSS의 언어 서비스가 없어서 언어를 확장자와 파일 이름의 표로 정한다. 표에 없는 확장자는 확장자 클래스만 받는다. 원본은 Java 파일 안의 클래스 종류(클래스, 인터페이스 같은)에 따라 아이콘이 다르지만 여기서는 파일 아이콘 테마의 Java 아이콘 하나다.

## 시험

- test/desktop-git-widget.test.js: 브랜치 정보에 ahead와 behind가 0이 아닐 때만 들어가는지.
- test/desktop-git-rebase-sides.test.js: 리베이스 중의 열 이름, 실제 저장소에서 멈춘 리베이스의 브랜치와 올라가는 쪽과 멈춘 커밋, Yours와 Theirs의 단계, Yours의 Accept가 다시 적용하는 커밋의 파일을 두는지, 브랜치가 가리키지 않는 커밋 위의 리베이스. 브라우저에서 Conflicts 창의 맨 위 줄, 제목 줄, 열 이름과 Yours의 Accept.
- test/desktop-git-branch-arrows.test.js: 상태 줄 CSS가 Source Control 항목을 숨기는지. 화살표가 없을 때, 앞선 커밋만 있을 때, 둘 다 있을 때의 화살표와 풍선 도움말, 합치는 동안 이름과 화살표가 함께 있는지, 커밋이 없어지면 화살표가 사라지는지. Java, TypeScript 선언, 글, SQLite SQL, Dockerfile, 공백이 든 모르는 확장자 파일의 아이콘 클래스.

## 설치본 결과

Windows 설치본 0.386.0(커밋 5eb184a4)을 프로필 s160으로 띄워 원격 브랜치보다 앞서고 뒤진 시험 저장소 _local/qa-0386/conf에서 눌러 보았고, 같은 저장소에서 명령줄로 리베이스를 멈추게 해 Conflicts 창과 병합 창을 확인했다.

- 시험 저장소 _local/qa-0386/conf(원격 origin.git을 둠)에서 main이 origin/main보다 커밋 2개 앞서고 1개 뒤진 상태로 이 저장소를 열었다(Database 모드).
- 제목 줄의 위젯은 "main" 다음에 파란 ↙와 초록 ↗를 보였다. 위젯의 풍선 도움말 글은 "Git Branch: main", "1 incoming commit", "2 outgoing commits" 세 줄이었다.
- 상태 줄 왼쪽에는 프로젝트 이름만 있었고, Code OSS의 Source Control 브랜치와 동기화 단추는 없었다.
- 명령줄로 main을 long 위에 리베이스해 "Main one"을 적용하다 src/demo/Dates.java의 충돌로 멈추게 했다. 제목 줄은 경고 표시와 "Rebasing main", Continue와 Abort 단추를 보였고, Commit 창의 Merge Conflicts 아래 Dates.java 줄에는 Java 아이콘이 있었다.
- Resolve로 연 Conflicts 창의 맨 위 줄은 "Rebasing branch main onto branch long, revision 8a335736. Current commit 07190dc1 made by Solo:"와 그 아래 고정폭 글꼴의 "Main one"이었다. 열 이름은 "Yours (main)"과 "Theirs (long)"이었고 Dates.java 줄에도 Java 아이콘이 있었다.
- Resolve Manually로 연 병합 창은 왼쪽 "Changes from main"에 다시 적용하는 커밋의 값(200), 오른쪽 "Changes from long"에 long의 값(20)을 보였다. Accept Left를 누르자 파일이 200으로 정해지고 충돌이 풀렸다.
- Continue Rebase를 누르자 다음 커밋 "Main two"가 notes.txt의 충돌로 다시 멈췄다. Conflicts 창의 맨 위 줄은 "Current commit 9635274e made by Solo:"와 "Main two"로 바뀌었고, Yours의 Accept는 notes.txt를 "Main two" 쪽(third)으로 정했다.
- 두 번째로 멈췄을 때 Commit 창의 메시지 칸은 첫 커밋의 "Main one"과 그 "# Conflicts:" 줄에 그대로 머물렀다(Git이 남긴 메시지는 "Main two"였다). Continue Rebase는 Git의 메시지로 커밋해 커밋 내용은 맞았다. 0.387.0에서 고친다.
- 다시 Continue Rebase를 누르자 "Rebase successful" 알림과 함께 main이 Main two, Main one, Long 순서가 되었고, 위젯은 다시 ↙↗를 보였다.
- 주 메뉴의 켜진 행은 Java 422개(꺼짐 104), Database 255개(꺼짐 64)다. 두 모드를 합친 켜진 행은 673개로, 원본 메뉴 행 841개의 80.0%다.
