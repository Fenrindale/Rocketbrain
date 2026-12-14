# Desktop 0.288.0 Color Scheme

Settings › Editor › Color Scheme과 그 아래 페이지가 두 모드에 있다. IntelliJ IDEA 모드는 41개, Database 모드는 27개다. 항목을 고르면 굵게·기울임·글자색·배경색·오류 막대 색·효과를 보이고, Rocketbrain이 그릴 수 있는 항목은 바로 바꿀 수 있다.

## 원본 기록

- `orig-idea/color-scheme-0288.json`, `orig-dg/color-scheme-0288.json`: 두 원본의 모든 페이지와 항목, 항목마다 체크와 흐림, 효과 종류, 물려받는 항목. 잘못 읽힌 줄은 `orig-idea/cs-fixes-0288.json`에서 고쳤다.
- `orig-idea/cs-general-0288.png`: 페이지는 묶음이 접힌 채, 아무것도 고르지 않은 채 열린다. 오른쪽은 비어 있고 아래에 미리보기가 있다.
- `orig-idea/cs-java-class-0288.png`: 항목을 고르면 오른쪽에 옵션이 나온다. 물려받는 항목은 옵션이 흐리고 Inherit values from 아래에 링크가 있다.
- `orig-idea/cs-diff-changed-0288.png`: Diff & Merge는 Changed를 고른 채 열리고 옵션이 Important, Ignored, Error stripe mark, Inherit ignored color다.
- `orig-idea/cs-debugger-0288.png`: Debugger, Diagrams, Images, Next Edit Suggestions에는 미리보기가 없다.
- `orig-idea/cs-vcs-added-0288.png`, `cs-review-0288.png`: VCS와 Code Review에는 대비 안내가 없다. 다른 페이지는 대비가 4.5:1보다 낮으면 안내가 나온다.
- `orig-idea/cs-font-0288.png`, `cs-scope-all-0288.png`, `cs-defaults-semantic-0288.png`: 글꼴 페이지, By Scope, Semantic highlighting의 배치.
- `orig-idea/cs-gear-0288.png`, `cs-export-0288.png`, `cs-import-0288.png`: 톱니바퀴 메뉴.

원본의 설정은 저장하지 않고 Escape로 닫았다.

## 바꾼 것

- 새 파일 세 개
  - `desktop/workbench/rocketbrainColorSchemeData.ts`: 원본 기록에서 만든 페이지와 항목 목록.
  - `desktop/workbench/rocketbrainColorSchemeSamples.ts`: 미리보기 글. 원본의 예문을 쓰지 않고 새로 썼다.
  - `desktop/workbench/rocketbrainColorSchemePages.ts`: 화면과 동작.
- 값이 저장되는 곳
  - 편집기와 창의 색(캐럿 줄, 선택 배경, 줄 번호, 오류 밑줄, 터미널 색 등)은 `workbench.colorCustomizations`.
  - 코드의 색(Language Defaults와 언어별 항목)은 `editor.tokenColorCustomizations`의 이름 있는 규칙(`Rocketbrain: <페이지> > <항목>`)과 `editor.semanticTokenColorCustomizations`. 사용자가 손으로 쓴 규칙은 건드리지 않는다.
  - 테마의 값으로 되돌리면 설정에서 지운다.
- 보이는 값은 지금 테마와 이 설정으로 계산한다. 대괄호 짝 색칠(`editor.bracketPairColorization.enabled`)은 껐다. 원본에는 없고, 켜 두면 Braces·Brackets·Parentheses의 색이 보이지 않는다.
- Inherit values from을 체크하면 위 항목의 값을 쓰고, 그 항목이 바뀌면 따라간다. 링크는 그 항목으로 간다.
- 미리보기의 글을 누르면 그 항목이 골라진다.
- 톱니바퀴 메뉴의 Restore Defaults는 이 페이지들에서 바꾼 값을 모두 지운다.
- Revert changes와 바뀐 페이지 표시는 페이지마다 제 항목만 본다. File Status Colors도 같다(같은 설정을 쓴다).
- Editor › Font의 Reader mode 링크가 Reader Mode 페이지를 연다. 전에는 흐렸다.

## 시험

- `test/desktop-color-scheme-pages.test.js`(새 시험): 두 모드의 페이지와 항목, 연결한 항목과 미리보기 조각의 이름, 색 계산, 저장되는 설정, 물려받기, 되돌리기, 메뉴. 브라우저에서 머리줄·트리·옵션·미리보기의 위치를 원본 그림과 견준다.
- `test/desktop-settings-catalog.test.js`: 설정 트리의 순서.
- `test/desktop-workbench-font.test.js`, `test/desktop-workbench.test.js`: Reader mode 링크와 새 기본값.

## 설치본 결과

CI 실행 49204555403의 설치본(커밋 02223562)을 새 프로필로 띄워 눌러 보았다.

- 설정 트리에서 화살표 키로 두 모드의 모든 페이지(41개, 27개)를 열었다. 항목 수, 미리보기가 있는 페이지, Diff & Merge의 첫 선택이 원본 기록과 같다.
- Caret row의 Background를 바꾸고 Apply하니 편집기의 캐럿 줄이 바로 그 색이 되었다. 색은 고르기 창을 띄우지 않고 값으로 넣었다.
- Language Defaults의 Keyword에 굵게, 글자색, Underscored를 주니 열려 있던 Java 파일에 나타났다.
- Java의 Keyword는 물려받은 값을 흐리게 보인다. Inherit values from을 풀면 바꿀 수 있고 다시 체크하면 돌아온다. 링크는 Language Defaults의 Keyword로 간다.
- 미리보기의 주석을 누르면 묶음이 펴지고 Block comment가 골라진다.
- Restore Defaults는 바꾼 값을 모두 지운다. Revert changes는 그 페이지의 항목만 되돌린다.
- VCS의 색을 바꾸어도 File Status Colors는 바뀐 페이지로 표시되지 않는다.
- Database 모드에서 SQL의 Keyword 색을 따로 주니 SQL 파일에 나타났다.
- By Scope의 Manage Scopes는 Scopes 페이지를 연다.

누르지 않은 것: 색 고르기 창(Windows의 창이다).

찾은 문제: Keyword를 바꾸면 주석 표기(`@Checked`)와 문서 태그(`@param`)도 함께 바뀌고, 굵게와 밑줄은 패키지 이름과 클래스 이름에도 번진다. 원본에서는 따로 움직인다. 0.289.0에서 고친다.

## 남은 차이

- Rocketbrain에 그리는 곳이 없는 항목은 원본의 체크를 보이되 흐리게 둔다. Kotlin, TOML, EditorConfig, Mermaid, HTTP Request, Data Editor and Viewer, Diagrams, By Scope 등이 그렇다. 색은 물려받는 항목이나 테마의 색으로 대신 보인다.
- 스킴은 하나뿐이다. Scheme 목록, Duplicate, Export, Import Scheme은 흐리다.
- 코드의 효과는 Underscored와 Strikeout만 고를 수 있고 색은 글자색을 따른다. 편집기가 그 둘만 그린다.
- 코드의 배경색과 오류 막대 색은 바꿀 수 없다.
- Color Scheme Font와 Console Font는 흐리다. 편집기와 콘솔이 모두 Editor › Font의 글꼴을 쓴다.
- 배경이 투명한 색은 색을 바꿔도 테마의 투명도를 지킨다. 원본에서 본 색은 모두 여섯 자리였다.
- ANSI 색은 Console Colors의 두 묶음(ANSI colors, Reworked terminal)이 같은 값을 함께 쓴다.
- By Scope에는 원본이 처음부터 가진 범위만 있다. 사용자가 만든 범위는 나오지 않는다.
- 색은 Windows의 색 고르기로 고른다. 원본은 자체 색 고르기다.
