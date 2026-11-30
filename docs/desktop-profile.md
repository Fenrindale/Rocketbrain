# Rocketbrain Desktop 작업 범위

Rocketbrain Desktop은 1.0.0 전까지 Java·Spring과 SQL의 기존 작업 흐름을 우선한다. Code OSS의 편집기, 브레이크포인트, 터미널, 파일과 Git 도구는 이 작업에 사용한다. 프로젝트 열기, Java Setup, DB 연결·실행·편집과 GitHub 업데이트는 앱에서 직접 접근한다. [0.5.0-preview.1 화면별 키맵](desktop-keymap.md)

| 영역 | Desktop 변경 |
| --- | --- |
| 호스트 기능 | 확장 검색·설치·확장 작성 도구, Code OSS 명령 팔레트와 전체 도구창 검색, 계정·설정 동기화, 채팅·에이전트, 호스트 전용 원격 메뉴의 기본 진입점을 제외한다. |
| 작업창 | 전용 시작 카드와 강조 장식을 걷어낸다. 파일 메뉴에서 프로젝트를 열고, 왼쪽 More Tools에서는 현재 모드의 도구창을 고른다. |
| 기본 단축키 | 두 IDE의 Windows 기본 키맵에서 대응 기능의 키 조합을 사용한다. 두 모드 공통으로 Shift 두 번은 Search Everywhere, Ctrl+Shift+A는 Find Action, Ctrl+Shift+N은 파일 찾기다. 사용자 지정 단축키 파일은 그대로 읽는다. |
| 별도 기능 | Rocketbrain의 AI·ACP·MCP, SQL 도우미, 전용 Context Actions·단축키 프로필·전체 도구 모드, 자동 샘플 DB와 `.rbsql`, 저장 비교의 배치 재실행, 다중 서버 스키마 조정은 Desktop에서 제외한다. |

DB 모드는 연결을 고르기 전에는 데이터 소스가 없는 상태로 시작한다. 저장 데이터 소스, 로컬 SQLite 파일, 일반 결과 비교, 복수 데이터 소스 조회와 단일 대상 스키마 비교·마이그레이션은 기존 작업에 해당한다. [DataGrip 교차 소스 쿼리](https://www.jetbrains.com/help/datagrip/cross-database-queries.html) · [DataGrip 결과 비교](https://www.jetbrains.com/help/datagrip/compare-data.html) · [DataGrip 스키마 비교](https://www.jetbrains.com/help/datagrip/schema-comparison-and-migration.html)

Java 편집기에서 Ctrl+클릭은 선언으로 이동하고 Ctrl+F12는 현재 파일 구조를 연다. Ctrl+N은 클래스 검색, Ctrl+Alt+Shift+N은 심볼 검색이다. 디버깅 중 F9로 실행을 재개한다. DB 모드에서 F4는 현재 초점을 둔 저장 데이터 소스의 SQL 콘솔이나 활성 카탈로그의 테이블 데이터를 연다. SQL 편집기에서 Ctrl+Enter로 실행하고 Ctrl+Alt+E로 실행 이력을 연다. 작업공간에서 이력 저장을 켜면 일반 SQL 콘솔의 성공한 읽기 전용 쿼리를 기록한다. 활성 스키마 트리에 초점이 있을 때 Ctrl+F5로 카탈로그를 새로고침한다. [IntelliJ Windows 키맵](https://www.jetbrains.com/help/idea/reference-keymap-win-default.html) · [DataGrip Windows 키맵](https://www.jetbrains.com/help/datagrip/reference-keymap-win-default.html) · [DataGrip 쿼리 실행](https://www.jetbrains.com/help/datagrip/run-a-query.html) · [Database Explorer](https://www.jetbrains.com/help/datagrip/database-explorer.html) · [데이터 소스 새로고침](https://www.jetbrains.com/help/datagrip/configuring-database-connections.html)

Desktop 설치 파일을 만들 때 프로필을 내장 확장과 작업창에 적용한다. Windows 설치본에서 실행한 입력과 라이브 DB 동작을 기록했다. [설치본 검증](desktop-profile-verification.json) · [216개 기능표](FEATURES.md)
