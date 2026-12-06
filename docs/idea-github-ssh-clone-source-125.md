# IntelliJ IDEA 프로젝트 가져오기: GitHub SSH 선택 소스 대조

2026-12-06. [IntelliJ IDEA 2026.3 GitHub 설정](https://www.jetbrains.com/help/idea/settings-version-control-github.html)은 `Version Control > GitHub`에 **Clone git repositories using ssh** 선택지를 둔다. 같은 계정 설정에서 여러 GitHub 계정과 프로젝트별 기본 계정을 다룬다. [Git 복제 흐름](https://www.jetbrains.com/help/idea/set-up-a-git-repository.html)은 Home·Git/VCS·File 진입, 저장소 선택, Clone, 신뢰, 복수 모델 선택과 프로젝트 구성을 별도 단계로 설명한다.

| 단계 | 이번 소스 대조 결과 |
| --- | --- |
| 계정과 저장소 탐색 | `src/git/clone-vscode.js`의 GitHub/GitHub Enterprise API 조회는 계정 토큰을 사용한다. 저장소 선택과 직접 URL은 별도 경로다. |
| SSH 설정 | 기존에는 계정 저장소 목록이 HTTPS 주소만 반환했다. 이제 GitHub 설정의 SSH 선택을 사용자 설정으로 저장하고, 켜졌을 때 API의 `ssh_url`을 선택한다. 서버 호스트와 저장소 경로가 유효하지 않은 SSH 주소는 목록에서 제외한다. |
| 복제 자격 증명 | 계정 목록에서 선택한 SSH 주소는 Git 자격 증명 경로로 복제한다. 저장소 목록 조회에 사용한 토큰은 SSH Git 프로세스에 전달하지 않는다. HTTPS 선택과 직접 URL은 기존 경로를 유지한다. |
| 가져오기 연속성 | Clone 뒤 Trust/Safe Mode, 창 선택, Gradle/Maven 모델과 JDT 인계는 기존 경로다. 이번 수정은 그 설치본 결과를 확인하지 않았다. |

공식 문서와 현재 소스를 더 넓게 대조하면 다음 범위가 남는다.

| 요구 흐름 | 현재 근거와 남은 차이 |
| --- | --- |
| Git 실행 파일 탐지 | 공식 복제 설명은 Git 자동 탐지·설치 제안, Windows의 WSL Git 탐지와 Git 설정의 실행 파일 선택을 제공한다. 현재 Clone 코어는 기본적으로 PATH의 `git`을 실행하고 실패를 알리지만 같은 설정·복구 화면은 확인되지 않았다. |
| Enterprise 인증 | 공식 계정 설명은 Server·토큰 생성·복수 계정을 다룬다. Rocketbrain은 계정 API·저장소 탐색, 기존 Git 자격 증명/SSH 직접 URL, GitHub CLI 세션 경로를 갖는다. 한 번의 설치본 세션에서 원본과 로그인·검색·취소·오류를 대조하지 않았다. |
| Clone 뒤 열기와 신뢰 | 공식 흐름은 성공 뒤 Open 확인, Trust 또는 Safe Mode, 복수 프로젝트 모델 선택을 차례로 수행한다. Rocketbrain에는 해당 분기의 소스 경로가 있지만 실제 Enterprise 설치본 연결 검증은 없다. |
| 빌드 모델과 JDK | [Gradle 열기](https://www.jetbrains.com/help/idea/gradle.html)는 동기화, Gradle JVM, 여러 linked project를 설명한다. [Maven Importing](https://www.jetbrains.com/help/idea/maven-importing.html)은 전용 importer JDK 설정을 제공한다. Rocketbrain은 Gradle 분포·JVM·사용자 홈과 일반 프로젝트 JDK 경로가 있으나 Maven importer 전용 JDK 선택은 아직 소스상 차이다. 대형 저장소의 전체 모듈·소스 루트 완료도 설치본에서 미확인이다. |

헤드리스 시험은 Enterprise SSH 목록의 서버 일치 필터, 토큰과 SSH 복제의 분리, Settings의 Apply/Cancel, Clone 창의 저장소 선택·Git 모드를 확인했다. 일반 Clone·Settings 회귀 시험과 확장 빌드도 통과했다. SSH 서버 별칭이나 API가 SSH 주소를 제공하지 않는 경우에는 해당 저장소가 목록에 나타나지 않는다. 직접 URL 경로로 사용자가 주소를 입력할 수 있다.

아직 [26개 가져오기 흐름 원장](idea-import-flow-census-092.md)의 원본·Rocketbrain 설치본 동일 입력 수락은 **0**이다. Windows 잠금 해제 완료 통지 후 원본의 설정 체크·재열기, Enterprise 계정 저장소 선택, SSH 키 사용·실패 팝업, Clone→Trust→Gradle/JDT→Java 선언 이동을 같은 조건으로 관찰해야 한다. 비공개 서버·저장소·자격 증명은 공개 캡처에 기록하지 않는다.
