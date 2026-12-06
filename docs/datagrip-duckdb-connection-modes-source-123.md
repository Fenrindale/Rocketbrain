# DuckDB 연결 방식 소스 검증

2026-12-06. [DataGrip 2026.3 DuckDB 안내](https://www.jetbrains.com/help/datagrip/duckdb.html)는 **default**, **In-memory**, **URL only**를 Data Sources and Drivers의 연결 방식으로 제시한다. [DuckDB CLI 안내](https://duckdb.org/docs/current/clients/cli/overview)는 기존 파일 경로와 `:memory:` 데이터베이스를 구분한다.

Rocketbrain의 중앙 Data Sources 창에서 세 선택지를 전환할 수 있다. default는 기존 로컬 DuckDB 파일을 읽고, In-memory는 빈 메모리 데이터베이스의 읽기 전용 조회를 제공한다. URL only는 `jdbc:duckdb:<절대 로컬 파일 경로>`와 `jdbc:duckdb:`만 받아 같은 로컬 CLI 경로에 연결한다. 다른 URL 옵션·원격 주소는 거절한다. 메모리 조회는 각각 독립된 빈 세션이며 쿼리 사이에 테이블을 유지하거나 데이터를 쓰지 않는다. 모드별 입력 필드와 오류를 분리했고 저장된 프로필의 개정 번호 검사를 유지했다.

공식 DuckDB CLI 1.5.6 Windows x64 배포물의 GitHub SHA-256 digest를 확인한 뒤, 중앙 창의 Test·Apply·다시 열기 및 메모리·URL 조회 시험 **6/6**을 실행했다. 메모리 모드에서 파일 접근과 쓰기 SQL을 거절하는 것도 확인했다. Workbench 창의 세 선택지·입력 필드 전환 시험 **2/2**, 확장 빌드가 통과했다.

DataGrip의 쓰기 가능한 지속 메모리 세션, 임의 JDBC URL 그대로 연결, 드라이버 선택·다운로드, 원본과 설치본의 같은 입력 비교는 이 소스 작업의 결과에 포함되지 않는다. 원본·Rocketbrain 설치본 화면 조작은 Windows 잠금 해제 통보 전이라 수행하지 않았다.
