# GitHub Enterprise 복제 창의 SSH URL 연결

2026-12-05. [IntelliJ IDEA 2026.3의 Git 복제 절차](https://www.jetbrains.com/help/idea/set-up-a-git-repository.html)는 Home·Git/VCS·File 메뉴에서 Clone Repository 창을 열고 저장소 URL 또는 호스팅 서비스를 고르게 한다. 현재 Rocketbrain의 Enterprise 탭에는 서버 계정과 기존 Git 자격 증명을 쓰는 경로가 있다.

이번 소스 검사에서 복제 백엔드는 `git@host:owner/repo.git`과 `ssh://git@host/owner/repo.git`을 허용하지만, Enterprise 탭의 Clone 버튼은 HTTPS URL에만 켜지는 불일치를 확인했다. 같은 서버의 SSH URL도 Git 자격 증명/SSH 키 방식에서 제출되도록 화면 입력 검사를 연결했다. 다른 서버, URL 내 비밀번호, `ssh://`의 Git 이외 사용자, 유효하지 않은 서버 주소는 계속 거부한다. 계정 토큰 방식에는 SSH URL을 전달하지 않는다.

검증: 데스크톱 Clone UI의 관련 22개 테스트와 Git 복제 코어·명령의 53개 테스트가 통과했다. 새 UI 테스트는 두 SSH 표기법이 `credentialMode: git`으로 전달되고 토큰은 전달되지 않으며, 다른 서버와 포함된 비밀번호는 차단되는지 확인한다. 확장 빌드와 `git diff --check`도 통과했다.

원본 IntelliJ와 Rocketbrain 설치본에서 같은 Enterprise SSH 저장소를 입력·복제한 결과는 아직 관찰하지 않았다. 이 소스 변경으로 Enterprise 가져오기 전체 또는 복제 후 Java 분석·Ctrl+클릭을 완료로 판정하지 않는다.
