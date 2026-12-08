# Desktop 0.163.0 소스 후보

2026-12-08. 이 후보는 0.162.0 이후의 DataGrip 테이블 정의 이동 화면과 고정 Code OSS 소스 빌드 경로를 통합한다. Windows 설치 파일은 아직 만들거나 설치하지 않았고, 릴리스도 게시하지 않았다.

관리형 SQL 콘솔에서 테이블명을 Ctrl+클릭하면 해당 프로필 서버의 DDL을 읽어 가상 SQL 문서를 연다. 문서의 경로 끝은 테이블명으로 유지하고, Code OSS 편집기 제목 패치는 탭에 `<테이블> (DDL) [<프로필>]`을 표시한다. 첫 줄은 관찰된 `-- auto-generated definition`이고 그 아래에 서버가 돌려준 DDL을 원형 그대로 둔다. 같은 이름의 다른 세션은 URI fragment로 구분하고, 프로필 이름을 바꾼 뒤에는 이전 제목을 재사용하지 않는다. [원본의 관찰 범위](datagrip-schema-navigation-01610.md)와 [소스 계약](db-ddl-tab-label-source-contract-163.md)은 별도로 기록했다.

소스 단위의 정의 이동 시험 27개, Code OSS 제목·URI·소스 변경 시험 5개, 확장 빌드와 216행 기능표 감사가 통과했다. 관리형 MySQL·MariaDB 콘솔의 프로필 이름 전달은 각 엔진의 소유 시험 서버에서도 통과했다. 이 결과는 원본 DataGrip과 설치본의 화면·입력 동등성을 증명하지 않는다. P0 동일 입력 수락은 0/322로 유지한다.

다음 관문은 소스 빌드 Windows 설치 파일을 만들어 격리 설치한 뒤, 같은 공개 스키마·프로필·SQL·창 크기에서 DataGrip과 Rocketbrain의 Ctrl 호버, 클릭, DDL 탭 제목, 첫 두 줄, 테이블 선택 및 Database 경로를 Craft Anything CLI로 대조하는 것이다. Java의 첫 Ctrl+클릭과 Enterprise 가져오기 완주도 별도 관문이다. 기존 대형 Enterprise 시험 사본은 [누락 모듈이 있는 불완전한 빌드](enterprise-gradle-fixture-limit-162.md)이므로 그 오류를 Rocketbrain 결함으로 집계하지 않는다.
