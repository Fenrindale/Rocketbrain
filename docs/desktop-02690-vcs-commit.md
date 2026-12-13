# Desktop 0.269.0 Version Control › Commit

두 모드 설정 창에 원본의 Version Control › Commit 페이지를 넣었다. 커밋 메시지 검사의 Limit body line과 Limit subject line은 Git의 커밋 메시지 길이 검사 설정이다. Source Control 입력 칸과 Rocketbrain Commit 도구 창이 모두 이 설정을 따른다. 나머지 줄은 기록된 값으로 비활성이다.

## 원본 기록

- IntelliJ IDEA: `orig-idea/settings-vcs-commit-0266.png`, `.json`(페이지가 x 265에서 시작).
- DataGrip: `orig-dg/settings-vcs-commit-0266.png`, `.json`(x 259에서 시작). Limit body line을 고른 오른쪽: `-body-0266.png`, `.json`. Limit subject line을 고른 오른쪽: `-subject-0266.png`, `.json`.
- 위에서부터 Clear initial commit message 상자, 커밋 메시지 검사 목록, Commit Checks, Advanced Commit Checks가 있다.
  - 검사 목록에는 세 줄(Blank line between subject and body, Limit body line, Limit subject line)이 있고 줄마다 오른쪽 끝에 상자가 있다. 처음에는 첫 줄이 골라져 있다.
  - 목록 오른쪽에는 고른 검사의 옵션이 있다. 옵션은 그 검사 상자가 켜져야 켜진다.
    - 세 검사 모두 Severity(Warning)가 있다.
    - Limit body line은 Right margin(72), Show right margin(켜짐), Wrap when typing reaches right margin(꺼짐)이 더 있다.
    - Limit subject line은 Right margin(72)이 더 있다.
  - Commit Checks
    - IntelliJ IDEA: Reformat code, Rearrange code, Optimize imports, Cleanup(Choose profile 링크), Check malicious dependencies, Update copyright.
    - DataGrip: Reformat code, Cleanup만 있다.
  - Advanced Commit Checks: Analyze code(켜짐, Choose profile), Check TODO(켜짐, Configure), Run Configuration(Choose configuration)이 있다. 그 뒤 줄 아래에 Run advanced checks after a commit is done(켜짐)과 주석이 있다.
- 자리(제목 띠 아래 기준)
  - 위쪽: Clear 55.5, 목록 이름 104.5, 목록 119–239, 검사 줄 133·157·181, Severity 135.5, Right margin 172.5(칸 173), Show right margin 207.5, Wrap 236.5, Commit Checks 273.5.
  - IntelliJ IDEA: 상자 줄 302.5부터 29px씩, Advanced 496.5, Analyze 525.5, TODO 554.5, Run Configuration 583.5, 끝 상자 625.5, 주석 647.5.
  - DataGrip: Reformat 302.5, Cleanup 331.5, Advanced 380.5, Analyze 409.5, TODO 438.5, Run Configuration 467.5, 끝 상자 509.5, 주석 531.5.
  - IntelliJ IDEA의 목록은 10px 좁다.
- 행을 눌러 보기만 했고 상자, 링크, 단추는 누르지 않았다. 페이지는 Escape로 닫았다.

## 바꾼 것

- 트리에서 두 모드 모두 Changelists 뒤, Confirmation 앞에 있다.
- Limit body line 상자는 `git.inputValidation`이고 그 Right margin은 `git.inputValidationLength`(기본 72)다.
- Limit subject line 상자는 첫 줄의 길이 제한을 따로 두고, 그 Right margin은 `git.inputValidationSubjectLength`다. 상자를 끄면 값이 `null`이 되고 첫 줄도 본문 제한을 따른다.
  - 원본처럼 처음에 꺼져 보이도록 데스크톱 기본값을 `null`로 두었다. Code OSS 기본값은 50이다.
- 옵션은 원본처럼 그 검사 상자가 켜져야 켜진다. Severity, Show right margin, Wrap은 동작이 없어 비활성이다. 목록에서 위아래 화살표로 고르고 Space로 상자를 바꾼다.
- Rocketbrain Commit 도구 창: 길이 검사가 켜져 있으면 메시지 칸 아래에 제한을 넘은 줄을 적는다(예: "Line 1 is 8 characters past 72"). 칠 때마다 다시 보고, 설정이 바뀌면 창을 다시 그린다.
- Clear initial commit message, Blank line between subject and body, Commit Checks와 Advanced Commit Checks의 줄과 링크는 동작이 없다. 기록된 값으로 비활성이다.
- 주석은 Rocketbrain 문장이다.

## 0.268.0 설치본 차이 고침

- File Status Colors 목록에서 폭을 넘는 이름은 끝을 줄임표로 줄이고 이름 전체를 도움말로 보인다. 목록이 가로로 스크롤되지 않는다.
- Restore Default 직후 색 칸은 이 창에서 처음 본 테마 색을 보인다. 적용된 색이 있는 채로 창을 열고 되돌리면 Apply 전까지 원본 기록 색을 보인다.

## 시험

- `test/desktop-workbench-vcs-commit.test.js`
  - 두 모드의 검사 세 줄, 상자 줄(IntelliJ IDEA 6개, DataGrip 2개), 묶음 이름, 링크 네 개가 기록된 값이다. 처음 고른 줄은 Blank line이고 옵션은 Severity뿐이다.
  - Limit body line을 고르면 Right margin(72, 꺼짐)과 두 상자가 나온다. 상자를 켜면 Right margin이 켜진다. 100을 치고 잘못된 값을 친 뒤 Apply하면 `git.inputValidation: true`와 `git.inputValidationLength: 100`을 쓴다. 다시 끄고 Apply하면 `false`를 쓴다.
  - Limit subject line을 켜고 50을 치고 Apply하면 `git.inputValidationSubjectLength: 50`을 쓴다. 저장된 60은 켜진 상자와 60으로 보이고, 끄고 Apply하면 `null`을 쓴다.
- `test/git-commit-limits.test.js`
  - 꺼져 있으면 아무 줄도 넘지 않는다. 첫 줄은 자기 제한이 없으면 본문 제한을 쓴다. 넘은 줄과 글자 수, 제한을 적고, 넷 이상이면 나머지 수를 적는다.
  - Commit 도구 창 HTML이 처음 메시지에 대한 안내와 설정 값을 담고, 칠 때마다 다시 계산하는 스크립트를 담는다.
- `test/settings-editor-general-layout.test.js`: 두 모드에서 위 자리 모두, DataGrip에서 두 검사의 옵션 자리가 원본과 1.5px 안이다.
- `test/desktop-settings-catalog.test.js`: 두 모드 트리 순서에 새 페이지가 있다.
- 오프라인 시험 전체: 5,024개 중 4,684개 통과, 338개 건너뜀, 2개 실패. 실패 둘은 전부터 있던 Project Space 관찰 시험이다. 위의 두 고침 뒤 설정 시험 689개를 다시 돌려 모두 통과했다.

## 설치본 결과

- CI 실행 49102756322, 산출물 16671689100. 설치 파일 SHA-256은 `75ecb4a867c6f2907314330f767661707452ba88affaefe5078c8065d933c697`이다. 제품 0.269.0, 확장 0.305.128로 격리 폴더에 설치했다.
- IntelliJ IDEA 모드, 새 프로필 s120. 바꾼 파일 하나를 스테이지한 Git 저장소를 열었다.
- Ctrl+Alt+S로 설정을 열고 Version Control을 펼쳤다. Commit이 Changelists 뒤, Confirmation 앞에 있다.
  - 레이아웃 시험이 보는 43개 자리가 모두 원본과 1.5px 안이다.
- Limit body line 줄을 누르고 그 상자를 켰다.
  - 오른쪽에 Severity, Warning, Right margin(72, 켜짐), 두 상자(비활성)가 보였다. "1 pending changes"도 보였다.
  - Right margin에 20을 치고 Apply했다. settings.json에 `git.inputValidation: true`, `git.inputValidationLength: 20`이 들어갔다.
- Limit subject line 줄을 눌렀다. 상자를 켜기 전 Right margin은 본문 값 20으로 비활성이다. 상자를 켜고 10을 치고 Apply했다. `git.inputValidationSubjectLength: 10`이 들어갔다.
- 설정을 닫고 Search Everywhere의 Actions에서 Show Commit을 실행했다.
  - Commit 도구 창의 메시지 칸에 "Fix the parser now", 빈 줄, "This body line is longer than twenty"를 쳤다.
  - 칸 아래에 "Line 1 is 8 characters past 10 · Line 3 is 16 characters past 20"이 경고 색으로 보였다.
- 0.268.0 차이 고침도 확인했다.
  - File Status Colors 목록의 가로 스크롤 폭이 보이는 폭과 같다(250). 가장 긴 이름은 줄임표로 끝나고 이름 전체가 도움말이다.
  - Modified에 색을 고르고 Apply한 뒤 Restore Default를 눌렀다. Apply 전에도 색 칸이 테마 색 E5BA7D를 보였다. Apply하자 settings.json에서 `workbench.colorCustomizations`가 빠졌다.
- DataGrip 모드: 32개 자리가 원본과 1.5px 안이다. 켜 둔 두 상자가 켜진 채 보인다.

## 남은 차이

- Severity를 바꿀 수 없다. 넘은 줄은 경고로만 보인다.
- Limit subject line은 Limit body line이 켜져 있어야 효과가 있다. Git의 검사 설정이 하나로 켜고 끄기 때문이다.
- Limit body line이 켜져 있으면 첫 줄도 본문 제한을 받는다. 원본의 본문 검사는 첫 줄을 보지 않는다.
- Show right margin과 Wrap when typing reaches right margin은 동작이 없다.
- Version Control의 Issue Navigation 페이지는 아직 없다.
