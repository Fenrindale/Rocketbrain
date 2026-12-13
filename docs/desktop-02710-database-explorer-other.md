# Desktop 0.271.0 Database › Database Explorer와 Other

DataGrip 모드 설정 창의 Database 아래에 원본의 Database Explorer와 Other 페이지를 넣었다. Rocketbrain에는 두 페이지의 옵션에 해당하는 동작이 없다. 그래서 모든 줄이 DataGrip이 보인 값 그대로이고 비활성이다.

## 원본 기록

- DataGrip의 Database 아래 페이지는 아홉이다. Query Execution(Output and Results, User Parameters), Data Editor and Viewer, Database Explorer, CSV Formats, AI Tools, Query Files and Consoles, SQL Dialects, SQL Resolution Scopes, Other 순서다.
  - Settings 트리를 Home과 오른쪽 화살표로 펼쳐 읽었다.
  - Rocketbrain에 없던 것은 Database Explorer, CSV Formats, AI Tools, SQL Dialects, SQL Resolution Scopes, Other다. 이번에 둘을 넣었다.
- Database Explorer: `orig-dg/settings-db-explorer-0258.png`, `.json`(페이지가 x 259에서 시작).
  - Filter 묶음에 Remember whether the filter is ON(켜짐)이 있다.
  - Colors 묶음에 Show database colors(켜짐)와 설명 한 줄이 있다. 그 아래 들여쓴 Database Explorer, Editor tab headers, Editor backgrounds(꺼짐), Editor toolbars가 있다.
- Other: `orig-dg/settings-other-0271.png`, `.json`(x 251에서 시작). 접힌 아래쪽도 같은 .json에서 읽었다.
  - Modify Object: Confirm cancellation for dialogs that modify schema(켜짐), Open Modify, DDL, and Data in a single editor tab(꺼짐, Beta 표시).
  - Refactoring: Show preview of valid script when updating source text(켜짐).
  - DDL Mappings: Suggest dumping DDL for new mappings(켜짐).
  - Code Generation: Generate context templates:(Append to existing console).
  - Virtual Foreign Keys: Add rule, Remove rule, Check... 도구 단추. Column pattern | Target column pattern 표에 기본 규칙 한 줄이 있다.
  - SQL Resolution: Default resolve mode for consoles:(Playground).
  - Editor: Statement delimiter:(빈 칸).
- 새로 연 다섯 페이지(CSV Formats, AI Tools, SQL Dialects, SQL Resolution Scopes, Other)의 그림과 구조는 `orig-dg/settings-*-0271.png`, `.json`에 남겼다. 트리 화살표로 옮겨 다니며 보기만 했고, 아무것도 바꾸지 않았다.

## 바꾼 것

- 두 페이지는 DataGrip 모드 트리에서 원본 자리에 있다. Database Explorer는 Data Editor and Viewer 뒤, Other는 맨 끝이다. Database Explorer에는 원본처럼 프로젝트 표시가 붙는다.
- 줄, 상자, 선택 칸, 표, 도구 단추는 원본 값을 보이고 비활성이다. Apply는 켜지지 않는다.
- 선택 칸과 입력 칸의 이름이 칸 앞 공간보다 길면 줄임표로 끝나고, 이름 전체를 도움말로 보인다.
- Colors 설명 줄은 Rocketbrain 문장이다.
- Settings 검색이 두 페이지의 주요 줄 이름으로 페이지를 찾는다.

## 0.270.0 설치본 차이 고침

- Issue Navigation의 두 대화상자가 공용 대화상자의 최소 높이 420px를 받아 아래가 비었다. 이제 원본 크기(498×356, 403×154)로 그려진다.
- Add Issue Navigation Link에서 "Issue link (replacement expression):" 이름이 칸 밑까지 이어졌다. 이제 칸 앞에서 줄임표로 끝나고, 이름 전체를 도움말로 보인다.
- 꺼진 Help 단추의 아이콘이 빈 네모로 보였다. 단추의 글꼴이 아이콘 글꼴을 덮었기 때문이다. 이제 아이콘을 단추 안의 따로 된 요소에 둔다.
- `test/desktop-workbench-vcs-issue-navigation.test.js`가 Help 단추의 아이콘 요소와 이름 도움말을 확인한다.

## 시험

- `test/desktop-workbench-database-misc.test.js`: 두 페이지의 줄 순서, 상자 값, 묶음 이름, Beta 표시, 선택 칸 값, 표 머리와 줄, 도구 단추가 모두 비활성이다. Apply가 꺼져 있고 아무것도 쓰지 않는다.
- `test/settings-editor-general-layout.test.js`: 두 페이지의 묶음, 상자, 설명, 이름, 선택 칸, 입력 칸, 표가 원본과 1.5px 안이다.
- `test/desktop-settings-catalog.test.js`, `test/desktop-workbench-settings-tree.test.js`: DataGrip 모드 트리에 새 두 줄이 원본 순서로 있다.

## 설치본 결과

- CI 실행 49109491884, 산출물 16675475584. 설치 파일 SHA-256은 `f153c7d8aaf1571c94e52eba28c4dd0d373822b2cd4e4d62db77a35f42c9bc9f`이다. 제품 0.271.0, 확장 0.305.130으로 격리 폴더에 설치했다.
- DataGrip 모드, 새 프로필 s122.
- Ctrl+Alt+S로 설정을 열었다.
  - Database 아래가 Query Execution, Data Editor and Viewer, Database Explorer, Query Files and Consoles, Other 순서다.
  - Database Explorer에 프로젝트 표시가 있다.
- Database Explorer: 묶음, 상자, 설명 15개 자리가 모두 원본과 1.5px 안이다.
  - 상자 여섯 개가 원본 값(다섯 켜짐, Editor backgrounds 꺼짐)이고 모두 비활성이다. Apply는 꺼져 있다.
- Other: 묶음, 상자, 이름, 선택 칸, 입력 칸, 표, 도구 단추 37개 자리가 모두 원본과 1.5px 안이다.
  - 모든 칸과 단추가 비활성이다.
  - 표에 기본 규칙 한 줄 `(.*)_(?i)id` | `$1##.(?i)id`가 있다.
- 설정 검색에 Statement delimiter를 치자 트리에 Database › Other만 남았고 그 페이지가 열렸다.
- 0.270.0 차이 고침을 확인했다.
  - Add Issue Navigation Link는 498×356, Add YouTrack Issue Navigation Pattern은 403×154로 그려졌다.
  - Help 단추에 물음표 아이콘이 보였다.
  - Issue link (replacement expression):는 칸 앞에서 줄임표로 끝났다.
- 다음 판에서 고칠 차이
  - Other의 이름 세 개가 원본보다 약 7% 넓게 그려져 칸 앞에서 잘렸다. 예를 들어 Generate context templates:가 원본은 150px, Rocketbrain은 161px이다.
  - 비활성 선택 칸이 브라우저 기본 흰 바탕으로 그려졌다.
  - 링크 대화상자의 Issue link: 이름도 잘렸다.

## 남은 차이

- 두 페이지에 Rocketbrain 동작이 없다. Database Explorer의 필터와 데이터 소스 색, Other의 가상 외래 키, 콘솔 해석 모드, 문장 구분자는 아직 없다.
- 선택 칸에는 원본이 보인 값 하나만 있다. 다른 선택지는 관찰하지 않았다.
- Virtual Foreign Keys 표의 정규식 강조는 없다.
- CSV Formats, AI Tools, SQL Dialects, SQL Resolution Scopes는 아직 없다.
