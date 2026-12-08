# DataGrip 테이블 정의 이동 화면 후보

원본 DataGrip 2026.3의 [SQL 정의 이동 관찰](datagrip-schema-navigation-01610.md)은 테이블 이름의 Ctrl+클릭 뒤 중앙에 `departments (DDL) [RB Maria Page 01566]` 탭이 열리고, 첫 줄에 `-- auto-generated definition`, 아래 경로에 `Database > RB Maria Page 01566 > rocketbrain_fixture > tables > departments`가 보인다는 범위다. 다른 객체 종류와 편집기 설정에서의 제목·경로는 관찰하지 않았다.

`codex/dg-ddl-presentation-163` 소스 후보는 **관리형 SQL 콘솔의 테이블 정의**에 한해 해당 콘솔에 묶인 저장 프로필 이름을 받아 중앙 가상 문서 제목에 `<테이블> (DDL) [<프로필>]`을 사용한다. 문서 경로를 `Database/<프로필>/<스키마>/tables/<제목>`으로 구성하고, `-- auto-generated definition`을 첫 줄에 넣는다. 실제 `SHOW CREATE TABLE` 문장은 그 아래에 원형 그대로 유지하고, 선언 이동 선택 범위를 새 줄 위치로 옮긴다. SQL 문서 언어도 명시한다. 정의 조회의 연결·스키마·세션 무효화 검사는 기존 경로를 유지한다.

소스 시험 `node --test test/object-source.test.js test/sql-vscode.test.js`는 27/27 통과했고 `node scripts/build.js`가 성공했다. 소유 MySQL·MariaDB 서버를 띄우는 `test/managed-console-live.test.js`의 두 관리형 콘솔 시험도 2/2 통과했다. 이 시험은 선택 프로필 이름이 실제 콘솔의 정의 읽기 응답으로 전달되는 것을 검사한다. 원본과 Rocketbrain 설치본에서 같은 Ctrl+클릭을 누른 화면 비교는 하지 않았으므로 P0 동일 조건 수락은 늘리지 않는다.

같은 세션에서 프로필 이름이 바뀐 뒤 정의를 다시 열 때는 이전 이름의 가상 문서를 재사용하지 않는다. 집중 시험에서 기존 탭과 새 탭의 URI·제목 경로를 별도로 확인했다.

현재 가상 문서의 **마지막 경로 항목은 장식된 탭 제목**이므로 원본 경로의 마지막 `departments`와 정확히 같다고 주장하지 않는다. 고정 Code OSS 기반의 `src/vs/workbench/common/editor/textResourceEditorInput.ts`에는 이름을 분리해 다루는 `getName()`·`setName()` 경로가 있다. 다음 화면 작업에서는 일반적인 오브젝트 URI 끝 항목을 유지한 채 해당 편집기 입력의 탭 이름만 별도로 표시할 수 있는지 검토하고, 설치본의 탭·breadcrumb·SQL 첫 줄·선택 범위를 원본의 같은 입력과 비교해야 한다.

## 남은 동일 입력 수락

원본과 Rocketbrain 설치본에 **같은 프로필·서버·SQL·창 크기**를 준비한 뒤 다음 순서로 기록한다.

1. 테이블명에서 Ctrl 호버 밑줄과 같은 좌표의 Ctrl+클릭 대상을 확인한다.
2. 중앙 DDL 탭 제목, 첫 두 줄, 선택된 테이블 이름과 `Database > 프로필 > 스키마 > tables > 테이블` 경로를 비교한다.
3. 원래 SQL 콘솔로 돌아가면 입력과 커서가 유지되는지 확인한다.

이 쌍 검사는 **대기 중**이며 정식 P0 322개 관문의 수락 수는 0이다.
