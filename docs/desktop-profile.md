# Rocketbrain Desktop 작업 범위

Rocketbrain Desktop 0.2.0-preview.3은 1.0.0 전까지 Java·Spring과 SQL의 기존 작업 흐름을 우선한다. Code OSS의 편집기, 브레이크포인트, 터미널, 파일과 Git 도구는 이 작업에 사용한다. 프로젝트 열기, Java Setup, DB 연결·실행·편집과 GitHub 업데이트는 앱에서 직접 접근한다.

| 영역 | Desktop 변경 |
| --- | --- |
| 호스트 기능 | 확장 검색·설치·확장 작성 도구, Code OSS 명령 팔레트와 전체 도구창 검색, 계정·설정 동기화, 채팅·에이전트, 호스트 전용 원격 메뉴의 기본 진입점을 제외한다. |
| 작업창 | 전용 시작 카드와 강조 장식을 걷어낸다. 파일 메뉴에서 프로젝트를 열고, 왼쪽 More Tools에서는 현재 모드의 도구창을 고른다. |
| 기본 단축키 | Code OSS의 일반 편집 입력과 IntelliJ·DataGrip 작업에 사용하는 단축키를 연결한다. 예를 들어 Java의 Ctrl+클릭·F9, SQL의 Ctrl+Enter를 사용한다. 사용자 지정 단축키 파일은 그대로 읽는다. |
| 별도 기능 | Rocketbrain의 AI·ACP·MCP, SQL 도우미, 전용 Context Actions·단축키 프로필·전체 도구 모드, 자동 샘플 DB와 `.rbsql`, 저장 비교의 배치 재실행, 다중 서버 스키마 조정은 Desktop에서 제외한다. |

DB 모드는 연결을 고르기 전에는 데이터 소스가 없는 상태로 시작한다. 저장 데이터 소스, 로컬 SQLite 파일, 일반 결과 비교, 복수 데이터 소스 조회와 단일 대상 스키마 비교·마이그레이션은 기존 작업에 해당한다. [DataGrip 교차 소스 쿼리](https://www.jetbrains.com/help/datagrip/cross-database-queries.html) · [DataGrip 결과 비교](https://www.jetbrains.com/help/datagrip/compare-data.html) · [DataGrip 스키마 비교](https://www.jetbrains.com/help/datagrip/schema-comparison-and-migration.html)

Desktop 설치 파일을 만들 때 프로필을 내장 확장과 작업창에 적용한다. 기존 VSIX 기능표와 이번 Desktop 범위는 [216개 기능표](FEATURES.md)에서 확인할 수 있다.
