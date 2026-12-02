# Clone Repository·Java Import 연결 검토 (2026-12-02)

이 기록은 **새 소스의 구현·테스트**와 원본 및 Rocketbrain **설치본 관찰**을 구분한다. 원본 IntelliJ IDEA 2026.3의 중앙 Clone 창은 Craft Anything CLI로 Repository URL·GitHub Enterprise 입력과 취소까지 관찰했다. 실제 Enterprise 로그인·복제·열기 결과는 원본에서도 아직 직접 확인하지 못했다. 기존 Rocketbrain Desktop 0.28.1의 Home Clone은 상단 Git Quick Pick을 열었다. 이 새 소스로 만든 설치본의 화면 클릭은 아직 검증하지 않았다.

## 이번 소스 변경

| 단계 | 연결한 동작 | 현재 근거 |
| --- | --- | --- |
| Clone 진입·입력 | Home, File > New > Project from Version Control…, Git > Clone… 또는 VCS > Get from Version Control…에서 중앙 Clone 창을 연다. 좌측 Repository URL·GitHub·GitHub Enterprise·GitLab 분기와 URL·대상·얕은 복제·로그인 입력을 배치했다. | `desktop/workbench/rocketbrainTitlebar.ts`, `rocketbrainWorkbench.css`; 데스크톱 메뉴·DOM 테스트 |
| 인증 | GitHub Enterprise·GitLab 서버별 토큰은 VS Code SecretStorage에 저장하고, 계정 목록에는 서버·표시 이름만 남긴다. 일반 URL은 설치된 Git 자격 증명 관리자를 사용한다. 토큰은 Git 명령 인수·결과·진단 출력에 넣지 않는다. | `src/git/clone-auth.js`, `clone-vscode.js`; 모의 API·저장소 테스트 |
| 복제 | Git으로 일반·얕은 복제와 서브모듈을 받는다. 기존 대상과 충돌하면 멈추며, 취소·실패 시 임시 폴더를 정리한다. | `src/git/clone-core.js`; 로컬 bare 원격 테스트 |
| 복제 후 열기 | 복제 완료 확인, 프로젝트 열기 선택, 신뢰 또는 Safe Mode 선택을 거친다. 네이티브 코어의 실제 URI 신뢰 상태를 확인한 뒤 폴더를 연다. Java 프로젝트는 검토한 모델을 창 전환 뒤 이어서 가져온다. | `desktop/patch-workbench.cjs`, `src/java/project-import-vscode.js`; 네이티브 DOM·모의 창 전환 테스트 |

`node --test test/git-clone.test.js test/git-clone-vscode.test.js` **14/14**, `node --test src/java/project-import.test.js test/java-workbench.test.js` **59/59**, `node --test test/desktop-workbench.test.js` **68/68**, `node scripts/build.js`, `node scripts/check-reference-census.mjs`, `git diff --check`가 통과했다. 이 테스트들은 실제 설치본 클릭이나 원본 제품 동등성의 증거가 아니다.

전체 오프라인 회귀 묶음 `node scripts/test-offline.js`는 **2,862건 중 2,556건 통과, 306건 조건부 건너뜀, 실패 0건**으로 끝났다. 첫 실행에서 Java Import 모의 API의 누락된 선택 이벤트가 드러나 소스 방어를 수정했고, 해당 테스트 3건과 전체 묶음을 다시 통과시켰다. 조건부 건너뜀에는 실제 서버·런타임 검증이 포함된다.

확장 VSIX `0.183.0`은 41개 선언된 파일의 내용·ZIP CRC 검사를 통과했다. Desktop `0.29.0` 설치 파일을 핀 고정 Code OSS 배포본에서 생성해 격리 설치했으며, 설치 종료 코드 0, 격리 표시 파일, 내장 확장 `0.183.0`, 패치된 workbench의 패키지 영수증 SHA-256 일치를 확인했다. 이 검사는 메뉴·대화창을 설치본에서 **클릭한 결과가 아니다**. 새 Desktop 버전은 아직 GitHub 릴리스에 올리지 않았다.

공개 저장소 밖의 GitHub Enterprise 대형 시험 사본은 추적 Java 파일 5,015개이며 작업 사본이 깨끗하다. 기존 Git 자격 증명 관리자를 통한 원격 **읽기만** 성공했다. `env.txt` 내용은 읽지 않았다. 이 결과를 Rocketbrain Clone 성공으로 기록하지 않는다.

## 남은 판정

- 원본과 새 설치본에서 GitHub Enterprise 로그인 취소·실패·성공, 복제 취소·재시도, 복제 뒤 창·신뢰·모델·JDK·Gradle/JDT 준비와 Ctrl+클릭을 같은 시험 저장소로 비교한다.
- 원본과 새 설치본에서 Home·File > New·Git/VCS 진입을 각각 직접 눌러 메뉴 순서, 활성 조건, 같은 대화창이 열리는지 확인한다. 현재는 소스와 메뉴 테스트만 통과했다.
- `More via plugins…`, 로그인한 여러 계정의 선택·수명, Safe Mode 전환과 이미 신뢰된 상위 폴더, 동기화 오류·재시작 복원은 별도 결과를 기록한다.
- 사용자 환경의 모든 Java 메서드 Ctrl+클릭 실패 보고는 그대로 열려 있다. 격리된 표본의 과거 성공으로 해결 처리하지 않는다.

[원본 P0 수용 기준](idea-p0-acceptance-20261202.md) · [기존 0.28.1 설치본 차이](ghe-clone-installed-repro-20261202.md) · [대형 프로젝트 기존 열기 기준선](ghe-large-project-baseline-20261202.md)
