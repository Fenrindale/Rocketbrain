# Desktop 0.259.0 Database › Query Files and Consoles

DataGrip 모드 설정 창에 원본의 Database › Query Files and Consoles 페이지를 넣었다. Default file name은 새 쿼리 콘솔 이름이 되고, Template은 쿼리 콘솔과 데이터 소스에 붙은 SQL 파일의 편집기 탭 이름이 된다. 기본 템플릿이 `$NAME$ [$DATASOURCE$]`라서 콘솔 탭이 원본처럼 `console [MySQL 8.4 QA]`로 보인다.

## 원본 기록

- DataGrip: `orig-dg/settings-query-files-0258.png`, `.json`.
  - Query Files Presentation 아래 상자 세 개(모두 켜짐).
  - Query Consoles 아래 Default file name(`console`)과 Reset 링크.
  - Editor Tab Display Names 아래 설명 한 줄, Template(`$NAME$ [$DATASOURCE$]`)과 Reset 링크, 변수 버튼 다섯 개(`$NAME$`, `$DATASOURCE$`, `$SEARCH_PATH$`, `$DATABASE$`, `$SCHEMA$`)와 도움말 표시, Preview, Use this template for query files(켜짐).
- 원본에서 눌러 본 것(모두 Escape로 닫아 버렸다):
  - `$SCHEMA$`를 누르니 템플릿 끝 커서 자리에 들어가고 미리보기가 바로 바뀌었다(`-chip-0258.png`). `$DATABASE$`, `$SEARCH_PATH$`도 차례로 이어 붙었다(`-chips-0258.png`). 바뀐 뒤 제목 옆에 Revert changes가 나왔다.
  - Template 옆 Reset은 기본 템플릿으로 되돌렸다(`-reset-0258.png`).
  - Use this template for query files를 꺼도 미리보기는 그대로였다(`-noquery-0258.png`).
- 원본 콘솔 탭과 창 제목은 `console [observe.sqlite]`이다. 콘솔은 확장자 없이, 미리보기의 쿼리 파일은 `query.sql`처럼 확장자를 붙여 보인다.
- 자리(제목 띠 아래 기준): 묶음 제목 53.5, 189.5, 278.5. 상자 82.5, 111.5, 140.5. Default file name 223.5, 설명 307.5, Template 341.5, 변수 375.5, Preview 412.5, 마지막 상자 449.5.
  - 이름은 상자와 같은 줄에서 시작하고, 값 칸은 이름 3px 뒤에서 Reset 링크 13px 앞까지 이어진다.
  - 변수 버튼과 미리보기는 템플릿 칸보다 3px 안쪽에서 시작하고, 버튼 사이는 16px이다.

## 바꾼 것

- 트리에서 DataGrip 모드 AI Tools 다음, SQL Dialects 앞에 있다. IntelliJ IDEA 모드에는 Database 페이지가 없다.
- Query Files Presentation 상자 세 개는 동작이 없어 기록된 표시로 비활성이다.
- Default file name은 새 설정 `rocketbrain.database.console.defaultFileName`(기본 `console`)이다. New로 만드는 콘솔은 `이름.sql`, `이름_1.sql` 순으로 붙고, 기본 콘솔도 `이름.sql`을 연다. 파일 이름으로 쓸 수 없는 값이면 `console`을 쓴다.
- Template은 새 설정 `rocketbrain.database.console.tabTemplate`이다. 열린 쿼리 콘솔과 데이터 소스에 붙은 SQL 파일의 편집기 탭 이름이 이 템플릿을 따른다.
  - `$NAME$`은 콘솔이면 확장자 없는 파일 이름, 쿼리 파일이면 확장자를 붙인 이름이다.
  - `$DATASOURCE$`는 데이터 소스 이름이다.
  - `$SEARCH_PATH$`, `$DATABASE$`, `$SCHEMA$`는 세션이 연결돼 있으면 현재 데이터베이스, 아니면 데이터 소스가 여는 데이터베이스다.
  - 결과가 비면 파일 이름 그대로 둔다.
- Use this template for query files는 새 설정 `rocketbrain.database.console.tabTemplateForQueryFiles`(기본 켜짐)이다. 끄면 쿼리 파일 탭은 원래 이름으로 돌아간다.
- 변수 버튼은 커서 자리에 그 낱말을 넣고 커서를 그 뒤로 옮긴다. Reset은 기본값으로 되돌린다. 미리보기는 입력하는 대로 바뀐다. 미리보기 예시 값과 설명, 도움말 문장은 Rocketbrain 문장이다.
- 탭 이름은 확장이 계산해 워크벤치로 보내고, Code OSS 편집기 이름 서비스(`customEditorLabelService.ts`)가 자기 패턴보다 먼저 그 이름을 쓴다. 바뀌면 열린 편집기 탭이 바로 다시 그려진다. 이 소스 패치는 `desktop/editor-tab-names.cjs`에 있고, 원본 파일 SHA-256을 확인한 뒤에만 적용된다.

- Reset 링크, 변수 버튼, 미리보기와 확장이 보낸 탭 이름 검사는 새 모듈 `desktop/workbench/rocketbrainTemplateField.ts`에 있다. `rocketbrainTitlebar.ts`가 공개 검사의 파일 크기 한도(1152 KiB)를 넘지 않게 나눴다.

## 시험

- `test/desktop-workbench-query-files.test.js`: 묶음과 줄, 비활성 상자, 두 값, 변수 버튼, Reset 링크, 미리보기를 본다. 변수 버튼이 커서 자리에 들어가고 미리보기가 바뀌며, Reset 뒤 Apply가 꺼지고, Default file name과 마지막 상자를 바꾼 뒤 Apply하면 두 설정을 쓴다.
- `test/editor-tab-names.test.js`: 콘솔과 쿼리 파일 이름, 열린 탭 이름을 워크벤치로 보내는 것과 바뀔 때만 다시 보내는 것, 새 콘솔 이름, 패치한 이름 서비스가 받은 이름을 먼저 돌려주고 변경을 알리는 것을 본다.
- `test/settings-editor-general-layout.test.js`: 묶음 제목, 상자, 이름과 값 칸, Reset, 변수, 미리보기, 마지막 상자 자리가 원본과 1.5px 안이다.
- `test/desktop-workbench-query-files.test.js`의 마지막 시험: 워크벤치 명령이 받은 이름을 편집기 이름 서비스에 넘기고, 모양이 틀린 목록은 거절하며 그때는 아무것도 바꾸지 않는다.
- `test/desktop-settings-catalog.test.js`: DataGrip 모드 트리 순서에 새 페이지가 있다.
- `test/desktop-workbench-settings-tree.test.js`: DataGrip 모드 트리의 Database 묶음에 Query Files and Consoles 줄이 있다.
- 오프라인 시험 전체: 4,973개 중 4,633개 통과, 338개 건너뜀, 2개 실패. 실패 둘은 전부터 있던 Project Space 관찰 시험이다.

## 남은 차이

- Query Files Presentation 상자 세 개는 동작이 없다.
- MySQL은 데이터베이스와 스키마가 한 단계라 `$SEARCH_PATH$`, `$DATABASE$`, `$SCHEMA$`가 같은 값이다. 원본에서 연결이 끊긴 콘솔이 어떤 값을 보이는지는 관찰하지 않았다.
- Database Explorer 도구막대의 Open SQL Console은 전처럼 이름 없는 문서를 열어 이 템플릿을 쓰지 않는다. 원본의 같은 자리 단추는 기본 콘솔 파일을 연다.
- 원본 미리보기 옆 아이콘은 데이터 소스 종류 아이콘이고, Rocketbrain은 데이터베이스 아이콘 하나를 쓴다.

## 설치본 결과

CI 실행 49069207155(커밋 bc17c77a)의 산출물을 `_local/candidates-259/qa-install-02590`에 설치했다(설치 파일 SHA-256 3420f163…3289, 제품 0.259.0, 확장 0.305.118). 프로필 s110을 DataGrip 모드로 열고 시험용 MySQL 8.4 데이터 소스를 붙여 확인했다.

- 자리: 묶음 제목 53.5, 189.5, 278.7, 상자 82.5, 111.5, 140.5, Default file name 224.1, Template 341.9, 변수 버튼 375.5, 미리보기 413.5, 마지막 상자 449.9이다. 위 상자 셋은 켜진 채 비활성이다.
- Template 칸 끝을 누르고 `$SCHEMA$`, `$DATABASE$`를 차례로 누르니 커서 자리에 이어 붙고 미리보기가 `query.sql [MySQL]inventoryinventory`로 바뀌었다. 포커스는 Template 칸에 남았다.
- Template 옆 Reset을 누르니 기본 템플릿으로 돌아가고 Apply가 꺼졌다.
- Default file name을 `scratch`로 바꾸고 Apply하니 `"rocketbrain.database.console.defaultFileName": "scratch"`가 들어갔다.
- Database Explorer의 New › Query Console로 만든 콘솔은 `scratch.sql`이고, 편집기 탭과 창 제목이 `scratch [MySQL 8.4 QA]`였다. Open Dedicated Profile SQL Console로 연 콘솔은 `scratch_1`이었다.
- Template을 `$NAME$ ($DATABASE$)`로 바꾸고 OK를 누르니 열린 탭이 바로 `scratch (rocketbrain_fixture)`로 바뀌었다.
- `query.sql`을 데이터 소스 세션에 묶으니 탭이 `query.sql (rocketbrain_fixture)`가 됐다. Use this template for query files를 끄고 OK를 누르니 `query.sql`로 돌아갔다.
