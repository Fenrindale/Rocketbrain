# 공식 문서 역대조로 보완한 작업 흐름

0.70 추가 감사에서 Java `IDEA-015` 선언 이동의 독립 `IDEA-WF-DECLARATION-NAVIGATION-001` 흐름과 [화면 후보](workflow-screen-candidates-068.json)를 추가했다. 현재 총 작업 흐름은 184개이며, 아래 183개는 0.68 시점 기록이다. 프로젝트 분석의 취소 조건도 공식 문서에 맞춰 정정했다. 파일 스캔은 일시 정지·취소가 없고, 분석은 일시 정지·재개만 가능하며 취소할 수 없다.

2026-12-04. [IntelliJ 공식 주제 원장](idea-official-topic-classification-20261202.json)의 신규 후보 문서 206개와 [DataGrip 공식 주제 원장](datagrip-official-topic-census-20261202.json)의 신규 독립 흐름 문서 75개를 현재 작업 흐름에 역대조했다. 문서 수를 기능 수로 간주하지 않았다. 기존 IntelliJ 후보 124개와 DataGrip 대상 흐름 39개는 ID로 연결돼 있었지만, 아래 분기와 출처가 수용 조건에서 빠져 있었다.

| 보완 | 정식 작업 흐름 | 근거와 관찰 범위 |
| --- | --- | --- |
| Eclipse Workspace의 프로젝트·모듈 파일 위치·링크·테스트 소스·코드 스타일 선택 | `IDEA-WF-MODEL-IMPORT-001` | [Eclipse 가져오기](https://www.jetbrains.com/help/idea/2026.3/import-project-from-eclipse-page-1.html.md)의 세부 분기를 기존 일곱 관문에 추가 |
| NetBeans 폴더의 `.nbproject`/`build.xml` 보존과 Ant 플러그인 조건 | `IDEA-WF-LOCAL-OPEN-001` | [NetBeans 프로젝트](https://www.jetbrains.com/help/idea/2026.3/netbeans.html.md)의 조건을 기존 열기에 추가 |
| Cursor·Windsurf 설정 가져오기와 Show all 선택 | `BOTH-WF-FIRST-RUN-001`의 IntelliJ 분기 | [Cursor](https://www.jetbrains.com/help/idea/2026.3/migrate-from-cursor.html.md)·[Windsurf](https://www.jetbrains.com/help/idea/2026.3/migrate-from-windsurf.html.md) 소스·선택·취소·재시작 질문 추가 |
| GitLab 계정·조직 저장소 목록에서 복제 | `IDEA-WF-VCS-CLONE-001` | [GitLab 복제](https://www.jetbrains.com/help/idea/2026.3/clone-gitlab-project.html.md)를 직접 URL·GitHub Enterprise 경로와 구분 |
| 파일 스캔·프로젝트 분석·Processes·일시 정지·제외·준비 상태 | 신규 `IDEA-WF-PROJECT-ANALYSIS-001` | [프로젝트 분석](https://www.jetbrains.com/help/idea/2026.3/project-analysis.html.md)의 [화면 계약 후보](workflow-screen-candidates-068.json). 원본 위치·결과는 미관찰 |
| 사용자 JDBC JAR·Class·버전·추가 라이브러리 | 신규 `DG-WF-DRIVER-LIBRARIES-001` | [JDBC drivers](https://www.jetbrains.com/help/datagrip/2026.3/jdbc-drivers.html)와 [중앙 창](https://www.jetbrains.com/help/datagrip/2026.3/data-sources-and-drivers-dialog.html)의 Drivers 분기를 `P0-SCREEN-030`에 연결. 기본 기능표 `DG-004`·`DG-005`도 연결 |

DataGrip 신규 독립 흐름 문서 75개는 39개 고유 작업 흐름으로 이어진다. 해당 흐름 ID 자체의 누락은 없었다. 다만 16개 공식 URL이 기존 출처 목록에 빠져 있어 [DataGrip 주제 후보 원장](datagrip-p0-topic-triage-20261202.json)과 [화면 계열 후보](workflow-contract-candidates-067-datagrip.json)에 연결했다. TODO Pattern/Filter, 플러그인 CLI 설치, Help/DB 진단의 서로 다른 진입점, 언어별 Smart Keys, HTML/XML 구조 검색을 개별 분기로 나눴다. 공급자 51계열의 연결·탐색·쿼리·그리드 검증은 이 문서 주제 역대조와 별개다.

현재 분모는 기본 기능 216개, 작업 흐름 **183개**, 선택 P0 화면 **45개·315관문**이다. 작업 흐름 중 선택 화면 연결은 21개, 직접 소스 근거만 있는 것은 2개, 화면/소스 연결이 불확실한 것은 160개다. 앞선 [0.67 후보](workflow-contract-candidates-067.md)가 다룬 159개에 신규 IntelliJ 프로젝트 분석 한 개가 더해져 미정리 수가 늘었다. 새 DataGrip 드라이버 흐름은 기존 P0 화면 030에 연결했다. 원본·Rocketbrain 설치본의 같은 조건 입력 완료는 **0/315 화면 관문**, **0/357 공급자 연결 관문** 그대로다.

위 내용은 공식 문서와 기존 원장의 요구사항 감사다. 원본 IntelliJ·DataGrip의 화면과 Rocketbrain 설치본은 Windows 잠금 해제 알림 전이라 입력하지 않았다. 잠금 해제 뒤 Craft Anything CLI `--clean-room`으로 원본 메뉴·팝업·취소·오류·재시작을 기록하고, 같은 프로젝트·창 상태로 설치본을 비교한다. 사용자가 보고한 Java Ctrl+클릭 전면 실패와 GitHub Enterprise 가져오기를 첫 검사로 둔다.
