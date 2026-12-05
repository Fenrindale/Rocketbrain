# IntelliJ IDEA UI Reference 화면 흐름 후보

2026-12-05. 공식 2026.3 UI Reference 283개 URL과 기존 본문 감사 283개 URL을 대조한 뒤, 독립 진입·입력·취소·결과 관문이 필요한 화면 28개를 정리했다.

이 목록은 누락 기능 28개를 새로 주장하지 않는다. 기존 216개 기준 요구 또는 별도 gap의 화면을 세분한 후보이며, 46개 P0 화면 계약 및 수락 분모에 더하지 않는다. 기존 본문 감사에서는 283개 본문을 확인했지만 원본 설치본 직접 관찰과 Rocketbrain 동등성 검증은 0건이다. 각 후보의 원본 설치본 상태는 `candidate-original-installed-unobserved`다. 현재 공식 본문의 변경 여부는 개별 재확인이 필요하다.

진입·입력·취소·결과 관문, 기존 판정·관련 ID·본문 해시는 [JSON 원장](idea-ui-reference-screen-candidates-103.json)에 있다. 플러그인 조건은 원장에 보존했다. DataGrip 전용 UI Reference 전수조사는 이 IDEA 목록과 별개다.

| ID | 공식 화면 | 별도 화면 계약이 필요한 이유 | 기존 본문 판정·관련 ID |
| --- | --- | --- | --- |
| `IDEA-UIREF-SCREEN-103-001` | [Copy dialog](https://www.jetbrains.com/help/idea/2026.3/copy-dialog.html) | 복사 리팩터링은 이동·이름 변경과 달리 새 대상과 원본을 함께 유지한다. | `new-independent-proposal` · `IDEA-UIREF-PROPOSAL-01` |
| `IDEA-UIREF-SCREEN-103-002` | [HTTP Proxy](https://www.jetbrains.com/help/idea/2026.3/settings-http-proxy.html) | IDE의 플러그인·서비스 네트워크 경로를 정하는 화면은 Git 복제 인증 창과 다르다. | `new-independent-proposal` · `IDEA-UIREF-PROPOSAL-03` |
| `IDEA-UIREF-SCREEN-103-003` | [Passwords](https://www.jetbrains.com/help/idea/2026.3/reference-ide-settings-password-safe.html) | Git·DB의 개별 비밀번호 입력과 별개로 보호 자격 증명의 보존 방식을 결정한다. | `new-independent-proposal` · `IDEA-UIREF-PROPOSAL-05` |
| `IDEA-UIREF-SCREEN-103-004` | [Startup Tasks](https://www.jetbrains.com/help/idea/2026.3/settings-tools-startup-tasks.html) | 실행 구성 편집과 달리 프로젝트를 다시 열 때 자동 시작할 구성을 관리한다. | `new-independent-proposal` · `IDEA-UIREF-PROPOSAL-06` |
| `IDEA-UIREF-SCREEN-103-005` | [Maven. Importing](https://www.jetbrains.com/help/idea/2026.3/maven-importing.html) | 일반 프로젝트 열기와 달리 Maven 모델을 구성하는 생성 소스·importer JDK 선택이 있다. | `existing-workflow-detail` · `IDEA-069` |
| `IDEA-UIREF-SCREEN-103-006` | [Maven. Repositories](https://www.jetbrains.com/help/idea/2026.3/maven-repositories.html) | Maven 프로젝트 트리와 별도로 저장소 목록과 아티팩트 인덱스를 갱신한다. | `existing-workflow-detail` · `IDEA-069` |
| `IDEA-UIREF-SCREEN-103-007` | [Maven. Runner](https://www.jetbrains.com/help/idea/2026.3/maven-runner.html) | Maven 목표 실행의 JRE·환경 변수·위임 설정은 가져오기 설정과 다르다. | `existing-workflow-detail` · `IDEA-069` |
| `IDEA-UIREF-SCREEN-103-008` | [Gradle settings](https://www.jetbrains.com/help/idea/2026.3/gradle-settings.html) | 연결된 Gradle 프로젝트별 배포판·JVM·빌드와 테스트 위임을 선택한다. | `existing-workflow-detail` · `IDEA-070` |
| `IDEA-UIREF-SCREEN-103-009` | [Build tool window](https://www.jetbrains.com/help/idea/2026.3/build-sync-tool-window.html) | Maven·Gradle 도구창과 별도로 빌드 출력·동기화 오류를 보여 준다. | `existing-workflow-detail` · `IDEA-072` |
| `IDEA-UIREF-SCREEN-103-010` | [Run/debug configurations dialog](https://www.jetbrains.com/help/idea/2026.3/run-debug-configurations-dialog.html) | 상단 실행 구성 선택기와 달리 구성 유형·기본 템플릿·저장 범위를 편집한다. | `existing-workflow-detail` · `IDEA-073` |
| `IDEA-UIREF-SCREEN-103-011` | [Create run/debug configuration for Gradle tasks](https://www.jetbrains.com/help/idea/2026.3/create-run-debug-configuration-gradle-tasks.html) | Gradle 작업 구성은 일반 Java 실행과 다른 프로젝트·작업·시작 전 단계 입력이 있다. | `existing-workflow-detail` · `IDEA-070`, `IDEA-073` |
| `IDEA-UIREF-SCREEN-103-012` | [Run Debug Configuration: JAR Application](https://www.jetbrains.com/help/idea/2026.3/run-debug-configuration-jar.html) | JAR 실행 구성은 메인 클래스 실행과 다른 JAR 경로·로그·커버리지 입력이 있다. | `existing-workflow-detail` · `IDEA-073` |
| `IDEA-UIREF-SCREEN-103-013` | [Move Members Dialog](https://www.jetbrains.com/help/idea/2026.3/move-members-dialog.html) | 일반 Refactor Preview 전에 대상 클래스·정적 멤버·가시성을 고른다. | `existing-workflow-detail` · `IDEA-028` |
| `IDEA-UIREF-SCREEN-103-014` | [Rename dialog for a method](https://www.jetbrains.com/help/idea/2026.3/rename-dialog-for-a-method.html) | 단순 이름 입력과 달리 메서드 참조·텍스트 사용처·범위를 선택한다. | `existing-workflow-detail` · `IDEA-024` |
| `IDEA-UIREF-SCREEN-103-015` | [Extract Interface dialog](https://www.jetbrains.com/help/idea/2026.3/extract-interface-dialog.html) | 추출 미리보기 전에 새 인터페이스의 멤버·패키지·적용 방식을 고른다. | `existing-workflow-detail` · `IDEA-031` |
| `IDEA-UIREF-SCREEN-103-016` | [Inspections](https://www.jetbrains.com/help/idea/2026.3/inspections-settings.html) | 일반 Settings 창 안에서 검사 프로필·심각도·스코프의 별도 수명주기가 있다. | `existing-workflow-detail` · `IDEA-038` |
| `IDEA-UIREF-SCREEN-103-017` | [Language Injections](https://www.jetbrains.com/help/idea/2026.3/language-injections-settings.html) | 주입 규칙의 언어·대상 패턴 편집은 편집기 안 일회성 주입과 다르다. | `existing-workflow-detail` · `IDEA-119` |
| `IDEA-UIREF-SCREEN-103-018` | [Live Templates](https://www.jetbrains.com/help/idea/2026.3/settings-live-templates.html) | 완성 팝업과 별도로 템플릿 본문·변수·사용 문맥을 편집한다. | `existing-workflow-detail` · `IDEA-009` |
| `IDEA-UIREF-SCREEN-103-019` | [File and Code Templates](https://www.jetbrains.com/help/idea/2026.3/settings-file-and-code-templates.html) | New File 마법사와 별도로 생성 원본 템플릿을 수정한다. | `existing-workflow-detail` · `IDEA-014` |
| `IDEA-UIREF-SCREEN-103-020` | [Scopes](https://www.jetbrains.com/help/idea/2026.3/settings-scopes.html) | 검사·검색에서 쓰는 사용자 파일 집합을 프로젝트 트리와 패턴으로 정의한다. | `existing-gap-detail` · `IDEA-OFFICIAL-GAP-080` |
| `IDEA-UIREF-SCREEN-103-021` | [Endpoints tool window](https://www.jetbrains.com/help/idea/2026.3/endpoints-tool-window.html) | Spring 엔드포인트 목록·필터·요청 생성은 Services의 실행 프로세스 목록과 다르다. | `existing-workflow-detail` · `IDEA-065`, `IDEA-102` |
| `IDEA-UIREF-SCREEN-103-022` | [Beans tool window](https://www.jetbrains.com/help/idea/2026.3/beans-tool-window.html) | Bean 구조 탐색은 실행 중 Spring 서비스·Actuator 목록과 별개다. | `existing-workflow-detail` · `IDEA-053`, `IDEA-054` |
| `IDEA-UIREF-SCREEN-103-023` | [TODO tool window](https://www.jetbrains.com/help/idea/2026.3/todo-tool-window.html) | TODO 패턴·필터와 결과 탐색은 일반 Find 도구창과 다르다. | `existing-gap-detail` · `IDEA-GAP-TODO-WINDOW-001` |
| `IDEA-UIREF-SCREEN-103-024` | [Documentation tool window](https://www.jetbrains.com/help/idea/2026.3/documentation-tool-window.html) | 빠른 문서 팝업과 달리 고정 도구창의 선택·닫기·갱신 흐름이 있다. | `existing-gap-detail` · `IDEA-GAP-DOCUMENTATION-WINDOW-001` |
| `IDEA-UIREF-SCREEN-103-025` | [External tools settings](https://www.jetbrains.com/help/idea/2026.3/settings-tools-external-tools.html) | 외부 명령의 정의·변수·실행 방식은 터미널 입력과 별도다. | `existing-gap-detail` · `IDEA-GAP-EXTERNAL-TOOLS-001` |
| `IDEA-UIREF-SCREEN-103-026` | [File Watchers](https://www.jetbrains.com/help/idea/2026.3/settings-tools-file-watchers.html) | 파일 저장으로 자동 실행하는 규칙은 수동 External Tools와 다르다. | `existing-gap-detail` · `IDEA-GAP-FILE-WATCHERS-001`, `IDEA-OFFICIAL-GAP-117` |
| `IDEA-UIREF-SCREEN-103-027` | [Server Certificates](https://www.jetbrains.com/help/idea/2026.3/settings-tools-server-certificates.html) | IDE/JDK의 신뢰 인증서 관리이며 Git CLI 인증서 설정과 다르다. | `existing-gap-detail` · `IDEA-OFFICIAL-GAP-121` |
| `IDEA-UIREF-SCREEN-103-028` | [SSH Configurations](https://www.jetbrains.com/help/idea/2026.3/settings-tools-ssh-configurations.html) | 원격 개발·배포에서 재사용하는 SSH 프로필은 일회성 Git clone 입력과 다르다. | `existing-workflow-detail` · `IDEA-096` |

다음 관찰은 같은 프로젝트·프로필에서 원본 진입·활성 조건·대화창 또는 도구창·취소·오류·성공·재시작 결과를 기록한 뒤 Rocketbrain 설치본을 따로 비교한다.
