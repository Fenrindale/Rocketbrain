# IntelliJ IDEA 2026.3 공식 목차 판정

2026-12-02 기준 [공식 목차](https://www.jetbrains.com/help/idea/2026.3/llms.txt)의 27개 대분류, **1,244개 URL**을 모두 제목으로 1차 분류하고 공식 본문을 최소 1차로 선별했다. [255개 판정](idea-official-body-review-20261202.json), [338개 판정](idea-official-provisional-body-review-20261202.json), [View 18개 판정](idea-view-customization-20261202.json), [우선 비 UI 145개](idea-priority-residual-body-review-20261202.json), [잔여 비 UI 218개](idea-residual-nonui-body-review-20261202.json), [UI Reference 283개](idea-ui-reference-body-review-20261202.json)의 중복을 빼면 **1244개 고유 본문**이다. [URL별 판정 JSON](idea-official-topic-classification-20261202.json)에 연결과 깊이를 기록했다. 문서 페이지 수는 기능 수가 아니다.

| 판정 | 문서 수 | 의미 |
| --- | ---: | --- |
| 기존 IDEA/DataGrip 행 | 647 | 기존 작업 범위와 연결. 본문을 읽은 일부도 설치본 동작은 미확인이다. |
| 기존 보충 요구·gap | 96 | 이미 기록된 요구에 속하며 새 후보로 중복 계수하지 않는다. |
| 신규 작업 후보 문서 | 206 | 여러 페이지가 한 작업군을 설명할 수 있다. 독립 작업군은 아래에서 별도 집계한다. |
| 플러그인·에디션·플랫폼 조건 | 192 | 현재 기본 설치의 보편 기능으로 단정할 수 없다. |
| 참조·문제해결 | 103 | 독립 진입점으로 세지 않는다. UI 세부는 후속 관찰 대상이다. |
| 미판정 | 0 | 본문 판정 후 남은 항목이다. |

본문 선별은 페이지별 제목·도입부·활성 조건을 기본으로 하고, 오연결·신규 후보는 선별한 절차와 설정 내용을 더 읽었다. 338개 옛 잠정 연결 중 **129개는 절차 전체를 깊게 확인하지 못했다.** 제목 수준만 남은 문서는 **0개**다. 원본 설치본의 메뉴·팝업·동작 확인과 Rocketbrain 동등성 확인 건수는 이 문서 조사에서 **0개**다. DataGrip과 같은 slug의 문서는 주제 교차 근거로만 사용했다.

## 대분류별 집계

| 공식 대분류 | 전체 | 기존 행 | 기존 gap | 새 후보 문서 | 조건 | 참조 | 미판정 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| AI | 3 | 3 | 0 | 0 | 0 | 0 | 0 |
| Analysis | 31 | 26 | 0 | 5 | 0 | 0 | 0 |
| Build tools | 29 | 16 | 0 | 7 | 1 | 5 | 0 |
| Code refactoring | 35 | 17 | 0 | 14 | 4 | 0 | 0 |
| Compile and build applications with IntelliJ IDEA | 9 | 5 | 0 | 2 | 1 | 1 | 0 |
| Configure projects | 42 | 24 | 0 | 18 | 0 | 0 | 0 |
| Configure the IDE | 36 | 16 | 0 | 10 | 0 | 10 | 0 |
| Database Tools and SQL | 122 | 59 | 35 | 0 | 20 | 8 | 0 |
| Debug code | 20 | 11 | 0 | 5 | 0 | 4 | 0 |
| Deployment | 48 | 29 | 0 | 15 | 0 | 4 | 0 |
| Dev Containers | 17 | 9 | 0 | 0 | 0 | 8 | 0 |
| Get started with Kotlin | 10 | 4 | 0 | 2 | 0 | 4 | 0 |
| Get to know the editor | 4 | 2 | 0 | 1 | 0 | 1 | 0 |
| Getting started | 12 | 1 | 0 | 9 | 0 | 2 | 0 |
| Install IntelliJ IDEA | 4 | 0 | 0 | 1 | 1 | 2 | 0 |
| Integrated tools | 64 | 9 | 0 | 12 | 40 | 3 | 0 |
| JVM frameworks | 150 | 72 | 1 | 8 | 53 | 16 | 0 |
| Manage code changes | 2 | 1 | 0 | 1 | 0 | 0 | 0 |
| Non-JVM technologies | 60 | 4 | 0 | 13 | 42 | 1 | 0 |
| Remote development | 12 | 6 | 0 | 0 | 0 | 6 | 0 |
| Run code | 16 | 12 | 0 | 3 | 0 | 1 | 0 |
| Testing | 24 | 11 | 0 | 8 | 2 | 3 | 0 |
| UI Reference | 283 | 202 | 50 | 6 | 16 | 9 | 0 |
| Understand code | 17 | 14 | 0 | 3 | 0 | 0 | 0 |
| Version control | 49 | 26 | 2 | 17 | 0 | 4 | 0 |
| Web development | 91 | 38 | 4 | 30 | 12 | 7 | 0 |
| Write and edit source code | 54 | 30 | 4 | 16 | 0 | 4 | 0 |
| **합계** | **1244** | **647** | **96** | **206** | **192** | **103** | **0** |

## 255개 본문 재판정

초기 미판정 255개는 기존 행 49, 기존 gap 37, 신규 후보 문서 65, 조건 87, 참조 17개로 분류했다. AspectJ는 [공식 본문](https://www.jetbrains.com/help/idea/2026.3/aspectj.html.md)에 2021.2부터 플러그인 별도 설치가 필요하다고 명시되어 조건으로 판정했다.

255개 문서에서 새 후보 근거 65개를 37개 작업군으로 묶었다. 앞선 후보와 합쳐 78개 기록, 73개 작업군, 이전 보충 요구 5개 그룹 제외 순신규 68개 그룹이었다. 이 수는 구현률이나 제품 기능 수가 아니다.

## 잠정 매핑 338개 본문 재판정

잠정 매핑 338개는 기존 행 244, 기존 gap 5, 새 후보 근거 문서 50, 조건 20, 참조 19개로 판정했다. 수정된 연결과 보존한 잠정 연결을 [문서별 원장](idea-official-provisional-body-review-20261202.json)에 구분했다.

현재 후보 문서 206건은 [요구 후보 원장](idea-official-gap-triage-20261202.json)의 **134개 기록**을 뒷받침한다. 소스별 변형을 합친 작업군은 **129개**, 이전 보충 요구와 겹치는 5개를 제외한 순신규 후보는 **124개 그룹**이다.

## View·도구창 18개 본문 판정

[View·도구창 요구 원장](idea-view-customization-20261202.json)에 표시 토글, 도킹·크기·모드, 레이아웃, 메뉴·툴바 동작, 플러그인 상태를 **10개 상태 전환 흐름**으로 기록했다. 새 독립 후보는 메뉴·툴바 액션 구성 1개다. 종료 뒤 복원처럼 공식 본문만으로 확정되지 않는 결과는 설치본 검증 관문으로 남겼다.

## P0/P1 우선 비 UI 145개 본문 판정

제목 단계였던 비 UI 문서 363개를 확보하고, P0/P1 연결 및 프로젝트·설정·VCS·실행·디버그 범주의 145개를 본문으로 선별했다. 이 중 28개는 연결 또는 조건을 명시적으로 바로잡았다. 나머지 비 UI 218개와 UI Reference 275개는 이 배치에서 본문 판정하지 않았다. [페이지별 해시·이전/새 연결·근거](idea-priority-residual-body-review-20261202.json)를 참조한다.

대표 정정: JPA Console은 JPQL/HQL 실행의 근거이며 Spring Data 파생 메서드의 근거가 아니다. 일반 Code inspections 문서는 취약점 탐지·CI 품질 게이트를 입증하지 않는다. Directory Mappings는 Git 변경 검토가 아니라 VCS 루트 설정이다. Contexts·Tasks에는 Issue Trackers 외부 플러그인이, Hibernate Debugger에는 별도 플러그인과 Hibernate 6 이상이 필요하다.

## 잔여 비 UI 218개 본문 판정

남은 비 UI 218개를 본문으로 선별했다. 57개는 기존 행·gap·조건을 명시적으로 수정했다. Artifacts 설정·Build Artifacts와 별도 배포 HTTP Client CLI 두 작업군을 추가했다. [페이지별 원장](idea-residual-nonui-body-review-20261202.json)에 해시·판정·검토 깊이를 기록했다. IntelliJ의 Confirm Drop 화면은 DataGrip의 기존 DG-NEW-DROP-OBJECT 요구에 연결했다.

## UI Reference 283개 본문 판정

UI Reference 283개를 [별도 원장](idea-ui-reference-body-review-20261202.json)에서 판정했다. 앞선 View 검토의 8개와 겹쳐 고유 문서 합계에는 275개를 새로 더했다. Copy, 외부 파일 충돌, HTTP 프록시, Swing GUI Designer, 비밀번호 저장, Startup Tasks의 6개 독립 후보를 추가했다. Server Certificates는 기존 후보 121에 합쳤다. 설치된 원본 화면에서 직접 누른 검증은 0건이다.

## 남은 검수

1. 제목 수준만 남은 0개와 첫 단계만 확인한 페이지의 상세 절차를 우선순위대로 검증한다.
2. 실제 IntelliJ 설치본에서 메뉴·도구창·팝업·취소·실패·성공을 직접 기록한다.
3. 같은 시나리오를 Rocketbrain 설치본에서 실행하고 차이를 기록한다.
