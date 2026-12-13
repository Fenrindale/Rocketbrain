# Desktop 0.272.0 Database › AI Tools, SQL Dialects, SQL Resolution Scopes

DataGrip 모드 설정 창의 Database 아래에 원본의 AI Tools, SQL Dialects, SQL Resolution Scopes 페이지를 넣었다. 이제 DataGrip의 Database 아래 아홉 페이지 가운데 CSV Formats만 남았다.

## 원본 기록

- 세 페이지 모두 페이지가 x 251에서 시작한다. 그림과 구조는 `orig-dg/settings-ai-tools-0271`, `settings-sql-dialects-0271`, `settings-sql-resolution-scopes-0271`(.png, .json)에 있다.
- AI Tools
  - Permissions 묶음 아래에 설명 한 줄이 있다.
  - 선택 칸 다섯 개가 모두 Ask every time이다. Read database schemas, Introspect unselected database schemas, Modify database schemas, Read database data, Modify database data 순서다.
  - 칸마다 아래에 설명이 한두 줄 있다.
- SQL Dialects
  - Global SQL Dialect:와 Project SQL Dialect:가 있고, 둘 다 <None>이다.
  - 그 아래 Add, Remove, Edit 도구 단추와 Path | SQL Dialect 표가 있다. 표는 비어 있고 "New Mapping Alt+Insert"가 보인다.
  - 표 아래에 설명 세 줄이 있다.
- SQL Resolution Scopes
  - Project mapping:이 <Default>이다.
  - 같은 모양의 Path | Resolution Scope 표와 설명 세 줄이 있다.
- 두 표의 열 경계(x 538, 508)와 빈 표 글의 높이는 그림의 화소에서 읽었다.
- SQL Resolution Scopes의 Add를 눌러 보았다(`orig-dg/settings-sql-resolution-scopes-0272`).
  - Windows 파일 선택 창 "Select Path"가 열렸다.
  - 경로를 고르지 않고 취소한 뒤 설정 창을 Escape로 닫았다. 그 뒤의 흐름(행이 생기는 방식, Resolution Scope 칸의 선택 창)은 관찰하지 않았다.

## 바꾼 것

- 세 페이지는 DataGrip 모드 트리에서 원본 자리에 있다. AI Tools는 Database Explorer 뒤, SQL Dialects와 SQL Resolution Scopes는 Query Files and Consoles 뒤다. SQL Dialects와 SQL Resolution Scopes에는 원본처럼 프로젝트 표시가 붙는다.
- AI Tools: Rocketbrain의 데이터베이스 에이전트는 검토된 읽기 전용 작업만 한다. 그래서 다섯 칸 모두 원본 값으로 비활성이다. 설명 줄은 Rocketbrain 문장이다.
- SQL Dialects: Rocketbrain SQL 편집기에는 경로별 방언이 없다. 그래서 두 칸과 도구 단추가 비활성이고 표는 비어 있다.
- SQL Resolution Scopes
  - 표에 Rocketbrain의 해석 범위 규칙(`rocketbrain.sql.analysis.resolutionScopes`)을 보인다. 이 규칙은 SQL 파일이나 폴더를 로컬 DDL 파일의 데이터베이스에 잇는다.
  - Path에는 규칙의 경로가, Resolution Scope에는 "데이터베이스 · DDL 파일"이 나온다. 규칙이 없으면 빈 표 글이 보인다.
  - 규칙은 settings.json에서 고친다. 도구 단추와 Project mapping은 비활성이다.
- 폭이 80px와 89px인 작은 선택 칸은 값과 화살표를 가장자리 가까이 둔다.
- 이름이 칸 앞 공간보다 길면 줄임표로 끝나고, 이름 전체를 도움말로 보인다.
- 여러 줄 설명은 원본 줄 수만큼 높이를 지킨다. 그래서 글이 다르게 줄바꿈해도 아래 줄의 자리가 바뀌지 않는다.

## 0.271.0 설치본 차이 고침

- 선택 칸과 입력 칸의 이름이 칸 앞 공간보다 넓으면 글자를 줄여 이름 전체가 보이게 한다(가장 작게 11px). Rocketbrain 글꼴은 원본보다 약 7% 넓어서, 설치본 0.271.0에서 Other의 이름 세 개가 잘렸다.
- Issue Navigation 대화상자의 이름에도 같은 방식을 쓴다. Issue link: 칸 앞 공간은 54px로 늘렸다.
- 비활성 선택 칸이 입력 칸 색을 쓰고, 상자처럼 흐리게 그려진다. 0.271.0에서는 브라우저 기본 흰 바탕이었다.

## 시험

- `test/desktop-workbench-database-misc.test.js`
  - AI Tools의 다섯 칸과 설명 줄을 확인한다.
  - SQL Dialects의 두 칸, 도구 단추, 열, 빈 표 글을 확인한다.
  - SQL Resolution Scopes가 규칙을 행으로 보이고, 경로나 DDL이 빠진 규칙은 빼는지 확인한다.
  - 모두 비활성이고 아무것도 쓰지 않는다.
- `test/settings-editor-general-layout.test.js`: 세 페이지의 묶음, 이름, 선택 칸, 설명, 틀, 도구 단추, 열, 빈 표 글, 아래 설명이 원본과 1.5px 안이다.
- `test/desktop-settings-catalog.test.js`, `test/desktop-workbench-settings-tree.test.js`: DataGrip 모드 트리에 새 세 줄이 원본 순서로 있다.

## 설치본 결과

- CI 실행 49114100939, 산출물 16677485104. 설치 파일 SHA-256은 `f9091d926e223b2a8f38f2441f5edb3ca43af8607aff4e36cf8a7c9a557733e8`이다. 제품 0.272.0, 확장 0.305.131로 격리 폴더에 설치했다.
- DataGrip 모드, 새 프로필 s123.
  - 작업 폴더의 `.vscode/settings.json`에 해석 범위 규칙 하나(`sql/` → `schema/shop.sql`의 shop)를 넣었다.
- Database 아래가 Query Execution, Data Editor and Viewer, Database Explorer, AI Tools, Query Files and Consoles, SQL Dialects, SQL Resolution Scopes, Other 순서다.
- 각 페이지의 자리를 쟀다.
  - AI Tools: 35개 자리가 모두 원본과 1.5px 안이다.
    - Introspect unselected database schemas는 글자를 줄여 칸 앞에 다 들어갔다.
    - 비활성 선택 칸은 입력 칸 색이다.
  - SQL Dialects: 20개 자리가 모두 원본과 1.5px 안이다.
  - SQL Resolution Scopes: 빈 표 글을 뺀 16개 자리가 모두 원본과 1.5px 안이다.
    - 표에 규칙 한 줄 "sql/ | shop · schema/shop.sql"이 나왔고 빈 표 글은 없었다.
- 0.271.0 차이 고침을 확인했다.
  - Other의 37개 자리는 그대로 원본과 맞다.
  - 이름 세 개는 12.1~12.2px로 줄어 다 보였다.
  - 선택 칸 바탕은 rgb(25, 26, 27)이다.
  - 링크 대화상자의 두 이름도 12.2px, 12.7px로 다 보였다.

## 남은 차이

- AI Tools의 권한, 경로별 SQL 방언, 프로젝트 전체의 해석 범위는 Rocketbrain에 없다.
- SQL Resolution Scopes의 Add, Remove, Edit로 규칙을 고칠 수 없다. Add 뒤의 원본 흐름을 아직 관찰하지 못했다.
- Rocketbrain의 해석 범위는 데이터 소스가 아니라 로컬 DDL 파일의 데이터베이스다.
- CSV Formats는 아직 없다.
