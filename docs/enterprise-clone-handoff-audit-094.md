# GitHub Enterprise 복제에서 Java 가져오기까지: 소스 경로 감사

2026-12-05. Desktop 0.93.0 소스 기준. 기존 [26개 가져오기 흐름 원장](idea-import-flow-census-092.md)의 `IMP-017`부터 `IMP-024`까지 읽고, Rocketbrain 소스·기존 합성 시험·보관 중인 비공개 대형 프로젝트 사본의 **모델 탐지 결과만** 대조했다. SAST 자격 증명 파일과 원본 JetBrains 코드·바이너리는 읽지 않았고, Windows 잠금 해제 알림 전 원본 또는 Rocketbrain 설치본에 화면 입력을 보내지 않았다.

| 단계 | 확인한 소스 경로 | 아직 확인할 결과 |
| --- | --- | --- |
| Clone 진입과 자격 증명 | Home·File·Git/VCS의 Clone은 중앙 창으로 간다. Enterprise 탭은 서버 계정 토큰 또는 GitHub CLI, 별도 Git 자격 증명·SSH 방식을 고를 수 있다. | 사용자가 실행 중인 설치본에서 어떤 방식·창 상태를 선택했고 첫 실패가 어디인지 |
| 저장소 조회·복제 | 계정 조회와 정확한 저장소 이름 검색이 있고, Git 복제는 하위 모듈 선택을 요청에 전달한다. 실패 결과는 제한된 단계·범주·코드로 반환한다. | 실제 Enterprise 서버의 인증·저장소 권한·하위 모듈 접근과 복제 결과 |
| 복제 후 열기 | 결과 경로와 `.git`을 확인한 뒤 신뢰와 창 선택을 거쳐 `rocketbrain.java.openProject`에 `origin: 'clone'`을 넘긴다. 중간 상태는 `opening`·`review-required`·`source-indexed`로 구분한다. | 하나의 설치본 세션에서 Clone→신뢰→모델 선택→JDT 준비를 끝까지 진행한 결과 |
| Java 모델 | 보관 중인 대형 사본의 루트에서 Gradle과 Eclipse 모델 후보 두 개가 탐지됐다. 프로젝트 모델 선택이 필요하다. 과거 [헤드리스 JDT 시험](enterprise-gradle-real-jdt-source-090.md)은 Gradle 소스 전용 인덱스에서 실제 정의 응답 한 건을 받았다. | 전체 Gradle 모델·모듈 간 탐색과 실제 편집기 Ctrl+클릭 결과 |

`test/git-clone.test.js`, `test/git-clone-vscode.test.js`, `test/java-project-import-vscode.test.js`의 기존 합성 시험 묶음이 통과했다. 첫 실행은 분리 worktree에 `saxes` 의존성이 없어 시험 파일이 로드되지 않았고, 이미 설치된 작업 공간의 `node_modules`를 `NODE_PATH`로 지정한 재실행이 통과했다. 이 시험들은 인증·복제·열기·Java 가져오기의 일부 계약을 각각 검증한다. 실제 Enterprise 저장소와 설치본의 연속 흐름을 검증한 것은 아니다.

이번 감사에서는 새로 재현된 결정적인 소스 결함이 없었다. 사용자에게 발생한 가져오기 실패의 첫 단계는 여전히 알 수 없다. 잠금 해제 뒤에는 먼저 **실제로 실행 중인 Rocketbrain 경로·버전·프로필**을 확인하고, 비공개 Enterprise 저장소를 격리 대상에 Clone한다. 화면 기록에는 서버 주소·토큰·프로젝트 이름·원시 Git 로그를 넣지 않고, 진단의 단계·범주·코드와 성공/취소 상태만 남긴다. 이어 같은 창에서 신뢰, Gradle 모델 선택, JDT 소스 루트 확인, Java 정의 Ctrl+클릭을 차례로 검증한다. 원본 IntelliJ와 Rocketbrain은 같은 저장소·화면 크기·입력 조건에서 별도로 관찰한다.
