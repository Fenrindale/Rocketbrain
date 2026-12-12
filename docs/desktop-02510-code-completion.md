# Desktop 0.251.0 Editor › General › Code Completion

설정 창의 Editor › General › Code Completion과 그 아래 Popup, Inline 페이지를 원본 IntelliJ IDEA와 DataGrip의 자리와 순서대로 만들었다. 0.250.0 설치본에서 찾은 File Encodings 목록의 Escape 결함도 고쳤다.

## 원본 기록

- `orig-idea/settings-code-completion-0250.png`, `.json`: Code Completion은 안내 글만 있는 묶음 페이지이고, 트리에서 아래에 Popup과 Inline이 있다. DataGrip도 같다.
- `orig-idea/settings-code-completion-popup-0250.png`, `-popup-b-0250.png`, `.json`: IntelliJ IDEA의 Popup 페이지에는 Match case와 First letter only, All letters 단추, 단일 제안 자동 입력(Basic Completion Ctrl+Space, Type-Matching Completion Ctrl+Shift+Space), 정렬, 입력 중 제안, 문서 팝업(500 ms), 괄호 자동 입력, 제외 클래스 링크가 있다. 그 아래 Command Completion, HTML, JavaScript, Parameter Info 묶음이 이어진다.
- `orig-dg/settings-code-completion-popup-0250.png`, `-567-0250.png`, `-1020-0250.png`, `.json`, `-combos-0250.json`: DataGrip의 Popup 페이지에는 단일 제안 줄, Command Completion, JavaScript 묶음이 없다. 대신 Sort Suggestions with ML과 SQL 묶음이 있다. SQL 묶음에는 객체 제안 범위 단추 세 개, 한정 이름 목록 아홉 개(Always, On collisions, Never), JOIN과 테이블 별칭 체크 상자, 별칭 표(Add alias, Remove alias), 완성 문자 입력 칸이 있다.
- `orig-idea/settings-code-completion-inline-0250.json`, `orig-dg/settings-code-completion-inline-0250.png`, `-inline-b-0250.png`, `.json`: Inline 페이지는 언어 모델 인라인 완성(Local, Cloud and local, Cloud), Next Edit Suggestions, Display Suggestions For, Behavior와 Download models 목록이 있다. IntelliJ IDEA는 언어별 체크 상자를, DataGrip은 지원 언어 안내 글을 보인다.
- 기록할 때 원본 설정 창에서는 값을 바꾸지 않고 Escape로 닫았다.

## 바꾼 것

- 설정 목록에 Code Completion, Popup, Inline 페이지를 넣었다. 트리에서는 원본 순서대로 Editor › General › Appearance 다음에 보이고, Popup과 Inline은 Code Completion 아래에 있다.
- Rocketbrain 동작이 있는 줄은 편집기 설정에 쓴다.
  - Show suggestions as you type: `editor.quickSuggestions`. 끄면 false를 쓰고, 다시 켜면 설정을 지워 기본값(코드에서는 제안, 주석과 문자열에서는 제안 안 함)으로 돌아간다.
  - Insert selected suggestion by pressing space, dot, or other context-dependent keys: `editor.acceptSuggestionOnCommitCharacter`.
  - Show the parameter info popup in: `editor.parameterHints.enabled`.
  - JavaScript의 Suggest items with optional chaining for nullable types와 Expand method bodies in completion for overrides: `javascript.suggest.includeAutomaticOptionalChainCompletions`, `javascript.suggest.classMemberSnippets.enabled`.
- 나머지 줄은 Rocketbrain 동작이 없다. 자리와 기록된 값은 그대로 두고 비활성으로 보인다. Inline 페이지는 Rocketbrain에 인라인 완성용 언어 모델이 없어 모든 줄이 비활성이다.
- 링크만 있는 줄(Configure classes excluded from completion)과 이름 뒤 링크(AI Assistant | Providers & API Keys)는 비활성 링크 글자로 자리를 지킨다.
- 안내 글은 Rocketbrain의 말로 적었다.
- File Encodings 목록은 이제 설정 창 안이 아니라 설정 창 배경 위에 열린다. 설정 창은 창 전체의 Escape를 먼저 받아 스스로 닫는데, 배경 위에 열린 목록이 있으면 Escape를 목록에 넘긴다. 그래서 More에서 Escape는 More만, 첫 목록에서 Escape는 목록만 닫고, 그다음 Escape가 설정 창을 닫는다.

## 시험

- `test/desktop-workbench-code-completion.test.js`: 두 모드의 트리 순서, 묶음 페이지, Popup과 Inline의 줄 순서와 묶음 이름, 기록된 값과 비활성, SQL 목록 항목, Apply가 쓰는 설정, Show suggestions as you type을 다시 켜면 설정을 지우는 것.
- `test/desktop-settings-catalog.test.js`: 두 모드의 페이지 순서.
- `test/desktop-workbench-file-encodings.test.js`: 목록이 열려 있으면 창 전체의 Escape가 설정 창을 닫지 않고, 목록을 닫은 뒤의 Escape는 설정 창을 닫는다. 고치기 전 배치에서는 이 시험이 실패한다.

## 남은 차이

- Cloud and local 옆 Go to activation 링크와 언어별 Download (100 MB) 링크는 넣지 않았다.
- DataGrip 별칭 표의 Table name, Custom alias 머리글과 빈 표 안내 글은 넣지 않았다.

## 설치본 결과

CI 실행 49024336373(커밋 240841e4)의 설치 파일(SHA-256 f76b753c…8c1e)을 격리 폴더에 설치하고, 폴더를 연 창에서 두 모드를 확인했다.

- File Encodings의 More 목록이 열린 채 Escape를 누르면 More만 닫히고 첫 목록에 초점이 간다. 다시 Escape를 누르면 첫 목록이 닫히고 Project Encoding 단추에 초점이 간다. 그다음 Escape가 설정 창을 닫는다. 0.250.0의 결함이 고쳐졌다.
- 두 모드 트리에서 Code Completion이 Editor › General › Appearance 다음에 있고, 그 아래 Popup과 Inline이 있다.
- Popup의 Show suggestions as you type을 끄고 Apply를 누르면 사용자 설정에 `"editor.quickSuggestions": false`가 쓰인다. 다시 켜고 Apply를 누르면 그 줄이 지워진다.
- 줄 자리는 페이지 위쪽 기준 줄 가운데로 원본과 비교했다.
  - 안내 글은 56으로 원본(53.5)보다 2.5px 아래다.
  - Java 모드 Popup은 Match case부터 Configure classes excluded from completion까지 2–5.5px 아래고, Command Completion부터 Only type-based completion까지는 원본과 2px 안이다. 그 아래 JavaScript 줄과 Parameter Info는 18.5–24px 위에 있다. 원본은 Only type-based completion의 설명이 두 줄이고, 설명 줄은 체크 상자 2px 아래에서 15px 줄로 시작해 다음 줄과 10px 떨어진다. Rocketbrain 설명은 17px 줄이고 위아래 틈이 없어 설명 있는 줄 간격이 41px(원본 52px)이다.
  - Java 모드 Inline은 첫 체크 상자가 10px, Next Edit Suggestions 제목이 36px 아래다. 그 아래 줄은 설명 줄 간격 때문에 −8.5px에서 +33px까지 어긋나고, Download models 목록은 31.5px 위에 있다.
  - Database 모드 Popup은 Insert parentheses automatically when applicable까지 원본과 2.5px 안이다. Sort Suggestions with ML 제목은 17px, HTML 제목은 10px, Parameter Info 제목은 11.5px 아래다.
- 줄 사이의 이름 줄(Qualify object with: 같은)은 위아래가 5px씩이라 원본(위 8px, 아래 4px)과 다르다.
- Insert selected suggestion by pressing space, dot, or other context-dependent keys는 편집기 기본값을 따라 켜져 있다. 원본에서는 꺼져 있다.
- 이 간격과 기본값은 0.252.0에서 고친다.
