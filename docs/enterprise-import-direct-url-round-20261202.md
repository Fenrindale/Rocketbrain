# Enterprise 저장소 가져오기 경로 재점검 (2026-12-02)

## 확인한 결함과 수정

Rocketbrain 중앙 Clone 창의 GitHub Enterprise 탭은 계정 로그인 뒤 API 저장소 목록에서 항목을 선택하기 전까지 Clone 버튼을 비활성화했다. 설치된 Git 자격 증명 관리자나 SSH 키로 URL을 직접 복제하려는 경로가 화면에서 막혀 있었다. 이는 백엔드가 일반 Git 인증을 사용할 수 있었던 사실과 별개다. 로그인 API가 막혔거나 저장소가 목록에 나타나지 않으면 사용자는 복제를 시작할 수 없었다.

백엔드 Clone 명령에 `credentialMode: 'git'`을 추가했다. 이 선택은 저장된 계정 토큰을 Git에 강제로 주입하지 않고 설치된 Git 자격 증명 관리자 또는 SSH 설정을 사용한다. 원격 URL과 선택한 Enterprise 서버의 호스트 일치는 계속 검증한다. `ssh://git@...` 주소도 허용하고 암호가 URL에 포함된 주소는 거부한다. 계정 토큰을 사용하는 기존 저장소 목록 경로는 따로 유지한다.

계정 API 주소는 GitHub Enterprise Cloud의 `github.com`과 `*.ghe.com`을 각각 `api.github.com`, `api.<host>`로, Enterprise Server는 `<server>/api/v3`로 구분한다. [JetBrains 계정 문서](https://www.jetbrains.com/help/idea/set-up-a-github-account.html)는 세 서버 종류를 구분한다. [GitHub REST 문서](https://docs.github.com/en/enterprise-cloud@latest/rest/using-the-rest-api/getting-started-with-the-rest-api)는 Data Residency 도메인의 `api.` 호스트를 명시한다. [JetBrains 지원 문서](https://support.jetbrains.com/hc/en-us/articles/40155749012626-Cannot-connect-to-GitHub-Enterprise-without-Personal-Access-Token)는 계정 기반 PR 통합의 PAT 요구와 기본 Git 복제의 자격 증명 관리자·SSH 사용을 구분한다.

복제 후 Java Import가 `not-discovered` 또는 구체적 오류를 반환하면 Clone 후 열기 명령도 그 상태와 오류를 전달하도록 고쳤다. 이전에는 이 두 결과가 포괄적인 `import-failed` 메시지로 바뀌었다.

## 검증과 미완료

`node --test test/git-clone.test.js test/git-clone-vscode.test.js`에서 로컬 Git 원격, 취소·충돌, Enterprise 서버 검증, 저장된 토큰 우회, API 주소를 검사했다. 새 UI 연결과 실제 설치본 클릭, 사용자 Enterprise 원격의 새 복제, 복제 후 창 선택·신뢰·Gradle/JDT 준비는 아직 검증하지 않았다. 기존 사설 대형 시험 사본의 읽기 가능 상태를 이 변경의 Clone 성공 증거로 계산하지 않는다. 비밀 파일과 원격 주소는 공개 기록에 넣지 않는다.

Craft Anything CLI `0.6.1` 설치 상태는 확인했다. Windows 전경이 잠금 화면이므로 이번 회차에는 원본 또는 Rocketbrain 창을 조작·촬영하지 않았다.

중앙 Clone 창에서 Enterprise 서버·URL·대상 경로를 입력해 계정 로그인 없이 시작하는 화면 연결은 같은 회차의 별도 작업이다. 결과는 원본 IntelliJ 및 새 Rocketbrain 설치본에서 순서대로 직접 눌러 확인해야 한다.
