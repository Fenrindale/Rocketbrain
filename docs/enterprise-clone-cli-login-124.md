# GitHub Enterprise 로그인 연결

2026-12-06. Rocketbrain Clone 화면의 GitHub Enterprise 탭은 Server·Token·Log In을 표시했지만 Token이 비어 있을 때 이미 연결된 GitHub CLI 세션을 사용하지 않았다. `Log In`에서 빈 토큰을 제출하면 기존 `rocketbrain.cloneAuthenticate`의 CLI 경로를 선택하도록 연결했다. 토큰이 있으면 기존 토큰 경로를 유지한다.

이 컴퓨터의 기존 Enterprise CLI 세션으로 인증·정확한 저장소 조회·접근 가능한 저장소 목록 조회가 성공했다. 현재 비공개 작업 사본을 이용한 Clone 후 Java 가져오기 연속성 시험은 검토한 Gradle 모듈 3개에서, Java 소스 루트 하나가 누락되면 대기 상태를 유지하고 전체 관찰 뒤 해제되는 것을 확인했다. 사본은 변경하지 않았다. Enterprise 주소·저장소명·인증 값은 공개 기록에 남기지 않았다.

Clone 화면 집중 시험 5개, 백엔드 Clone 시험 40개, 비공개 사본 연속성 시험 1개가 통과했다. 이는 소스와 헤드리스 인증 경로의 근거다. Windows 잠금 해제 완료 알림 전 원본 IntelliJ와 Rocketbrain 설치본에는 입력하지 않았다. 같은 화면에서 서버 선택·로그인·저장소 선택·Clone·Trust·Gradle/JDT·선언 이동을 비교한 뒤에만 설치본 관문을 수락한다.
