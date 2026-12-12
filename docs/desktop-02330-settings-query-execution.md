# Desktop 0.233.0 Settings > Database > Query Execution 페이지

0.233.0에서는 Settings의 Database > Query Execution 아래 페이지를 DataGrip 원본의 구조대로 바꿨다. Query Execution은 한 페이지가 되었고, Output and Results는 원본 묶음대로 바뀌었고, User Parameters 페이지가 생겼다.

## 원본 기록

DataGrip 2026.3의 Settings에서 세 페이지를 열어 기록했다. 원본 설정은 바꾸지 않았다.

- Query Execution(`orig-dg/settings-query-execution-0232.png`, `.json`): 왼쪽 목록에 Execute(Ctrl+Enter), Execute (2), Execute (3)가 있고 오른쪽에 고른 항목의 Shortcut:, When caret inside statement execute:, When caret outside statement execute:, For selection execute:, Open results in new tab이 있다. 그 아래 가로줄 다음에 Split a script for execution in Generic and ANSI SQL dialects:(이름이 목록 위), Review parameters before execution, Show query execution time in the editor after query completion, Show warning before running potentially unsafe queries가 있다. 목록에 Tab으로 초점을 주고 Down 키로 Execute (2)와 Execute (3)를 고르자 Shortcut이 Assign이 되고 나머지 값은 Execute와 같았다(`-e2-0232.png`, `-e3-0232.png`). 트리의 Query Execution 아래에는 Output and Results와 User Parameters만 있다.
- Output and Results(`orig-dg/settings-output-results-0232.png`, `-2-0232.png`): Output 묶음(Show timestamp for query output, Enable DBMS_OUTPUT와 그 뒤 "Applicable for Oracle and IBM Db2 LUW only"), Results 묶음(Show results in:와 그 아래 설명, 세 선택지와 각 선택지 아래 설명, Open tool window after query execution:와 그 아래 설명, Move focus…, Activate the output pane…, Result title marker in comments:와 그 아래 설명), Sessions 묶음(Open a new Services tab for each session, Show internal sessions in the Services tool window).
- User Parameters(`orig-dg/settings-user-parameters-0232.png`): Enable in query consoles and SQL files(켬), Enable in string literals with SQL injection(켬), Substitute inside SQL strings(끔), Parameter patterns: 목록과 그 도구 막대(Add, Remove, Up, Down), 여덟 패턴.

## 0.232.0까지

Rocketbrain은 원본의 Execute 목록을 트리 줄 Execute, Execute (2), Execute (3)로 두었고, Query Execution 페이지에는 Open results in a new tab 한 줄만 있었다. Output and Results는 묶음 없이 여섯 줄과 Rocketbrain 안내문이었고, User Parameters 페이지는 없었다. 두 페이지 맨 위에 원본에 없는 "Settings for" 줄이 있었다.

## 바꾼 것

- Query Execution은 한 페이지다. 왼쪽 목록에서 항목을 고르면(누르거나 위아래 화살표) 오른쪽 줄이 그 항목의 것으로 바뀐다. Execute의 줄은 이전처럼 동작하고, Execute (2)와 Execute (3)는 Rocketbrain에 그 동작이 없어 원본 값으로 비활성이다. 항목을 바꿔도 바꿔 둔 값은 유지된다.
- 트리에서 Execute, Execute (2), Execute (3) 줄이 빠졌다. SQL 콘솔의 설정 단추는 이전처럼 "Settings – default" 창에서 이 페이지를 연다.
- 줄 이름을 원본대로 바꿨다: When caret inside statement execute:, When caret outside statement execute:, For selection execute:, Open results in new tab, Show results in:, Open tool window after query execution:, Show internal sessions in the Services tool window.
- Show results in:는 원본처럼 라디오 단추이고, 이름 아래 설명과 각 선택지 아래 설명이 있다.
- Enable DBMS_OUTPUT, Result title marker in comments:, Open a new Services tab for each session, User Parameters의 줄은 Rocketbrain에 동작이 없어 원본 값으로 비활성이다.
- 세 페이지에 "Settings for" 줄이 없다. 이 설정은 원본처럼 애플리케이션 설정으로 저장된다.

## 시험

- `test/desktop-workbench-settings-form.test.js`: Query Execution의 트리 줄, 목록 항목과 선택, Shortcut 링크 글, 항목별 값과 비활성, 바꾼 값 유지, 가로줄, 아래 네 줄, Apply 쓰기 대상. Output and Results의 묶음과 줄 순서, 설명 위치, 선택지 설명. User Parameters의 줄, 패턴 목록, 도구 막대.
- `test/desktop-settings-catalog.test.js`: 두 모드의 페이지 순서.
- `test/desktop-workbench.test.js`: 새 줄 이름.

## 남은 차이

- 원본 Output and Results의 Database Output tool window 옆 New 표시는 넣지 않았다.
- Result title marker in comments: 칸의 흐린 안내 글(Comment beginning)은 없다.
- Shortcut 링크(Ctrl+Enter, Assign)는 누를 수 없다. 원본에서 누른 결과는 기록하지 않았다.
- 원본은 값 칸을 오른쪽 한 열에 맞추지만 Rocketbrain은 이름 바로 뒤에 둔다.

## 설치본 결과

첫 빌드 48951727257은 GitHub API 요청 제한(403)으로 기본 확장을 받지 못해 실패했다. 코드는 그대로 두고 같은 실행을 다시 돌려 성공했다(커밋 78608cd4). 설치 파일 SHA-256은 5b46abf1c967a968399eb824fe339b9a2ba39eabddc69feac51dc34410975ad3이고, 격리 폴더에 깔아 Database 모드에서 확인했다.

- Query Execution: 트리에 Query Execution 아래 Output and Results, User Parameters가 있고 Execute 세 줄은 없다. 목록에서 Execute (2)를 고르자 Shortcut: 옆이 Assign이 되고 세 선택 상자가 원본 값으로 비활성이 됐다. Execute로 돌아와 When caret inside statement execute:를 Smallest statement로 바꾸고 Open results in new tab을 켜 Apply하자 settings.json에 `"rocketbrain.database.executeCaretInside": "Smallest statement"`, `"rocketbrain.database.openResultsInNewTab": true`가 들어갔다.
- Output and Results: Output, Results, Sessions 묶음과 Show results in: 라디오 세 개, 각 설명이 원본 순서로 나왔다.
- User Parameters: 체크 상자 세 개와 Parameter patterns: 목록 여덟 줄, 도구 네 개가 원본 자리에 있다.
- 발견한 차이: 이름이 쌍점으로 끝나는 줄(When caret inside statement execute:, Show results in:, Parameter patterns: 등)에 화면 규칙이 쌍점을 하나 더 붙여 `::`로 보인다. 원본은 오른쪽 선택 상자들이 한 열에 맞춰 있지만 Rocketbrain은 이름 바로 뒤에 붙는다. 다음 버전에서 고친다.
