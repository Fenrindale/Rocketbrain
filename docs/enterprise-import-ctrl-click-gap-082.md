# Enterprise 프로젝트 가져오기·Java Ctrl+클릭 소스 갭 (0.82)

> 이 문서는 0.82 당시의 소스 감사 기록이다. 현재 0.146 소스에서는 아래 첫 행의 “기존 Git 인증은 별도 Repository URL 탭에서만 사용”이라는 결손이 해소됐다. GitHub Enterprise 탭의 **Use existing Git credentials or SSH…**에서 URL·SSH 주소와 서버를 받고 `credentialMode: 'git'`로 복제 명령에 전달한다. [화면 경로](../desktop/workbench/rocketbrainTitlebar.ts), [복제 명령](../src/git/clone-vscode.js), [현재 기능표](feature-status.json)를 참조한다. 이 경로의 소스 시험과 대형 Enterprise 프로젝트의 헤드리스 Clone·JDT 시험은 통과했지만, 원본과 Rocketbrain 설치본의 같은 입력 수락은 아직 0건이다. 사용자에게 발생한 Enterprise 가져오기 실패와 Ctrl+클릭 전면 실패의 원인은 실제 실패 창에서 확인하지 못했다.

2026-12-04 읽기 전용 감사. 0.80 이후 소스와 시험 경로를 확인했다. 아래는 사용자가 보고한 실패의 확정 원인이 아니라, 현재 경로에서 확인되는 결손과 검증 경계다.

| 결손 | 진입 → 명령·설정·오류 경로 | 확인된 영향 |
| --- | --- | --- |
| Enterprise 탭의 인증 경로가 분리됨 | [Clone 창](../desktop/workbench/rocketbrainTitlebar.ts#L5146-L5205)은 GitHub Enterprise 탭에서 서버와 토큰 또는 GitHub CLI 로그인을 받는다. [인증 명령](../src/git/clone-vscode.js#L440-L474)의 `cloneAuthenticate`는 이 경로에서 사용 가능한 토큰이 없으면 `token-required` 또는 `cli-auth-unavailable`을 반환한다. 기존 Git 인증을 사용하는 복제는 별도 Repository URL 탭으로 진입한다. | Git 인증만 준비된 사용자가 Enterprise 탭에서 바로 저장소를 탐색·복제할 수 없다. [설치본 Clone 시험](../test/clone-installed.cjs#L335-L374)은 URL 탭만 선택하므로 Enterprise 탭의 실제 로그인·목록·선택을 입증하지 않는다. |
| Clone 완료와 Java 사용 가능 상태가 분리됨 | [복제 후 열기](../src/git/clone-vscode.js#L723-L751)의 `openClonedProject`는 `rocketbrain.java.openProject`로 넘긴 뒤 `opening`·`review-required` 등 중간 상태를 돌려준다. [Clone 창](../desktop/workbench/rocketbrainTitlebar.ts#L4953-L4975)은 `opening`에서 후속 작업 안내를 표시하고 창을 닫는다. [Java 가져오기](../src/java/project-import-vscode.js#L946-L959)는 Gradle 모델 오류에서 별도 소스 인덱스를 사용자가 선택하도록 한다. | 복제 성공만으로 JDT 모델·소스 루트·선언 이동이 준비됐다고 볼 수 없다. 가져오기 완료나 오류를 Clone 창의 최종 결과로 확인하는 설치본 연속 시험은 없다. |
| Ctrl+클릭 실패의 실행 경로가 미확정 | [Workbench 패치](../desktop/patch-workbench.cjs#L133-L171)의 Java 전용 제스처와 일반 정의 없음 메시지, [시작 공급자](../src/java/startup.js#L66-L98)의 모드·신뢰·엔진 준비 검사, [JDT 연결](../src/java/index.js#L552-L575)이 소스에 있다. 공급자는 조건이 맞지 않으면 결과 없이 돌아가며 상세 단계는 Java 로그에 기록한다. | [설치본 시험](../test/java-ctrl-click-installed.cjs#L39-L99)은 격리 프로필, 미리 설정한 Java 엔진과 신뢰 확인을 끈 합성 프로젝트에서 정의 결과를 먼저 기다린다. 사용자의 프로젝트·프로필에서 마우스 입력이 어느 단계까지 도달했는지는 확인하지 못했다. |

[0.81 설치 기록](desktop-0810-package-candidate-20261204.md)은 시작 메뉴 등록본이 Desktop **0.59.0**이고 0.81은 별도 격리 설치라고 명시한다. [0.82 포장 기록](desktop-0820-package-candidate-20261204.md)도 0.82를 격리 설치 후보로만 확인한다. 따라서 0.80 이후 소스의 Ctrl+클릭 수정이 사용자가 실행한 창에 반영됐다고 판단할 수 없다.

이번 감사는 소스·시험·기존 문서 열람에 한정했다. 원본 제품이나 Rocketbrain 설치본에 입력하지 않았고, Enterprise 로그인·복제·프로젝트 가져오기와 실제 Java Ctrl+클릭의 동일 조건 결과는 미검증이다.
