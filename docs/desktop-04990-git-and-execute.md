# Desktop 0.499.0: 커밋 전후의 검사, 브랜치를 바꿀 때 남는 변경, 실행 범위

Git으로 일할 때 원본에는 있고 우리에게 없던 작은 일들을 모았다. 콘솔에서 실행한 문장의 표시도 원본의 자리로 옮겼다.

## 커밋

- **커밋 전에 하는 일.** Commit 창의 Show Commit Options와 Settings > Version Control > Commit에서 Reformat code, Rearrange code, Optimize imports, Cleanup, Analyze code, Check TODO를 켤 수 있다. 앞의 넷은 커밋하기 전에 파일을 고친다. 뒤의 둘은 문제를 찾고, 있으면 커밋을 멈추고 알린다. 알림의 Commit Anyway는 그대로 커밋하고 Show details는 찾은 것을 Problems 창에 보인다. Cleanup과 Analyze code는 쓸 검사 프로필을, Check TODO는 쓸 필터를 고를 수 있다.
- **커밋 뒤에 하는 검사.** "Run advanced checks after a commit is done"을 켜면 Analyze code와 Check TODO가 커밋을 막지 않고 뒤에 돈다. 찾은 것이 있으면 알린다. Commit and Push는 언제나 먼저 검사한다.
- **메시지 검사.** 검사마다 심각도를 고른다. 제목 아래에 빈 줄이 있는지, 첫 줄과 본문이 정한 길이를 넘는지 본다. 오른쪽 여백을 그리고, 여백에 닿으면 줄을 바꿀 수 있다. 처음에 메시지를 비워 두는 설정도 있다.
- **다음 파일로.** Commit, Log, Shelf, Stash에서 연 비교 탭에서 Alt+Shift+Right와 Alt+Shift+Left가 목록의 다음 파일과 앞 파일로 간다. 여러 파일을 골랐으면 고른 파일만, 하나를 골랐으면 목록의 모든 파일을 지난다. 탭은 하나다.
- **끌어서 옮기기.** Commit 창에서 파일을 다른 changelist로 끌어다 놓는다. Unversioned Files의 파일은 Git에도 넣는다.

꺼진 채로 있는 것: Check malicious dependencies, Update copyright, 커밋 전에 돌리는 실행 구성.

## 브랜치를 바꿀 때 커밋하지 않은 변경

지금까지는 바꾸려는 브랜치가 고친 파일을 덮어쓰게 되면 Git의 오류만 보였다. 이제 원본처럼 묻는다.

- **Git Checkout Problem** 창이 막은 파일을 보인다. Smart Checkout은 변경을 stash에 넣고, 브랜치를 바꾸고, 변경을 되돌려 놓는다. Force Checkout은 변경을 버리고 바꾼다. Don't Checkout은 아무것도 하지 않는다. 새 브랜치를 만들며 옮겨 갈 때와 Checkout and Rebase도 같다.
- **Force Checkout이 버린 글은 Local History에 남는다.** Git을 부르기 전에 열린 파일을 저장하고, 저장한 글을 Local History에 적은 다음 시작한다. Rollback, Reset, Abort도 그렇다.
- **Merge**는 Smart Merge와 Don't Merge를 묻는다.
- **Rebase, Pull, Update Project, Update Selected**는 묻지 않고 변경을 옆에 두었다가 끝나면 되돌려 놓는다. 전에는 변경이 있으면 Rebase가 시작하지 않았다.
- **되돌려 놓을 수 없을 때**는 변경이 stash에 그대로 남고, "Local changes were not restored"라는 알림이 뜬다. 충돌한 파일이 있으면 Resolve…로 푼다.
- **Git이 모르는 파일이 막을 때**는 덮어쓰지 않고, 어느 파일을 옮기거나 커밋해야 하는지 알린다.
- Git에 넣어 둔(staged) 변경은 Smart Checkout 뒤에도 넣어 둔 채로 있다.

이 일에는 Git 2.27 이상이 필요하다. 옆에 두는 일을 Git의 `--autostash`가 하기 때문이다.

## 새 파일과 옮긴 파일

- **Add File to Git.** Git 프로젝트에서 파일을 만들면 Git에 넣을지 묻는다. "Don't ask again"을 켜고 답하면 다음부터는 묻지 않고 그 답대로 한다. Settings > Version Control > Confirmation의 When files are created에서 바꾼다. 무시하는 파일과 Git이 이미 아는 파일은 묻지 않는다. 폴더를 만들면 그 안의 파일을 한 번에 묻는다.
- **옮기거나 이름을 바꾼 파일.** Git이 아는 파일을 프로그램 안에서 옮기면 Git도 같은 파일로 안다. 커밋 목록에 지운 파일과 새 파일이 아니라 옮긴 파일 하나로 나온다. 대소문자만 바꾼 이름도 그렇다. 병합이 덜 끝난 파일은 건드리지 않는다.
- **폴더를 .gitignore에.** Project 창에서 폴더에도 Git > Add to .gitignore와 .git/info/exclude가 된다.

## 패치

- **Apply Patch from Clipboard…**가 클립보드의 패치를 바로 연다. 줄 끝이 바뀐 패치도 파일의 줄 끝에 맞춰 적용한다.
- **Git이 없는 프로젝트**에도 VCS > Apply Patch…로 패치를 적용한다. 이때 changelist와 shelf는 고를 수 없다.

## Git 창의 Log

- Log의 오른쪽 파일 목록에 있는 View Options의 **Show Diff Preview**를 켜면, 고른 파일의 비교가 창 안에 나온다. F7과 Shift+F7이 차이 사이를 다닌다. 커밋을 여러 개 고르면 가장 오래된 커밋의 앞과 가장 새로운 커밋의 뒤를 비교한다.

## 비교 화면의 설정

Local History, Git 창, Show Diff Preview, Shelf와 Stash의 비교에서 톱니 단추의 목록이 모두 동작한다.

- **무시할 차이**: None, Trim whitespaces, Ignore whitespaces, Ignore whitespaces and empty lines, Ignore imports and formatting. 뒤의 셋은 전에 흐리게만 보였다. Ignore imports and formatting은 import 문과 줄을 나눈 자리의 차이를 세지 않는다.
- **강조 단위**: Words, Lines, Split changes, Characters, None. Split changes는 한 덩어리 안에서 서로 떨어진 변경을 따로 센다. Characters는 낱말이 아니라 글자로 칠한다.

## 콘솔

- 실행한 문장의 표시(체크, 오류)가 원본처럼 줄 번호의 오른쪽에 선다. 전에는 왼쪽에 있었다.
- **Ctrl+Enter가 실행할 범위**를 Settings > Database > Query Execution에서 모두 고를 수 있다. 전에는 Ask what to execute와 Smallest statement뿐이었다.
  - 캐럿이 문장 안에 있을 때: 가장 작은 하위 쿼리, 문장, 배치, 스크립트 전체, 캐럿부터 끝까지.
  - 캐럿이 문장 밖에 있을 때: 아무것도 하지 않기, 스크립트 전체, 캐럿 아래 전부.
  - 고른 글이 있을 때: 한 문장으로, 문장마다, 또는 걸친 문장 전부로 넓혀서(Smart expand to script).
- **Execute (2)와 Execute (3)**가 생겼다. 저마다 위의 선택과 Open results in new tab을 따로 가진다. 단축키는 Keymap에서 준다. Search Everywhere에서도 찾을 수 있다.

## 0.498.0 설치본에서 고친 것

- **Project 트리의 Ctrl+Z.** 트리에서 지우거나 옮기거나 이름을 바꾼 파일이 Ctrl+Z로 돌아오지 않고, 옆 편집기에서 마지막으로 친 글자가 대신 되돌아갔다. 0.497.0과 0.498.0의 문서는 고쳤다고 적었지만, 그때 고친 것은 Code OSS의 트리였고 Rocketbrain의 Project 트리는 그 트리가 아니다. 이제 Project 트리와 Files 트리의 Ctrl+Z와 Ctrl+Shift+Z는 파일에 한 일만 되돌린다. 되돌릴 것이 없으면 아무 일도 하지 않는다. 되돌리기 전에 원본처럼 `Undo Deleting file Shape.java?`라고 묻는다. 편집기에서 그런 일을 되돌릴 때도 같은 말로 묻는다.
- **한 번에 실행한 SELECT 여러 개.** 마지막 결과의 탭만 남았다. 이제 문장마다 탭이 하나씩 남는다. 같은 것을 다시 실행하면 같은 탭들을 차례로 다시 쓴다. 탭은 마흔 개까지 남는다. 전에는 여덟 개였다.
- **표의 빠른 더블클릭.** Refresh 바로 뒤에 표를 빠르게 더블클릭하면 열리지 않고 행이 펼쳐질 때가 있었다. 첫 클릭이 고른 행을 확장이 알아본 뒤에야 두 번째 클릭을 받았기 때문이다. 이제 행이 스스로 표라고 말하므로 기다리지 않는다.
- **거절된 로그인의 까닭.** 잠긴 계정으로 연결하면 `[HY000]`만 나왔다. 이제 MySQL의 잠긴 계정은 잠겼다고 말한다. MariaDB의 잠긴 계정은 설치본에서 아직 일반 문장으로 나온다(설치본 결과). 만료된 비밀번호, 지원하지 않는 로그인 방식, 연결을 받지 않는 서버도 말로 알린다.

## 원본에서 확인한 것

- Add File to Git 창의 크기(440x239), 물음표, 문장, 파일의 전체 경로, Don't ask again, Add와 Cancel. Cancel 뒤에 파일은 Unversioned Files에 남는다.
- Commit 창 옵션의 이름과 순서, Confirmation 페이지의 줄과 고를 수 있는 값.
- 실행한 문장의 표시가 서는 자리.
- 비교 화면의 설정 목록에 있는 이름과 순서. Query Execution 페이지의 세 항목과 고를 수 있는 값.
- Smart Checkout, Force Checkout, Don't Checkout이라는 단추의 이름과 창 제목.

## 스스로 정한 것

원본에서 직접 보지 못해서 정한 것이다.

- 커밋 검사는 경고와 TODO를 이번 커밋이 바꾼 줄에서만 센다. 오류는 커밋하는 파일 어디에 있어도 센다. 약한 경고는 세지 않는다. 고치는 일(Reformat code 등)은 파일 전체에 한다.
- 검사가 돌 수 없으면 그렇다고 알리고, Commit Anyway로 지나갈 수 있다. 찾은 것은 커밋 다섯 번까지 간직한다.
- 프로필 목록에서 지금 쓰는 프로필을 고르면 "프로젝트의 프로필을 따른다"는 뜻이다.
- Git Checkout Problem 창의 문장과 크기. Smart가 처음 단추다.
- Rebase, Pull, Update가 변경을 옆에 둘 때 stash를 쓴다. 원본의 설정(Clean working tree using: Stash 또는 Shelve)은 없다.
- 옮긴 자리가 무시하는 폴더여도 파일을 Git에 남긴다.
- When files are deleted와 "Apply to files created outside"는 아직 동작하지 않는다. 지운 파일은 전처럼 Unversioned로 가지 않고 지운 파일로 나온다.
- 폴더를 .gitignore에 넣을 때 `/폴더/`로 적는다. 하위 메뉴는 폴더에 Git이 모르는 파일이 있을 때 켜진다.
- changelist로 끌 때 포인터 옆의 글과, 어느 줄에 놓을 수 있는지.
- Log의 Diff Preview가 서는 자리는 History 탭의 Diff Preview Location을 따른다. 파일을 고르지 않았으면 비어 있다.
- 비교 탭 하나가 여러 파일을 차례로 보인다. 원본에서 탭 이름이 어떻게 바뀌는지는 보지 못했다.
- 빈 줄이나 import를 세지 않을 때 양쪽의 줄 수가 달라지면 Collapse Unchanged Fragments가 접지 않는다. 비교 편집기는 양쪽에서 같은 줄 수만 접을 수 있다.
- import는 글의 모양으로 안다. `import`로 시작해 이름 하나를 드는 줄(Java, Kotlin, 간단한 Python)만 해당한다. 5,000자가 넘는 변경은 Characters에서도 낱말로 칠한다.
- Align Changes In Side-by-Side Diff와 Synchronize Scrolling은 언제나 켜진 채다. 비교 편집기가 양쪽을 늘 맞춘다.
- Execute의 선택은 원본의 이름과 도움말을 보고 만들었다. Largest statement는 캐럿이 있는 문장 전체, 배치는 SQL Server에서 GO와 GO 사이다. Smart expand는 고른 글에 문장의 끝이 들어 있을 때만 넓히고, 아니면 고른 글만 보낸다.
- 파일에 한 일을 되돌리기 전의 질문에서 원본의 말을 본 것은 지운 파일뿐이다. 옮기기, 이름 바꾸기, 새 파일의 말은 같은 꼴로 정했다.
- 한 번에 실행한 SELECT가 지난번보다 적으면 남는 탭은 그대로 둔다. 원본에서 어떻게 되는지는 보지 못했다.
- Execute (2)와 (3)의 Shortcut 줄에 있는 Assign은 누를 수 없다. 원본에서 누른 결과를 보지 않았다.
- Apply Patch 창에 "Analyze and apply patch from clipboard on the fly" 칸은 넣지 않았다. 그 일을 하는 부분이 없다.

## 확인

- `test/commit-checks.test.js`, `test/commit-message-checks.test.js`: 언제 무엇이 도는지, 무엇이 커밋을 멈추는지.
- `test/git-changes-in-the-way.test.js`: 실제 Git 저장소로 Smart, Force, 병합, rebase, pull, update와 되돌려 놓을 수 없는 변경, Local History.
- `test/file-tracking.test.js`: 새 파일의 질문과 기억한 답, 옮긴 파일과 폴더, 대소문자만 바꾼 이름, 무시하는 폴더로 옮긴 파일.
- `test/diff-rules.test.js`: 무시할 차이와 강조 단위를 Code OSS의 실제 계산과 함께.
- `test/query-execution-settings.test.js`: 선택마다 무엇이 실행되는지, GO와 글 속의 GO, Execute (2)와 (3)의 선택.
- `test/tree-undo.test.js`, `test/explorer-undo.test.js`: 트리의 Ctrl+Z가 무엇을 되돌리고 언제 그치는지, 고정한 Code OSS의 되돌리기 서비스가 무엇을 묻는지.
- `test/results.test.js`: 한 번에 실행한 문장들의 탭. `test/desktop-workbench-database-explorer-clicks.test.js`: 빠른 두 번째 클릭. `test/source-failure.test.js`: 잠긴 계정.
- `test/git-log-preview.test.js`, `test/compare-next-file.test.js`, `test/git-apply-patch-places.test.js`, `test/console-run-marks.test.js`, `test/desktop-git-changelists.test.js`.

## 설치본 결과

0.499.0 설치본을 받아 설치하고 눌러 봤다(2026-12-26).

- 앱 두 개와 이 PC에 임시로 띄운 MariaDB 서버 두 대로 눌렀다. Git은 버리는 저장소에서만 눌렀다.
- **브랜치를 바꿀 때 남는 변경**: 다른 브랜치가 덮어쓸 파일을 고쳐 두고 브랜치를 바꾸면 Git Checkout Problem 창이 그 파일을 보인다. Smart Checkout 뒤에는 저쪽 브랜치의 내용과 내 변경이 함께 있고 stash는 비어 있다. Force Checkout은 변경을 버리고 1.3초 뒤에 바뀐다.
- **커밋**: Show Commit Options에 검사들이 원본의 순서로 있다. Check TODO와 "Run advanced checks after a commit is done"을 켠 채 TODO가 있는 파일을 커밋하면, 커밋한 뒤에 "Commit contains problems"와 Show details, Ignore가 나온다.
- **changelist로 끌기**: 파일을 새 changelist로 끌어 옮겼다. Unversioned Files의 파일을 Changes로 끌면 Git에 들어간다.
- **다음 파일로**: 비교 탭에서 Alt+Shift+Right와 Alt+Shift+Left가 같은 탭에서 다음 파일과 앞 파일을 보인다.
- **새 파일과 옮긴 파일**: 프로그램 안에서 만든 파일마다 Add File to Git을 묻는다. 클래스의 이름을 바꾸면 Git은 옮긴 파일 하나로 안다.
- **Log**: Show Diff Preview를 켜면 고른 파일의 비교가 창 안에 나온다. 톱니 단추의 목록에 무시할 차이 다섯 가지와 강조 단위 다섯 가지가 있다.
- **실행 범위**: 캐럿이 문장 안에 있을 때의 여섯 가지와 문장 밖에 있을 때의 세 가지, Execute (2)를 하나씩 고르고 서버에 간 문장을 확인했다. 열 번 모두 맞다. 표시는 줄 번호의 오른쪽에 선다.
- **0.498.0의 알려진 문제**: Project 트리에서 Safe Delete로 지운 파일이 Ctrl+Z로 돌아온다. SELECT 세 개를 한 번에 실행하면 결과 탭이 셋 남는다. 표를 빠르게 더블클릭하면 열여섯 번 가운데 열다섯 번 열렸다. 맨 처음 한 번은 열리지 않았는데, 앞의 시험이 띄운 문서 팝업이 행을 덮고 있었을 수 있다. 까닭을 확인하지는 못했다. 잠긴 계정은 아래에 적은 대로 아직이다.
- 누르지 못한 것: Apply Patch from Clipboard(이 PC의 클립보드를 쓴다), Smart Merge와 Rebase가 변경을 되돌려 놓지 못할 때, 커밋 메시지 검사, 커밋 전에 파일을 고치는 네 가지, 글을 골랐을 때의 실행 범위.
- 알려진 문제: 잠긴 MariaDB 계정으로 연결하면 까닭 대신 "연결을 확인할 수 없다"는 일반 문장이 나온다. 위에 고쳤다고 적었던 것은 MySQL의 잠긴 계정에만 맞다.
- 알려진 문제, 전부터 있다: 편집기 탭을 모두 닫은 뒤에 Database Explorer의 도구 모음이 꺼진 채 남을 때가 있다. 다른 행을 눌렀다가 돌아오면 켜진다.
- 알려진 문제: Add File to Git 창이 뜨는 동안 Commit 창을 열면 키보드가 메시지 칸에 가서 Escape로 창이 닫히지 않는다. Add나 Cancel을 누르면 된다.
- 알려진 문제: Show Diff Preview를 켜서 커밋 목록이 좁아지면 메시지와 사람, 날짜가 겹쳐 보인다. 네 가지 모두 다음 버전에서 고친다.
- 주 메뉴의 켜진 행은 Java 429개(꺼짐 98), Database 255개(꺼짐 66)다. 두 모드를 합친 켜진 행은 680개로, 원본 메뉴 행 841개의 80.9%다.
