# Desktop 0.232.0 Settings > Database > Data Editor and Viewer 페이지

0.232.0에서는 Settings > Database > Data Editor and Viewer 페이지를 DataGrip 원본의 묶음과 줄대로 바꿨다. File Colors 탭 색이 Code OSS modern 탭에서 보이도록 고쳤고, 줄 옆 값 칸을 원본 너비로 넓혔다.

## 원본 기록

DataGrip 2026.3의 Settings에서 Database > Data Editor and Viewer를 열어 처음 화면과 Page Down으로 내린 네 화면, 구성요소를 기록했다(`orig-dg/settings-data-editor-0230.png`, `-p1-0230.png`부터 `-p4-0230.png`, `.json`). 원본 설정은 바꾸지 않았다.

- Limitations: Limit page size to: [500](켬), Result set prefetch size: 100, Filter history size: 10, Maximum number of bytes loaded per value: 204800, Show first [10] data rows in preview(켬).
- Controls Customization: Enable paging in in-editor results by default(끔), Position of the grid pagination control: Grid bottom (floating), Show the quick actions popup toolbar for cells(켬)와 그 아래 Enable customization of the quick actions popup toolbar(켬).
- Data Presentation: Use custom font:(끔)와 그 아래 글꼴, Size, Line height, Alternate row colors(끔), Show boolean values as: Text, Automatically transpose tables: Never, Automatically detect binary values: Text, UUID(둘 다 켬), Enable local filter by default(켬), Enable immediate completion in grid text cells(켬), Show geometry values as hex strings(끔), Edit array values as text(끔), Display temporal data in time zone: (빈 칸).
- Custom Number Formats: Number patterns 링크, Decimal separator: ., Grouping separator:(끔)와 빈 칸, Infinity: Infinity, NaN: NaN, Number pattern(끔)과 빈 칸.
- Custom Date/Time Formats: Date patterns 링크, Datetime/timestamp, Datetime/timestamp with time zone, Time, Time with time zone, Date(모두 끔)와 각 형식 칸, 오른쪽 미리 보기.
- Data Sorting: Sort via ORDER BY(켬), Sort tables by numeric primary key:(끔)와 그 아래 Ascending / Descending, Add columns to sorting: Alt+Click / Click.
- Data Modification: Submit changes immediately(끔), Enable editing for queries with JOIN clauses(켬), Show DML preview before submitting changes for queries with JOIN clauses(켬).
- URL Click Settings: Allow opening: 아래 Secure links (HTTPS), Standard links (HTTP), Local file links(모두 끔), If no protocol is specified, assume HTTP for URLs(끔).

## 0.231.0까지

Rocketbrain에는 Page size 목록과 동작하는 여덟 줄, Rocketbrain 안내문만 있었고 묶음이 없었다.

## 바꾼 것

- 여덟 묶음과 줄 순서, 이름이 원본과 같다. Show quick actions popup toolbar for grid cells는 원본 이름 Show the quick actions popup toolbar for cells가 되었다.
- 동작하는 줄은 이전과 같다: 페이지 크기(Limit page size to: 옆 목록), Filter history size, Enable paging in in-editor results by default, Position of the grid pagination control, 빠른 작업 도구 막대 두 줄, Enable local filter by default, Sort via ORDER BY, Submit changes immediately. 나머지는 원본 값으로 비활성이다.
- Filter history size 기본값을 원본처럼 10으로 바꿨다(이전 20). 설정 스키마와 결과 창, 결과 웹뷰의 기본값이 같이 바뀌었다.
- 페이지 크기는 결과 창이 받는 값(10, 25, 50, 100, 200, 250, 500, 1000)만 고를 수 있어 원본의 입력 칸 대신 목록이다.

## File Colors 탭 색

0.230.0 설치본에서 탭의 계산된 배경은 범위 색이 되었지만 화면에는 보이지 않았다. Code OSS modern 탭은 탭 안의 `.tab-fill` 요소가 위에 깔려 탭을 칠한다. 이제 범위 색을 그 요소가 있으면 그 요소에, 없으면 탭에 important로 넣는다. 다시 칠할 때는 앞서 칠한 요소의 원래 값을 되돌린다.

## 값 칸 너비

Caret blinking (ms) 옆처럼 줄 옆에 붙는 숫자 칸이 50px라 500이 잘렸다. 원본 입력 칸 너비인 61px로 넓혔다.

## 시험

- `test/desktop-workbench-settings-form.test.js`: Data Editor and Viewer의 묶음 제목, 앞뒤 줄 순서, 고정 줄 값, 미리 보기 줄의 뒷말, 이진 값 감지 두 줄, 날짜 형식 칸, 정렬 추가 방식.
- `test/desktop-workbench.test.js`: 빠른 작업 도구 막대 줄의 새 이름.
- `test/data-editor-viewer-settings.test.js`: 잘못된 값일 때 Filter history size가 10으로 돌아간다.
- `test/desktop-file-colors-settings.test.js`: 탭에 `.tab-fill`이 있으면 그 요소에 색을 넣고, 앞서 탭에 넣은 색은 되돌린다.

## 남은 차이

- Number patterns, Date patterns 문서 링크와 날짜 형식 미리 보기는 넣지 않았다.
- 원본은 Limitations 값 칸을 오른쪽 한 열에 맞추지만 Rocketbrain은 이름 바로 뒤에 둔다.
- Show boolean values as, Automatically transpose tables 목록의 다른 선택지는 기록하지 않아 현재 값 하나만 있다.

## 설치본 결과

빌드 48949447628(커밋 042efdef)의 설치 파일을 격리 폴더에 깔아 Database 모드에서 확인했다. 설치 파일 SHA-256은 80f400c3fea0b2a0fc28b6106bca8b109462ef976eba67b0fc24a3bf1c474bda다.

- Data Editor and Viewer: 여덟 묶음이 원본 순서로 나왔고, Limit page size to: 옆 500, Show first [10] data rows in preview, 들여쓴 빠른 작업 줄, 고정 줄 값이 원본과 같다.
- Enable paging in in-editor results by default를 켜고 Filter history size를 15로 바꿔 Apply하자 settings.json에 `"rocketbrain.database.dataEditor.inEditorPagingByDefault": true`, `"rocketbrain.database.dataEditor.filterHistorySize": 15`가 들어갔다.
- File Colors에 Files를 넣고 OK를 누른 뒤 bad.json을 열자 탭 채움 요소의 계산된 배경이 rgb(184, 203, 232)이고 화면에도 탭이 그 색으로 보였다.
- 발견한 차이: 원본은 Enable local filter by default가 켜진 상태가 기본값이다(원본 설정 폴더에 저장된 값이 없다). Rocketbrain 기본값은 꺼짐이라 다음 버전에서 맞춘다. 어두운 테마에서 #b8cbe8 탭 위 빨간 파일 이름은 읽기 어렵다.
