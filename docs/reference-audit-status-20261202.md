# 원본 기능 전수조사 현황

2026-12-03 기준. 이 문서는 현재 조사 범위와 근거의 깊이를 구분한다. 여기의 문서 목차 수, 기존 기능표 행 수, 후보 수를 제품 완성률로 쓰지 않는다.

| 대상 | 조사한 범위 | 현재 확인 수준 |
| --- | ---: | --- |
| 이전 기능표 | IntelliJ IDEA 120행, DataGrip 96행 | 216행 모두 기존 소스·인용 근거와 대조. 원본과 같은 전체 작업 흐름을 설치본에서 검증한 행은 0개. |
| 공식 문서 목차 | IntelliJ IDEA 2026.3 문서 1,244개, DataGrip 2026.3 문서 557개 | IntelliJ 1,244개와 DataGrip 557개의 공식 본문·SHA를 모두 확보해 1차 선별했다. 이 수치는 원본 제품의 모든 메뉴·팝업·입력 결과를 직접 확인한 수가 아니다. |
| 원본 설치본 조작 | IntelliJ Clone Repository 일부·단일 POM 신뢰 창·Settings 세 페이지와 변경 없는 Cancel, DataGrip PostgreSQL 데이터 소스 창·공급자 메뉴의 제한적 입력, 소유 MySQL 연결에서 DB 탐색기 키 4개 입력 | DB 탐색기 키의 원본 결과만 확인했다. 오류·성공·재시작까지 원본과 Rocketbrain이 같은 조건으로 완료한 관문은 0개. |
| 독립 흐름 후보 | 보충 15작업군, IntelliJ 순신규 124작업군, DataGrip 42작업군 | 공식 문서 기반 181개 작업군에 수용 기준을 적었다. 원본 설치본과의 전체 흐름 검증을 뜻하지 않는다. |
| DataGrip 공급자 | 공식 [Complete 계열 29종, Basic 22종](https://www.jetbrains.com/help/datagrip/2026.3/managing-data-sources.html); 원본 Complete 메뉴 31행·`Other` 23행 | 51개 계열의 연결·탐색·질의·그리드 적용성과 직접 메뉴 진입을 별도로 추적한다. [메뉴 오버레이](datagrip-provider-menu-overlay-20261203.json)의 Amazon Aurora MySQL·Azure Synapse Analytics는 클라우드 진입 변형이고 `Couchbase Server`는 공식 `Couchbase Query Service`의 별칭 후보로 남겼다. `Other`의 InfluxDB는 메뉴에 보였으나 공급자 기능은 미확인이다. Complete도 모든 단계 지원을 뜻하지 않는다. Basic은 JDBC 메타데이터·SQL 2016 중심 계약이며 MySQL/MariaDB의 과거 시험 범위도 전 기능 동등성으로 확장하지 않는다. |
| Windows 키맵 | 공식 Windows 요약표의 고유 할당 400개와 상세 문서의 표 밖 후보 최소 34개 | 표 밖 DataGrip 후보 4개(KX-D-001·002·006·012)는 원본 설치본에서 직접 눌렀다. 현재 Rocketbrain 설치본에서 같은 화면과 결과까지 다시 누른 전체 집계는 미확정이며, 원본과의 동일 조건 완료는 0개다. Settings의 전체 Keymap 수는 아직 확인하지 못했다. |
| 통합 요구사항 원장 | 기존 기능 주제 216개, 독립 워크플로 그룹 181개, 선택된 P0 화면 계약 30개 | ID와 원본 문서 근거를 분리했다. 기존 기능 216개·보충 흐름 15개에 공식 문서 기반 상세 7관문 계약을 작성했다. 현재 원본·Rocketbrain 동일 조건 완료 0관문. |

## 확인된 높은 우선순위 차이

- IntelliJ Home의 Clone Repository는 중앙 대화상자와 `Repository URL`·`GitHub`·`GitHub Enterprise`·`GitLab` 분기, 대상 폴더와 얕은 복제 입력을 제공한다. Rocketbrain 0.28.1의 같은 위치 버튼은 상단 Quick Pick을 열었다. 0.40.0 설치본의 Repository URL 경로에서는 권한 있는 Enterprise 저장소 복제·신뢰·Java 모델 인식이 통과했다. Enterprise 계정 탭 인증과 원본 IntelliJ의 동일 입력 대조는 아직 없다. [원본 관찰](idea-functional-inventory-20261202.md) · [0.40.0 설치 검사](desktop-0400-package-verification-20261203.md)
- IntelliJ 신규 P0 후보 14개와 기존 Enterprise 복제·View 하위 흐름 2개에 진입·조건·팝업·취소·오류·성공·재시작 수용 기준을 각각 적었다. 원본의 전체 작업 흐름 또는 Rocketbrain 동등성이 완료된 항목은 0개다. [P0 수용 기준](idea-p0-acceptance-20261202.md)
- IntelliJ 신규 P1 후보 53개도 같은 7개 수용 기준으로 분리했다. 공식 본문 근거와 미확인 설치본 결과를 구분했다. [P1 앞쪽 26개](idea-p1-acceptance-a-20261202.md) · [P1 뒤쪽 27개](idea-p1-acceptance-b-20261202.md)
- IntelliJ 신규 P2 후보 64개와 P3 후보 3개까지 포함해 공식 신규 후보 기록 134개 모두에 7개 수용 기준을 연결했다. 중복을 합친 순신규 작업군 124개와 원본 설치본 동등성 0건은 그대로다. [P2 앞쪽 32개](idea-p2-acceptance-a-20261202.md) · [P2 뒤쪽 32개·P3 3개](idea-p2-acceptance-b-20261202.md)
- IDEA-015 Java Ctrl+클릭은 0.28.1 격리 표본에서 작동했지만 사용자의 실제 환경에서는 모든 메서드가 반응하지 않는다는 보고가 있다. 실제 환경의 실패 원인과 해결은 미확인이다. [격리 시험 범위](java-ctrl-click-0281-installed-verification-20261202.md) · [행별 미해결 보고](idea-functional-inventory-20261202.json)
- 가져오기에서 Java 탐색까지 공식 문서와 소스 근거를 연결한 12개 필수 분기를 따로 기록했다. Enterprise 계정·직접 URL, 폴더/빌드 파일, 신뢰·첫 동기화, Ctrl+호버·클릭과 실패 복구를 포함하며, 양쪽 설치본에서 같은 조건으로 끝낸 분기는 0개다. [연속 검수표](idea-import-navigation-journey-audit-20261203.md)
- 첫 Desktop 0.34.0 후보의 DB 콘솔 저장소 시작 오류는 Java 기능 등록 이전에 확장 활성화를 중단했다. 수정 패키지에서는 이 오류가 시작 로그에 재현되지 않았다. Java 자체 저장소 경로와 DB 실패시 Java 등록을 유지하는 소스를 보완했고, 0.40.0 최종 설치본의 합성 Maven 표본에서 Ctrl+클릭·뒤로 가기를 다시 눌렀다. 다른 Java 참조와 사용자 환경의 원인은 여전히 미판정이다. [패키지 점검](desktop-0340-package-verification-20261203.md) · [0.40.0 설치 검사](desktop-0400-package-verification-20261203.md)
- Enterprise 복제 후 큰 모노레포 루트를 열 때 Java 사전 검색 한도에 걸릴 수 있는 소스 결함을 고쳐 일반 폴더 열기와 후속 빌드 파일 가져오기로 넘겼다. 이는 사용자 Enterprise 인증 실패 원인의 확정이나 설치본 UI 검증을 뜻하지 않는다. [가져오기 감사](idea-enterprise-clone-import-audit-20261203.md)
- DataGrip 빈 화면의 Database Explorer와 중앙 시작 동선에는 여러 DBMS, 클라우드·데모 데이터베이스, 세션·도움말·둘러보기 버튼이 있다. Rocketbrain 0.28.1의 기본 화면에는 그 위치와 구성이 다르다. 원본 버튼을 눌렀을 때의 내부 화면은 아직 미관찰이다. [원본 목록](datagrip-functional-inventory-20261202.md) · [설치본 비교](desktop-ui-parity-baseline-20261202.md)
- 0.28.1 기준 Rocketbrain의 DataGrip 경로는 중앙 `New Data Source` 한 버튼, 7개 연결 선택지, TreeView 탐색기, SQL 편집기와 하단 결과 웹뷰로 나뉘었다. 이후 중앙 설정 창을 추가했지만 원본의 같은 버튼 위치와 데이터 소스 설정·결과·셀 메뉴·View 전환 결과는 설치본에서 다시 판정해야 한다. [주요 화면 정적 대조](datagrip-ui-route-audit-20261202.md)
- 이전의 정적 대조에서는 Home `Open`이 Java 모델 검토로 이어지지 않았고 `Import Project…` 반환값을 호출부가 소비하지 않았다. 이후 소스에는 Import 대기 상태의 저장·자동 재개와 중앙 Clone 창이 추가됐고, Home·프로젝트 위젯·File의 Java `Open`도 빌드 파일/폴더 선택에 연결됐다. 0.40.0 설치본에서 실제 Enterprise 복제와 JDT 모델 인식은 확인했으나 원본과 동일 조건의 전체 흐름 시험은 미완료다. [이전 경로 대조](idea-import-route-audit-20261202.md) · [0.40.0 설치 검사](desktop-0400-package-verification-20261203.md)
- Clone·Import 단절을 잇는 소스와 시험을 추가했다. 중앙 Clone 창, 서버별 인증, 실제 Git 복제, 신뢰 상태 확인과 창 전환 뒤 Java 가져오기 재개까지 연결했다. 0.40.0 설치본에서는 비공개 Enterprise 저장소 복제 뒤 프로젝트 16개·소스 루트 44개를 JDT에서 확인했다. Enterprise 계정 탭과 원본 IntelliJ의 동일 경로는 미검증이다. [구현 범위](clone-import-source-round-20261202.md) · [설치본 결과](desktop-0400-package-verification-20261203.md)
- Java·Kotlin·빈 프로젝트 New Project 중앙 마법사를 Home·File·Project 진입에 연결했다. 생성·취소·신뢰·열기 경로의 소스 테스트는 통과했으나 원본 마법사와 새 설치본의 직접 조작은 미검증이다. [New Project 소스 범위](new-project-source-round-20261202.md)
- 선택된 핵심 화면 30개를 각 7개 관문, 총 210개 판정 지점으로 나눠 Settings/Plugins, Find Usages, Refactor Preview, Java 편집·프로젝트 가져오기·신뢰·Enterprise Clone, 빌드·디버그, Git·테스트, SQL Console·결과 그리드·중앙 DB 설정 등의 UI 차이를 기록했다. 같은 흐름을 원본과 현재 설치본에서 끝까지 비교한 관문은 0개다. [첫 5개와 공급자 범위](p0-screen-contracts-provider-audit-20261202.md) · [2차](p0-screen-contracts-round2-20261202.md) · [3차](p0-screen-contracts-round3-20261202.md) · [4차](p0-screen-contracts-round4-20261202.md) · [5차](p0-screen-contracts-round5-20261202.md) · [6차](p0-screen-contracts-round6-20261203.md)
- [P0 소스 경로 감사](p0-source-gap-audit-20261202.json)에서는 25개 화면 중 13개를 주요 경로가 있는 제한적 구현, 12개를 부분 구현으로 분류했다. 이 상태는 정적 소스 판정이며 원본과의 UI 동등성이나 설치본 조작 완료를 뜻하지 않는다.
- DataGrip의 다음 P0 화면은 `Data Sources and Drivers` 창이다. 현재 연결 선택 입력은 공급자별로 여러 간이 폼과 Quick Pick으로 갈라져 있다. 원본 공식 문서의 좌측 목록·우측 탭·하단 Test/Apply/OK 및 비밀번호 저장 범위를 [새 요구사항](datagrip-datasource-dialog-contract-20261202.md)으로 분리했다. 원본 대화창 내부 클릭은 아직 미관찰이다.
- Data Sources and Drivers의 초안·Test·Apply·OK·Cancel 백엔드 상태 모델을 연결했다. 이 모델에 연결된 중앙 UI는 다음 회차에 추가했으며, 51종 공식 공급자 가운데 이 모델로 저장·시험할 수 있는 어댑터는 MySQL·MariaDB뿐이다. [백엔드 검증 범위](data-source-dialog-model-round-20261202.md)
- Data Sources and Drivers 중앙 창을 Home·File·Database Explorer에서 열고 좌측 소스/드라이버·우측 설정 탭·하단 Test/Apply/OK를 연결했다. 새 설치본의 직접 클릭은 미검증이며 고급 연결 옵션과 49종 어댑터는 남았다. [중앙 창 소스 범위](data-source-dialog-ui-round-20261202.md)
- IntelliJ Run/Debug Configurations의 영구 Application 구성 모델과 상단 위젯·Run 메뉴의 중앙 대화창을 연결했다. `Alt+Shift+F10` 선택 팝업의 `0`과 대화창의 `Alt+Insert`도 소스 검사로 확인했다. 원본·현재 설치본 대조는 미검증이다. [모델 범위](run-config-dialog-model-round-20261202.md) · [중앙 화면](run-config-dialog-ui-round-20261202.md)
- GitHub Enterprise URL 직접 입력은 계정 목록 선택 없이 Git 자격 증명 또는 SSH 복제로 이어지게 했다. 실제 Enterprise 원격의 새 복제와 설치본 UI 입력은 미검증이다. [변경 범위](enterprise-import-direct-url-round-20261202.md)
- Database Output은 Output·Result·Query Plan을 같은 헤더에 두고 client 메뉴에서 세션 관리로 들어간다. 모의 계획을 사용한 DOM 검사는 통과했으나 설치본과 원본의 SQL 결과 화면 대조는 미검증이다. [화면 연결](database-output-ui-round-20261202.md)
- 12월 1일 사용자 로그의 한 세션에서 확장 활성화가 디버거 등록 오류로 중단된 기록을 찾았다. 해당 세션에서는 정의 공급자도 등록되지 않았을 수 있다. 로그 당시 설치본의 manifest를 보존하지 못해 현재 신고 원인으로 단정하지 않는다. Java 재시도와 디버거 선언 회귀 검사도 추가했다. [활성화 조사](java-navigation-activation-audit-20261202.md)
- [요구사항 전수 원장](requirements-coverage-ledger-20261202.md)은 기존 216개, 신규·보충 워크플로 181개, 선택된 P0 화면 30개와 공급자 51종×4단계를 서로 다른 단위로 보존한다. 공급자별 연결 일곱 관문은 51종×7칸으로 등록했으나 필드·오류·보존까지 완전히 지정된 계약은 아직 0개다. 현재 설치본 관찰은 [증거 오버레이](requirements-observations-20261202.json)에 따로 기록하며, 양쪽 동일 조건 완료 관문은 0개다.
- IntelliJ의 View 상태 전환 10개와 DataGrip의 DG-095 상태 15개를 메뉴·설정·재시작 관문으로 나눴다. Rocketbrain 소스에는 일부 토글과 레이아웃 저장 명령이 있으나, 세 가지 Main Menu 배치와 도구창별 모드·크기 등의 원본 결과는 아직 대조되지 않았다. [현재 진입 경로 정적 대조](view-customization-route-audit-20261202.md)
- IntelliJ 합성 프로젝트의 잠금 해제 뒤 Craft CLI로 톱니 메뉴의 `Settings…` 행을 눌러 Appearance·Keymap·Editor > General > Appearance와 값 변경 없는 Cancel 결과를 직접 확인했다. `Ctrl+Alt+S` 키 작동, Editor Tabs, View Mode 내부, Apply·재시작은 아직 미관찰이다. [입력·화면 증거](idea-settings-cli-observation-20261203.md)
- DataGrip 상세 문서는 `Ctrl+Alt+Shift+F`에 Database Explorer의 전체 검색, 데이터 그리드의 WHERE/ORDER BY 필터 표시, 같은 그리드의 Full-Text Search를 각각 적는다. 그리드 안의 두 설명이 어떤 상태에서 갈리는지는 문서만으로 확정되지 않는다. 현재 Rocketbrain `desktop/keyboard-defaults.cjs`는 데이터베이스 작업공간에서 이 키를 전체 검색 명령 하나에 연결한다. [키맵 후속 조사](keymap-scope-followup-20261202.md)
- 원본 DataGrip의 DB 탐색기에서 소유 MySQL 연결을 선택하고 KX-D-001·002·006·012를 직접 눌렀다. DDL 복사는 테이블·소스에서, DDL 콘솔은 테이블에서, Force Refresh는 새 외부 테이블의 재탐색에서, 소스 복제는 Cancel·Apply 결과까지 확인했다. 소스 선택의 DDL 콘솔은 화면 변화가 없었고 Rocketbrain 설치본과의 동일 조건 비교는 남아 있다. [원본 입력 기록](datagrip-db-keys-cli-observation-20261203.md)
- 12월 2일 Craft Anything CLI 0.6.1 점검 당시에는 원본 프로그램 프로세스가 없고 Windows가 잠겨 새 원본 클릭은 0건이었다. 이후 원본 DataGrip의 Complete 31행·Other 23행과 MySQL·MariaDB 기본 연결창을 직접 관찰했다. [당시 CLI 점검](craft-cli-observation-20261202.md) · [새 메뉴 관찰](datagrip-other-submenu-cli-observation-20261203.md) · [기본 연결창](datagrip-mysql-mariadb-default-dialog-cli-observation-20261203.md)

## 다음 판정 관문

1. 두 제품의 공식 본문 선별 판정에서 기능별 진입점·대상·결과와 제품·플러그인 조건을 수용 기준으로 세분화한다. 문서에서 모호한 분기는 원본 설치본으로 확인한다.
2. Craft Anything CLI로 원본 메뉴·설정·대화창을 사용자 작업을 방해하지 않는 격리 상태에서 직접 누르고, 입력·취소·오류·성공 결과를 기록한다.
3. 요구사항 ID와 제품·플러그인·DBMS별 범위를 확정한 뒤 Rocketbrain의 같은 위치·동작을 구현하고 현재 설치본에서 다시 누른다. GitHub Enterprise 대형 프로젝트는 권한 있는 비공개 원격을 Rocketbrain Clone UI에서 얕게 복제해 Java 모델 인식까지 확인했다. 원본 제품의 같은 흐름과는 별도 판정한다.

[완료 조건과 조사 순서](parity-goal-plan-20261202.md) · [기존 216행 원장](functional-parity-ledger-20261202.md) · [IntelliJ 공식 주제 분류](idea-official-topic-classification-20261202.md) · [IntelliJ View 설정 계약](idea-view-customization-20261202.md) · [DataGrip 공식 주제 분류](datagrip-functional-inventory-20261202.md) · [현재 키맵 재감사](keymap-current-audit-20261202.md) · [요약표 밖 키 조사](keymap-complete-scope-audit-20261202.md)

원장 간 ID·합계 일치는 `node scripts/check-reference-census.mjs`로, P0 소스 경로·심벌의 존재와 상태 분류는 `node scripts/check-p0-source-gap-audit.mjs`로 다시 확인한다. 두 검사는 설치본 UI 조작을 대신하지 않는다.
