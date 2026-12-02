# IntelliJ IDEA 2026.3 공식 목차 판정

2026-12-02 기준 [공식 목차](https://www.jetbrains.com/help/idea/2026.3/llms.txt)의 27개 대분류, **1,244개 URL**을 모두 제목으로 1차 분류했다. 이후 미판정 255개, 잠정 매핑 338개, View·도구창 18개, 우선 비 UI 145개의 공식 본문을 확인해 **751개**를 본문 수준으로 선별했다. 문서 페이지 수는 기능 수가 아니다. [URL별 판정 JSON](idea-official-topic-classification-20261202.json), [255개 판정](idea-official-body-review-20261202.json), [338개 판정](idea-official-provisional-body-review-20261202.json), [View 판정](idea-view-customization-20261202.json), [우선 145개 판정](idea-priority-residual-body-review-20261202.json)에 근거와 불확실성을 남겼다.

| 판정 | 문서 수 | 의미 |
| --- | ---: | --- |
| 기존 IDEA/DataGrip 행 | 426 | 기존 작업 범위와 연결. 본문을 읽은 일부도 설치본 동작은 미확인이다. |
| 기존 보충 요구·gap | 44 | 이미 기록된 요구에 속하며 새 후보로 중복 계수하지 않는다. |
| 신규 작업 후보 문서 | 195 | 여러 페이지가 한 작업군을 설명할 수 있다. 독립 작업군은 아래에서 별도 집계한다. |
| 플러그인·에디션·플랫폼 조건 | 159 | 현재 기본 설치의 보편 기능으로 단정할 수 없다. |
| 참조·문제해결 | 420 | 독립 진입점으로 세지 않는다. UI 세부는 후속 관찰 대상이다. |
| 미판정 | 0 | 본문 판정 후 남은 항목이다. |

초기 제목 분류의 잠정 family 연결 338개를 본문으로 다시 선별했지만, 그중 **129개는 절차까지 깊게 확인하지 못해 잠정 연결 상태**다. 다른 **493개 문서의 본문은 아직 제목 분류 수준**이다. 전체 설치본의 메뉴·팝업·동작 확인과 Rocketbrain 동등성 확인 건수는 이 조사에서 **0개**다. DataGrip과 같은 slug의 문서는 주제 교차 근거로만 사용했다.

## 대분류별 집계

| 공식 대분류 | 전체 | 기존 행 | 기존 gap | 새 후보 문서 | 조건 | 참조 | 미판정 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| AI | 3 | 3 | 0 | 0 | 0 | 0 | 0 |
| Analysis | 31 | 25 | 0 | 5 | 0 | 1 | 0 |
| Build tools | 29 | 14 | 0 | 7 | 1 | 7 | 0 |
| Code refactoring | 35 | 14 | 0 | 14 | 4 | 3 | 0 |
| Compile and build applications with IntelliJ IDEA | 9 | 4 | 0 | 2 | 1 | 2 | 0 |
| Configure projects | 42 | 24 | 0 | 18 | 0 | 0 | 0 |
| Configure the IDE | 36 | 16 | 0 | 10 | 0 | 10 | 0 |
| Database Tools and SQL | 122 | 59 | 34 | 0 | 20 | 9 | 0 |
| Debug code | 20 | 11 | 0 | 5 | 0 | 4 | 0 |
| Deployment | 48 | 30 | 0 | 8 | 0 | 10 | 0 |
| Dev Containers | 17 | 9 | 0 | 0 | 0 | 8 | 0 |
| Get started with Kotlin | 10 | 2 | 0 | 2 | 0 | 6 | 0 |
| Get to know the editor | 4 | 2 | 0 | 1 | 0 | 1 | 0 |
| Getting started | 12 | 1 | 0 | 9 | 0 | 2 | 0 |
| Install IntelliJ IDEA | 4 | 0 | 0 | 1 | 1 | 2 | 0 |
| Integrated tools | 64 | 10 | 0 | 12 | 38 | 4 | 0 |
| JVM frameworks | 150 | 64 | 0 | 8 | 42 | 36 | 0 |
| Manage code changes | 2 | 1 | 0 | 1 | 0 | 0 | 0 |
| Non-JVM technologies | 60 | 5 | 0 | 11 | 38 | 6 | 0 |
| Remote development | 12 | 6 | 0 | 0 | 0 | 6 | 0 |
| Run code | 16 | 12 | 0 | 3 | 0 | 1 | 0 |
| Testing | 24 | 9 | 0 | 8 | 2 | 5 | 0 |
| UI Reference | 283 | 0 | 0 | 5 | 0 | 278 | 0 |
| Understand code | 17 | 14 | 0 | 3 | 0 | 0 | 0 |
| Version control | 49 | 26 | 2 | 17 | 0 | 4 | 0 |
| Web development | 91 | 38 | 4 | 29 | 12 | 8 | 0 |
| Write and edit source code | 54 | 27 | 4 | 16 | 0 | 7 | 0 |
| **합계** | **1244** | **426** | **44** | **195** | **159** | **420** | **0** |

## 255개 본문 재판정

초기 미판정 255개는 기존 행 49, 기존 gap 37, 신규 후보 문서 65, 조건 87, 참조 17개로 분류했다. AspectJ는 [공식 본문](https://www.jetbrains.com/help/idea/2026.3/aspectj.html.md)에 2021.2부터 플러그인 별도 설치가 필요하다고 명시되어 조건으로 판정했다.

255개 문서에서 새 후보 근거 65개를 37개 작업군으로 묶었다. 앞선 후보와 합쳐 78개 기록, 73개 작업군, 이전 보충 요구 5개 그룹 제외 순신규 68개 그룹이었다. 이 수는 구현률이나 제품 기능 수가 아니다.

## 잠정 매핑 338개 본문 재판정

잠정 매핑 338개는 기존 행 244, 기존 gap 5, 새 후보 근거 문서 50, 조건 20, 참조 19개로 판정했다. 수정된 연결과 보존한 잠정 연결을 [문서별 원장](idea-official-provisional-body-review-20261202.json)에 구분했다.

현재 후보 문서 195건은 [요구 후보 원장](idea-official-gap-triage-20261202.json)의 **126개 기록**을 뒷받침한다. 소스별 변형을 합친 작업군은 **121개**, 이전 보충 요구와 겹치는 5개를 제외한 순신규 후보는 **116개 그룹**이다.

## View·도구창 18개 본문 판정

[View·도구창 요구 원장](idea-view-customization-20261202.json)에 표시 토글, 도킹·크기·모드, 레이아웃, 메뉴·툴바 동작, 플러그인 상태를 **10개 상태 전환 흐름**으로 기록했다. 새 독립 후보는 메뉴·툴바 액션 구성 1개다. 종료 뒤 복원처럼 공식 본문만으로 확정되지 않는 결과는 설치본 검증 관문으로 남겼다.

## P0/P1 우선 비 UI 145개 본문 판정

제목 단계였던 비 UI 문서 363개를 확보하고, P0/P1 연결 및 프로젝트·설정·VCS·실행·디버그 범주의 145개를 본문으로 선별했다. 이 중 28개는 연결 또는 조건을 명시적으로 바로잡았다. 나머지 비 UI 218개와 UI Reference 275개는 이 배치에서 본문 판정하지 않았다. [페이지별 해시·이전/새 연결·근거](idea-priority-residual-body-review-20261202.json)를 참조한다.

대표 정정: JPA Console은 JPQL/HQL 실행의 근거이며 Spring Data 파생 메서드의 근거가 아니다. 일반 Code inspections 문서는 취약점 탐지·CI 품질 게이트를 입증하지 않는다. Directory Mappings는 Git 변경 검토가 아니라 VCS 루트 설정이다. Contexts·Tasks에는 Issue Trackers 외부 플러그인이, Hibernate Debugger에는 별도 플러그인과 Hibernate 6 이상이 필요하다.

## 남은 검수

1. 남은 제목 수준 493개와 본문 첫 단계만 확인한 129개의 절차를 우선순위대로 다시 확인한다.
2. 실제 IntelliJ 설치본에서 메뉴·도구창·팝업·취소·실패·성공을 직접 기록한다.
3. 같은 시나리오를 Rocketbrain 설치본에서 실행하고 차이를 기록한다.
