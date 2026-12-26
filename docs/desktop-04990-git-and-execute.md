# Desktop 0.499.0: 커밋 전후의 검사, 브랜치를 바꿀 때 남는 변경, 새 파일과 Git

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

## 콘솔

- 실행한 문장의 표시(체크, 오류)가 원본처럼 줄 번호의 오른쪽에 선다. 전에는 왼쪽에 있었다.

## 원본에서 확인한 것

- Add File to Git 창의 크기(440x239), 물음표, 문장, 파일의 전체 경로, Don't ask again, Add와 Cancel. Cancel 뒤에 파일은 Unversioned Files에 남는다.
- Commit 창 옵션의 이름과 순서, Confirmation 페이지의 줄과 고를 수 있는 값.
- 실행한 문장의 표시가 서는 자리.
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
- Apply Patch 창에 "Analyze and apply patch from clipboard on the fly" 칸은 넣지 않았다. 그 일을 하는 부분이 없다.

## 확인

- `test/commit-checks.test.js`, `test/commit-message-checks.test.js`: 언제 무엇이 도는지, 무엇이 커밋을 멈추는지.
- `test/git-changes-in-the-way.test.js`: 실제 Git 저장소로 Smart, Force, 병합, rebase, pull, update와 되돌려 놓을 수 없는 변경, Local History.
- `test/file-tracking.test.js`: 새 파일의 질문과 기억한 답, 옮긴 파일과 폴더, 대소문자만 바꾼 이름, 무시하는 폴더로 옮긴 파일.
- `test/git-log-preview.test.js`, `test/compare-next-file.test.js`, `test/git-apply-patch-places.test.js`, `test/console-run-marks.test.js`, `test/desktop-git-changelists.test.js`.

## 설치본 결과

설치본 확인 전.
