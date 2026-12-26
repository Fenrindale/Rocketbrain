# Desktop 0.242.0 Editor › Code Style › SQL › General

Database 모드 설정 창에 원본 DataGrip의 Editor › Code Style › SQL › General 페이지를 옮겼다. Rocketbrain만 있던 Database › SQL Formatting 페이지는 없앴다. SQL 키워드 대소문자는 이제 원본처럼 Case 탭의 Keywords 줄에서 고른다.

## 원본 기록

DataGrip 2026.3을 숨은 데스크톱에서 관찰 에이전트로 보았다. 설정 창은 Escape로 닫았고 Apply나 OK는 누르지 않았다.

- 관찰 에이전트에 표 읽기(`/table`)와 표 칸 편집기의 선택지 읽기(`/cellchoices`)를 더했다. 편집기를 열지 않고 선택지만 읽는다.
- 페이지 위쪽은 차례로 Scheme 콤보("Default" 옆에 흐린 "IDE")와 톱니 단추(Show Scheme Actions), 오른쪽 끝의 "Set from…" 링크, 경고 아이콘과 "Settings may be overridden by Indents Detection", "Disable" 링크, "Disable formatting" 체크 상자와 오른쪽의 "Preview dialect:" 콤보(SQL2016)다(`orig-dg/settings-sql-general-case-0242.png`).
- 그 아래 탭은 Case, Queries, DDL, Code, Expressions, Tabs and Indents, Wrapping, Code Generation이고, 탭 줄 오른쪽 끝에 Show Hidden Tabs 단추가 있다. 창 폭이 모자라 가려진 탭이 있으면 이 단추가 가려진 탭만 목록으로 보인다(Case를 고른 상태에서 Code Generation 하나, `settings-sql-hidden-tabs-popup-0242.png`). 고른 탭이 보이도록 탭 줄이 밀린다.
- Case, Queries, DDL, Code, Expressions, Wrapping 탭은 왼쪽에 옵션 표, 오른쪽에 미리보기가 있다. 표는 묶음 줄 아래에 옵션 줄이 있고 값은 체크 상자나 글자("Do not change" 같은)다. 줄 수와 값, 칸마다의 선택지는 `orig-dg/sql-general-rows-0242.txt`에 모았다(Case 2묶음 10줄, Queries 9묶음 61줄, DDL 7묶음 27줄, Code 7묶음 31줄, Expressions 4묶음 19줄, Wrapping 1묶음 2줄).
- 표 크기는 페이지 584px 가운데 276px이고, 표와 미리보기는 페이지 양쪽 끝과 아래 단추 줄까지 닿는다. 옵션 줄은 24px, 이름은 표 왼쪽에서 41px, 값은 161px에서 시작한다. 미리보기는 공백을 점으로 보인다.
- 표에서 묶음 줄을 고르고 왼쪽 화살표를 누르면 묶음이 접히고, 오른쪽 화살표를 누르면 펼쳐진다(`settings-sql-case-collapsed-0242.png`). 아래 화살표로 다음 줄을 고른다. 선택 표시는 이름 칸에만 있다.
- Tabs and Indents는 Use tab character, 흐린 Smart tabs, Tab size 4, Indent 4, Continuation indent 8, Keep indents on empty lines가 있는 양식과 미리보기다. Code Generation은 Primary key, Foreign key, Index 이름 틀 세 칸만 있고 미리보기가 없다.
- 페이지를 닫았다 다시 열면 마지막으로 고른 탭으로 열린다.
- "Disable" 링크를 누르자 경고 줄이 사라지고 Scheme의 "Default"가 링크 색이 됐다. Apply는 꺼진 채였고, Escape로 닫은 뒤 Editor › Code Style을 열자 "Detect and use existing file indents for editing"이 꺼져 있었다. 링크는 Apply 없이 바로 적용된다(`settings-sql-indents-disable-0242.png`, `settings-code-style-after-disable-0242.png`).
- 값 칸을 한 번 또는 두 번 누르거나 F2를 눌러도 관찰 도구로는 편집기가 열리지 않아, 값을 바꿨을 때 미리보기가 어떻게 바뀌는지는 보지 못했다.

## 0.241.0까지

Database 아래에 Rocketbrain만 있는 SQL Formatting 페이지가 있었고, 원본에 없는 Layout(Expanded, Compact)과 Keyword case(Preserve, Uppercase, Lowercase) 두 줄이 있었다. Editor › Code Style 아래에는 SQL이 없었다.

## 바꾼 것

- Database 모드 트리의 Editor › Code Style 아래에 SQL 묶음과 General 페이지가 있다. SQL 묶음 페이지에는 Rocketbrain이 쓴 설명과 General 링크가 있다.
- General 페이지는 위에 적은 원본 순서대로 Scheme, Show Scheme Actions, Set from…, Indents Detection 경고, Disable formatting, Preview dialect, 탭 여덟 개, 표와 미리보기로 되어 있다.
- 동작이 있는 것은 두 가지다.
  - Case 탭의 Keywords는 Do not change, To lower, To upper, To title을 보이고, 고른 값은 `rocketbrain.sql.formatting.keywordCase`(preserve, lower, upper)에 Apply로 저장된다. To title은 Rocketbrain 포맷터에 없어 고를 수 없다. 고르면 미리보기의 키워드 대소문자가 바로 바뀌고, 제목 뒤 Revert changes와 트리의 변경 표시가 다른 페이지와 같이 동작한다.
  - Indents Detection 경고는 편집기의 들여쓰기 감지(`editor.detectIndentation`)가 켜져 있을 때 보인다. Disable은 원본처럼 Apply 없이 바로 감지를 끄고 경고를 없앤다.
- Scheme 이름 "Default"는 키워드 대소문자가 기본값이 아니거나 들여쓰기 감지가 꺼져 있으면 링크 색이다.
- 나머지 줄과 Scheme, Set from…, Disable formatting, Preview dialect, Tabs and Indents와 Code Generation의 칸은 원본 값을 보이고 꺼져 있다. 값 글자에 마우스를 올리면 원본 선택지가 보인다.
- 표는 원본처럼 화살표 키로 줄을 옮기고, 왼쪽과 오른쪽 화살표로 묶음을 접고 편다. 묶음 앞 화살표를 눌러도 접고 편다.
- 마지막으로 고른 탭을 기억해 다음에 그 탭으로 연다. 설정 이름(키워드 대소문자)으로 설정을 열면 Case 탭의 Keywords에 포커스가 간다.
- Show Hidden Tabs는 탭 줄에서 가려진 탭만 목록으로 보인다. Rocketbrain 설정 창은 원본보다 넓어 보통은 가려진 탭이 없다.
- 미리보기 SQL은 Rocketbrain이 쓴 예제다.
- 코드는 `desktop/workbench/rocketbrainSqlCodeStylePage.ts`에 있다.

## 시험

- `test/desktop-workbench-sql-code-style.test.js`: 페이지 구성과 Case 표 전체, Keywords 선택지와 저장, 미리보기와 Scheme 표시, Revert changes, Disable 링크의 바로 적용, 탭마다 표의 묶음과 줄 수, 양식 탭, 마지막 탭 기억, 표의 화살표 키, 설정 이름으로 열 때의 포커스를 본다.
- `test/settings-page-title-layout.test.js`: 실제 브라우저에서 표와 미리보기가 페이지 끝까지 닿는 것, 표 폭 47%, 줄 높이 24px, 이름 41px, 값 161px을 잰다.
- `test/desktop-settings-catalog.test.js`: 트리 순서에서 SQL Formatting이 빠지고 SQL General이 Editor › Code Style 뒤에 온다.
- 페이지 자료의 186줄(묶음, 줄 이름, 값, 선택지)이 원본 기록과 같은지 한 줄씩 비교했다.

## 남은 차이

0.502.0부터 거의 모든 줄이 실제로 동작하고 미리보기는 포맷터가 정리한 글이다. 설정은 `rocketbrain.sql.codeStyle` 하나로 옮겼다. `desktop-05020-sql-layout.md`를 본다. 아래는 0.242.0 때의 차이다.

- SQL 아래 방언 페이지(SQL:2016 Generic, Apache Derby, Db2, H2, HSQLDB, MS SQL Server와 MS Azure, MySQL과 MariaDB, Oracle, PostgreSQL과 Greenplum과 Redshift, SQLite, Sybase ASE)가 없다.
- Editor › Code Style 페이지는 아직 원본의 General과 Formatter 탭이 아니고, "Detect and use existing file indents for editing" 줄도 없다.
- Keywords 말고는 동작이 없다. Rocketbrain 포맷터의 Layout(Expanded, Compact) 설정은 원본에 그런 줄이 없어 설정 창에서 뺐고, 저장된 값은 그대로 쓴다.
- Tabs and Indents의 값은 원본 값이고 Rocketbrain 편집기의 SQL 들여쓰기 값과 이어져 있지 않다.
- 미리보기는 키워드 대소문자만 따른다. 원본 미리보기가 값마다 어떻게 바뀌는지는 기록하지 못했다.
- Scheme 이름이 키워드 대소문자를 바꿨을 때 링크 색이 되는지는 원본에서 보지 못했다. 들여쓰기 감지를 끈 경우만 보았다.
- 원본 표의 묶음 화살표를 마우스로 눌렀을 때와 Show Hidden Tabs 목록에서 키보드로 고를 때의 동작은 관찰 도구로 확인하지 못했다.

## 설치본 결과

GitHub Actions 빌드 48986045452(커밋 fd541b47)의 설치본 0.242.0(확장 0.305.101)을 새 프로필로 열어 Database 모드에서 확인했다. 설치 파일 SHA-256은 50d9a0a9dcf707ea61f4193ef4d67da7471fd24230087e27a6707d287996fe8f이다.

- 트리의 Database 아래에 SQL Formatting이 없고, Editor › Code Style › SQL › General을 클릭과 오른쪽 화살표로 열 수 있었다.
- 표와 미리보기는 페이지 양쪽 끝과 아래까지 닿았다. 표는 폭의 47%, 줄 높이는 24px, 이름은 41px, 값은 161px에서 시작했다. 탭은 원본 순서의 여덟 개였고 Preview dialect는 SQL2016이었다.
- Keywords 값 칸을 마우스로 누르면 목록이 열리지 않고 줄이 다시 그려졌다. 그 다음 아래 화살표는 표의 줄을 옮겼다. 다음 판에서 고친다.
- Keywords 줄을 고르고 Tab으로 목록에 간 뒤 아래 화살표로 To upper를 고르자 미리보기 키워드가 대문자가 됐고, Scheme 이름과 트리의 General 줄에 변경 표시가 생기고 Apply가 켜졌다. Revert changes를 누르자 Do not change로 돌아갔다. To lower를 고르고 Apply를 누르자 사용자 설정에 `"rocketbrain.sql.formatting.keywordCase": "lower"`가 저장됐다.
- Indents Detection의 Disable을 누르자 사용자 설정에 `"editor.detectIndentation": false`가 바로 저장되고 경고 줄이 사라졌다. Apply는 꺼진 채였다.
- DDL 탭을 누르자 34줄이 나오고 포커스가 탭에 있었다. Cancel로 닫고 다시 열자 SQL General의 DDL 탭으로 열렸다.
- Case 탭 표에서 아래 화살표, 왼쪽 화살표 두 번(묶음으로 간 뒤 접기), 오른쪽 화살표 두 번(펴기, 첫 줄로 가기)이 원본처럼 동작했다.
- 미리보기의 가로 스크롤 막대가 밝은 기본 막대로 보였다. 원본은 얇고 어두운 막대다. 다음 판에서 고친다.
