# Enterprise Clone의 기존 Git 인증 경로

2026-12-06 소스 후보. GitHub Enterprise 탭의 계정 로그인·저장소 목록 경로를 유지하면서, 같은 탭에서 저장소 HTTPS URL 또는 SSH URL을 직접 입력하는 경로를 추가했다. HTTPS는 설치된 Git 자격 증명 도우미를 사용하고 SSH는 구성된 키를 사용한다. 직접 입력에는 계정 토큰이나 선택한 계정 ID를 전달하지 않는다. 입력한 URL의 호스트에서 서버를 도출하고 백엔드의 서버 일치 검사를 거친다. 계정 경로와 직접 입력 초안은 따로 보존한다.

`desktop/workbench/rocketbrainTitlebar.ts`의 Clone 창과 기존 `src/git/clone-vscode.js`의 `credentialMode: 'git'` 경로를 연결했다. `test/desktop-workbench.test.js`는 세 HTTPS·SSH 형태, 부적절한 URL 차단, 토큰 초안의 비전달, 저장 계정 경로로의 복귀를 검사한다. `test/git-clone-vscode.test.js`는 저장된 계정 토큰이 있어도 직접 Git 자격 증명을 쓰는 백엔드 계약을 확인한다.

이번 변경의 헤드리스 화면 시험은 36/36, 관련 백엔드 시험은 3/3, 확장 빌드와 `git diff --check`는 통과했다. 실제 Enterprise 서버의 인증·복제와 IntelliJ 원본·Rocketbrain 설치본의 같은 입력 비교는 Windows 잠금 해제 통보 전이라 수행하지 않았다. 자격 정보와 사설 서버 주소는 공개 시험에 넣지 않았다.
