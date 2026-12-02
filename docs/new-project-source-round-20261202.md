# New Project 마법사 소스 검증 (2026-12-02)

IntelliJ IDEA 2026.3의 [New Project wizard 문서](https://www.jetbrains.com/help/idea/2026.3/new-project-wizard.html)를 기준으로 Rocketbrain Java 모드의 중앙 마법사를 추가했다. Home의 New > Project, File > New > Project, File > New Project 및 상단 Project 메뉴에서 같은 창으로 진입한다. Database 모드의 프로젝트 생성은 별도 DB 흐름을 유지한다. **원본 마법사의 모든 상태와 새 Rocketbrain 설치본의 직접 클릭은 아직 대조하지 않았다.**

마법사 왼쪽에서 Java·Kotlin·Empty Project를 선택하고 오른쪽에서 이름·위치·Git 초기화, Java 빌드 시스템·JDK·샘플 코드와 Maven/Gradle 설정을 검토한다. 생성 진행·취소·오류를 보여 주며, 생성 뒤 Trust/Safe Mode와 현재 창/새 창 선택을 연결한다. 백엔드는 생성 전 대상·JDK·생성 파일을 검토하고, 임시 형제 폴더에 작성한 뒤 대상 경로로 옮긴다. 창 전환 뒤 Java Import 재개 경로는 기존 구현을 사용한다. [소스](../src/java/new-project-core.js) · [명령 연결](../src/java/new-project-vscode.js) · [중앙 창](../desktop/workbench/rocketbrainTitlebar.ts)

집중 테스트에서 데스크톱 창·메뉴 71건, 생성·명령 10건이 통과했고 `node scripts/build.js`와 `git diff --check`가 통과했다. 이 결과는 파일 작성과 명령 분기를 확인한 것으로, 설치본에서 마법사를 눌러 생성·열기를 끝낸 근거는 아니다.

같은 소스의 전체 오프라인 회귀는 **2,876건 중 2,570건 통과, 306건 조건부 건너뜀, 실패 0건**이었다. 확장 VSIX `0.184.0`은 선언된 41개 파일의 내용 일치와 ZIP CRC 검사를 통과했다. 조건부 건너뜀에는 실제 서버·언어 런타임이 필요한 시험이 포함된다.

남은 원본 대조 범위는 JDK를 마법사 안에서 다운로드·선택하는 동선, Gradle Wrapper 생성, 그 밖의 프레임워크 생성기와 각 화면의 기본값·오류·재시작 복원이다. 현재 Download JDK는 별도 Java Setup 화면으로 이동한다. Kotlin·Gradle 생성 파일은 실제 빌드 도구 실행과 언어 엔진 인식까지 아직 검증하지 않았다.
