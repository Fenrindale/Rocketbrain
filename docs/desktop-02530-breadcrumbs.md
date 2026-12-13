# Desktop 0.253.0 Editor › General › Breadcrumbs와 되돌린 설정

설정 창에 Editor › General › Breadcrumbs 페이지를 원본 IntelliJ IDEA와 DataGrip의 자리와 순서대로 넣었다. 원본은 처음 상태에서 어느 언어도 켜져 있지 않아 편집기에 breadcrumbs 줄이 없다. Rocketbrain은 지금까지 모든 편집기 탭 아래에 Code OSS의 파일 경로 줄을 보였는데, 이제 원본처럼 켠 언어의 편집기에만 줄을 보인다. 0.252.0 설치본에서 찾은 결함도 고쳤다. 체크 상자를 처음 값으로 되돌렸는데도 Apply가 켜진 채 남던 문제다.

## 원본 기록

- `orig-idea/settings-breadcrumbs-0251.png`, `.json`: Show breadcrumbs(켜짐) 아래에 들여쓴 Placement: 이름과 Top, Bottom 라디오 단추가 한 줄에 있다(Bottom 선택). 그 아래 Languages: 이름 줄과 언어 체크 상자 12개가 있다. 상자는 Sticky Lines와 같은 열과 순서로 놓이고 모두 꺼져 있다. 마지막 줄은 Manage colors 링크다.
- `orig-dg/settings-breadcrumbs-b-0252.png`, `.json`: DataGrip은 HTML, JSON, Markdown / SQL, XHTML, XML / YAML 일곱 개를 Sticky Lines와 같은 세 열에 놓는다. 모두 꺼져 있다.
- 줄 자리는 제목 띠 아래에서 잰 가운데 값이다.
  - 첫 상자 53.5, Placement 줄 82.5, Languages: 111.5.
  - 언어 줄은 140.5부터 29px마다 있다.
  - Manage colors는 IntelliJ IDEA 264.5, DataGrip 235.5다.
- `orig-idea/main-breadcrumbs-0251.png`: 원본 IDEA에서 Java 파일을 연 편집기에는 탭 아래에도 편집기 아래에도 breadcrumbs 줄이 없다. 경로는 상태 표시줄에만 있다.
- `orig-idea/settings-sticky-lines-off-0251.json`, `-on-0251.json`: Sticky Lines의 상자를 끄면 Apply가 켜지고, 다시 켜서 처음 값으로 돌리면 Apply가 꺼진다.
- 같은 날 Editor › General의 남은 페이지도 기록했다. 0.254.0 이후에 쓴다.
  - IntelliJ IDEA: Auto Import, Code Folding, Console, Gutter Icons, Postfix Completion(`orig-idea/settings-*-0252.*`).
  - DataGrip: Auto Import, Gutter Icons, Output Console, Postfix Completion(`orig-dg/settings-*-0252.*`).

## 바꾼 것

- Breadcrumbs 페이지를 Appearance 다음에 넣었다.
  - Show breadcrumbs: `breadcrumbs.enabled`.
  - Placement: `rocketbrain.editor.breadcrumbsPlacement`(top, bottom, 기본 bottom). 원본처럼 이름과 두 라디오 단추를 한 줄에 둔다.
  - 언어 상자는 그 언어에서만 `rocketbrain.editor.breadcrumbs`를 쓴다. 이 설정은 기본값이 false이고 언어별로 바꿀 수 있다. 켜면 그 언어 값으로 true를 쓰고, 끄면 그 언어 값을 지운다. XHTML은 해당 언어가 없어 기록된 표시로 비활성이다.
  - 첫 상자를 끄면 원본처럼 Placement와 언어 상자가 비활성이 되고 흐려진다.
  - Manage colors는 비활성 링크로 자리를 지킨다.
  - 언어 목록과 열은 Sticky Lines와 한 정의를 쓴다.
- 편집기 breadcrumbs 줄(Code OSS `editorHeaderControl.ts` 패치, `desktop/editor-breadcrumbs.cjs`).
  - 줄은 편집기 언어의 `rocketbrain.editor.breadcrumbs`가 true일 때만 보인다. 기본으로는 어느 편집기에도 없다.
  - Bottom이면 줄을 편집기 아래로 옮긴다. 편집기 높이는 줄 높이만큼 줄어든다. 탭이 왼쪽이나 오른쪽에 있으면 줄은 탭 열에 남는다.
  - SQL 콘솔 도구 막대와 DDL 도구 막대가 쓰는 줄은 언어 설정이나 Show breadcrumbs와 관계없이 편집기 위에 남는다.
  - 편집기 언어가 바뀌거나 다른 파일이 열리거나 설정이 바뀌면 줄을 다시 정한다.
- breadcrumbs는 파일 경로 없이 코드 구조만 보인다(`breadcrumbs.filePath` 기본값 off).
- 첫 설치본(실행 49037410756, 커밋 5faf4ec7)에서 찾은 두 결함을 CSS로 고쳤다.
  - 언어가 꺼진 편집기에서 줄은 숨김 표시만 받고 22px를 그대로 차지했다. 편집기 높이는 줄 없이 계산되므로 편집기가 22px 아래로 밀려 끝이 잘렸다. Code OSS는 줄 안의 control만 숨기는데, 이 줄은 control이 살아 있기 때문이다. 이제 숨긴 줄은 자리를 차지하지 않는다.
  - SQL 콘솔 줄에서 도구 막대 아래에 빈 breadcrumbs 줄이 하나 더 붙어 편집기를 22px 밀었다. 이제 콘솔 줄에는 도구 막대만 있다.
- 설정 창에서 체크 상자, 값 칸, 라디오 단추를 처음 보인 값으로 되돌리면 그 변경이 사라진다. 그래서 Apply와 Revert changes가 꺼진다. Apply 뒤에는 저장된 값이 새 기준이 된다.

## 시험

- `test/desktop-workbench-breadcrumbs.test.js`: 두 모드의 줄과 언어 열, Bottom 선택, 모두 꺼진 언어 상자를 확인한다. 첫 상자를 끄면 라디오 단추와 언어 상자가 비활성이 된다. 언어 상자는 그 언어 값을 쓰고 지우며, Placement 값도 확인한다.
- `test/editor-breadcrumbs.test.js`: 패치한 머리 막대를 esbuild로 옮겨 작은 편집기 그룹 대역에서 돌린다.
  - 언어가 켜진 편집기에만 줄이 보인다.
  - Bottom이면 줄이 그룹 끝으로 가고, Top이면 돌아온다.
  - 탭이 왼쪽에 있으면 줄이 탭 열에 남는다.
  - SQL 콘솔 줄과 DDL 줄은 높이와 자리를 지킨다.
  - 관계없는 설정 변경은 그룹을 다시 배치하지 않는다.
  - 숨긴 줄과 콘솔 줄의 CSS 규칙을 확인한다.
- `test/settings-editor-general-layout.test.js`: Breadcrumbs(두 모드)의 줄 가운데가 원본과 1.5px 안이고, 언어 열이 원본 간격으로 선다.
- `test/desktop-workbench-sticky-lines.test.js`: 상자와 값 칸을 처음 값으로 되돌리면 Apply가 꺼지고 아무것도 쓰지 않는다. Apply 뒤에는 저장된 값이 기준이 된다.
- `test/desktop-workbench.test.js`: 작업대 기본값에 `breadcrumbs.filePath: off`가 있다.
- `test/desktop-settings-catalog.test.js`: 페이지 순서에 Breadcrumbs가 있다.

## 남은 차이

- 원본에서 언어를 켰을 때 breadcrumbs 줄에 무엇이 보이는지는 기록하지 않았다. 원본 설정 창에서 Apply를 누르지 않기 때문이다. Rocketbrain은 Code OSS의 코드 구조 줄(아이콘과 기호 이름)을 보인다.
- 원본에서 breadcrumbs 항목을 누르거나 그 위에서 오른쪽 단추를 눌렀을 때의 동작은 Code OSS 그대로다.
- Rocketbrain에 없는 언어(XHTML)의 상자는 동작하지 않는다.
- Manage colors는 아직 동작하지 않는다.

## 설치본 결과

첫 빌드(실행 49037410756, 커밋 5faf4ec7)는 설치본에서 두 결함이 나왔다. JSON과 Java 편집기에서 숨긴 줄이 22px를 차지해 편집기가 75가 아니라 97에서 시작했고, SQL 콘솔 줄은 도구 막대 아래에 빈 breadcrumbs 줄이 붙어 44px였다. 고친 뒤 다시 만든 빌드(실행 49041024958, 커밋 c15d3971)를 격리 설치해 시험했다(s103).

- 처음 상태에서 JSON과 Java 편집기에는 breadcrumbs 줄이 없다. 편집기는 탭 바로 아래(75)에서 그룹 끝(817)까지 찬다.
- Breadcrumbs 페이지는 Java 모드에서 Show breadcrumbs 53.5, Top과 Bottom 82.5, Languages: 110.5, 언어 줄 139.6부터 29px마다, Manage colors 263.6이다. Database 모드의 Manage colors는 234.6이다. 원본과 모두 1px 안이다.
- JSON 상자를 켰다가 다시 끄면 Apply가 꺼진다. 켜고 Apply를 누르면 사용자 설정에 `"[json]": {"rocketbrain.editor.breadcrumbs": true}`가 들어간다.
- 그 뒤 JSON 편집기 아래(795–817)에 줄이 생기고 편집기는 75–795로 줄어든다. 캐럿을 안쪽 키에 두면 줄에 outer와 inner가 보인다. Java 편집기로 바꾸면 줄이 사라진다.
- Top을 고르고 Apply를 누르면 줄이 탭 아래(75–97)로 오고 편집기는 97–817이다. Bottom으로 되돌리면 다시 아래로 간다.
- Database 모드에서 MySQL 8.4 QA 콘솔을 열면 콘솔 줄은 도구 막대만 있는 22px(75–97)이고 편집기는 97–817이다. JSON 탭과 콘솔 탭을 오가도 각 줄이 제자리를 지킨다.
- Show breadcrumbs를 끄면 Top, Bottom과 언어 상자가 비활성이 된다.
- JSON 상자를 끄고 Apply를 누르면 그 언어 값이 지워지고 JSON 편집기에서 줄이 사라진다.
- Sticky Lines 페이지는 0.252.0과 같은 자리다.
