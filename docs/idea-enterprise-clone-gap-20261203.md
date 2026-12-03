# GitHub Enterprise 프로젝트 가져오기: 코드 갭과 다음 검증

기준은 `IDEA-WF-VCS-CLONE-001`과 `P0-SCREEN-029`다. [원본 IntelliJ 관찰](ghe-clone-installed-repro-20261202.md)에서는 Clone Repository의 URL·GitHub Enterprise 화면까지만 열었다. [Rocketbrain 0.37.0 설치본](idea-clone-installed-entry-audit-20261203.md)은 일회용 **로컬** Git 저장소 복제·폴더 열기를 통과했지만 Java 엔진 상태는 `configuration-required`였다. 이 문서의 첫 감사 시점에는 실제 GitHub Enterprise 복제와 원본/설치본 동일 조건 완주 관문이 없었다. 아래 항목으로 사용자가 보고한 실패 원인을 단정하지 않는다.

## 0.39.0 갱신

[최종2 격리 설치본](desktop-0390-package-verification-20261203.md)에서는 비공개 Enterprise 저장소를 Home의 Repository URL 탭에서 Git 자격 증명으로 얕게 복제해 기존 사본과 HEAD 및 추적 파일 수가 일치했다. 원본 IntelliJ의 같은 저장소 복제와 Enterprise 계정 탭의 실제 로그인은 아직 대조하지 않았다. 아래 표는 **0.38.0까지의 발견 시점 코드 갭**이며, 0.39.0에서는 직접 URL과 토큰이 섞이던 화면을 분리하고, 저장소 목록 제한 안내와 로그인 중 취소, Git 실패 분류를 소스로 보완했다. 대형 저장소에서 Git 완료 뒤 Windows `EPERM`으로 목적지 이름 변경이 실패하던 별도 원인도 재현해 제한적 재시도를 추가했고 설치본 복제로 확인했다. 창 전환 뒤 Java 가져오기 완료 상태 연결, 중첩 모델 검토, Enterprise 계정 목록 밖 서버 검색은 여전히 남는다.

## 0.46 소스 갱신

계정 목록 밖 서버 검색은 [별도 소스 기록](idea-enterprise-server-search-046-source.md)의 모의 Enterprise API와 화면 DOM 검사에서 이어졌다. 아래 표의 해당 행은 최초 발견 당시의 상태를 보존한다. 이 변경은 원본 IntelliJ 입력이나 Rocketbrain 설치본에서 확인한 결과가 아니므로 `IDEA-WF-VCS-CLONE-001`과 `P0-SCREEN-029`의 동일 조건 완료로 올리지 않는다.

## 0.60 분리 소스 후보

[창 전환 후 Java 가져오기 상태 연결](idea-enterprise-clone-continuation-060-source.md)에서 Java Projects의 설정·재시도·모델 재검토·중단 동작을 연결했다. 모델 파일 변경 시 상태를 지우지 않고 새 검토를 요구하며, JDT가 실제 프로젝트를 보고할 때만 가져오기 완료로 처리한다. 소스와 DOM 단위 시험 결과이며 원본 IntelliJ 또는 설치본의 동일 조건 검증은 아직 아니다. 아래 표는 최초 발견 시점의 갭을 보존한다.

## 소스에서 확인한 끊김

| 위치 | 확인한 동작과 사용자 영향 | 수용할 변경·시험 |
| --- | --- | --- |
| `desktop/workbench/rocketbrainTitlebar.ts:2211-2216,2504-2554`, `src/git/clone-vscode.js:229-238` | Enterprise 탭의 직접 URL Clone은 `credentialMode: 'git'`을 보내고 같은 화면의 Token 입력값을 복제 요청에 포함하지 않는다. 화면에는 Git 자격 증명 사용 안내가 있으나, Token을 입력한 뒤 바로 Clone을 누른 사용자는 그 Token으로 인증되지 않는다. 기존 Git 자격 증명이 없는 환경에서는 실패할 수 있다. | 직접 URL에서 **Git 자격 증명 사용**과 **계정 Token 사용**을 분명히 선택하게 하거나, 로그인한 계정으로 복제하는 경로를 연결한다. 설치본에서 두 경로와 인증 실패·재시도를 별도로 확인한다. |
| `src/git/clone-core.js` | 분류되지 않은 Git 실패는 “Git output” 확인을 안내하지만 자식 프로세스의 stderr는 내부 분류에만 쓰고 사용자에게 열 수 있는 출력 기록은 남기지 않는다. 0.59 [분리 소스 후보](idea-enterprise-clone-submodules-059-source.md)에서 하위 모듈 복제를 명시적 선택으로 바꾸고 접근 불가 표본을 시험했다. | 민감 정보 제거가 가능한 세션별 출력과 실패 단계·재시도 동작을 제공한다. 인증·TLS·대상 충돌의 설치본 경로를 각각 시험한다. |
| `desktop/workbench/rocketbrainTitlebar.ts:2325-2328`, `src/git/clone-vscode.js:275-278`, `src/java/project-import-vscode.js:433-468` | `openClonedProject`가 `requiresContinuation: true`인 `opening`을 돌려줘도 Clone 중앙 창은 즉시 닫힌다. 이후 Java 엔진 준비·모델 동기화가 실패해도 같은 흐름의 완료 화면에서 알 수 없다. 로컬 저장소 설치본 시험은 폴더 열기까지만 확인했고 Java 설정이 필요했다. | 창 전환 뒤 가져오기 상태를 프로젝트 창에 이어서 표시하고 JDK 설정·모델 선택·동기화 성공 또는 실패를 원래 Clone 흐름에 연결한다. 단순 폴더 열기를 가져오기 완료로 계산하지 않는다. |
| `src/java/project-import-vscode.js:526-552` | 루트 아래에 중첩 빌드 파일만 있는 프로젝트는 저장소 폴더를 열고 사용자가 빌드 파일을 별도 `Import Project`에서 선택하도록 알린다. 큰 모노레포의 자동 모델 선택·동기화는 이 경로에서 끝나지 않는다. | 다중·중첩 Maven/Gradle 구성 후보를 검토 화면에 올리고 선택한 모듈의 실제 JDT 모델·소스 루트·탐색 결과를 확인한다. |
| `src/git/clone-vscode.js:187-206`, `desktop/workbench/rocketbrainTitlebar.ts:2240-2250,2614-2633` | 계정 저장소 목록은 최대 20페이지×100개로 제한하고 `truncated`를 반환한다. 화면은 이 값을 표시하지 않으며 검색은 받아온 목록에서만 작동한다. 목록 밖 저장소는 검색 결과에 나타나지 않는다. | 제한 안내와 서버 검색 또는 직접 URL 전환을 제공한다. 2,001개 이상을 돌려주는 모의 Enterprise API에서 마지막 저장소 검색·직접 URL 전환을 확인한다. |
| `desktop/workbench/rocketbrainTitlebar.ts:2098-2105,2261-2285`, `src/git/clone-vscode.js:137-176` | 로그인 요청 중 Cancel/창 닫기는 화면만 닫는다. 백엔드 인증 요청에는 취소 신호가 없으므로 응답이 나중에 오면 `Remember Token` 저장이 계속될 수 있다. 설치본에서 이 경쟁 상태를 재현한 결과는 없다. | 지연된 모의 `/user` 응답 중 취소하고 네트워크 종료, 계정 목록·SecretStorage 불변, 재열기 상태를 확인한다. |

## 아직 검증하지 않은 경로

원본 IntelliJ와 Rocketbrain 설치본에서 같은 Enterprise 시험 저장소로 **Home·File·Git/VCS 진입 → 직접 URL 또는 서버 계정 → 인증·실패·취소 → 목적지·복제 → 열기·신뢰·창 선택 → 모델·JDK·동기화 → Project 트리·Ctrl+클릭 → 재시작**을 순서대로 대조해야 한다. 현재 공개 시험은 Enterprise API 모의 응답과 로컬 bare Git 저장소에 한정된다(`test/git-clone-vscode.test.js`, `test/desktop-workbench.test.js`, `test/clone-installed.cjs`). 실제 Enterprise 성공이나 사용자의 실패 원인을 이 시험에서 추론하지 않는다.

시험 자격 증명·사설 원격 주소·원본 소스는 공개 문서와 화면 기록에서 제외한다. 원본 동작의 요구사항 근거는 [IntelliJ Git 복제](https://www.jetbrains.com/help/idea/2026.3/set-up-a-git-repository.html)와 [GitHub 계정 설정](https://www.jetbrains.com/help/idea/2026.3/set-up-a-github-account.html)이며, 구현 완료 판정은 실제 양쪽 설치본 입력과 결과가 생긴 뒤에만 올린다.
