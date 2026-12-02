# DataGrip PostgreSQL 창 배치 소스 범위 (0.38.0 작업)

[Craft CLI 원본 입력 관찰](datagrip-postgresql-data-source-dialog-observation-20261203.md)과 [0.37.0 설치본 차이](datagrip-postgresql-dialog-visual-gap-20261203.md)를 기준으로 한 소스 변경이다. [0.38.0 격리 설치본](desktop-0380-package-verification-20261203.md)에서 아래의 제한된 진입·탭·URL only·취소를 눌러 확인했다. 원본과 동일 입력 비교는 아직 끝나지 않았다.

- 빈 Desktop Database Explorer에 PostgreSQL·MySQL 빠른 행과 `All Data Sources` 행을 놓았다. Microsoft SQL Server는 중앙 연결 어댑터가 없어 `Unavailable`로 표시하며 열리지 않는다. 저장된 데이터 소스가 있으면 빠른 행 대신 기존 탐색기 트리를 보여 준다. 기존 탐색기 컨트롤은 가리지 않는다. 빠른 PostgreSQL 행은 기존 중앙 창에 PostgreSQL 초안을 연다.
- `All Data Sources`는 기존 공급자 카탈로그를 Complete/Basic 그룹의 팝업으로 보여 준다. 중앙 어댑터가 있는 MySQL·MariaDB·PostgreSQL만 활성화하고, 다른 공급자는 `unavailable`로 보인다. Escape·바깥 클릭은 팝업을 닫고 초안을 만들지 않는다. 지원 공급자를 Enter/클릭하면 중앙 창을 연다.
- 중앙 창에 왼쪽 좁은 섹션 레일, 제목·도구·`Project Data Sources` 목록, 아래 항상 보이는 Problems를 배치했다. 상단에 Name 입력과 Color·Add comment, 탭 오른쪽에 Save as Template을 놓았다. PostgreSQL General은 Driver→Connection type→Host/Port→Authentication→User→Password/Save→Database→URL의 세로 행이다. Test Connection은 하단 왼쪽, OK·Cancel·Apply는 오른쪽이다.
- 이름·Host·Port·User·Database·Test·Apply·OK·Cancel은 기존 세션으로 동작한다. PostgreSQL `default`/`URL only`와 URL 필드는 새 세션의 `connectionType`/`jdbcUrl` 계약에 연결했다. URL only에서 Host·Port·Database는 URL에서 파생되어 직접 편집할 수 없다. 입력 URL은 완성된 단일 PostgreSQL endpoint로 Test/Apply 전에 검증한다. 기본 URL은 표시 전용이며 실제 연결의 TLS·schema 옵션은 별도로 적용된다.

아직 구현되지 않은 선택지는 비활성이다: PostgreSQL Color, Add comment, Save as Template, Driver 전환, 추가 Authentication 방식, 비밀번호 보관 `Forever`. PostgreSQL 초안 기본 Host는 현재 연결 안전 정책상 `127.0.0.1`이고 원본의 `localhost`와 다르다. 원본의 `<hidden>` 비밀번호 표시는 저장된 비밀정보를 뜻한다고 확인하지 않아 그대로 만들지 않았다. 원본 메뉴의 모든 공급자와 순서도 현재 카탈로그에 일치하지 않는다.

검증: `node --test test/database-explorer-context.test.js test/desktop-workbench.test.js` 112/112 통과, `node scripts/build.js` 통과, `git diff --check` 통과. 설치본 입력용 `test/postgresql-dialog-installed.cjs`에서 왼쪽 빠른 행 Enter, All Data Sources Enter/Escape, 다섯 탭, URL only 입력·파생값, Cancel 뒤 초안 폐기를 확인했다. 시험의 첫 키 실패는 제품 결함이 아니라 트리 행 대신 키보드 초점이 있는 트리 컨테이너를 대상으로 해야 하는 하네스 오류였다. 화면에서는 상단 Name·Color 라벨과 왼쪽 Problems 시작 위치를 수정해 최종 설치본에서 다시 확인했다. [설치본 기록](desktop-0380-package-verification-20261203.md).
