# IntelliJ P1 수용 기준: 뒤쪽 27개

2026.3 공식 기능 후보의 P1 작업군 53개 중 원장 배열 순서의 **뒤쪽 27개**를 정리했다. 각 항목의 진입 위치·활성 조건·팝업·입력과 취소·오류·성공·재시작 결과는 [7단계 JSON 원장](idea-p1-acceptance-b-20261202.json)에 있다. 공식 설명서에서 확인한 계약과 앞으로 설치본에서 눌러야 할 결과를 구분한다.

**이번 기록에서 원본 전체 흐름 검증 0개, Rocketbrain 설치본 동등성 검증 0개**다. 미확인 결과는 원본 앱에서 직접 확인할 항목으로 남겼다.

| 요구 ID | 작업 흐름 | 첫 공식 근거 | 원본에서 첫 재생할 진입 |
| --- | --- | --- | --- |
| `IDEA-OFFICIAL-GAP-087` | Git 태그 생성·조회·전송·삭제 | [공식 도움말](https://www.jetbrains.com/help/idea/2026.3/use-tags-to-mark-specific-commits.html.md) | Git 도구창 Log에서 커밋을 우클릭해 New Tag를 열고 Git > New Tag·태그 검색/Checkout 경로도 확인한다. |
| `IDEA-OFFICIAL-GAP-090` | JSON·JSON5·JSON Schema 편집 | [공식 도움말](https://www.jetbrains.com/help/idea/2026.3/json.html.md) | JSON/JSON5 파일을 편집하고 Settings > Languages & Frameworks > Schemas and DTDs > JSON Schema Mappings에서 사용자 schema를 연결한다. |
| `IDEA-OFFICIAL-GAP-092` | XML 편집과 XSD·DTD 참조 연결 | [공식 도움말](https://www.jetbrains.com/help/idea/2026.3/referencing-xml-schemas-and-dtds.html.md) | XML의 namespace/schema URL에 커서를 두고 Context Actions를 열거나 Settings의 Schemas and DTDs 연결 화면에 진입한다. |
| `IDEA-OFFICIAL-GAP-095` | YAML 스키마 기반 편집 | [공식 도움말](https://www.jetbrains.com/help/idea/2026.3/yaml.html.md) | YAML 파일의 상태바 schema switcher와 Settings > Schemas and DTDs > Remote JSON Schemas, YAML Code Style에 진입한다. |
| `IDEA-OFFICIAL-GAP-096` | 컴파일된 클래스 Bytecode Viewer | [공식 도움말](https://www.jetbrains.com/help/idea/2026.3/bytecode-viewer.html.md) | 컴파일된 .class 파일을 열고 View > Show Bytecode를 호출한다. |
| `IDEA-OFFICIAL-GAP-097` | 디버거 Memory 탭의 실시간 객체 분석 | [공식 도움말](https://www.jetbrains.com/help/idea/2026.3/analyze-objects-in-the-jvm-heap.html.md) | 중단된 JVM 디버그 세션의 Debug > Memory 탭에서 Load classes를 누른다. |
| `IDEA-OFFICIAL-GAP-098` | Extract Parameter·Functional Parameter | [공식 도움말](https://www.jetbrains.com/help/idea/2026.3/extract-parameter.html.md) | Java 식을 선택해 Refactor > Extract > Parameter 또는 Functional Parameter를 연다. |
| `IDEA-OFFICIAL-GAP-099` | 중복 코드 검색 후 호출부 치환 | [공식 도움말](https://www.jetbrains.com/help/idea/2026.3/find-and-replace-code-duplicates.html.md) | 메서드나 상수 필드 내부에 커서를 두고 Refactor의 Find and Replace Code Duplicates를 연다. |
| `IDEA-OFFICIAL-GAP-100` | Maven POM Extract Managed Dependency·Property | [공식 도움말](https://www.jetbrains.com/help/idea/2026.3/maven-refactorings.html.md) | Maven pom.xml의 dependency 또는 반복 값에 커서를 두고 Extract Managed Dependency/Introduce Property 리팩터링을 연다. |
| `IDEA-OFFICIAL-GAP-102` | 코드·프로젝트 항목 북마크 | [공식 도움말](https://www.jetbrains.com/help/idea/2026.3/bookmarks.html.md) | 편집기 줄, Project의 파일/폴더/모듈 또는 편집기 탭에서 Bookmark를 추가하고 Bookmarks 도구창을 연다. |
| `IDEA-OFFICIAL-GAP-103` | Javadoc 작성·렌더링·API 문서 생성 | [공식 도움말](https://www.jetbrains.com/help/idea/2026.3/javadocs.html.md) | Java 선언에서 Context Actions > Add Javadoc, 주석의 Markdown 변환, Tools > Generate JavaDoc에 각각 진입한다. |
| `IDEA-OFFICIAL-GAP-108` | 편집기 Sticky Lines 표시·이동 | [공식 도움말](https://www.jetbrains.com/help/idea/2026.3/sticky-lines.html.md) | Java 편집기에서 중첩 클래스/메서드를 스크롤하고 Sticky Lines의 우클릭 메뉴 및 관련 Editor 설정을 연다. |
| `IDEA-OFFICIAL-GAP-109` | 자동 저장 트리거와 파일 되돌리기 | [공식 도움말](https://www.jetbrains.com/help/idea/2026.3/saving-and-reverting-changes.html.md) | Settings의 자동 저장/Sync external changes·Actions on Save와 File > Save All·Revert Current File로 진입한다. |
| `IDEA-OFFICIAL-GAP-110` | 파일 인코딩·줄 끝 형식 관리 | [공식 도움말](https://www.jetbrains.com/help/idea/2026.3/encoding.html.md) | 편집기 상태바의 File Encoding·Line Separators 위젯과 Settings의 File Encodings·Code Style에 진입한다. |
| `IDEA-OFFICIAL-GAP-112` | 상속 메서드 Implement·Override 생성 | [공식 도움말](https://www.jetbrains.com/help/idea/2026.3/implementing-methods-of-an-interface.html.md) | 구현 클래스의 Java 편집기에서 Implement Methods 또는 Override Methods를 열고 상속 대상 메서드 목록을 확인한다. |
| `IDEA-OFFICIAL-GAP-113` | 선택 코드 Surround With | [공식 도움말](https://www.jetbrains.com/help/idea/2026.3/surrounding-blocks-of-code-with-language-constructs.html.md) | Java 또는 다른 지원 언어 편집기에서 코드 조각을 선택하고 Surround With를 연다. |
| `IDEA-OFFICIAL-GAP-115` | Docker·Compose의 Java/Spring 실행·디버깅 | [공식 도움말](https://www.jetbrains.com/help/idea/2026.3/deploying-a-web-app-into-an-app-server-container.html.md) | Java/Spring Run/Debug Configuration의 Run on에서 Docker 또는 Docker Compose 대상을 고르고 컨테이너 실행·Attach Debugger로 이어진다. |
| `IDEA-OFFICIAL-GAP-118` | 메인 메뉴·툴바 액션 구성 | [공식 도움말](https://www.jetbrains.com/help/idea/2026.3/customize-actions-menus-and-toolbars.html.md) | Settings > Appearance & Behavior > Menus and Toolbars 및 Main Toolbar 우클릭의 Customize Toolbar를 연다. |
| `IDEA-OFFICIAL-GAP-120` | IDE 전역 기본 설정 백업·복원 | [공식 도움말](https://www.jetbrains.com/help/idea/2026.3/restore-default-settings.html.md) | 격리 IDE 프로필의 File > Manage IDE Settings > Restore Default Settings와 Import Settings를 연다. |
| `IDEA-OFFICIAL-GAP-121` | IDE 로컬 서버 인증서 신뢰 관리 | [공식 도움말](https://www.jetbrains.com/help/idea/2026.3/ssl-certificates.html.md) | Settings > Appearance & Behavior > System Settings > Server Certificates에서 신뢰 루트 목록과 추가/제거를 연다. |
| `IDEA-OFFICIAL-GAP-122` | 프로젝트 없이 Home에서 파일 열기·편집 | [공식 도움말](https://www.jetbrains.com/help/idea/2026.3/files-without-project.html.md) | 프로젝트가 없는 Home에서 기존 파일 Open/drag 또는 New Text File을 선택해 편집기로 연다. |
| `IDEA-OFFICIAL-GAP-124` | 새 프로젝트 기본 설정과 프로젝트별 설정 범위 | [공식 도움말](https://www.jetbrains.com/help/idea/2026.3/configure-project-settings.html.md) | Settings에서 현재 프로젝트 항목과 IDE 전체 항목을 구분하고 File > New Projects Setup > Settings for New Projects를 연다. |
| `IDEA-OFFICIAL-GAP-127` | JAR·WAR 등 Artifact 구성과 빌드 | [공식 도움말](https://www.jetbrains.com/help/idea/2026.3/working-with-artifacts.html.md) | File > Project Structure > Artifacts에서 산출물을 만들고 Build > Build Artifacts에서 조립한다. 실행 구성의 Before Launch도 확인한다. |
| `IDEA-OFFICIAL-GAP-129` | 클래스·파일·패키지·디렉터리 Copy 리팩터링 | [공식 도움말](https://www.jetbrains.com/help/idea/2026.3/copy-dialog.html.md) | Project 트리 또는 편집기에서 클래스·파일·패키지·디렉터리를 선택하고 Refactor > Copy를 연다. |
| `IDEA-OFFICIAL-GAP-131` | IDE HTTP/SOCKS 프록시 설정과 연결 검사 | [공식 도움말](https://www.jetbrains.com/help/idea/2026.3/settings-http-proxy.html.md) | Settings > Appearance & Behavior > System Settings > HTTP Proxy에서 IDE 네트워크 설정을 연다. |
| `IDEA-OFFICIAL-GAP-133` | 버전 관리·DB 인증 정보 저장 방식 선택 | [공식 도움말](https://www.jetbrains.com/help/idea/2026.3/reference-ide-settings-password-safe.html.md) | Settings > Appearance & Behavior > System Settings > Passwords에서 Windows에서 제공되는 저장 방식을 확인한다. |
| `IDEA-OFFICIAL-GAP-134` | 프로젝트 열기 때 Run/Debug 구성 자동 시작 | [공식 도움말](https://www.jetbrains.com/help/idea/2026.3/settings-tools-startup-tasks.html.md) | Settings > Tools > Startup Tasks에서 프로젝트 열기 시 시작할 기존 Run/Debug 구성을 등록한다. |

## 검증 순서

1. [앞쪽 26개 수용 기준](idea-p1-acceptance-a-20261202.md)과 함께 ID·출처를 기준으로 원본 IntelliJ 설치본에서 7개 칸을 각각 재생한다.
2. 실제 대화창·비활성 조건·취소·오류·성공·재시작 결과를 비밀값을 제외하고 증거 문서에 남긴다.
3. Rocketbrain 설치본에서 같은 조건과 동작을 재생한 뒤, 별도 동등성 판정을 기록한다.
