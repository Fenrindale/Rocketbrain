# IntelliJ IDEA·DataGrip 동등성 목표와 조사 순서

2026-12-02에 사용자가 요청한 목표는 Code OSS를 기반으로 한 Rocketbrain에서 설치된 IntelliJ IDEA 2026.3과 DataGrip 2026.3의 화면 배치, 메뉴·버튼·키, 설정, 팝업, 작업 결과를 같은 흐름으로 제공하는 것이다. Rocketbrain 고유 화면과 작업 방식은 이 기준을 먼저 충족한 뒤 검토한다.

2026-12-03 현황: [요구사항 전수 원장](requirements-coverage-ledger-20261202.md)은 기존 기능 216개·독립 작업 흐름 181개·우선 화면 30개로 구성된 **서로 다른 종류의 427항목**을 추적한다. 우선 화면의 210관문 중 원본·Rocketbrain 설치본을 같은 조건으로 끝까지 비교한 관문은 0개다. 별도의 DB 공급자 51종×4단계 적용성 204칸 가운데 66칸은 미확정이다. [공급자별 연결 계약 51개](datagrip-provider-connection-contracts-20261203.json)와 수용 관문 357칸을 등록했지만 개별 필드·오류·보존까지 완전히 문서화한 계약은 0개이며 같은 조건 검증도 0칸이다. 이 수치로 제품 전체 완성률을 계산하지 않는다. 0.40.0의 [격리 설치 검증](desktop-0400-package-verification-20261203.md)은 Enterprise 저장소 복제 뒤 Java 모델 인식, 합성 Maven 표본의 Ctrl+클릭, DataGrip 메뉴 및 MySQL·MariaDB 설정창·실서버 경로를 각각 확인했다. 다음은 원본에서 같은 입력·결과와 공급자별 분기를 대조하는 것이다.

공식 DB 계열 51개는 설치 UI 메뉴 행 수가 아니다. 원본 DataGrip의 [메뉴 오버레이](datagrip-provider-menu-overlay-20261203.json)는 Complete 31행과 `Other`의 Basic Support 23행을 직접 본 순서로 기록한다. 공식 Complete 29계열에 클라우드 진입 변형 2개가 있고, `Couchbase Server` 이름의 관계는 미확정이다. 공식 Basic 22계열 밖의 `InfluxDB`는 메뉴 행으로만 확인했다. 각 행의 연결창·결과는 별도 관찰 대상이다.

원본 MySQL·MariaDB의 [기본 연결창](datagrip-mysql-mariadb-default-dialog-cli-observation-20261203.md)은 Driver·Connection type·Authentication·Save·URL과 하단 버튼 배치를 직접 관찰했다. 목록 선택 결과·취소·Test/Apply와 서버 접속 결과는 미관찰이다.

## 현재 기준선

- 기존 기능표 216행은 주요 작업 주제다. 각 행의 `implemented`는 과거에 제한된 범위가 구현됐다는 기록이며, 현재 Desktop 설치본의 원본 제품 동등성 판정이 아니다. [현재 코드·근거 원장](functional-parity-ledger-20261202.md)
- 원본 IntelliJ와 DataGrip에서 일부 진입·팝업·취소 입력을 직접 확인했다. DataGrip의 공급자 메뉴 31행 순서도 확인했으나 연결 성공까지 완주한 공급자별 흐름은 0개다. 전체 동등성 판정은 두 제품 모두 0개다. [IntelliJ 원장](idea-functional-inventory-20261202.md) · [DataGrip 원장](datagrip-functional-inventory-20261202.md)
- 기존 216행 밖에서 첫 원본 대조로 IntelliJ 7개와 DataGrip 20개의 gap 묶음을 기록했다. 공식 문서 목차·본문을 더 검토해 IntelliJ 순신규 124개와 DataGrip 42개의 작업 후보 그룹을 추가로 분류했다. 서로 중복되거나 제품·플러그인 조건이 다른 항목이 있어 이 합계를 곧바로 새 총 기능 수로 쓰지 않는다.
- IntelliJ 공식 신규 후보 기록 134개와 DataGrip 신규 후보 42개에는 각각 진입점·활성 조건·팝업·취소·오류·성공·재시작의 7개 수용 칸을 만들었다. 원본 설치본에서 확인하지 못한 결과는 미확인으로 남겼다. [IntelliJ P0](idea-p0-acceptance-20261202.md) · [P1 A](idea-p1-acceptance-a-20261202.md) · [P1 B](idea-p1-acceptance-b-20261202.md) · [P2 A](idea-p2-acceptance-a-20261202.md) · [P2/P3 B](idea-p2-acceptance-b-20261202.md) · [DataGrip 후보](datagrip-p0-topic-triage-20261202.json)
- 공식 IntelliJ 2026.3 문서 목차는 27개 분류에 1,244개 주제를 제공한다. 기존 IDEA 120행의 대표 출처가 이 목차에서 직접 가리키는 문서는 87개다. 문서 주제 수는 기능 수나 직접 관찰 수가 아니다. [문서 목차 대조](idea-official-index-audit-20261202.json)
- DataGrip 2026.3 공식 도움말 사이트맵에는 557개 문서가 있고, 기존 DG 96행 중 91행의 대표 문서가 버전 고정 도움말과 연결된다. 공식 [Data sources](https://www.jetbrains.com/help/datagrip/2026.3/managing-data-sources.html)는 Complete Support 29종과 Basic Support 22종을 나눈다. 51종의 연결·탐색·질의·그리드 단계를 각각 적용 가능한 기능과 제한으로 판정한다. Complete 등급도 모든 공급자의 그리드 편집을 뜻하지 않는다. [우선 7종 연결 분기](datagrip-p0-connection-branches-20261203.md)는 공식 문서 근거이며 원본 화면·설치본 대조와 구분한다.

## 조사와 요구사항 확정

1. **원본 화면:** 격리된 IntelliJ와 DataGrip에서 Home, 메뉴, 도구창, 상황 메뉴, Settings, 팝업을 상태별로 관찰한다. 각 기능은 시작 위치·활성 조건·입력값·취소·오류·성공·초점/재시작의 7개 지점을 기록한다. Craft Anything CLI의 화면·접근성 기록과 대상 PID/창을 확인한 입력만 직접 관찰로 인정한다.
2. **문서 대조:** 원본 화면에서 볼 수 없던 분기와 플러그인/에디션 조건은 공식 2026.3 문서로 요구사항 후보를 작성한다. 제목·URL 분류는 탐색용이며, 본문에서 진입점·대상·결과를 읽기 전에는 요구사항 확정 근거로 쓰지 않는다. 직접 관찰, 공식 문서, Rocketbrain 소스 추론, 설치본 실행 결과를 다른 칸에 둔다. 원본 화면 미관찰을 완료로 바꾸지 않는다.
3. **누락 항목 정리:** 216행에 포함되지 않은 흐름을 독립 요구사항으로 분리하고 중복을 제거한다. GitHub Enterprise는 일반 Git URL 복제와 Enterprise 계정·서버 로그인, 복제 후 신뢰·프로젝트 모델·JDK·Gradle 동기화를 각각 판정한다. DataGrip은 DBMS별 연결부터 그리드 편집·커밋까지를 별도 판정한다.
4. **키맵:** 공식 Windows 요약표에서 중복을 제거한 400개의 키 자체, 포커스·활성 조건, 호출 명령, 열리는 화면과 결과를 현재 설치본에서 대조한다. 상세 문서에서 요약표 밖 후보 최소 34개를 찾았으며, Settings의 전체 Keymap 수는 아직 미확인이다. 과거 빌드에서 누른 기록은 현재 빌드의 검증으로 이월하지 않는다. 종전 보충 입력 33개도 중복을 대조한다.

## 구현과 검증 순서

요구사항의 진입 위치와 결과가 정해진 뒤 Rocketbrain의 누락 경로를 구현한다. 먼저 프로젝트 열기·생성·Git/GitHub Enterprise 복제부터 실제 Java 프로젝트 준비 완료까지, 다음으로 Java 일상 흐름과 DataGrip의 연결·SQL·결과·편집·트랜잭션 흐름, 이어서 남은 도구창·설정·팝업·DBMS별 흐름을 진행한다. 버튼이나 명령 등록만으로 해당 기능을 완료 처리하지 않는다.

대형 Java 검증 프로젝트는 권한이 있는 GitHub Enterprise 저장소를 D 드라이브의 격리 시험 경로로 복제해 사용한다. 자격 증명, 개인·회사 소스와 원시 로그는 공개 저장소·화면 증거·릴리스에 넣지 않는다. 원본 프로젝트를 수정하지 않고 시험 사본에서 Clone → Trust/Open → 모델 선택 → Gradle/JDT 준비 → 탐색·편집·실행 결과를 설치본으로 검증한다. MySQL·MariaDB와 다른 DBMS는 각각 실제 서버 또는 안전한 시험 환경에서 별도 기록한다.

## 완료 판정

각 요구사항에 원본의 직접 관찰 또는 명시적인 공식 문서 계약, Rocketbrain의 같은 위치·상태·결과, 현재 설치본의 성공·취소·오류 검증이 연결돼야 완료로 판정한다. 서로 다른 DBMS, 프로젝트 종류, 키 입력 포커스는 각각 범위를 표시한다. 전체 진행률은 이 판정을 충족한 고정 요구사항 집합으로만 계산한다. 이전 216행의 구현 표시와 400개 키 연결 표시를 제품 완성률로 사용하지 않는다.
