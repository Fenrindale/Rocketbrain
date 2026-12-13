# Desktop 0.254.0 Editor › General › Code Folding

설정 창의 Editor › General › Code Folding 페이지를 원본 IntelliJ IDEA와 DataGrip의 자리와 순서대로 다시 만들었다. 지금까지는 DataGrip 모드에만 있었고, 원본에 없는 설명과 안내 문장이 붙은 Rocketbrain 전용 배치였다. 이제 두 모드 모두 원본처럼 접기 화살표 줄, Show bottom arrows, Fold by default: 아래 언어별 묶음을 보인다. Imports는 원본처럼 처음부터 켜져 있어 파일을 열면 import 묶음이 접힌다.

## 원본 기록

- `orig-idea/settings-code-folding-0252.png`, `.json`과 `orig-dg/settings-code-folding-0253.png`, `.json`.
  - Show code folding arrows(켜짐)와 같은 줄에 Always, On mouse hover 목록이 있다. On mouse hover가 골라져 있다.
  - 그 아래 24px 들여쓴 Show bottom arrows(꺼짐)가 있다.
  - Fold by default: 아래에 언어마다 제목 줄이 있는 묶음이 24px 들여 서고, 상자는 48px 들여 선다.
  - 두 원본 모두 General(File header, Imports, Documentation comments, Method bodies, Custom folding regions), JSON, Markdown, XML, YAML 묶음을 보인다.
  - IntelliJ IDEA에는 Java(12개)와 JavaScript(4개) 묶음이 더 있다. DataGrip에는 SQL 묶음(상자 1개)이 더 있다.
  - JSON의 Show the first key in folded JSON 아래에는 두 줄 설명이 있다. YAML의 상자는 같은 줄에 값 칸(20)과 characters가 있다.
- 줄 자리는 제목 띠 아래에서 잰 가운데 값이다.
  - 첫 상자 59.5(목록 높이 34px 줄의 가운데), Show bottom arrows 93.5, Fold by default: 142.5, General 171.5.
  - 상자는 29px마다 있다. 다음 묶음 제목은 앞 묶음의 마지막 상자에서 49px 아래에 있다.
  - IntelliJ IDEA의 YAML 상자는 1465.5, DataGrip은 981.5다.
- `orig-dg/settings-code-folding-off-0253.json`, `-back-0253.json`: 첫 상자를 끄면 Show bottom arrows가 비활성이 되고 목록은 그대로 쓸 수 있다. Apply가 켜진다. 다시 켜면 Apply가 꺼진다. 원본은 마우스로 상자를 눌렀다가 되돌리고 Escape로 닫았다.

## 바꾼 것

- Code Folding 전용 렌더러를 지우고 다른 페이지와 같은 설정 정의로 옮겼다. 두 모드의 트리에 모두 있다.
  - Show code folding arrows: `editor.showFoldingControls`. 상자를 끄면 never, 켜면 같은 줄 목록의 값(always 또는 mouseover)을 쓴다. 상자가 꺼져 있을 때 목록은 켜면 쓸 값인 On mouse hover를 보인다.
  - Imports: `editor.foldingImportsByDefault`. 작업대 기본값을 원본처럼 true로 바꿨다.
  - 나머지 상자와 YAML 값 칸은 동작이 없어 기록된 표시로 비활성이다. Show bottom arrows는 첫 상자를 끄면 흐려진다.
  - JSON 설명은 Rocketbrain 문장으로 썼고 원본처럼 두 줄이다.
- 들여쓴 묶음 제목(`sectionIndent`)을 새로 만들었다. 제목은 24px, 그 아래 줄은 48px 들어간다.
- 목록과 같은 줄에 있는 첫 상자는 원본처럼 그 줄 가운데에 선다.

## 시험

- `test/desktop-workbench.test.js`: 두 모드의 묶음 제목과 순서, 처음 값, 기록된 표시, 비활성 상자를 확인한다. 첫 상자를 끄면 Show bottom arrows만 비활성이 되고 목록은 쓸 수 있다. 되돌리면 Apply가 꺼진다. Apply와 OK의 쓰기 값, Cancel 뒤 쓰지 않음, 다시 연 값도 확인한다.
- `test/settings-editor-general-layout.test.js`: 두 모드의 줄 가운데가 원본과 1.5px 안이고, Show bottom arrows와 상자의 들여쓰기가 원본과 같다.
- `test/desktop-settings-catalog.test.js`: IntelliJ IDEA 트리 순서에 Code Folding이 있다.
- `test/desktop-workbench.test.js`: 작업대 기본값에 `editor.foldingImportsByDefault: true`가 있다.
- 전체 오프라인 시험: 4,947개 중 4,604 통과, 338 건너뜀. 실패 5개 가운데 2개는 이전부터 있던 Project Space 시험이고, 3개는 Git의 tar가 PATH에서 Windows tar보다 앞서 생긴 환경 문제다. 그 파일은 Windows tar를 앞에 두고 다시 돌려 6/6 통과했다.

## 남은 차이

- File header, Documentation comments, Method bodies, Custom folding regions와 언어별 상자, YAML 값 칸은 동작하지 않는다.
- Show bottom arrows는 동작하지 않는다.

## 설치본 결과

CI 실행 49044919103(커밋 a7088768)의 산출물을 받아 격리 폴더에 설치했다. 설치 파일 SHA-256은 b0a4d4a145d9c31188dd882bf07912036376de9a8d894bca2448e10693942db9다. 설치본을 숨은 데스크톱에서 CDP로 조작했다(s104).

- Java 모드 트리에 Code Folding이 Code Completion 다음에 있다. 첫 상자 59.5, Show bottom arrows 93.5, Fold by default: 142.5, General 171.1, Java 365.1, JavaScript 762.1, JSON 927.1, Markdown 1072.1, XML 1266.1, YAML 1431.1, YAML 상자 1465.7이다. 원본 IntelliJ IDEA와 모두 0.6px 안이다. 상자는 48px, Show bottom arrows는 24px 들어가 있다.
- Database 모드에서 SQL 묶음이 704.1, YAML 상자가 981.7이고 Java와 JavaScript 묶음은 없다. 원본 DataGrip과 0.4px 안이다.
- 목록은 On mouse hover를 보인다. 첫 상자를 끄면 Show bottom arrows가 흐려지고 목록은 그대로 쓸 수 있으며 Apply가 켜진다. 다시 켜면 Apply가 꺼진다.
- 새 프로필에서는 Java 엔진이 설치되지 않아 import 접기 범위가 없었다. 이전 시험 프로필(s18-java)에 설치된 JDK와 엔진 경로를 사용자 설정에 넣자 엔진이 떴고, 열려 있던 `Imports.java`의 import 세 줄이 첫 줄만 남기고 접혔다.
- Imports를 끄고 목록을 Always로 바꿔 Apply하자 `editor.foldingImportsByDefault: false`와 `editor.showFoldingControls: always`가 저장됐다. 처음 여는 `ImportsTwo.java`는 import가 펼쳐진 채 열렸고, 접기 화살표가 마우스 없이도 보였다.
- 이미 연 파일을 닫았다 다시 열면 Code OSS가 저장한 접힘 상태를 되살린다. 그래서 `Imports.java`는 Imports를 끈 뒤에도 접힌 채 열렸다.
