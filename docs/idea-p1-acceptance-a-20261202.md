# IntelliJ P1 수용 기준: 앞쪽 26개

2026.3 공식 기능 후보의 P1 작업군 53개 중 원장 배열 순서의 **앞쪽 26개**를 정리했다. 각 항목의 진입 위치·활성 조건·팝업·입력과 취소·오류·성공·재시작 결과는 [7단계 JSON 원장](idea-p1-acceptance-a-20261202.json)에 있다. 공식 설명서에서 확인한 계약과 앞으로 설치본에서 눌러야 할 결과를 구분한다.

**이번 기록에서 원본 전체 흐름 검증 0개, Rocketbrain 설치본 동등성 검증 0개**다. 미확인 결과는 원본 앱에서 직접 확인할 항목으로 남겼다.

| 요구 ID | 작업 흐름 | 첫 공식 근거 | 원본에서 첫 재생할 진입 |
| --- | --- | --- | --- |
| `IDEA-OFFICIAL-GAP-004` | Java Type Migration | [공식 도움말](https://www.jetbrains.com/help/idea/2026.3/type-migration.html.md) | Java 편집기에서 타입에 커서를 두거나 타입을 선택하고 Refactor > Type Migration을 연다. |
| `IDEA-OFFICIAL-GAP-005` | 필드 캡슐화 리팩터링 | [공식 도움말](https://www.jetbrains.com/help/idea/2026.3/encapsulate-fields.html.md) | Java 편집기의 클래스·필드 또는 Project/Structure 선택에서 Refactor > Encapsulate Fields를 연다. |
| `IDEA-OFFICIAL-GAP-007` | 구조 검색 템플릿을 사용자 정의 검사로 등록 | [공식 도움말](https://www.jetbrains.com/help/idea/2026.3/creating-custom-inspections.html.md) | Settings > Editor > Inspections에서 검사 프로필을 고르고 Add Custom Inspection > Structural Search Inspection을 연다. |
| `IDEA-OFFICIAL-GAP-008` | 외부 스택 트레이스·스레드 덤프 붙여넣기 분석 | [공식 도움말](https://www.jetbrains.com/help/idea/2026.3/analyzing-external-stacktraces.html.md) | Code > Analyze Stack Trace or Thread Dump를 열어 외부 스택 텍스트를 붙여넣는다. |
| `IDEA-OFFICIAL-GAP-009` | Flyway 마이그레이션 작성·탐색·실행 | [공식 도움말](https://www.jetbrains.com/help/idea/2026.3/flyway.html.md) | Persistence 또는 Database의 모델 상황 메뉴에서 Flyway Init/Diff Migration을 시작하고 Project의 새 migration과 Run 구성 진입도 확인한다. |
| `IDEA-OFFICIAL-GAP-010` | Liquibase changelog 작성·미리보기·실행 | [공식 도움말](https://www.jetbrains.com/help/idea/2026.3/liquibase.html.md) | Persistence/Database 모델의 Liquibase Init/Diff Changelog, Project의 New Changelog, Run 위젯·실행 구성 진입을 각각 확인한다. |
| `IDEA-OFFICIAL-GAP-011` | Spring Modulith 구조 탐색·경계 검사 | [공식 도움말](https://www.jetbrains.com/help/idea/2026.3/spring-modulith.html.md) | Spring Initializr의 의존성 선택에서 Spring Modulith를 추가하거나 기존 Spring 프로젝트의 모듈 구조·참조로 진입한다. |
| `IDEA-OFFICIAL-GAP-012` | JMS·Spring 메시지 목적지 참조 탐색과 리팩터링 | [공식 도움말](https://www.jetbrains.com/help/idea/2026.3/message-queues.html.md) | JMS 또는 Spring Messaging 송신 코드의 목적지 이름에서 자동 완성과 Ctrl+클릭을 쓰고 수신자 메서드 gutter를 연다. |
| `IDEA-OFFICIAL-GAP-014` | GitHub Actions와 GitLab CI 구성 작성 | [공식 도움말](https://www.jetbrains.com/help/idea/2026.3/github-actions.html.md) | Project에서 New GitHub Workflow File 또는 New GitHub Action File을 열고 .gitlab-ci.yml 편집도 시작한다. |
| `IDEA-OFFICIAL-GAP-021` | 디버그 중 실행 흐름 변경 | [공식 도움말](https://www.jetbrains.com/help/idea/2026.3/altering-the-program-s-execution-flow.html.md) | 중단된 JVM 디버그 세션의 Frames 탭에서 Reset Frame, Force Return, Throw Exception을 각각 연다. |
| `IDEA-OFFICIAL-GAP-022` | Git 변경을 patch 파일·클립보드로 내보내고 적용 | [공식 도움말](https://www.jetbrains.com/help/idea/2026.3/using-patches.html.md) | Commit 창의 파일/체인지리스트, Git Log의 커밋 또는 파일 이력에서 Create Patch/Copy as Patch를 열고 Git > Patch > Apply Patch로 적용한다. |
| `IDEA-OFFICIAL-GAP-026` | Eclipse 프로젝트·Workspace 모델 가져오기 | [공식 도움말](https://www.jetbrains.com/help/idea/2026.3/import-project-from-eclipse-page-1.html.md) | Home 또는 File > Open으로 Eclipse 프로젝트/Workspace 디렉터리를 고르고 외부 모델 가져오기 분기로 진입한다. |
| `IDEA-OFFICIAL-GAP-043` | 정적 메서드를 인스턴스 메서드로 변환 | [공식 도움말](https://www.jetbrains.com/help/idea/2026.3/convert-to-instance-method.html.md) | Java 편집기의 정적 메서드에 커서를 두고 Refactor > Convert to Instance Method를 연다. |
| `IDEA-OFFICIAL-GAP-044` | 필드·메서드·매개변수를 새 클래스로 추출 | [공식 도움말](https://www.jetbrains.com/help/idea/2026.3/extract-into-class-refactorings.html.md) | Java 멤버 또는 코드 조각을 선택하고 Refactor > Extract Into Class에서 Delegate·Method Object·Parameter Object 분기를 고른다. |
| `IDEA-OFFICIAL-GAP-045` | Superclass 추출 | [공식 도움말](https://www.jetbrains.com/help/idea/2026.3/extract-superclass.html.md) | Java 클래스 이름에 커서를 두고 Refactor > Extract Superclass를 연다. |
| `IDEA-OFFICIAL-GAP-047` | 내부 클래스·인스턴스 메서드를 static으로 변환 | [공식 도움말](https://www.jetbrains.com/help/idea/2026.3/make-method-static.html.md) | Java 인스턴스 메서드 또는 내부 클래스를 선택하고 Refactor > Make Static을 연다. |
| `IDEA-OFFICIAL-GAP-052` | 기존 모듈에 프레임워크 Facet 추가 | [공식 도움말](https://www.jetbrains.com/help/idea/2026.3/adding-support-for-frameworks-and-technologies.html.md) | Project Structure > Facets에서 모듈에 Facet을 추가하거나 Add Framework Support 진입을 연다. |
| `IDEA-OFFICIAL-GAP-055` | 접근성·스크린리더 설정 | [공식 도움말](https://www.jetbrains.com/help/idea/2026.3/accessibility.html.md) | 첫 실행의 스크린리더 감지 안내 또는 Settings의 Accessibility·Appearance 항목에 진입한다. |
| `IDEA-OFFICIAL-GAP-057` | 알림 표시·기록·설정 | [공식 도움말](https://www.jetbrains.com/help/idea/2026.3/notifications.html.md) | Settings > Appearance & Behavior > Notifications와 Notifications 도구창, 실제 빌드/VCS 이벤트의 풍선 알림으로 진입한다. |
| `IDEA-OFFICIAL-GAP-064` | Spring 예약 작업·cron 지원 | [공식 도움말](https://www.jetbrains.com/help/idea/2026.3/scheduled-tasks.html.md) | Spring 프로젝트의 @Scheduled cron 표현식 편집기와 메서드 gutter의 Trigger the @Scheduled method를 연다. |
| `IDEA-OFFICIAL-GAP-065` | Thymeleaf 템플릿 편집·미리보기 | [공식 도움말](https://www.jetbrains.com/help/idea/2026.3/thymeleaf.html.md) | Thymeleaf가 포함된 Spring/Java Enterprise 프로젝트의 템플릿 편집기와 Spring Initializr·Settings > Plugins에서 진입한다. |
| `IDEA-OFFICIAL-GAP-077` | Java 문자열 국제화와 Resource Bundle 편집 | [공식 도움말](https://www.jetbrains.com/help/idea/2026.3/hard-coded-string-literals.html.md) | Java 문자열의 Internationalization 검사/Context Action에서 Internationalize를 열고 Project의 Resource Bundle·properties 파일에도 진입한다. |
| `IDEA-OFFICIAL-GAP-079` | 파일 유형·확장자 연결과 파일별 재정의 | [공식 도움말](https://www.jetbrains.com/help/idea/2026.3/creating-and-registering-file-types.html.md) | Settings > Editor > File Types의 Recognized File Types 및 미확인 파일을 열 때의 Register New File Type Association으로 진입한다. |
| `IDEA-OFFICIAL-GAP-080` | 사용자 파일 범위와 색상 | [공식 도움말](https://www.jetbrains.com/help/idea/2026.3/configuring-scopes-and-file-colors.html.md) | Settings > Appearance & Behavior > Scopes에서 새 범위를 만들고 File Colors 설정으로 이어진다. |
| `IDEA-OFFICIAL-GAP-082` | 도구창 트리 Speed Search | [공식 도움말](https://www.jetbrains.com/help/idea/2026.3/speed-search-in-the-tool-windows.html.md) | Project·Structure·Commit·Database 등의 트리/목록/팝업에 초점을 두고 항목 이름을 바로 입력한다. |
| `IDEA-OFFICIAL-GAP-086` | GPG 커밋 서명 | [공식 도움말](https://www.jetbrains.com/help/idea/2026.3/set-up-GPG-commit-signing.html.md) | Settings > Version Control > Git의 Configure GPG Key와 Commit 실행으로 진입한다. |

## 판정 순서

1. 원본 IntelliJ 설치본에서 같은 프로젝트·플러그인·설정 조건으로 7개 결과를 기록한다.
2. Rocketbrain 설치본의 같은 위치와 팝업에서 같은 입력을 재생하고 실패·취소·성공·재시작 결과를 비교한다.
3. 전체 항목이 일치하는지 기능별로 판정한다. 문서 본문 해시와 소스 진입 경로만으로 완료 처리하지 않는다.
