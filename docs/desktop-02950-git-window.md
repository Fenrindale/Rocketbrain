# Desktop 0.295.0 Git 창

아래쪽의 Git Log 목록을 원본의 Git 창으로 다시 만들었다. 브랜치 트리, 그래프가 있는 로그, 필터, 커밋의 파일과 자세히, 그리고 이 창에서 열리는 메뉴와 대화 상자를 함께 만들었다. 제목줄의 브랜치 단추는 원본의 Branches 팝업을 연다. 0.294.0에서 찾은 Java 문제도 고쳤다.

## 원본 기록

IntelliJ IDEA와 DataGrip 2026.3을 숨긴 데스크톱에서 시험 저장소로 관찰했다. 그림과 요소 트리는 `orig-idea/pages-0295`, `orig-dg/pages-0295`에 있다.

창의 구성

- 도구 창 이름은 Git이고 머리글에 탭이 있다. Log는 닫을 수 없고 Console, 새 로그, Compare, Changes, History 탭은 닫을 수 있다. 오른쪽에 +와 탭 목록 단추가 있다.
- 왼쪽부터 도구줄(38), 브랜치 트리(378), 로그, 파일과 자세히(266)다. 로그 위의 도구줄 높이는 38, 커밋 줄은 26, 트리 줄은 24다.
- 브랜치 트리는 HEAD, Local, Remote, Tags 순서다. 그 안은 즐겨찾기, 폴더, 나머지 순서다.
- 로그의 탭 이름에는 필터가 들어간다(`Log: "page"`, `Log: containing "zzzz" by Solo`, `Log: origin/cleanup`).
- 커밋을 고르면 파일 트리와 자세히가 나온다. 자세히에는 해시, 작성자, 커밋한 사람, 참조, 그 커밋이 들어 있는 브랜치가 있다.

그래프

- 자식이 부모보다 먼저 나오고 그다음은 커밋 날짜 순서다. 한 줄에는 그 줄을 지나는 선만 왼쪽부터 채운다.
- 30줄 넘게 떨어진 부모로 가는 선은 짧게 끊고 화살표로 표시한다. Long Edges를 켜면 이어 그린다.
- HEAD가 닿는 커밋은 바탕색이 다르다.

메뉴와 대화 상자

- 커밋 하나, 여러 커밋, 브랜치 하나, 여러 브랜치, 원격 브랜치, 태그, 파일의 메뉴가 다르다. 원격에 올린 커밋은 메시지 고치기, 되돌리기, 정리가 흐리다.
- Checkout, Merge, Cherry-Pick, Revert, Delete는 묻지 않고 바로 하고 결과를 알림으로 보인다. Drop과 Reset은 확인 창이 있다.
- 머리글, 닫을 수 있는 탭, 닫을 수 없는 탭, Options 단추의 메뉴는 줄이 서로 다르다.

## 바꾼 것

- `src/vcs/git-log-data.js`, `git-log-graph.js`: 커밋과 참조 읽기, 필터, 그래프의 칸 정하기.
- `src/vcs/git-log-actions.js`: 체크아웃, 병합, 리베이스, 체리픽, 되돌리기, 커밋 정리, 브랜치와 태그, 원격, 푸시, 작업 트리, 패치.
- `src/vcs/git-window-vscode.js`: 창의 요청에 답하고 저장소의 변화를 알린다.
- `desktop/workbench/rocketbrainGitWindow.ts`, `rocketbrainGitMenus.ts`, `rocketbrainGitDialogs.ts`, `rocketbrainGitBranches.ts`: 화면, 메뉴, 대화 상자, Branches 팝업.
- Alt+9는 두 모드에서 이 창을 연다. Ctrl+T는 Update Project, Ctrl+Shift+K는 Push Commits, Ctrl+Shift+`는 Branches 팝업이다.
- 옛 Git Log 웹 화면과 그 안의 태그 단추를 없앴다. Commit 창은 그대로다.

Java

- 엔진이 뜰 때마다 나던 오류를 고쳤다. 이 오류 때문에 자동 시작의 결과가 가려지고 Project JDK 배너가 늦게 나왔다.
- 엔진이 바쁠 때 연 파일은 구조와 Code vision이 비어 있었고 내용을 고칠 때까지 그대로였다. 이제 2초, 5초, 15초, 30초, 60초 뒤에 다시 묻고 받으면 바로 채운다.

## 원본과 다른 점

- Compare와 Show Diff with Working Tree는 Git 창의 탭으로 열린다. 원본은 Compare를 편집기 탭으로, 작업 트리와의 차이를 왼쪽 Changes 도구 창으로 연다.
- 차이 미리보기가 없다. 파일을 두 번 누르면 편집기에 차이가 열린다.
- 저장소가 여럿이면 한 번에 하나를 보이고 Repository 필터로 바꾼다.
- 충돌이 나면 알림의 Resolve…가 소스 제어 목록을 연다. 원본의 Conflicts 창은 아직 없다.
- Fixup…과 Squash Into…는 메시지를 Commit 창에 넣는다.
- Console에는 이 창에서 실행한 Git 명령만 나온다.
- Add to Agent Context, Show Repository at Revision, Extract/Drop Selected Changes, Collapse/Expand Linear Branches, GPG Signature, Pin Tab, Group Tabs는 흐리다.

## 시험

- `test/git-log-data.test.js`: 임시 저장소에서 커밋과 참조 읽기, 필터, 그래프, 모든 작업과 충돌.
- `test/desktop-git-window.test.js`: 실제 브라우저에서 임시 저장소를 열어 크기, 선택, 필터, 탭, 메뉴, 정리와 푸시 대화 상자, Branches 팝업.
- `test/git-tool-windows.test.js`, `test/git-issue-links.test.js`, `test/git-commit-limits.test.js`: 남은 Commit 창과 이슈 링크.
- `test/file-structure.test.js`, `test/java-home-status.test.js`: Java의 두 문제.

## 설치본 결과

CI 실행 49315331515(커밋 82d314e4)의 설치본을 새 프로필로 띄우고, 로컬 원격을 붙인 시험 저장소에서 눌러 보았다.

- 왼쪽 막대의 Git 단추와 Alt+9가 창을 연다. 커밋을 고르면 파일과 자세히가 나오고, 파일을 두 번 누르면 편집기에 차이가 열린다.
- Ctrl+Shift+K의 Push 창에서 커밋 하나를 올렸다. 알림이 나오고 화살표 표시가 사라졌다.
- Ctrl+Alt+N으로 고른 커밋에서 브랜치를 만들어 체크아웃했고, 브랜치 메뉴로 main에 돌아와 그 브랜치를 지웠다. 알림에 Restore가 있다.
- 글 필터는 탭 이름과 강조 표시가 바뀐다. 브랜치를 두 번 누르면 그 브랜치의 로그가 된다. 비교는 새 탭으로 열린다.
- Console 탭에는 실행한 명령과 답이 나온다. 탭, 머리글, Options의 메뉴가 원본의 줄과 같다.
- Ctrl+Shift+`와 제목줄의 브랜치 단추가 Branches 팝업을, Ctrl+T가 Update Project 창을 연다.
- Database 모드에서도 같은 창과 팝업이 열린다. 파일 트리에는 모듈 줄이 없다.
- 창을 다시 불러온 뒤에도 Java 파일의 사용 수와 힌트가 채워진다.

찾은 문제는 0.296.0에서 고친다.

- 창 안의 스크롤 막대가 흰색이다.
- Options 메뉴의 오른쪽 끝이 창 밖으로 잘린다.
- 창이 낮으면 자세히가 자리를 다 차지해 파일 트리가 보이지 않는다.
- Alt+9와 Alt+1을 다시 눌러도 창이 닫히지 않는다.
- Branches 팝업이 1.2초쯤 뒤에 뜬다.
