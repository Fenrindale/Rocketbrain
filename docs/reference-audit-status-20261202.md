# 원본 기능 전수조사 현황

2026-12-02 기준. 이 문서는 현재 조사 범위와 근거의 깊이를 구분한다. 여기의 문서 목차 수, 기존 기능표 행 수, 후보 수를 제품 완성률로 쓰지 않는다.

| 대상 | 조사한 범위 | 현재 확인 수준 |
| --- | ---: | --- |
| 이전 기능표 | IntelliJ IDEA 120행, DataGrip 96행 | 216행 모두 기존 소스·인용 근거와 대조. 원본과 같은 전체 작업 흐름을 설치본에서 검증한 행은 0개. |
| 공식 문서 목차 | IntelliJ IDEA 2026.3 문서 1,244개, DataGrip 2026.3 문서 557개 | 제목과 URL을 모두 1차 분류. IntelliJ는 고유 본문 606개를 선별 검토했고 638개는 제목 수준이다. DataGrip은 본문 전체 179개·도입부 213개·제목만 165개로 구분한다. |
| 원본 설치본 조작 | IntelliJ Clone Repository 진입·URL 입력·취소 등 3행의 일부, DataGrip 기능 클릭 0행 | 결과 화면과 오류·성공·재시작까지 완료된 원본 흐름은 0행. |
| 독립 흐름 후보 | IntelliJ 순신규 108작업군, DataGrip 28작업군 | 공식 문서 기반 후보. 기존 보충 요구·서로 다른 제품의 공통 동작과 중복을 제거한 뒤 수용 기준을 확정한다. |
| DataGrip 공급자 | [Complete Support 29종, Basic Support 22종](https://www.jetbrains.com/help/datagrip/managing-data-sources.html) | 51종 각각 연결·탐색·질의·그리드 4단계를 구분한다. Basic의 JDBC 메타데이터·SQL 2016 중심 수용 기준은 Complete와 다르다. MySQL/MariaDB의 과거 시험 범위도 전 기능 동등성으로 확장하지 않는다. |
| Windows 키맵 | 공식 Windows 요약표의 고유 할당 400개와 상세 문서의 표 밖 후보 최소 34개 | 0.28.1 설치본에서 같은 화면과 결과까지 다시 누른 항목은 0개. Settings의 전체 Keymap 수는 아직 확인하지 못했다. |

## 확인된 높은 우선순위 차이

- IntelliJ Home의 Clone Repository는 중앙 대화상자와 `Repository URL`·`GitHub`·`GitHub Enterprise`·`GitLab` 분기, 대상 폴더와 얕은 복제 입력을 제공한다. Rocketbrain 0.28.1의 같은 위치 버튼은 상단 Quick Pick을 연다. 실제 Enterprise 인증·복제의 성공 또는 실패는 아직 Rocketbrain 설치본에서 재현하지 않았다. [원본 관찰](idea-functional-inventory-20261202.md) · [설치본 비교](desktop-ui-parity-baseline-20261202.md)
- DataGrip 빈 화면의 Database Explorer와 중앙 시작 동선에는 여러 DBMS, 클라우드·데모 데이터베이스, 세션·도움말·둘러보기 버튼이 있다. Rocketbrain 0.28.1의 기본 화면에는 그 위치와 구성이 다르다. 원본 버튼을 눌렀을 때의 내부 화면은 아직 미관찰이다. [원본 목록](datagrip-functional-inventory-20261202.md) · [설치본 비교](desktop-ui-parity-baseline-20261202.md)
- Rocketbrain의 `Import Project…`는 로컬 폴더·빌드 파일을 받는 경로이며, Home의 `Clone`은 Code OSS `git.clone` 명령을 호출한다. 하나의 통합된 GitHub Enterprise → 복제 → 신뢰 → 프로젝트 모델·JDK → 준비 완료 흐름은 설치본에서 검증되지 않았다. [소스·근거 원장](functional-parity-ledger-20261202.md)

## 다음 판정 관문

1. 공식 문서의 제목만으로 연결한 항목은 본문에서 실제 진입점·대상·결과를 확인한다. IntelliJ의 제목 수준 638개와 DataGrip의 도입부·제목 단계 378개 중 사용자 조작 문서를 계속 검토한다.
2. Craft Anything CLI로 원본 메뉴·설정·대화창을 사용자 작업을 방해하지 않는 격리 상태에서 직접 누르고, 입력·취소·오류·성공 결과를 기록한다.
3. 요구사항 ID와 제품·플러그인·DBMS별 범위를 확정한 뒤 Rocketbrain의 같은 위치·동작을 구현하고 현재 설치본에서 다시 누른다. GitHub Enterprise 대형 프로젝트는 기존 CLI 인증으로 확보한 시험 사본을 사용 중이지만, Rocketbrain 자체 Clone UI 검증과 구분한다.

[완료 조건과 조사 순서](parity-goal-plan-20261202.md) · [기존 216행 원장](functional-parity-ledger-20261202.md) · [IntelliJ 공식 주제 분류](idea-official-topic-classification-20261202.md) · [IntelliJ View 설정 계약](idea-view-customization-20261202.md) · [DataGrip 공식 주제 분류](datagrip-functional-inventory-20261202.md) · [현재 키맵 재감사](keymap-current-audit-20261202.md) · [요약표 밖 키 조사](keymap-complete-scope-audit-20261202.md)

원장 간 ID·합계 일치는 `node scripts/check-reference-census.mjs`로 다시 확인한다.
