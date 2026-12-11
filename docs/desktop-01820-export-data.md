# Desktop 0.182.0 Export Data 대화창

0.182.0은 결과의 Export Data… 동작을 원본 DataGrip의 Export Data 대화창으로 바꾸고, 0.181.0에서 만든 데이터 추출기의 출력을 원본과 같게 고친다. 0.181.0 설치본에서 원본과 다르게 보인 셀 메뉴 동작 세 가지도 고친다.

## 원본 기록

DataGrip 2026.3에서 SQLite `people` 콘솔 결과의 Export Data… 단추를 눌러 기록했다. 대화창의 미리보기로 각 추출기의 출력을 확인했고, 클립보드와 파일에는 쓰지 않았다(Export to File과 Copy to Clipboard는 누르지 않고 Cancel로 닫았다).

- 크기 850x653. 위에 원본 홍보 띠("Query across your data sources directly — no export needed.")가 있다.
- 왼쪽: Source:(`main.people`, 읽기 전용), Extractor: 콤보, 추출기별 옵션, Output file:(`홈\main_people.csv`와 Browse… Shift+Enter).
- 오른쪽: Export preview:.
- 아래: ?(Help), Export to File(기본 단추), Cancel, Copy to Clipboard.
- Extractor 목록 순서: SQL Inserts, SQL Updates, Where Clause, Excel (xlsx), CSV, TSV, Pipe-separated, Semicolon-separated, CSV, HTML (groovy), HTML (js), JSON, Markdown, One-row, Pretty, Python-DataFrame, SQL-Insert-Multirow, SQL-Insert-Statements, XML.
- 옵션: 구분자 형식(CSV, TSV, Pipe-separated, Semicolon-separated)은 Transpose, Add column header, Add row header이고 기본은 모두 꺼져 있다. Markdown은 Transpose, JSON은 옵션이 없다. Excel (xlsx)은 Transpose, Output query to separate sheet이고 미리보기 자리에 "Extractor is binary. Preview is not available"이 나온다. SQL Inserts는 Add columns: Computed, Generated와 Add table definition (DDL)이다.
- 파일 확장자: csv, tsv, txt(Pipe-separated, Semicolon-separated), json, md, xlsx, sql.

미리보기로 본 출력은 이렇다.

| 추출기·옵션 | 출력 |
| --- | --- |
| CSV 기본 | `1,Ada,Seoul,30` (머리글 행 없음) |
| CSV + Add column header | `id,name,city,score` 다음 값 |
| CSV + 두 머리글 | `#,id,name,city,score` 다음 `1,1,Ada,Seoul,30` |
| CSV + Transpose | `1,2,3`, `Ada,Bo,Cy`… |
| CSV + Transpose + Add row header | `id,1,2,3`… |
| CSV + Transpose + Add column header | `Value (1),Value (2),Value (3)` 다음 값 |
| CSV + Transpose + 두 머리글 | `Column,Value (1),Value (2),Value (3)` 다음 `id,1,2,3`… |
| TSV, Pipe, Semicolon | 같은 모양에 구분자만 탭, `|`, `;` |
| JSON | 2칸 들여쓰기 객체 배열, 숫자는 따옴표 없음 |
| Markdown | `| id | name | city | score |` 다음 `| :--- | :--- | :--- | :--- |` |
| Markdown + Transpose | `| | | | |`, `| :- | :- | :- | :- |`, `| **id** | 1 | 2 | 3 |` |
| SQL Inserts | `INSERT INTO people (id, name, city, score) VALUES (1, 'Ada', 'Seoul', 30);` |

## 바꾼 것

| 항목 | 0.181.0 | 0.182.0 |
| --- | --- | --- |
| 결과 머리글 줄의 내보내기 | Format 선택과 Export CSV 단추, INSERT는 표 이름 입력 줄 | Export Data… 단추가 Export Data 대화창을 연다 |
| 대화창 배치 | 없음 | 원본처럼 왼쪽 Source·Extractor·옵션·Output file, 오른쪽 미리보기, 아래 ?·Export to File·Cancel·Copy to Clipboard |
| Extractor 목록 | 없음 | 원본 19행 순서. SQL Inserts, Excel (xlsx), CSV, TSV, Pipe-separated, Semicolon-separated, JSON, Markdown이 켜져 있다 |
| 추출기 옵션 | 없음 | Transpose, Add column header, Add row header(구분자 형식), Transpose(Markdown, Excel). 바꾸면 미리보기가 바로 바뀐다 |
| CSV·TSV 등 출력 | 머리글 행을 넣었다 | 원본처럼 기본은 값만, 옵션으로 열·행 머리글과 Transpose |
| Markdown 구분선 | `| --- |` | `| :--- |`, Transpose는 원본 모양 |
| Output file | 저장 창에서만 고름 | 홈 폴더의 `스키마_표.확장자`(한 표가 아니면 `result.확장자`). 추출기를 바꾸면 확장자가 바뀌고, Browse…(Shift+Enter)로 저장 창을 연다 |
| Export to File | 저장 창을 거쳐 씀 | 적은 경로에 쓴다. 절대 경로만 받고, 폴더는 거절하고, 파일이 있으면 바꿀지 묻는다 |
| Copy to Clipboard | 없음 | 고른 추출기와 옵션으로 결과 전체를 클립보드에 쓴다. Excel은 비활성 |
| 키 | 없음 | Escape는 닫고 Export Data… 단추로 포커스를 돌린다. Enter는 Export to File, 대화창 안 Tab은 대화창 안에서 돈다 |
| Export Table to Clipboard | 머리글 행 포함 | 고른 추출기의 기본 출력(머리글 없음) |

SQL Inserts는 결과가 한 표에서 왔으면 그 표 이름을, 아니면 `MY_TABLE`을 쓴다. 출력은 원본과 달리 Rocketbrain의 손실 없는 MySQL 문법(문자열은 `CONVERT(X'…' USING utf8mb4)`)을 그대로 쓰고, MySQL·MariaDB 열 정보가 없으면 미리보기에 그 이유를 보인다.

CSV 등 텍스트 추출기는 원본처럼 값을 그대로 쓴다. 이전 CSV 내보내기는 `=`로 시작하는 값 앞에 `'`를 붙였지만 Export Data는 원본과 같게 붙이지 않는다. 머리글 줄의 Copy TSV는 그대로 둔다.

## 0.181.0 설치본에서 고친 것

| 항목 | 0.181.0 설치본 | 0.182.0 |
| --- | --- | --- |
| 새 행 되돌리기 | Clone Row나 Ctrl+D로 만든 행을 Shift+Space, Ctrl+Alt+Z로 되돌리면 행이 사라지면서 포커스가 표 밖으로 빠졌다 | 그 자리에 오는 행(맨 아래 행)의 같은 열 셀에 포커스가 간다 |
| WHERE의 LIKE | Filter by의 LIKE, NOT LIKE 행이 WHERE 칸에 `name NOT LIKE '%Ada F4%' ESCAPE '='`를 넣었다 | 원본처럼 `name NOT LIKE '%Ada F4%'`. 값에 `%`, `_`, `=`가 있어 이스케이프가 필요할 때만 `ESCAPE '='`를 붙인다 |
| Ctrl+Shift+Enter (Show Record View) | 표 편집기 탭에서 표 전체가 레코드 보기로 바뀌었다 | 원본처럼 옆 패널의 Record 탭을 열고 그 열의 칸에 포커스를 둔다. Database Output 결과는 옆 패널이 없어 레코드 보기로 바뀐다 |
| Data Extractors 팝업 | 표 편집기 탭에서 한 번 팝업이 닫히지 않고 남았다(재현되지 않음) | 팝업 바깥을 누르면 다른 표 동작이 누름을 가로채도 언제나 닫힌다 |

원본은 Ctrl+Shift+Enter를 SQLite `people` 표 편집기에서 눌러 확인했다. 옆 패널이 Record 탭으로 열리고 누른 열(`score`)의 입력칸에 커서가 있었다. Record View 단추로 다시 닫았다.

## 남은 차이

- 원본 위쪽의 홍보 띠는 넣지 않았다.
- SQL Updates, Where Clause, HTML, One-row, Pretty, Python-DataFrame, SQL-Insert-Multirow, SQL-Insert-Statements, XML과 두 번째 CSV(스크립트)는 비활성이다. 사용자 스크립트 추출기는 명령 팔레트의 Export with Extractor로만 쓴다.
- Output query to separate sheet, Add columns(Computed, Generated), Add table definition (DDL)은 비활성이다.
- ?(Help)는 비활성이다.
- 미리보기는 앞 100행만 보인다. 원본의 줄 번호와 구문 색은 없다.
- Database Output 결과 도구 막대는 아직 원본의 한 줄 아이콘 막대가 아니다. Export Data…는 지금 머리글 줄의 글자 단추에 있다.

## 시험

- `test/result-extract.test.js`: 기본 출력, 열·행 머리글, Transpose 네 조합, Markdown Transpose.
- `test/export-data-host.test.js`: 미리보기, Excel·지원하지 않는 추출기의 미리보기 문구, SQL Inserts 표 이름, 클립보드 Markdown, 파일 쓰기, Browse…, 상대 경로·폴더·Excel 클립보드 거절, 기존 파일을 바꿀지 묻기.
- `test/results.test.js`: 실제 웹뷰에서 대화창 열기, 포커스, 옵션 목록, 단추 순서, 미리보기 변화, Escape, CSV·JSON·Excel·SQL Inserts 파일 쓰기, 켜진 추출기 목록. 복제 행을 되돌린 뒤 포커스, NOT LIKE의 WHERE 문구.
- `test/central-table-docked-panels.test.js`: 표 탭에서 Ctrl+Shift+Enter가 Record 탭을 열고 그 열의 칸에 포커스를 두는지.

## 설치본 결과

GitHub Actions 실행 48677405212의 설치 파일(제품 0.182.0, 확장 0.305.41)을 격리 폴더에 설치하고, MySQL 8.4 시험 원본으로 쿼리 결과(너비 460px Database Output)와 F4 표 편집기(`qa_people`)에서 실제 마우스와 키로 확인했다. Copy to Clipboard는 사용자의 클립보드를 쓰므로 누르지 않았다.

| 확인 | 결과 |
| --- | --- |
| Export Data… 누름 | 대화창이 열리고 Extractor 칸에 포커스가 있다. Source는 `rocketbrain_fixture.qa_people`, Output file은 홈 폴더의 `rocketbrain_fixture_qa_people.csv`, 켜진 추출기는 SQL Inserts, Excel (xlsx), CSV, TSV, Pipe-separated, Semicolon-separated, JSON, Markdown이다 |
| CSV 미리보기 | 머리글 없이 `1,Ada F4,1,Ada F4`부터 4행. Add column header를 누르면 `id,name,id2,name`이 붙는다 |
| 키보드로 TSV 고름 | 파일 이름이 `.tsv`로 바뀌고 미리보기가 탭으로 나뉜다 |
| Export to File | `_local` 아래 경로에 머리글 포함 TSV 5줄(88바이트)을 썼다. 대화창이 닫히고 포커스가 Export Data… 단추로 돌아온다 |
| Excel (xlsx) | 옵션은 Transpose와 비활성 Output query to separate sheet, 미리보기는 "Extractor is binary. Preview is not available", Copy to Clipboard는 비활성이다 |
| Escape | 대화창이 닫히고 Export Data… 단추로 포커스가 돌아온다 |
| 표 탭 Ctrl+Shift+Enter | 옆 패널이 Record 탭(id, name, status)으로 열리고 누른 `status` 칸에 포커스가 있다. Escape로 닫았다 |
| Filter by `name NOT LIKE '%Ada F4%'` | WHERE 칸이 `name NOT LIKE '%Ada F4%'`이고 서버에서 Lin QA만 남는다. WHERE를 지워 2행으로 되돌렸다 |
| Ctrl+D 뒤 Shift+Space, Ctrl+Alt+Z | 복제 행이 사라지고 포커스가 남은 마지막 행의 같은 열 칸에 있다(편집 켜기와 Roll Back and Browse는 설정 단계로 DOM에서 눌렀다) |
| Data Extractors 팝업 | 0.181.0에서 남아 보였던 것은 누른 셀이 팝업 아래에 있어 누름이 팝업에 떨어진 것이었다. 팝업 밖 셀을 누르면 닫히고 그 셀로 포커스가 간다 |

너비 460px Database Output에서는 대화창이 웹뷰 크기(444x384)에 맞춰 줄어든다. 원본은 IDE 창 위에 850x653 대화창을 띄운다.
