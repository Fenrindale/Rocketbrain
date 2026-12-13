# Desktop 0.280.0 Editor › Natural Languages › Grammar and Style, Language Injections

두 모드 설정 창의 Editor 아래에 원본의 두 페이지를 원본 순서대로 넣었다.
- Language Injections: IntelliJ IDEA 모드는 Emmet 다음, DataGrip 모드는 Duplicates 다음
- Natural Languages 아래 Grammar and Style: Spelling 앞

Grammar and Style은 원본처럼 Scope, Rules, Exceptions 세 탭을 오간다. Rocketbrain에는 문법 검사기가 없어서 세 탭의 칸은 원본의 처음 값을 보이고 비활성이다. Language Injections는 Rocketbrain에 실제로 들어 있는 주입 문법을 읽기 전용으로 보인다.

## 원본 기록

- `orig-{idea,dg}/settings-grammar-style-0278.png`, `.json`: Scope 탭
- `orig-{idea,dg}/settings-grammar-style-{rules,exceptions}-0279.png`, `.json`
  - 관찰 도구의 `/tab`으로 탭을 바꿔 기록했다. 기록 뒤 Scope 탭으로 돌려 두고 Escape로 설정 창을 닫았다.
  - `orig-{idea,dg}/grammar-style-rules-combos-0279.json`: Domain 칸은 Commit messages, AI Chat, In-code documentation, Code comments, Other 다섯 항목이고 Other가 골라져 있다. Language 칸은 English (USA) 한 항목이다.
- `orig-idea/settings-grammar-style-scrolled-0280.png`, `orig-idea/settings-grammar-style-rules-scrolled-0280.png`
  - 관찰 도구의 `/scroll`로 목록을 끝까지 내려 보고 다시 맨 위로 돌렸다.
  - IntelliJ IDEA의 File types 목록은 .ignore (IgnoreLang), HTML, JSON, Java, JavaScript, Kotlin, Markdown, Plain text, Properties, TOML, XML, YAML 열두 줄이다. DataGrip은 .ignore (IgnoreLang), HTML, JSON, Markdown, Plain text, SQL, XML, YAML 여덟 줄이다. 모두 켜져 있다.
  - Rules 트리는 British English phrases부터 Upper/Lowercase까지 열다섯 묶음이다.
- `orig-{idea,dg}/settings-language-injections-0278.png`, `.json`
- 페이지는 IntelliJ IDEA에서 x 265(폭 611px), DataGrip에서 x 259(폭 617px)에서 시작하고, 안의 배치는 같다.
- 배치
  - 탭 줄: 높이 40px이고 아래에 선이 있다. Scope, Rules, Exceptions 탭이 페이지 왼쪽에서 4, 63, 117px에 있다.
  - Scope: 왼쪽에 File types: 목록(180×230, 줄 26px, 상자 포함), 오른쪽에 Check in: 아래 상자 넷(String literals만 꺼짐).
  - Rules: 설명 한 줄, Domain:·Language: 칸, 검색 칸, 그리고 왼쪽에 규칙 묶음 트리(줄 24px, 펼침 화살표, 상자, 굵은 이름), 오른쪽에 설명이 있는 틀.
  - Exceptions: Remove 도구 하나만 있는 목록(250px)과 가운데 두 줄 글자.
  - Language Injections: 도구 아홉 개, 상자 열과 Name·Language·Scope 열의 표(줄 28px), 표 아래 오른쪽 끝에 개수 한 줄.

## 바꾼 것

- Grammar and Style
  - 탭을 누르거나, 탭 줄에서 Left·Right를 누르면 탭이 바뀐다. 마지막 탭에서 Right를 누르면 첫 탭으로 간다.
  - 설정 창을 열 때마다 Scope 탭에서 시작한다.
  - 세 탭의 상자, 칸, 검색 칸, 도구는 모두 비활성이다. Rules 트리의 상자는 원본처럼 켜짐, 꺼짐, 일부 켜짐을 보인다.
  - Rules의 설명, 오른쪽 설명, 검색 칸의 안내, Exceptions의 빈 목록 글자는 Rocketbrain이 쓴 문장이다.
- Language Injections
  - Rocketbrain의 Java 문자열 속 SQL·JSON·정규식·HTML 편집은 그때그때 언어를 고르는 방식이라 설정할 주입 목록이 없다.
  - 대신 Rocketbrain에 든 내장 확장 가운데 한 언어 안에 다른 언어를 넣는 TextMate 문법(Markdown 안의 수식, JavaScript·TypeScript 안의 문서 주석)을 보인다.
  - Name은 들어가는 언어와 문법 이름, Language는 그 문법이 가져오는 언어(없으면 —), Scope는 Built-in이다. 모든 상자는 켜져 있고 비활성이다.
  - 표 아래에 개수를 Rocketbrain의 말로 보인다.
- 공통 줄 부품
  - 탭 줄, 검색 칸, 일부 켜진 상자, 펼침 화살표, 굵은 이름, 틀 안의 세로선, 정해진 열 폭과 상자만 있는 열, 두 줄짜리 빈 목록 글자, 오른쪽 정렬 글을 더했다.
  - 목록 줄은 칸 수에 제한이 없다.
- 트리
  - Language Injections는 두 원본처럼 현재 프로젝트 표시를 단다.

## 0.279.0 설치본에서 찾은 차이 고침

- Emmet의 Tab 펼치기
  - 설치본에서 Emmet 칸은 `emmet.triggerExpansionOnTab`을 바르게 썼지만, HTML 파일에서 Tab을 누르면 약어가 펼쳐지지 않고 공백이 들어갔다.
  - Code OSS는 Tab을 편집기 동작 `editor.emmet.action.expandAbbreviation`에 붙여 두는데, Rocketbrain이 남기는 기본 키 목록에 이 동작이 없었다.
  - 이 동작을 기본 키 목록에 더했다(`desktop/keyboard-defaults.cjs`). Code OSS의 조건 그대로, 설정이 켜져 있고 편집기에 초점이 있을 때만 Tab이 약어를 펼친다.

## 시험

- `test/desktop-workbench-editor-pages.test.js`
  - Grammar and Style이 Scope에서 열리고 두 모드의 File types 목록, Check in 상자, 클릭과 Left·Right로 바뀌는 탭, Rules의 열다섯 묶음과 일부 켜진 열 상자, Domain·Language 칸, Exceptions의 도구와 빈 목록 글자, 모든 칸의 비활성
  - Language Injections가 내장 확장의 주입 문법만 보이고(Rocketbrain 자신과 사용자 확장은 빼고), 열 이름, 비활성 상자와 도구, 개수 글자
- `test/settings-editor-general-layout.test.js`
  - 두 모드에서 Grammar and Style 세 탭과 Language Injections의 줄 위치를 원본 기록과 1.5px 안에서 맞춘다.
- 트리 순서 시험과 프로젝트 표시 시험에 두 페이지를 더했다.
- `test/desktop-keyboard-defaults.test.js`: Emmet의 Tab 연결이 기본 키 목록을 거친 뒤에도 설정 조건과 함께 남는 것

## 남은 차이

- Rules 트리의 묶음을 펼치거나 규칙을 골라 설명을 보는 동작, Domain과 Language 칸의 다른 항목은 아직 없다.
- Language Injections의 Advanced 하위 페이지는 아직 없다.
- 설치본에서 두 모드의 위치, 탭 전환, 주입 문법 목록, Emmet의 Tab 펼치기를 확인해야 한다.
