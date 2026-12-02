# IntelliJ IDEA 2026.3 공식 목차 추가 대조

2026-12-02 기준 [공식 문서 목차](https://www.jetbrains.com/help/idea/2026.3/llms.txt)의 1,244개 페이지 제목을 기존 [120개 IDEA 행](idea-functional-inventory-20261202.json)과 대조하고, 대표 문서를 읽어 **추가 검수 항목 78개**를 기록했다. 소스별 변형과 이미 있던 가져오기 요구를 합치면 새 독립 작업 후보는 **68개 그룹**이다. 기존 누락 후보 7개와 별개로 비교했으며 GitHub Enterprise는 일반 Git clone의 특수 사례로 중복 계수하지 않았다. 문서 페이지 수를 기능 수로 환산하지 않았다.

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

초기 1차 초기 1차 중복 판정은 41개 기록 중 `NetBeans`를 로컬 Open의 변형, `Eclipse`를 외부 모델 마법사의 변형, VS Code·Cursor·Windsurf를 한 설정 가져오기 흐름의 세 소스, 가져오기 뒤 신뢰·JDK·인덱스를 독립 진입점이 아닌 완료 검수 관문으로 묶었다. 이렇게 36개 작업 그룹이 남고, 그중 로컬 Open·외부 소스·설정 가져오기·Git clone·일반 New Project 5개 그룹은 2026-12-01 보충 요구에 이미 들어 있었다. 따라서 **1차에서 새로 드러난 독립 작업 후보는 31개 그룹**이었다. 31은 원본 설치본의 기능·Rocketbrain 구현·동작 일치가 검증된 수가 아니다.

## 이어서 조사할 범위

이번 기록에는 255개 공식 본문 재판정이 추가됐다. 989개는 제목 분류 수준이며, 실제 설치본의 화면·동작은 이 조사에서 직접 확인하지 않았다.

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

전체 78개 후보 기록은 73개 작업군이다. 종전 보충 요구와 중복된 5개를 빼면 새 검수 작업군은 68개다. 진입·결과 수용 기준은 [후보 JSON](idea-official-gap-triage-20261202.json), 본문 해시와 문서 판정은 [본문 JSON](idea-official-body-review-20261202.json)에 기록했다.
