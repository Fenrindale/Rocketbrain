# IntelliJ 공식 주제 129개 미심층 연결 점검

2026-12-05. [공식 주제 분류](idea-official-topic-classification-20261202.md)의 1,244개 본문 중 과거 잠정 연결을 유지한 **129개**를 [주제별 대기 원장](idea-provisional-depth-triage-099.json)으로 다시 묶었다. 129개는 본문의 제목·도입·조건을 읽었지만 절차 전체의 요구사항 귀속을 깊게 검토하지 않은 기록이다. 기능 미구현 129개나 화면 동등성 실패 129개라는 뜻이 아니다. 원본 IntelliJ 및 Rocketbrain 설치본의 같은 입력 수락은 이 묶음에서 **0건**이다.

| 질문 | 이 129개 안의 해당 주제 | 범위 |
| --- | ---: | --- |
| Clone·Open·Project from Existing Sources 직접 절차 | 0 | 해당 경로의 다른 공식 문서와 [J01–J09 여정](idea-import-navigation-journey-audit-20261203.md)을 별도로 검사해야 한다. |
| Maven·Gradle 모델 연결과 가져오기 인접 주제 | 10 | 기존 IDEA-069·070과 연결 후보. 실제 첫 가져오기 화면·상태 수락은 아니다. |
| Java 정의/타입 팝업 직접 주제 | 1 | 1040번. Ctrl 호버·클릭과 Quick Definition UI에 직접 관련된다. |
| 탐색·코드 정보 인접 주제 | 3 | 1037·1042·1046번. 정의 이동 성공과 별도 동작이다. |
| 공통 View 메뉴·도구창 사용자 정의 직접 주제 | 0 | 314번은 디버거 안의 뷰 구성만 다룬다. 공통 View 요구를 이 문서로 채우지 않는다. |
| Debug code 대분류 | 4 | Attach, 디버거 뷰, 비동기 스택, 세션 시작. |
| 편집·빌드·리팩터링·실행·디버그·테스트·코드 이해의 일상 개발 대분류 | 59 | 명시한 아홉 공식 대분류의 합계다. Spring/JVM 프레임워크와 배포는 이 숫자에 넣지 않는다. |

## 우선 절차 10개

아래 연결은 캐시된 공식 본문의 SHA-256을 10/10 재확인하고, 기존 [216행 기준 기능](reference-requirements-20261201.json)의 제목·범위와 대조한 **후보 귀속**이다. 원본 화면의 위치·활성 조건·팝업·취소·결과·재시작과 Rocketbrain 설치본 결과는 아직 관찰하지 않았다.

| 공식 주제 | 기존 기능 후보 | 다음에 확인할 결과 |
| --- | --- | --- |
| [37 Add Maven support](https://www.jetbrains.com/help/idea/2026.3/convert-a-regular-project-into-a-maven-project.html.md) | IDEA-069 | 기존 Java 프로젝트에 POM을 만든 뒤 Maven 인식 알림, Project/Maven 도구창의 변화. 문서 예시는 2025.1 기준이라 설치본에서 확인한다. |
| [46 Gradle JVM selection](https://www.jetbrains.com/help/idea/2026.3/gradle-jvm-selection.html.md) | IDEA-070 | 처음 가져오기와 이후 변경에서 JVM 선택·적용 범위. |
| [47 Gradle projects](https://www.jetbrains.com/help/idea/2026.3/work-with-gradle-projects.html.md) | IDEA-070 | 복합/다중 모듈 연결, 동기화, 해제 뒤 프로젝트 모델. |
| [1037 Code reference information](https://www.jetbrains.com/help/idea/2026.3/viewing-reference-information.html.md) | IDEA-008 | 파라미터·빠른 문서 팝업 및 도구창. 정의 이동과 구별한다. |
| [1040 Definition and type definition](https://www.jetbrains.com/help/idea/2026.3/viewing-definition.html.md) | IDEA-015 | Quick Definition·Ctrl 호버 링크·클릭과 Quick Type Definition 팝업을 별도 화면 상태로 관찰한다. 기존 잠정 IDEA-018은 타입 **계층** 범위라 이 팝업의 직접 근거로 확정하지 않는다. |
| [312 Attach to process](https://www.jetbrains.com/help/idea/2026.3/attach-to-process.html.md) | IDEA-075 | 로컬·원격 JVM Attach의 선택·오류·세션 결과. |
| [315 Debug asynchronous code](https://www.jetbrains.com/help/idea/2026.3/debug-asynchronous-code.html.md) | IDEA-079 | 비동기 스택의 표시 조건과 프레임 이동. |
| [322 Start the debugger session](https://www.jetbrains.com/help/idea/2026.3/starting-the-debugger-session.html.md) | IDEA-075 | 시작 구성·세션·도구창·실패 결과. |
| [610 Spring tool window](https://www.jetbrains.com/help/idea/2026.3/spring-tool-window.html.md) | IDEA-053·055·065 | Bean·MVC·Data 탭과 선택에 따른 내용. 기존 잠정 IDEA-051·056 연결은 이 페이지의 직접 절차로 입증되지 않는다. |
| [716 Program arguments, VM options, environment variables](https://www.jetbrains.com/help/idea/2026.3/program-arguments-and-environment-variables.html.md) | IDEA-073 | 실행 구성의 인수·VM 옵션·환경 변수 입력과 재실행 결과. |

작업 순서는 먼저 [J08–J12](idea-import-navigation-journey-audit-20261203.md)의 실제 가져오기·Ctrl 호버/클릭·오류 경로를 Craft Anything CLI로 관찰하고, 1040번의 Quick Definition/Type Definition 팝업을 각 진입점에서 재생하는 것이다. 이후 Maven/Gradle 첫 가져오기, Debug Attach/Start, Spring 도구창을 같은 프로젝트 조건에서 원본과 격리 Rocketbrain 설치본에 각각 입력한다. 이번 점검은 기존 공식 문서 캐시와 공개 원장만 읽었고 제품 GUI 입력은 보내지 않았다.

`node scripts/check-idea-provisional-depth-triage-099.mjs`는 129개 원본 연결, 분류 수, 우선 10개 기능 ID, 대기 상태를 검사한다. 전체 129개 절차를 새로 심층 검토한 검사로 해석하지 않는다.
