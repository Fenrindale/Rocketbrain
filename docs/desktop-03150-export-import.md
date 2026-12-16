# Desktop 0.315.0 내보내기, 가져오기, 테이블 복사

Database Explorer에서 테이블을 파일로 내보내고, 텍스트 파일을 테이블로 읽어 오고, 테이블을 다른 데이터 소스로 복사한다. 창의 배치는 DataGrip의 Export Data 창과 Import 창을 따른다.

## 원본 기록

DataGrip 2026.3에서 MariaDB와 SQLite로 봤다. 기록은 `_local/qa-0315/observed.md`에, 그림은 `orig-dg/pages-0313/`에 있다. 원본에서 Export to File과 OK는 누르지 않았다. 그래서 파일을 쓰는 동안과 행을 옮기는 동안의 화면, 끝난 뒤의 알림은 보지 못했다.

- Export Data 창(850×653): 왼쪽에 Source, Extractor와 그 형식의 선택 항목, 파일 또는 폴더가, 오른쪽에 미리보기가 있다.
- 형식은 19가지다. 형식마다 시험용 행 4개로 나온 글을 적었다.
- Import 창(800×800): 만들기·고치기 창과 같은 틀이다. 왼쪽 트리의 `from:` 아래에 `to:`가 있고, 오른쪽에서 스키마, 테이블, 열의 짝을 정한다. 아래에 행과 새 테이블의 문장이 나온다.
- 새 테이블의 열 형식은 가는 쪽 엔진에 맞춰진다. MariaDB에서 SQLite로, SQLite에서 MariaDB로 갈 때의 형식을 열 34개로 적었다.

## 바꾼 것

- **Export Data to File / Files**: 고른 테이블과 뷰의 모든 행을 쓴다. 미리보기는 처음 100행이다. 여러 테이블은 폴더 하나에 파일 하나씩 쓴다. HTML (js)만 꺼져 있다.
- 결과 표와 테이블 데이터의 Export Data 창도 같은 형식을 쓴다. 앞에서는 꺼져 있던 SQL Updates, Where Clause, HTML, Markdown, Pretty, Python-DataFrame, XML 등이 켜졌다.
- **Copy Table to…(F5)**: 스키마를 고르면 남는 이름(`item_2`)과 열 형식을 제안한다. 열의 이름, 형식, 짝을 바꿀 수 있다. Data Only를 끄면 새 테이블이 키와 외래 키를 함께 갖는다.
- **Import Data from File(s)…**: CSV, TSV, `|`와 `;`로 나눈 파일을 읽는다. 형식, 머리글, 앞뒤 빈칸은 파일의 처음을 보고 정하고 손으로 바꿀 수 있다. 문자 집합은 15가지다.
- **Run SQL Script…**: MySQL과 MariaDB의 스키마와 폴더에서 켜졌다. 설치본에서는 데이터를 바꾸는 스크립트를 실행하지 못했다(아래).
- **Drop…**: MySQL과 MariaDB의 스키마를 지울 수 있다.
- 여러 행을 고르면 메뉴의 이름이 Export Data to Files, Copy Tables to…가 된다.
- Ctrl+F6을 빨리 두 번 눌러도 고치기 창이 하나만 뜬다.

원본에서 보지 못해 스스로 정한 것은 다음과 같다.

- OK를 누르면 창이 닫히고 복사는 알림과 함께 진행된다. 알림에서 멈출 수 있다.
- 테이블마다 트랜잭션 하나로 넣는다. 실패하거나 멈추면 그 테이블의 행을 되돌리고, 새로 만든 테이블은 지운다.
- Write errors to file이 켜져 있으면 거절된 행을 빼고 나머지를 넣는다. 파일에는 서버의 글과 그 행의 `insert` 문장을 쓴다. 꺼져 있으면 한 행이라도 거절될 때 그 테이블을 그만둔다.
- 같은 엔진 안에서는 열 형식을 적힌 그대로 둔다. 원본은 MariaDB 안에서 복사할 때 `unsigned`, `bit`의 길이, `enum`의 값을 잃는 문장을 제안한다.
- SQLite의 `varchar(64)`보다 긴 글은 MySQL에서 `text`가 되고, 길이 없는 `decimal`은 `double precision`이 된다. 원본이 제안하는 형식은 글이나 소수를 자를 수 있다.

## 원본과 다른 점

- 행을 넣을 수 있는 곳은 연결된 MySQL이나 MariaDB 소스와 SQLite 파일이다. PostgreSQL, Oracle 같은 JDBC 소스에서는 내보내기와 복사의 출발점만 된다.
- Query Source, Scripted Source, Edit Structure, 파일 형식의 연필, Disable indexes and triggers는 꺼져 있다. Excel 파일은 읽지 못한다.
- 새 테이블이 원본 테이블의 인덱스, 검사, 기본값, 설명을 갖지 않는다.
- 결과 표의 Export Data는 표에 읽어 온 행만 쓴다. 트리에서 내보낼 때는 모든 행을 쓴다.
- 부호 없는 `bigint`가 9223372036854775807보다 크면 SQLite에서 근삿값이 된다. 공간 자료(`geometry`)는 복사하지 못한다.
- 원본 창 위쪽의 다른 기능을 알리는 파란 줄은 넣지 않았다.
- Dump to DDL Data Source, Export with 'mariadb-dump'…, Restore with 'mysql'…은 꺼져 있다.

## 시험

- `test/result-extract.test.js`: 형식 17가지가 원본에서 적은 글과 같은지.
- `test/data-transfer.test.js`, `test/data-transfer-host.test.js`: 실제 SQLite 파일로 내보내기, 복사, 파일 읽기, 거절된 행, 되돌리기. 같은 파일 안에서 큰 테이블도 복사했다.
- `test/data-transfer-live.integration.test.js`: 시험용 MariaDB 11.4와 MySQL 서버에서 SQLite로 갔다가 돌아오는 복사, 서버 안의 복사, 54,000행 복사와 내보내기, 스키마 지우기.
- `test/desktop-data-transfer.test.js`: 두 창을 실제 브라우저에서 눌렀다.
- `test/tree-objects.test.js`, `test/database-tree-menu.test.js`: 트리의 행과 메뉴.

## 설치본 결과

설치본(커밋 67e27e54)을 SQLite 파일 하나와 MariaDB 11.4로 눌러 봤다.

된 것

- 테이블의 오른쪽 클릭 메뉴 Import/Export ▸ Export Data to File이 창을 연다. Add column header를 켜고 `ab_parent`를 CSV로 썼다. 파일에 머리글과 행 2개가 있다.
- 테이블 셋을 고르면 메뉴의 이름이 Export Data to Files, Copy Tables to…가 된다. SQL Inserts와 Add table definition으로 폴더에 파일 셋, 행 1,204개를 썼다.
- F5로 SQLite의 테이블을 MariaDB로, MariaDB의 테이블 둘을 한 번에 SQLite로 복사했다. 두 쪽의 행과 만들어진 테이블을 따로 읽어 확인했다.
- Import Data from File(s)…로 CSV를 읽었다. 열 형식을 `int`와 `date`로 바꾸니 맞지 않는 한 행이 빠지고, 오류 파일에 이유와 `insert` 문장이 남았다. 나머지 3행은 들어갔다.
- Ctrl+F6을 잇달아 두 번 눌러도 고치기 창은 하나다.
- 스키마의 Drop…이 `drop schema` 문장을 보이는 창을 연다. 시험용 계정으로는 다른 스키마를 만들 수 없어서 OK는 누르지 않았다.
- 주 메뉴의 켜진 행은 앞 버전과 같이 Java 332개(꺼짐 188), Database 226개(꺼짐 93)다. 트리의 메뉴는 이 수에 들어 있지 않다.

안 된 것과 다른 점

- **Run SQL Script…는 아직 쓸 수 없다.** 창은 뜨지만 데이터를 바꾸는 스크립트는 "read-only" 오류로 끝나고, 프로젝트 밖의 파일은 받지 않는다. 오류 알림을 닫기 전에는 다시 눌러도 아무 일도 일어나지 않는다. 다음 버전에서 고친다.
- 복사할 곳의 목록에 아직 연결하지 않은 MariaDB 소스가 나오지 않는다. 먼저 연결해야 한다.
- 테이블 데이터 탭의 Export Data 창은 트리에서 여는 창과 모양이 다르고, 입력 칸이 흰색이다.
