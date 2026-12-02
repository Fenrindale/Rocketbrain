# IntelliJ IDEA 2026.3 공식 목차 추가 대조

2026-12-02 기준 [공식 문서 목차](https://www.jetbrains.com/help/idea/2026.3/llms.txt)의 1,244개 페이지 제목을 기존 [120개 IDEA 행](idea-functional-inventory-20261202.json)과 대조하고, 공식 본문을 최소 1차로 선별해 **추가 검수 항목 134개**를 기록했다. 소스별 변형과 이미 있던 가져오기 요구를 합치면 새 독립 작업 후보는 **124개 그룹**이다. 기존 누락 후보 7개와 별개로 비교했으며 GitHub Enterprise는 일반 Git clone의 특수 사례로 중복 계수하지 않았다. 문서 페이지 수를 기능 수로 환산하지 않았다.

아래는 **기능표의 누락 후보**다. 설치된 IntelliJ에서 동작을 직접 관찰했다거나 Rocketbrain에서 구현되지 않았음을 확인했다는 뜻은 아니다. 각 후보의 진입점, 활성 조건, 대화창, 취소, 실패·성공 결과, 재시작 후 상태를 원본 설치본에서 관찰한 다음 Rocketbrain의 같은 흐름을 비교해야 한다. 세부 검수 지점과 기존 행의 관계는 [JSON 기록](idea-official-gap-triage-20261202.json)에 있다.

| 우선 | 새 작업 후보 | 공식 근거 | 기존 행 |
| --- | --- | --- | --- |
| P0 | Java 테스트 클래스·메서드 생성 | [Create tests](https://www.jetbrains.com/help/idea/2026.3/create-tests.html.md) | 084·085 |
| P0 | 임의 파일·폴더·클립보드 비교 | [Compare files, folders, and text sources](https://www.jetbrains.com/help/idea/2026.3/comparing-files-and-folders.html.md) | 002·090 |
| P0 | 프로젝트별 단계적 IDE 복구 | [Repair IDE](https://www.jetbrains.com/help/idea/2026.3/repair-ide.html.md) | 015·071 |
| P0 | Services 도구창 통합 관리 | [Services tool window](https://www.jetbrains.com/help/idea/2026.3/using-services-tool-window.html.md) | 001·073·074·105 |
| P0 | 로컬 폴더·pom.xml·Gradle 모델 선택 | [Import projects](https://www.jetbrains.com/help/idea/2026.3/import-project-or-module-wizard.html.md) | 002·069·070·071 |
| P0 | 기존 소스·외부 모델 가져오기 마법사 | [Import projects](https://www.jetbrains.com/help/idea/2026.3/import-project-or-module-wizard.html.md) | 002·042·071 |
| P0 | Git URL·GitHub·GitLab 계정에서 복제 | [Git clone](https://www.jetbrains.com/help/idea/2026.3/set-up-a-git-repository.html.md) · [GitHub](https://www.jetbrains.com/help/idea/2026.3/manage-projects-hosted-on-github.html.md) · [GitLab](https://www.jetbrains.com/help/idea/2026.3/clone-gitlab-project.html.md) | 090·095·071 |
| P0 | 가져오기 뒤 신뢰·창·JDK·분석 준비 | [Project security](https://www.jetbrains.com/help/idea/2026.3/project-security.html.md) · [Project analysis](https://www.jetbrains.com/help/idea/2026.3/project-analysis.html.md) | 042·071·118·015 |
| P0 | 일반 Java·Kotlin 신규 프로젝트 생성 | [Create a new project](https://www.jetbrains.com/help/idea/2026.3/new-project-wizard.html.md) | 042·051·069·070 |
| P1 | Java Type Migration | [Type migration](https://www.jetbrains.com/help/idea/2026.3/type-migration.html.md) | 029·033 |
| P1 | 필드 캡슐화 | [Encapsulate fields](https://www.jetbrains.com/help/idea/2026.3/encapsulate-fields.html.md) | 025·035 |
| P1 | 구조 검색 규칙을 저장된 검사로 등록 | [Create custom inspections](https://www.jetbrains.com/help/idea/2026.3/creating-custom-inspections.html.md) | 021·038 |
| P1 | 외부 스택 트레이스 붙여넣기 분석 | [Analyze external stack traces](https://www.jetbrains.com/help/idea/2026.3/analyzing-external-stacktraces.html.md) | 085·089 |
| P1 | Flyway 마이그레이션 | [Flyway](https://www.jetbrains.com/help/idea/2026.3/flyway.html.md) | 059·060·105 |
| P1 | Liquibase changelog | [Liquibase](https://www.jetbrains.com/help/idea/2026.3/liquibase.html.md) | 059·060·105 |
| P1 | Spring Modulith 구조·경계 검사 | [Spring Modulith](https://www.jetbrains.com/help/idea/2026.3/spring-modulith.html.md) | 051·053·054 |
| P1 | JMS·Spring 메시지 목적지 참조 | [Message queues](https://www.jetbrains.com/help/idea/2026.3/message-queues.html.md) | 053·065 |
| P1 | GitHub Actions·GitLab CI 구성 작성 | [GitHub](https://www.jetbrains.com/help/idea/2026.3/github-actions.html.md) · [GitLab](https://www.jetbrains.com/help/idea/2026.3/gitlab-ci-cd.html.md) | 041·095 |
| P1 | 디버그 중 실행 흐름 변경 | [Alter the program's execution flow](https://www.jetbrains.com/help/idea/2026.3/altering-the-program-s-execution-flow.html.md) | 076·079·080 |
| P1 | Git patch 생성·적용 | [Use patches](https://www.jetbrains.com/help/idea/2026.3/using-patches.html.md) | 090·092 |
| P1 | Eclipse 프로젝트·Workspace 모델 가져오기 | [Import from Eclipse](https://www.jetbrains.com/help/idea/2026.3/import-project-from-eclipse-page-1.html.md) | 002·042·071 |
| P2 | 생성자 호출을 Builder로 변경 | [Replace constructor with builder](https://www.jetbrains.com/help/idea/2026.3/replace-constructor-with-builder.html.md) | 035·037 |
| P2 | Jakarta Data 저장소·JDQL | [Jakarta Data](https://www.jetbrains.com/help/idea/2026.3/jakarta-data.html.md) | 059·060·068 |
| P2 | Bazel 프로젝트 가져오기·동기화 | [Bazel](https://www.jetbrains.com/help/idea/2026.3/bazel.html.md) | 069·070·071 |
| P2 | 여러 프로젝트를 하나의 Workspace로 결합 | [Workspaces](https://www.jetbrains.com/help/idea/2026.3/workspaces.html.md) | 001·002·071 |
| P2 | 웹 UI 테스트 자동화 | [Web UI Test Automation](https://www.jetbrains.com/help/idea/2026.3/ui-test-automation.html.md) | 084·106 |
| P2 | 외부 테스트 관리 시스템 | [TMS integration](https://www.jetbrains.com/help/idea/2026.3/test-management-systems.html.md) | 084·085 |
| P2 | 테스트 데이터 생성기 | [Generate test data](https://www.jetbrains.com/help/idea/2026.3/generate-test-data.html.md) | 084 |
| P2 | Mercurial·Perforce·Subversion 플러그인 | [Mercurial](https://www.jetbrains.com/help/idea/2026.3/using-mercurial-integration.html.md) · [Perforce](https://www.jetbrains.com/help/idea/2026.3/using-perforce-integration.html.md) · [Subversion](https://www.jetbrains.com/help/idea/2026.3/using-subversion-integration.html.md) | 090·093 |
| P2 | NetBeans 프로젝트 디렉터리 열기 | [Migrate from NetBeans](https://www.jetbrains.com/help/idea/2026.3/netbeans.html.md) | 002·071 |
| P2 | VS Code 설정 가져오기 | [Migrate from VS Code](https://www.jetbrains.com/help/idea/2026.3/how-to-move-to-intellij-idea-from-vs-code.html.md) | 112·113·114 |
| P2 | Cursor 설정 가져오기 | [Migrate from Cursor](https://www.jetbrains.com/help/idea/2026.3/migrate-from-cursor.html.md) | 112·113·114 |
| P2 | Windsurf 설정 가져오기 | [Migrate from Windsurf](https://www.jetbrains.com/help/idea/2026.3/migrate-from-windsurf.html.md) | 112·113·114 |
| P2 | GraalVM Native Image 디버깅 | [Debug GraalVM native images](https://www.jetbrains.com/help/idea/2026.3/debug-graalvm-native.html.md) | 066·067·075 |
| P2 | MCP 에이전트의 디버거 제어 | [Agentic debugging](https://www.jetbrains.com/help/idea/2026.3/agentic-debugging.html.md) | 075·080·116·117 |
| P2 | Debug Overhead 계측 | [Monitor debugger overhead](https://www.jetbrains.com/help/idea/2026.3/monitor-debugger-overhead.html.md) | 076·080·087 |
| P2 | 자연어 맞춤법·문법 검사 | [Natural languages](https://www.jetbrains.com/help/idea/2026.3/proofreading.html.md) | 037·038 |
| P2 | Ktor 프로젝트·라우트 | [Ktor](https://www.jetbrains.com/help/idea/2026.3/ktor.html.md) | 043·044·065 |
| P2 | Kotlin Exposed SQL DSL·DAO | [Exposed](https://www.jetbrains.com/help/idea/2026.3/exposed.html.md) | 044·059·105 |
| P2 | Terraform·OpenTofu·Terragrunt | [Terraform](https://www.jetbrains.com/help/idea/2026.3/terraform.html.md) | 099·100 |
| P2 | IDE Scripting Console | [IDE scripting console](https://www.jetbrains.com/help/idea/2026.3/ide-scripting-console.html.md) | 049·117 |

플러그인 조건을 기능 수와 혼동하면 안 된다. Bazel, Multi-Project Workspace, TMS, Test Data, Mercurial, Perforce, Subversion은 추가 설치가 필요하다. Jakarta Data는 Ultimate 구독 기능이다. Flyway·Liquibase·Spring Modulith·메시징·GitHub·GitLab 지원은 관련 번들 플러그인과 프로젝트 조건을 확인해야 한다. [Ant](https://www.jetbrains.com/help/idea/2026.3/ant.html.md)는 문서가 남아 있지만 최신 호환 플러그인이 2023.2까지이며, [Package Search](https://www.jetbrains.com/help/idea/2026.3/package-search.html.md)는 폐기된 플러그인이므로 2026.3 기본 기능으로 세지 않았다.

**가져오기 분기 구분:** Eclipse는 전용 외부 모델 마법사가 있다. NetBeans 문서는 폴더·pom.xml 열기와 원본 설정 보존을 안내한다. VS Code·Cursor·Windsurf 이주 문서는 첫 실행의 키맵·테마·확장·최근 프로젝트 **설정 가져오기**를 설명하며 프로젝트 소스 변환을 뜻하지 않는다. Git URL clone은 호스트 계정 목록과 인증, 대상 디렉터리 및 clone 이후 프로젝트 열기를 포함한다. 이 구분은 [공식 Import projects 문서](https://www.jetbrains.com/help/idea/2026.3/import-project-or-module-wizard.html.md)와 해당 이주 문서에 근거한다.

일반 New Project는 이전 [IDEA-WF-IMPORT-001](reference-requirements-20261201.json)에 넓게 포함됐지만 120행의 독립 항목은 아니며, 마법사 단계도 직접 검증되지 않았다. Spring Initializr(IDEA-051), 기존 소스 가져오기, Git clone, 다른 IDE의 설정 이주는 서로 다른 진입과 결과로 판정한다.

초기 1차 중복 판정은 41개 기록 중 `NetBeans`를 로컬 Open의 변형, `Eclipse`를 외부 모델 마법사의 변형, VS Code·Cursor·Windsurf를 한 설정 가져오기 흐름의 세 소스, 가져오기 뒤 신뢰·JDK·인덱스를 독립 진입점이 아닌 완료 검수 관문으로 묶었다. 이렇게 36개 작업 그룹이 남고, 그중 로컬 Open·외부 소스·설정 가져오기·Git clone·일반 New Project 5개 그룹은 2026-12-01 보충 요구에 이미 들어 있었다. 따라서 **1차에서 새로 드러난 독립 작업 후보는 31개 그룹**이었다. 31은 원본 설치본의 기능·Rocketbrain 구현·동작 일치가 검증된 수가 아니다.

## 이어서 조사할 범위

현재까지 공식 문서 1244개 고유 본문을 최소 1차로 선별했다. 절차 전체를 깊게 읽거나 설치본의 화면·동작을 직접 확인했다는 뜻은 아니다.

## 255개 본문 추가 판정

기존 미판정 255개 중 65개 문서에서 새 검수 항목 37개를 묶었다. 기존 31개 순신규 작업군과 진입·결과를 대조해 별도 작업군으로 판정했다. 원래의 가져오기 5개 보충 요구는 다시 세지 않았다. 아래 항목은 문서 기반 후보이며 원본 설치본에서 직접 누른 결과가 아니다.

| 우선 | 추가 검수 항목 | 공식 근거 | 수용 기준 |
| --- | --- | --- | --- |
| P2 | Gant 스크립트·타깃 실행 | [1](https://www.jetbrains.com/help/idea/2026.3/adding-gant-scripts.html.md) · [2](https://www.jetbrains.com/help/idea/2026.3/gant.html.md) · [3](https://www.jetbrains.com/help/idea/2026.3/running-gant-targets.html.md) | Project에서 .gant 생성 → 스크립트와 개별 target의 임시 실행 구성 선택 → Run 출력과 구성 저장 확인 |
| P1 | 정적 메서드를 인스턴스 메서드로 변환 | [1](https://www.jetbrains.com/help/idea/2026.3/convert-to-instance-method.html.md) | Refactor 진입과 대상 인스턴스 선택 → 호출부 미리보기·충돌 확인 → 메서드와 호출부 변경·undo 확인 |
| P1 | 필드·메서드·매개변수를 새 클래스로 추출 | [1](https://www.jetbrains.com/help/idea/2026.3/extract-into-class-refactorings.html.md) | Extract Into Class 진입 → 대상 멤버·새 클래스·위임 선택 → 생성 파일·참조 갱신·undo 확인 |
| P1 | Superclass 추출 | [1](https://www.jetbrains.com/help/idea/2026.3/extract-superclass.html.md) | 클래스에서 Extract Superclass 진입 → 이름·멤버·가시성 선택과 미리보기 → 새 상위 클래스·하위 참조·undo 확인 |
| P2 | Boolean 의미 반전 리팩터링 | [1](https://www.jetbrains.com/help/idea/2026.3/invert-boolean-refactoring.html.md) | Invert Boolean 진입 → 이름·사용처·충돌 검토 → 조건식과 호출부 변화·undo 확인 |
| P1 | 내부 클래스·인스턴스 메서드를 static으로 변환 | [1](https://www.jetbrains.com/help/idea/2026.3/make-method-static.html.md) | Make Static 진입 → 필요한 인스턴스 매개변수와 사용처 검토 → 선언·호출부·undo 확인 |
| P2 | 클래스·패키지 마이그레이션 규칙 적용 | [1](https://www.jetbrains.com/help/idea/2026.3/migrate.html.md) | Refactor > Migrate 진입 → 기존·신규 클래스 또는 패키지 매핑 선택 → 대상 범위 미리보기와 일괄 undo 확인 |
| P2 | 생성자를 팩터리 메서드로 치환 | [1](https://www.jetbrains.com/help/idea/2026.3/replace-constructor-with-factory-method.html.md) | Replace Constructor with Factory Method 진입 → 메서드 이름·위치·호출부 선택 → 팩터리와 호출부 변경·undo 확인 |
| P2 | 상속을 위임으로 치환 | [1](https://www.jetbrains.com/help/idea/2026.3/replace-inheritance-with-delegation.html.md) | Replace Inheritance with Delegation 진입 → 위임 필드·메서드 선택과 충돌 검토 → 계층·호출부 변경·undo 확인 |
| P2 | 가능한 참조를 인터페이스 타입으로 치환 | [1](https://www.jetbrains.com/help/idea/2026.3/use-interface-where-possible.html.md) | Use Interface Where Possible 진입 → 변경 범위·충돌 미리보기 → 선언·사용처 타입 변경·undo 확인 |
| P1 | 기존 모듈에 프레임워크 Facet 추가 | [1](https://www.jetbrains.com/help/idea/2026.3/adding-support-for-frameworks-and-technologies.html.md) | Project Structure > Facets 또는 Add Framework Support 진입 → 모듈·라이브러리·설정 선택 → 모델 파일·프로젝트 트리·재열기 결과 확인 |
| P2 | 소스 파일·선택 영역을 HTML로 내보내기 | [1](https://www.jetbrains.com/help/idea/2026.3/export-files-to-html.html.md) | Export to HTML 진입 → 범위·출력 경로·문법 색상 선택 → 생성 HTML 열기와 취소 확인 |
| P2 | 파일·선택 영역 인쇄 및 PDF 저장 | [1](https://www.jetbrains.com/help/idea/2026.3/print.html.md) | Print 진입과 범위 선택 → 미리보기·프린터/PDF·취소 → 생성 문서의 페이지·텍스트 확인 |
| P1 | 접근성·스크린리더 설정 | [1](https://www.jetbrains.com/help/idea/2026.3/accessibility.html.md) | 첫 실행 감지 또는 Settings 진입 → 키보드 초점·화면 낭독·색상·글꼴 설정 → 대화창·도구창에서 변경 결과 확인 |
| P2 | UI 언어·지역 변경 | [1](https://www.jetbrains.com/help/idea/2026.3/language-and-region.html.md) | Language and Region 설정 진입 → 언어·지역 선택과 재시작 → 메뉴·대화창·설정의 적용 결과 확인 |
| P1 | 알림 표시·기록·설정 | [1](https://www.jetbrains.com/help/idea/2026.3/notifications.html.md) | 상태 이벤트에서 알림 표시 → Notifications 도구창 기록 열기 → 종류별 끄기·복원·재시작 후 설정 확인 |
| P2 | 프로젝트 경로 변수 관리 | [1](https://www.jetbrains.com/help/idea/2026.3/absolute-path-variables.html.md) | Path Variables 설정 진입 → 이름·경로 추가·수정·삭제 → 프로젝트 재열기와 미해결 변수 안내 확인 |
| P0 | 애플리케이션 업데이트 확인·적용 | [1](https://www.jetbrains.com/help/idea/2026.3/update.html.md) | Help 업데이트 확인 진입 → 채널·버전·릴리스 정보·다운로드 상태 → 재시작·실패·롤백 또는 복구 결과 확인 |
| P2 | IntelliJ 프로젝트를 Eclipse 형식으로 내보내기 | [1](https://www.jetbrains.com/help/idea/2026.3/exporting-an-intellij-idea-project-to-eclipse.html.md) | File > Export > Project to Eclipse 진입 → 모듈·라이브러리 옵션과 제한 표시 → project/classpath 산출물과 취소 확인 |
| P2 | IDE 명령행 진입점 | [1](https://www.jetbrains.com/help/idea/2026.3/command-line-differences-viewer.html.md) · [2](https://www.jetbrains.com/help/idea/2026.3/command-line-formatter.html.md) · [3](https://www.jetbrains.com/help/idea/2026.3/install-plugins-from-the-command-line.html.md) · [4](https://www.jetbrains.com/help/idea/2026.3/command-line-merge-tool.html.md) · [5](https://www.jetbrains.com/help/idea/2026.3/opening-files-from-command-line.html.md) · [6](https://www.jetbrains.com/help/idea/2026.3/command-line-code-inspector.html.md) | 파일 열기·위치 지정·diff·merge 명령 실행 → format·inspect·plugin 설치 명령 실행 → 종료 코드·출력·실패 상태 확인 |
| P2 | 외부 Language Server 연결·파일 매핑 | [1](https://www.jetbrains.com/help/idea/2026.3/language-servers.html.md) | Language Servers 설정 진입 → 서버 명령·파일 패턴·시작/중지 → 완성·진단·탐색과 서버 오류 표시 확인 |
| P2 | TextMate 문법 번들 가져오기 | [1](https://www.jetbrains.com/help/idea/2026.3/textmate.html.md) | Editor > TextMate Bundles 진입 → 사용자 번들 가져오기·파일 확장자 매핑 → 강조 표시와 제거·재시작 후 상태 확인 |
| P1 | Spring 예약 작업·cron 지원 | [1](https://www.jetbrains.com/help/idea/2026.3/scheduled-tasks.html.md) | @Scheduled cron 설명·완성·검사 → 메서드 실행/트리거 진입과 결과 → 잘못된 cron·비활성 Bean 처리 확인 |
| P1 | Thymeleaf 템플릿 편집·미리보기 | [1](https://www.jetbrains.com/help/idea/2026.3/thymeleaf.html.md) | 템플릿 속성·표현식 완성 및 참조 탐색 → Spring 모델과 템플릿 연결 → 브라우저 프로토타입 미리보기·오류 확인 |
| P2 | XML에서 DTD 생성·XSD 변환 | [1](https://www.jetbrains.com/help/idea/2026.3/generating-dtd.html.md) | Tools > XML Actions > Generate DTD 진입 → 생성 위치와 DTD 내용 확인 → DTD to XSD 변환과 실패·undo 확인 |
| P2 | HTML·XML 전체 구조 검증 | [1](https://www.jetbrains.com/help/idea/2026.3/validating-web-content-files.html.md) | 편집 중 기본 진단과 전체 검증 진입 → 스키마·문서 유형 지정 → 검사 결과 창에서 위치 이동·재검증 확인 |
| P2 | Java shebang 스크립트 실행 | [1](https://www.jetbrains.com/help/idea/2026.3/shebang-scripts.html.md) | 확장자 없는 스크립트 인식 → 실행 구성·JDK·인자 선택 → Run 출력·오류·재실행 확인 |
| P2 | 웹 패키지·작업 러너 통합 | [1](https://www.jetbrains.com/help/idea/2026.3/using-bower-package-manager.html.md) · [2](https://www.jetbrains.com/help/idea/2026.3/using-grunt-task-runner.html.md) · [3](https://www.jetbrains.com/help/idea/2026.3/using-gulp-task-runner.html.md) · [4](https://www.jetbrains.com/help/idea/2026.3/installing-and-removing-external-software-using-node-package-manager.html.md) · [5](https://www.jetbrains.com/help/idea/2026.3/vite.html.md) · [6](https://www.jetbrains.com/help/idea/2026.3/using-webpack.html.md) | package/tasks 탐색기와 명령 선택 → 스크립트 실행·중지·출력 → 설정 파일 변경 후 작업 목록 갱신 확인 |
| P2 | 웹 린터·포맷터 통합 | [1](https://www.jetbrains.com/help/idea/2026.3/closure-linter.html.md) · [2](https://www.jetbrains.com/help/idea/2026.3/eslint.html.md) · [3](https://www.jetbrains.com/help/idea/2026.3/linters.html.md) · [4](https://www.jetbrains.com/help/idea/2026.3/jshint.html.md) · [5](https://www.jetbrains.com/help/idea/2026.3/jslint.html.md) · [6](https://www.jetbrains.com/help/idea/2026.3/prettier.html.md) · [7](https://www.jetbrains.com/help/idea/2026.3/using-stylelint-code-quality-tool.html.md) | ESLint/JSHint/JSLint/Stylelint/Prettier 구성 → 편집 중 진단·빠른 수정·저장 시 포맷 → 도구 부재·잘못된 설정 오류 확인 |
| P2 | JavaScript 테스트 프레임워크 실행·디버깅 | [1](https://www.jetbrains.com/help/idea/2026.3/running-unit-tests-on-jest.html.md) · [2](https://www.jetbrains.com/help/idea/2026.3/running-tests-on-jstestdriver.html.md) · [3](https://www.jetbrains.com/help/idea/2026.3/running-unit-tests-on-karma.html.md) · [4](https://www.jetbrains.com/help/idea/2026.3/running-unit-tests-on-mocha.html.md) · [5](https://www.jetbrains.com/help/idea/2026.3/protractor.html.md) · [6](https://www.jetbrains.com/help/idea/2026.3/test-react-applications.html.md) · [7](https://www.jetbrains.com/help/idea/2026.3/vitest.html.md) | 테스트 탐지와 gutter·문맥 메뉴 진입 → 단일/전체 실행·디버그·재실행 → 결과 트리·실패 diff·커버리지 확인 |
| P3 | CSS·JavaScript 압축 산출물 생성 | [1](https://www.jetbrains.com/help/idea/2026.3/compressing-css.html.md) · [2](https://www.jetbrains.com/help/idea/2026.3/minifying-javascript.html.md) | minifier 설정과 원본 파일 선택 → 압축 산출물 생성 위치·변경 감지 → 원본 보존·오류·중지 확인 |
| P2 | Next.js 프로젝트·라우트 개발 | [1](https://www.jetbrains.com/help/idea/2026.3/next.html.md) | 새/기존 Next.js 프로젝트 진입 → 라우트·구성 완성·탐색 → 개발 서버 실행·디버그 결과 확인 |
| P2 | Nuxt 프로젝트·라우트 개발 | [1](https://www.jetbrains.com/help/idea/2026.3/nuxt.html.md) | 새/기존 Nuxt 프로젝트 진입 → 페이지·구성 완성·탐색 → 개발 서버 실행·디버그 결과 확인 |
| P2 | Tailwind CSS 클래스 지원 | [1](https://www.jetbrains.com/help/idea/2026.3/tailwind-css.html.md) | 설정 파일·클래스 인식 → 완성·문서·색상 미리보기 → 오류 강조와 구성 변경 후 재분석 확인 |
| P2 | 저작권 프로필과 파일 헤더 적용 | [1](https://www.jetbrains.com/help/idea/2026.3/copyright.html.md) | Copyright 프로필·범위 설정 → 새/기존 파일에 헤더 적용 → 중복 방지·미리보기·undo 확인 |
| P1 | Java 문자열 국제화와 Resource Bundle 편집 | [1](https://www.jetbrains.com/help/idea/2026.3/hard-coded-string-literals.html.md) · [2](https://www.jetbrains.com/help/idea/2026.3/internationalization-and-localization.html.md) · [3](https://www.jetbrains.com/help/idea/2026.3/properties-files.html.md) · [4](https://www.jetbrains.com/help/idea/2026.3/resource-bundle.html.md) | hard-coded 문자열 검사·i18nize 진입 → 키·번들·locale 선택과 코드 치환 → bundle 편집·누락 번역 진단·undo 확인 |
| P3 | 텍스트 기본 방향 설정 | [1](https://www.jetbrains.com/help/idea/2026.3/text-direction.html.md) | 편집기 텍스트 방향 설정 진입 → LTR/RTL 렌더링과 caret 이동 → 재열기 후 설정 유지 확인 |

이 단계까지 후보 78개 기록은 73개 작업군이었고, 종전 보충 요구와 중복된 5개를 빼면 순신규 68개였다. 진입·결과 수용 기준은 [후보 JSON](idea-official-gap-triage-20261202.json), 본문 해시와 문서 판정은 [255개 본문 JSON](idea-official-body-review-20261202.json)에 기록했다.

## 잠정 연결 338개 본문 재판정

기존 행으로 잠정 연결했던 338개 중 50개 문서가 새 후보의 근거가 됐다. IDE CLI 개요는 앞선 후보 061과 합쳤고, 나머지 49개 문서는 39개 새 작업군으로 묶었다. 기존 행 재연결·플러그인 조건·참조 문서의 판단은 [338개 본문 원장](idea-official-provisional-body-review-20261202.json)에 URL별로 기록했다.

| 우선 | 추가 검수 항목 | 공식 근거 | 수용 기준 |
| --- | --- | --- | --- |
| P1 | 파일 유형·확장자 연결과 파일별 재정의 | [1](https://www.jetbrains.com/help/idea/2026.3/creating-and-registering-file-types.html.md) | Editor > File Types에서 유형·패턴 추가 → 파일별 유형 재정의와 우선순위 확인 → 재열기 후 완성·진단·아이콘 변경과 취소 |
| P1 | 사용자 파일 범위와 색상 | [1](https://www.jetbrains.com/help/idea/2026.3/configuring-scopes-and-file-colors.html.md) | scope 식 생성·편집·삭제 → Project·검색·검사의 범위 선택 → 파일 색상·저장·재열기 결과 |
| P2 | Presentation Assistant 명령·단축키 팝업 | [1](https://www.jetbrains.com/help/idea/2026.3/presentation-assistant.html.md) | View > Appearance 토글 → 명령 실행 시 이름·단축키 팝업 → 크기·표시 시간·끄기·재시작 상태 |
| P1 | 도구창 트리 Speed Search | [1](https://www.jetbrains.com/help/idea/2026.3/speed-search-in-the-tool-windows.html.md) | Project·Structure·Commit·Database 트리에서 입력 → 일치 강조·선택 이동·Esc → 검색과 트리 필터 전환 결과 |
| P2 | GitHub fork 생성·upstream 동기화 | [1](https://www.jetbrains.com/help/idea/2026.3/fork-github-projects.html.md) | 원본 저장소 fork·복제 → upstream과 Sync Fork → PR 경로·권한·인증 실패 결과 |
| P2 | 커밋 이슈 링크 규칙 | [1](https://www.jetbrains.com/help/idea/2026.3/handling-issues.html.md) | Issue Navigation 정규식·URL 템플릿 → Git Log에서 이슈 링크 표시·열기 → 잘못된 패턴·재시작 상태 |
| P2 | GitHub Gist·GitLab Snippet 공유 | [1](https://www.jetbrains.com/help/idea/2026.3/share-code-with-gists.html.md) · [2](https://www.jetbrains.com/help/idea/2026.3/share-code-with-gitlab-snippets.html.md) | 소스·파일·폴더·콘솔에서 공유 진입 → 공개 범위·설명·프로젝트·계정 선택 → 생성 URL·취소·인증 실패 결과 |
| P1 | GPG 커밋 서명 | [1](https://www.jetbrains.com/help/idea/2026.3/set-up-GPG-commit-signing.html.md) | GPG 경로·키·서명 설정 → 커밋 시 passphrase·서명 처리 → 로그 서명 상태·실패·재시작 확인 |
| P1 | Git 태그 생성·조회·전송·삭제 | [1](https://www.jetbrains.com/help/idea/2026.3/use-tags-to-mark-specific-commits.html.md) | Git widget/Log에서 태그 생성·재배정 → 태그 checkout·fetch·push → 삭제·충돌·원격 결과 확인 |
| P0 | 프로젝트별 VCS 활성화와 루트 매핑 | [1](https://www.jetbrains.com/help/idea/2026.3/enabling-version-control.html.md) | VCS 메뉴 활성화·루트 지정/해제 → 하위 폴더별 VCS와 Commit/Log 전환 → 재열기 후 매핑·잘못된 루트 상태 |
| P2 | XML 인스턴스·XSD 상호 생성 | [1](https://www.jetbrains.com/help/idea/2026.3/generating-instance-document-from-xml-schema.html.md) · [2](https://www.jetbrains.com/help/idea/2026.3/generating-xml-schema-from-instance-document.html.md) | Tools > XML Actions에서 두 생성 대화창 → 입력 경로·이름·옵션·미리보기 → 생성 파일·취소·오류·undo |
| P1 | JSON·JSON5·JSON Schema 편집 | [1](https://www.jetbrains.com/help/idea/2026.3/json.html.md) | JSON/JSON5 파싱·포맷·완성 → 사용자 JSON Schema 연결·해제·충돌 → 검사 결과와 재열기 상태 |
| P2 | Markdown 편집·미리보기 | [1](https://www.jetbrains.com/help/idea/2026.3/markdown.html.md) | 전용 편집·서식·링크/이미지 삽입 → 편집기/미리보기 배치·스크롤 → 설정·재열기·오류 상태 |
| P1 | XML 편집과 XSD·DTD 참조 연결 | [1](https://www.jetbrains.com/help/idea/2026.3/referencing-xml-schemas-and-dtds.html.md) · [2](https://www.jetbrains.com/help/idea/2026.3/working-with-xml.html.md) | XML namespace·구조 완성·검사 → 알 수 없는 스키마 quick fix로 로컬/원격 연결 → 참조 이동·오프라인·재열기 상태 |
| P2 | Shell 스크립트 편집·검사·실행 | [1](https://www.jetbrains.com/help/idea/2026.3/shell-scripts.html.md) | .sh 완성·문서·rename → ShellCheck/shfmt 설정·진단·실패 → run/debug 구성·출력·재열기 상태 |
| P2 | XML 전용 리팩터링 | [1](https://www.jetbrains.com/help/idea/2026.3/xml-refactorings.html.md) | Refactor > XML Refactorings 진입 → 프로젝트·모듈·디렉터리·파일 범위 → preview·충돌·변경·undo |
| P1 | YAML 스키마 기반 편집 | [1](https://www.jetbrains.com/help/idea/2026.3/yaml.html.md) | anchor·alias·스키마 연결 → 완성·중복 키 검사·key 복사 → 서식·들여쓰기·재열기 결과 |
| P1 | 컴파일된 클래스 Bytecode Viewer | [1](https://www.jetbrains.com/help/idea/2026.3/bytecode-viewer.html.md) | class 파일에서 View > Show Bytecode → 디컴파일 보기와 bytecode 보기 전환 → 재컴파일·소스 이동·플러그인 비활성 결과 |
| P1 | 디버거 Memory 탭의 실시간 객체 분석 | [1](https://www.jetbrains.com/help/idea/2026.3/analyze-objects-in-the-jvm-heap.html.md) | Debug > Memory에서 클래스·인스턴스 선택 → 참조·retained 경로 탐색 → 중단/재시작·메모리 증가·덤프 비교 |
| P1 | Extract Parameter·Functional Parameter | [1](https://www.jetbrains.com/help/idea/2026.3/extract-parameter.html.md) | Refactor > Extract > Parameter/Functional Parameter → 새 인자·기본값·부작용·충돌 검토 → 호출부 갱신·빌드·undo |
| P1 | 중복 코드 검색 후 호출부 치환 | [1](https://www.jetbrains.com/help/idea/2026.3/find-and-replace-code-duplicates.html.md) | 메서드·상수에서 Find and Replace Code Duplicates → 범위 선택·후보별 교체 승인/거절 → 호출부 치환·실패·undo |
| P1 | Maven POM Extract Managed Dependency·Property | [1](https://www.jetbrains.com/help/idea/2026.3/maven-refactorings.html.md) | POM 의존성·값에서 Extract/Introduce 진입 → 대상 부모·프로퍼티 이름·범위 선택 → POM 참조 갱신·동기화·undo |
| P0 | Run Anything 팝업과 명령 라우팅 | [1](https://www.jetbrains.com/help/idea/2026.3/running-anything.html.md) | Ctrl 두 번으로 팝업 표시 → 구성·명령·작업·최근 프로젝트·HTTP 제안 → 실행기 위임·취소·오류·재호출 상태 |
| P1 | 코드·프로젝트 항목 북마크 | [1](https://www.jetbrains.com/help/idea/2026.3/bookmarks.html.md) | 줄·파일·폴더 북마크 및 mnemonic → Bookmarks 창에서 목록·순서·이동·삭제 → 브랜치 전환과 재시작 후 유지 |
| P1 | Javadoc 작성·렌더링·API 문서 생성 | [1](https://www.jetbrains.com/help/idea/2026.3/javadocs.html.md) | Javadoc stub·태그·검사·렌더링 → Generate JavaDoc 범위·출력·옵션 → 생성 API 문서·오류·재열기 |
| P2 | 편집기 Command Completion | [1](https://www.jetbrains.com/help/idea/2026.3/command-completion.html.md) | 편집 문맥에서 command completion 진입 → 코드 동작 제안·필터·미리보기 → 선택 적용·취소·undo |
| P2 | 로컬 모델 Full Line Completion | [1](https://www.jetbrains.com/help/idea/2026.3/full-line-code-completion.html.md) | Inline 완성 설정·언어별 활성화 → 제안 표시·Tab 수락·무시 → 모델 부재·성능·설정 지속 |
| P2 | 편집기 매크로 기록·편집·재생 | [1](https://www.jetbrains.com/help/idea/2026.3/using-macros-in-the-editor.html.md) | Edit > Macros 시작·중지·이름 부여 → 편집·단축키 지정·재생 → 지원하지 않는 동작·공유·재시작 결과 |
| P2 | RegExp Search Inspection 사용자 정의 | [1](https://www.jetbrains.com/help/idea/2026.3/regex-search-and-replace-inspections.html.md) | Inspections > Add RegExp Search Inspection → 검색·치환 regex·범위·심각도 설정 → 실시간 강조·quick fix·저장·삭제 |
| P1 | 편집기 Sticky Lines 표시·이동 | [1](https://www.jetbrains.com/help/idea/2026.3/sticky-lines.html.md) | View/Editor 설정에서 켜기·최대 줄 수 → 중첩 클래스·메서드 스크롤 결과 → 고정 줄 클릭·끄기·재시작 지속 |
| P1 | 자동 저장 트리거와 파일 되돌리기 | [1](https://www.jetbrains.com/help/idea/2026.3/saving-and-reverting-changes.html.md) | 자동 저장 트리거와 수동 저장 설정 → 저장 시 동작·컴파일/실행 이벤트 → Revert·취소·Local History와 차이 |
| P1 | 파일 인코딩·줄 끝 형식 관리 | [1](https://www.jetbrains.com/help/idea/2026.3/encoding.html.md) · [2](https://www.jetbrains.com/help/idea/2026.3/configuring-line-endings-and-line-separators.html.md) | BOM·선언·기본값의 인코딩 판정 → 상태바/Settings에서 파일·프로젝트 변환 → 문자 손실 경고·줄 끝 변경·재열기 |
| P2 | Smart Keys의 괄호·인용부호 자동 짝 | [1](https://www.jetbrains.com/help/idea/2026.3/completing-punctuation.html.md) | Smart Keys 개별 토글 → 괄호·quote·JSP 짝 자동 삽입 → 덮어쓰기·삭제·undo·재시작 |
| P1 | 상속 메서드 Implement·Override 생성 | [1](https://www.jetbrains.com/help/idea/2026.3/implementing-methods-of-an-interface.html.md) · [2](https://www.jetbrains.com/help/idea/2026.3/overriding-methods-of-a-superclass.html.md) | Implement/Override chooser 진입 → 상위 타입·다중 메서드·기본 본문 선택 → 생성 서명·import·충돌·undo |
| P1 | 선택 코드 Surround With | [1](https://www.jetbrains.com/help/idea/2026.3/surrounding-blocks-of-code-with-language-constructs.html.md) | 선택 코드에서 Surround With 진입 → 언어·문맥별 템플릿 목록·미리보기 → 삽입·caret·undo·부적합 문맥 |
| P2 | Kubernetes Pod 원격 디버깅 | [1](https://www.jetbrains.com/help/idea/2026.3/debugging-in-kubernetes.html.md) | Pod 선택·ephemeral/agent 디버그 진입 → 컨테이너·포트·소스 매핑·연결 → 중단점·세션 종료·권한 실패 |
| P1 | Docker·Compose의 Java/Spring 실행·디버깅 | [1](https://www.jetbrains.com/help/idea/2026.3/deploying-a-web-app-into-an-app-server-container.html.md) · [2](https://www.jetbrains.com/help/idea/2026.3/docker-tutorial-tomcat-debug.html.md) · [3](https://www.jetbrains.com/help/idea/2026.3/running-a-java-app-in-a-container.html.md) · [4](https://www.jetbrains.com/help/idea/2026.3/run-and-debug-a-spring-boot-application-using-docker-compose.html.md) | Java·Spring 실행 구성의 Docker 대상 선택 → 빌드·기동·포트·소스 매핑 → 중단점·로그·재기동·실패 복구 |
| P2 | 브라우저·Node Live Edit와 실제 DOM 검사 | [1](https://www.jetbrains.com/help/idea/2026.3/live-editing.html.md) · [2](https://www.jetbrains.com/help/idea/2026.3/live-editing-in-node-js-applications.html.md) · [3](https://www.jetbrains.com/help/idea/2026.3/viewing-actual-html-dom.html.md) | 디버그 세션에서 편집 즉시 반영 → Debug > Elements 실제 DOM·소스 이동 → 종료·재시작·동기화 실패 결과 |
| P2 | CSS 전처리 컴파일과 File Watcher | [1](https://www.jetbrains.com/help/idea/2026.3/transpiling-sass-less-and-scss-to-css.html.md) | 전처리기/File Watcher 템플릿 설정 → 원본 저장 후 CSS 출력과 경로 확인 → 컴파일 오류·중지·재열기 상태 |

잠정 연결 338개 재판정까지 후보 117개 기록은 112개 작업군이었고, 이전 보충 요구 5개를 제외한 순신규는 107개 그룹이었다.

## View·도구창 동작 18개 본문

정적 화면 대신 [View 상태 전환 요구](idea-view-customization-20261202.md) 10개를 IDEA-001, 설정 동기화 IDEA-112, 플러그인 IDEA-114에 연결했다. 메뉴·툴바의 사용자 액션 구성은 Quick Lists 팝업과 구분했다.

| 우선 | 추가 검수 항목 | 공식 근거 | 수용 기준 |
| --- | --- | --- | --- |
| P1 | 메인 메뉴·툴바 액션 구성 | [1](https://www.jetbrains.com/help/idea/2026.3/customize-actions-menus-and-toolbars.html.md) · [2](https://www.jetbrains.com/help/idea/2026.3/menus-and-toolbars-appearance-settings.html.md) | Main Toolbar와 Main Menu에 Add Action·구분선을 추가하고 순서를 바꾼다. → 숨김·삭제·아이콘 교체 뒤 실제 상단 위치와 메뉴 팝업을 확인한다. → Restore로 기본 배치를 되돌리고 설정 저장·재시작 결과를 확인한다. |

## P0/P1 우선 비 UI 145개 본문

프로젝트 수명주기, IDE 설정 복원, 인증서, 프로젝트 없는 파일 편집 등 8개 독립 작업군을 새로 분리했다. 이미 있던 모듈 설정은 IDEA-071에 수용 기준을 추가했고, JPA Console과 Spring Data 파생 메서드의 근거는 분리했다. [145개 본문 원장](idea-priority-residual-body-review-20261202.json)에 페이지별 판정을 기록했다.

| 우선 | 추가 검수 항목 | 공식 근거 | 수용 기준 |
| --- | --- | --- | --- |
| P0 | 최근 프로젝트·창 수명주기 관리 | [1](https://www.jetbrains.com/help/idea/2026.3/open-close-and-move-projects.html.md) | Home 최근 프로젝트 검색·그룹·아이콘 변경과 여러 프로젝트 열기를 확인한다. → 새 창/현재 창/묻기 선택, 재시작 시 다시 열기, 프로젝트 창 전환을 확인한다. → 프로젝트 위치 이동·기본 저장 위치·Close Project/All/Other와 취소·재열기 결과를 확인한다. |
| P1 | IDE 전역 기본 설정 백업·복원 | [1](https://www.jetbrains.com/help/idea/2026.3/restore-default-settings.html.md) | File > Manage IDE Settings > Restore Default Settings에서 확인 팝업과 취소를 확인한다. → Restore and Restart 뒤 기본 설정과 자동 생성된 백업 위치를 확인한다. → Import Settings로 백업을 재적용하고 현재 설정 덮어쓰기·재시작 결과를 확인한다. |
| P1 | IDE 로컬 서버 인증서 신뢰 관리 | [1](https://www.jetbrains.com/help/idea/2026.3/ssl-certificates.html.md) · [2](https://www.jetbrains.com/help/idea/2026.3/settings-tools-server-certificates.html.md) | Settings > Appearance & Behavior > System Settings > Server Certificates에서 .crt/.cer/.pem 신뢰 루트를 추가·상세 조회·제거한다. → 미신뢰 서버 안내에서 거부·재시도와 IDE 관리 Maven/Gradle/HTTPS 연결 결과를 확인한다. → 재시작 뒤 IDE/JDK 신뢰와 외부 Git CLI 인증서 경로를 별도로 확인한다. |
| P1 | 프로젝트 없이 Home에서 파일 열기·편집 | [1](https://www.jetbrains.com/help/idea/2026.3/files-without-project.html.md) | 프로젝트 없는 Home에서 Open/drag 또는 New Text File로 파일을 열고 언어를 선택한다. → 새 Untitled 파일의 저장 위치·이름, 기존 파일 자동 저장, 종료 후 미저장 탭 복원을 확인한다. → 첫 파일 신뢰 팝업에서 Safe Mode/Trust File 및 신뢰 위치 설정과 취소를 확인한다. |
| P2 | 프로젝트 이미지 미리보기·외부 편집 | [1](https://www.jetbrains.com/help/idea/2026.3/view-images-in-ide.html.md) | Project 트리와 이미지 참조에서 열기·Quick Definition 팝업을 확인한다. → Jump to external editor 및 편집기 경로 변경·실패를 확인한다. → 이미지를 Resources Root로 가져와 경로 붙여넣기와 재열기 결과를 확인한다. |
| P1 | 새 프로젝트 기본 설정과 프로젝트별 설정 범위 | [1](https://www.jetbrains.com/help/idea/2026.3/configure-project-settings.html.md) | Settings에서 프로젝트 표식과 전역 설정 범위를 확인한다. → File > New Projects Setup > Settings for New Projects 변경 후 새 프로젝트에 적용된 값을 확인한다. → 기존 프로젝트에 영향이 없는지, VCS 공유 가능 설정과 로컬 전용 설정을 확인한다. |
| P2 | Learn 도구창의 IDE 기능 교육 | [1](https://www.jetbrains.com/help/idea/2026.3/feature-trainer.html.md) | View > Tool Windows > Learn 및 Help > Learn IDE Features 진입을 확인한다. → 교육 프로젝트를 열고 수업 전환·중단·진행 기록을 확인한다. → Settings > Tools > Features Trainer에서 알림·진행 초기화와 플러그인 비활성 상태를 확인한다. |
| P3 | 레거시 프로젝트 형식을 디렉터리 기반으로 변환 | [1](https://www.jetbrains.com/help/idea/2026.3/creating-and-managing-projects.html.md) | .ipr 프로젝트를 열고 현재 파일 기반 형식을 확인한다. → File > Manage IDE Settings > Save as Directory-Based Format을 실행한다. → .idea 산출물과 재열기·VCS 공유 결과 및 취소/복구를 확인한다. |

## 잔여 비 UI 218개 본문

Artifact 구성·Build Artifacts와 별도 HTTP Client CLI 실행을 새 독립 흐름으로 분리했다. Confirm Drop은 이미 DataGrip 후보 DG-NEW-DROP-OBJECT에 있으므로 중복하지 않았다. [218개 본문 원장](idea-residual-nonui-body-review-20261202.json)에 기존 행·조건·참조 문서 연결을 기록했다.

| 우선 | 추가 검수 항목 | 공식 근거 | 수용 기준 |
| --- | --- | --- | --- |
| P1 | JAR·WAR 등 Artifact 구성과 빌드 | [1](https://www.jetbrains.com/help/idea/2026.3/working-with-artifacts.html.md) · [2](https://www.jetbrains.com/help/idea/2026.3/artifacts.html.md) · [3](https://www.jetbrains.com/help/idea/2026.3/create-jar-from-modules-dialog.html.md) · [4](https://www.jetbrains.com/help/idea/2026.3/output-layout-tab.html.md) · [5](https://www.jetbrains.com/help/idea/2026.3/project-structure-artifacts-java-fx-tab.html.md) · [6](https://www.jetbrains.com/help/idea/2026.3/maven-tab.html.md) · [7](https://www.jetbrains.com/help/idea/2026.3/validation-tab.html.md) | File > Project Structure > Artifacts에서 JAR from modules with dependencies, 시작 클래스, manifest, 출력 레이아웃을 설정한다. → Build > Build Artifacts에서 Build/Rebuild/Clean과 오류 결과 및 생성된 JAR/WAR 내용을 확인한다. → Run 구성의 Before Launch Build Artifacts, JAR 실행, 저장·재열기·취소를 확인한다. |
| P2 | HTTP Client CLI로 .http 요청·테스트 실행 | [1](https://www.jetbrains.com/help/idea/2026.3/http-client-cli.html.md) | CLI 또는 컨테이너에서 .http 파일을 실행하고 환경·비밀 변수 선택을 확인한다. → 요청·응답·테스트 상태·출력 레벨·응답 파일과 실패 종료 코드를 확인한다. → IDE HTTP Client와 결과를 대조하고 공식 미지원 SSL/OAuth2 상황의 안내를 확인한다. |

## UI Reference 283개 본문

기존 View 검토의 8개와 중복되는 283개 공식 UI Reference 문서를 [별도 원장](idea-ui-reference-body-review-20261202.json)에서 선별했다. 새 독립 흐름 6개를 기존 인증서 후보 121 및 다른 요구와 대조했다. 원본 설치본 클릭과 Rocketbrain 동등성은 0건이다.

| 우선 | 추가 검수 항목 | 공식 근거 | 수용 기준 |
| --- | --- | --- | --- |
| P1 | 클래스·파일·패키지·디렉터리 Copy 리팩터링 | [1](https://www.jetbrains.com/help/idea/2026.3/copy-dialog.html.md) | Project/Editor의 Refactor | Copy 진입과 취소 → 새 이름, 대상 디렉터리·패키지·소스 루트 선택 및 경로 생성 → Open in editor와 대상 충돌·생성 결과 확인 |
| P0 | 열린 파일의 외부 변경과 미저장 편집 충돌 해결 | [1](https://www.jetbrains.com/help/idea/2026.3/file-cache-conflict.html.md) | 미저장 편집 중 외부 프로세스로 같은 파일 변경 시 충돌 대화창 표시 → Load FS Changes와 Keep Memory Changes의 서로 다른 파일·편집기 결과 → Show Difference에서 좌우 버전 비교·병합·취소 뒤 저장 결과 확인 |
| P1 | IDE HTTP/SOCKS 프록시 설정과 연결 검사 | [1](https://www.jetbrains.com/help/idea/2026.3/settings-http-proxy.html.md) | Settings | HTTP Proxy에서 No proxy/Auto-detect/PAC/Manual HTTP·SOCKS 전환 → 인증·예외 호스트·Remember와 Clear Passwords 상태 확인 → Check Connection 성공·실패·취소 확인; Git CLI 경로에 동일 설정이 적용된다고 가정하지 않음 |
| P2 | Swing GUI Designer 폼 설정과 생성 산출물 | [1](https://www.jetbrains.com/help/idea/2026.3/gui-designer.html.md) · [2](https://www.jetbrains.com/help/idea/2026.3/design-gui-using-swing.html.md) | Swing GUI form 생성·열기와 레이아웃 매니저 선택 → 바이너리 클래스/Java 소스 생성 방식 전환 및 빌드 결과 확인 → Gradle 위임 시 Java 소스 생성 제한과 재열기 결과 확인 |
| P1 | 버전 관리·DB 인증 정보 저장 방식 선택 | [1](https://www.jetbrains.com/help/idea/2026.3/reference-ide-settings-password-safe.html.md) | Settings | Passwords에서 Windows에서 사용 가능한 KeePass/저장 안 함 선택 → 재시작 후 보호 리소스 재접속 시 기억·재입력 결과 → 자격 증명 갱신은 선택한 외부 저장소에서 수행되는 범위 표시; 비밀값 노출 없음 |
| P1 | 프로젝트 열기 때 Run/Debug 구성 자동 시작 | [1](https://www.jetbrains.com/help/idea/2026.3/settings-tools-startup-tasks.html.md) | Settings | Tools | Startup Tasks에서 기존 구성 추가·편집·제거 → 프로젝트 재열기 때 해당 실행 구성이 자동 시작되는지 확인 → Shared 선택과 공유 가능 구성 제한·저장 범위 확인 |

현재 후보 134개 기록은 129개 작업군이고, 이전 보충 요구 5개를 제외한 순신규는 124개 그룹이다. 원본 IntelliJ 화면과 Rocketbrain 동작 일치는 이번 문서 조사에서 확인하지 않았다.
