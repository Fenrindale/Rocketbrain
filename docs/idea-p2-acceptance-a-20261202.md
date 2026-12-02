# IntelliJ P2 수용 기준: 앞쪽 32개

IntelliJ IDEA 2026.3 공식 문서 기반 P2 후보 64개 중 원장 순서의 앞쪽 32개를 정리했다. 각 항목의 진입 위치, 활성 조건, 팝업, 입력·취소, 오류, 성공, 재시작 결과는 [7단계 JSON 원장](idea-p2-acceptance-a-20261202.json)에 있다.

**원본 전체 흐름 검증 0개, Rocketbrain 설치본 동등성 검증 0개**다. 공식 설명에서 직접 확인하지 못한 결과는 원본 설치본의 확인 항목으로 둔다.

| 요구 ID | 작업 흐름 | 공식 근거 | 첫 재생 진입 |
| --- | --- | --- | --- |
| `IDEA-OFFICIAL-GAP-006` | 생성자 호출을 Builder로 치환 | [공식 도움말](https://www.jetbrains.com/help/idea/2026.3/replace-constructor-with-builder.html.md) | Java 생성자 호출에 캐럿을 두고 intention 목록에서 Replace Constructor with Builder를 연다. |
| `IDEA-OFFICIAL-GAP-013` | Jakarta Data 저장소·JDQL 개발 | [공식 도움말](https://www.jetbrains.com/help/idea/2026.3/jakarta-data.html.md) | Jakarta Data 의존성이 있는 프로젝트에서 Repository와 JDQL을 편집하고 JPA Console·Beans 도구창 진입을 확인한다. |
| `IDEA-OFFICIAL-GAP-015` | Bazel 프로젝트 가져오기·동기화·대상 실행 | [공식 도움말](https://www.jetbrains.com/help/idea/2026.3/bazel.html.md) | Home/Open에서 Bazel 작업 폴더와 .bazelproject를 각각 선택하고 가져오기 진입을 확인한다. |
| `IDEA-OFFICIAL-GAP-016` | 여러 프로젝트를 하나의 Workspace로 결합 | [공식 도움말](https://www.jetbrains.com/help/idea/2026.3/workspaces.html.md) | Home의 New Workspace에서 빈 Workspace를 만들고 기존 폴더·원격 저장소 프로젝트 추가로 진입한다. |
| `IDEA-OFFICIAL-GAP-017` | 웹 UI 테스트 자동화 프로젝트·실행 흐름 | [공식 도움말](https://www.jetbrains.com/help/idea/2026.3/ui-test-automation.html.md) | Playwright·Selenium 등 지원 프레임워크의 새 프로젝트/테스트 생성과 기존 테스트의 gutter 실행으로 진입한다. |
| `IDEA-OFFICIAL-GAP-018` | 외부 테스트 관리 시스템 연결 | [공식 도움말](https://www.jetbrains.com/help/idea/2026.3/test-management-systems.html.md) | Settings > Tools > Test Management Systems에서 서버 연결을 설정하고 TMS 도구창으로 이동한다. |
| `IDEA-OFFICIAL-GAP-019` | 테스트 데이터 생성기 | [공식 도움말](https://www.jetbrains.com/help/idea/2026.3/generate-test-data.html.md) | 편집기의 Generate 메뉴에서 Test Data 생성기를 열고 데이터 종류·대상 삽입 위치를 확인한다. |
| `IDEA-OFFICIAL-GAP-023` | Mercurial·Perforce·Subversion VCS 플러그인 호환 흐름 | [공식 도움말](https://www.jetbrains.com/help/idea/2026.3/using-mercurial-integration.html.md) | Mercurial·Perforce·Subversion 플러그인을 각각 설치·활성화하고 Version Control 설정의 Directory Mappings에 진입한다. |
| `IDEA-OFFICIAL-GAP-027` | NetBeans 프로젝트 디렉터리 열기 | [공식 도움말](https://www.jetbrains.com/help/idea/2026.3/netbeans.html.md) | Home/Open에서 NetBeans 프로젝트 폴더와 pom.xml을 각각 선택한다. |
| `IDEA-OFFICIAL-GAP-028` | VS Code 환경 설정 가져오기 | [공식 도움말](https://www.jetbrains.com/help/idea/2026.3/how-to-move-to-intellij-idea-from-vs-code.html.md) | 첫 실행 Import Settings 화면에서 감지된 Visual Studio Code 소스를 선택한다. |
| `IDEA-OFFICIAL-GAP-029` | Cursor 환경 설정 가져오기 | [공식 도움말](https://www.jetbrains.com/help/idea/2026.3/migrate-from-cursor.html.md) | 첫 실행 Import Settings에서 감지된 Cursor 소스를 선택한다. |
| `IDEA-OFFICIAL-GAP-030` | Windsurf 환경 설정 가져오기 | [공식 도움말](https://www.jetbrains.com/help/idea/2026.3/migrate-from-windsurf.html.md) | 첫 실행 Import Settings에서 감지된 Windsurf 소스를 선택한다. |
| `IDEA-OFFICIAL-GAP-034` | GraalVM Native Image 소스 디버깅 | [공식 도움말](https://www.jetbrains.com/help/idea/2026.3/debug-graalvm-native.html.md) | GraalVM Native Image 디버그 구성을 선택해 Linux, WSL 또는 Linux 컨테이너 경로의 소스 중단점으로 진입한다. |
| `IDEA-OFFICIAL-GAP-035` | MCP 에이전트의 JVM 디버거 제어 | [공식 도움말](https://www.jetbrains.com/help/idea/2026.3/agentic-debugging.html.md) | Settings의 MCP Server에서 Debugger toolset을 활성화하고 외부 에이전트 클라이언트에서 디버그 도구를 호출한다. |
| `IDEA-OFFICIAL-GAP-036` | 디버거 오버헤드 계측·기능별 비활성 | [공식 도움말](https://www.jetbrains.com/help/idea/2026.3/monitor-debugger-overhead.html.md) | 실행 중인 디버그 세션의 Debug Layout options에서 Overhead 탭을 연다. |
| `IDEA-OFFICIAL-GAP-037` | 자연어 맞춤법·문법 검사와 사용자 사전 | [공식 도움말](https://www.jetbrains.com/help/idea/2026.3/proofreading.html.md) | Settings > Editor > Natural Languages에서 검사 언어·범위를 설정하고 주석·문서·문자열·커밋 메시지를 편집한다. |
| `IDEA-OFFICIAL-GAP-038` | Ktor 프로젝트 생성·라우트 개발·실행 | [공식 도움말](https://www.jetbrains.com/help/idea/2026.3/ktor.html.md) | New Project에서 Ktor 템플릿을 고르고 생성된 프로젝트의 route 편집기·실행 gutter로 진입한다. |
| `IDEA-OFFICIAL-GAP-039` | Kotlin Exposed SQL DSL·DAO와 DB 스키마 연결 | [공식 도움말](https://www.jetbrains.com/help/idea/2026.3/exposed.html.md) | Kotlin Exposed 테이블·DAO 코드를 열고 연결된 DB 스키마 탐색 및 코드↔DB 이동으로 진입한다. |
| `IDEA-OFFICIAL-GAP-040` | Terraform·OpenTofu·Terragrunt IaC 편집·실행 | [공식 도움말](https://www.jetbrains.com/help/idea/2026.3/terraform.html.md) | Terraform/HCL 파일을 열고 Terraform·OpenTofu·Terragrunt별 Run 구성을 만든다. |
| `IDEA-OFFICIAL-GAP-041` | IDE Scripting Console 자동화 | [공식 도움말](https://www.jetbrains.com/help/idea/2026.3/ide-scripting-console.html.md) | Find Action에서 IDE Scripting Console을 열고 Kotlin 또는 Groovy 스크립트를 입력한다. |
| `IDEA-OFFICIAL-GAP-042` | Gant 스크립트·타깃 실행 | [공식 도움말](https://www.jetbrains.com/help/idea/2026.3/adding-gant-scripts.html.md) | Groovy/Grails 프로젝트의 Project 창에서 .gant 파일을 만들고 개별 target 실행으로 진입한다. |
| `IDEA-OFFICIAL-GAP-046` | Boolean 의미 반전 리팩터링 | [공식 도움말](https://www.jetbrains.com/help/idea/2026.3/invert-boolean-refactoring.html.md) | Java Boolean 선언 또는 사용처에 캐럿을 두고 Refactor > Invert Boolean을 연다. |
| `IDEA-OFFICIAL-GAP-048` | 클래스·패키지 마이그레이션 규칙 적용 | [공식 도움말](https://www.jetbrains.com/help/idea/2026.3/migrate.html.md) | Java 클래스·패키지 참조에서 Refactor > Migrate를 열어 기존 매핑 규칙을 고른다. |
| `IDEA-OFFICIAL-GAP-049` | 생성자를 팩터리 메서드로 치환 | [공식 도움말](https://www.jetbrains.com/help/idea/2026.3/replace-constructor-with-factory-method.html.md) | Java 생성자 선언 또는 호출에 캐럿을 두고 Replace Constructor with Factory Method로 진입한다. |
| `IDEA-OFFICIAL-GAP-050` | 상속을 위임으로 치환 | [공식 도움말](https://www.jetbrains.com/help/idea/2026.3/replace-inheritance-with-delegation.html.md) | Java 하위 클래스에 캐럿을 두고 Refactor > Replace Inheritance with Delegation으로 진입한다. |
| `IDEA-OFFICIAL-GAP-051` | 가능한 참조를 인터페이스 타입으로 치환 | [공식 도움말](https://www.jetbrains.com/help/idea/2026.3/use-interface-where-possible.html.md) | 인터페이스를 구현한 Java 클래스 참조에서 Use Interface Where Possible 리팩터링으로 진입한다. |
| `IDEA-OFFICIAL-GAP-053` | 소스 파일·선택 영역을 HTML로 내보내기 | [공식 도움말](https://www.jetbrains.com/help/idea/2026.3/export-files-to-html.html.md) | 편집기에서 파일 또는 텍스트 선택 후 File > Export > File or Selection to HTML로 진입한다. |
| `IDEA-OFFICIAL-GAP-054` | 파일·선택 영역 인쇄 및 PDF 저장 | [공식 도움말](https://www.jetbrains.com/help/idea/2026.3/print.html.md) | 편집기 또는 Project의 파일에서 File > Print를 열고 인쇄 범위를 선택한다. |
| `IDEA-OFFICIAL-GAP-056` | UI 언어·지역 변경 | [공식 도움말](https://www.jetbrains.com/help/idea/2026.3/language-and-region.html.md) | Settings > Appearance & Behavior > System Settings > Language and Region에서 UI 언어와 지역을 선택한다. |
| `IDEA-OFFICIAL-GAP-058` | 프로젝트 경로 변수 관리 | [공식 도움말](https://www.jetbrains.com/help/idea/2026.3/absolute-path-variables.html.md) | Settings > Appearance & Behavior > Path Variables에서 프로젝트 경로 변수 관리로 진입한다. |
| `IDEA-OFFICIAL-GAP-060` | IntelliJ 프로젝트를 Eclipse 형식으로 내보내기 | [공식 도움말](https://www.jetbrains.com/help/idea/2026.3/exporting-an-intellij-idea-project-to-eclipse.html.md) | Eclipse Integration 플러그인을 활성화하고 File > Export > Project to Eclipse로 진입한다. |
| `IDEA-OFFICIAL-GAP-061` | IDE 명령행 진입점 | [공식 도움말](https://www.jetbrains.com/help/idea/2026.3/command-line-differences-viewer.html.md) | 설치된 IDE launcher에서 파일:줄:열 열기, diff·merge, format·inspect와 플러그인 설치 명령을 각각 실행한다. |

## 다음 판정

원본 IntelliJ의 해당 플러그인·에디션·프로젝트 조건을 맞춰 일곱 결과를 관찰한다. 같은 조건의 Rocketbrain 설치본에서 위치, 대화창, 취소·실패·성공 및 재시작 결과를 재생한 뒤에만 동등성을 판정한다.
