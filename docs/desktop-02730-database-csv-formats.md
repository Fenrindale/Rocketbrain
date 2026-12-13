# Desktop 0.273.0 Database › CSV Formats

DataGrip 모드 설정 창의 Database 아래에 원본의 CSV Formats 페이지를 넣었다. 이것으로 DataGrip의 Database 아래 아홉 페이지가 모두 원본 자리에 있다.

## 원본 기록

- `orig-dg/settings-csv-formats-0271.png`, `.json`. 페이지는 x 251에서 시작한다.
- 왼쪽
  - 위에 Formats: 목록이 있다. 띠에 Add Format, Remove Format, Copy Format, Up, Down 단추가 있다.
  - 목록은 CSV, TSV, Pipe-separated, Semicolon-separated 순서다. 첫 줄이 골라져 있어 Up만 꺼져 있다.
- 그 아래 고른 형식의 설정이 스크롤 영역 안에 있다(보이는 높이 395px, 내용 412px).
  - Value separator: Comma, Row separator: Newline, Null value text: Empty string.
  - Add row prefix/suffix 링크.
  - Quotation: 표. 띠에 Add, Remove, Up, Down 단추가 있다. 줄은 `" " Escape: duplicate`와 `' ' Escape: duplicate`다.
  - Quote values: When needed.
  - 상자 Trim whitespaces, First row is header, First column is header. 모두 꺼져 있고, 마지막 상자는 스크롤 영역 아래에서 잘린다.
- 오른쪽
  - 위는 미리보기 편집기(줄 번호 41px, 줄 높이 22px)다.
  - 아래는 미리보기 격자(행 번호 33px, 머리와 줄 높이 27px, 열 이름 C1부터)다.

## 바꾼 것

- 페이지는 DataGrip 모드 트리에서 Database Explorer와 AI Tools 사이에 있다.
- Rocketbrain의 CSV 내보내기와 가져오기에는 이름 붙은 형식이 없다. 그래서 목록은 원본의 네 형식에 CSV가 골라진 채로 있고, 모든 칸, 상자, 단추, 링크가 원본 값으로 비활성이다.
- 미리보기는 Rocketbrain이 만든 주문 예시 12줄이다. 위에는 쉼표로 쓴 글이, 아래에는 그것을 머리 없이 읽은 격자(C1~C4)가 나온다. 원본의 예시 데이터는 쓰지 않았다.
- 설정 검색이 이 페이지의 칸과 상자 이름으로 페이지를 찾는다.

## 시험

- `test/desktop-workbench-database-misc.test.js`: 형식 목록과 고른 줄, Quotation 줄, 도구 단추, 네 칸의 값, 세 상자, 링크가 모두 비활성인지 확인한다. 미리보기의 첫 줄과 격자의 머리와 줄도 확인한다. Apply는 꺼져 있고 아무것도 쓰지 않는다.
- `test/settings-editor-general-layout.test.js`: 두 목록 틀, 띠 이름, 첫 줄, 도구 단추, 스크롤 영역, 칸과 이름, 링크, 상자, 미리보기 편집기와 격자가 원본과 1.5px 안이다.
- `test/desktop-settings-catalog.test.js`, `test/desktop-workbench-settings-tree.test.js`: DataGrip 모드 트리에 CSV Formats가 원본 자리에 있다.

## 설치본 결과

- CI 실행 49118299787, 산출물 16678482796. 설치 파일 SHA-256은 `59254f36398cbcd3d30611743089b362023e087281e7e1fdd009822a89151942`이다. 제품 0.273.0, 확장 0.305.132로 격리 폴더에 설치했다.
- DataGrip 모드, 새 프로필 s124.
- Database 아래가 Query Execution, Data Editor and Viewer, Database Explorer, CSV Formats, AI Tools, Query Files and Consoles, SQL Dialects, SQL Resolution Scopes, Other 순서다.
- CSV Formats의 61개 자리가 모두 원본과 1.5px 안이다.
  - 두 목록 틀, 띠 이름, 첫 줄, 도구 단추, 스크롤 영역, 네 칸과 이름, 링크, 세 상자, 미리보기 편집기와 격자를 쟀다.
  - 스크롤 영역 내용은 412px이고 마지막 상자가 아래에서 잘린다.
  - 칸, 상자, 단추 17개가 모두 비활성이고 잘린 이름은 없다.
  - 미리보기는 글 12줄, 격자 머리와 줄 13개다.
- 설정 검색 "Value separator"가 Database › CSV Formats를 찾았다. Apply는 꺼져 있었다.
- 원본과 다른 점을 봤다.
  - 원본은 형식 목록, Quotation 줄, 미리보기 글과 격자를 고정폭 글꼴로 쓴다. 다음 판에서 고친다.
  - 원본 미리보기 편집기와 격자에는 스크롤 막대와 열 머리의 정렬 표시가 있다.

## 남은 차이

- 이름 붙은 CSV 형식이 Rocketbrain에 없다. 형식을 더하거나 고르거나 바꿀 수 없다.
- 다른 형식(TSV 등)을 골랐을 때의 값은 관찰하지 않았다.
- 미리보기 격자의 열 정렬 표시와 열 폭은 원본과 다르다.
