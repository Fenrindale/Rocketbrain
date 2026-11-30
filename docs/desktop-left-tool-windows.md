# 왼쪽 도구창의 동작 기준

## 설치본에서 관찰한 범위

IntelliJ IDEA 2026.3의 별도 프로필에서 Maven 샘플을 열고 Craft Anything CLI 0.6.1의 `--clean-room`으로 화면을 캡처했다. 왼쪽에는 세로 아이콘 줄과 열린 Project 창이 보였다. Project 창에는 샘플의 `src`, `pom.xml`, 외부 라이브러리가 표시됐다. 공식 설명에 따르면 도구창 아이콘으로 창을 열고 닫으며, 프로젝트·실행 상태와 플러그인에 따라 표시되는 도구가 달라진다. [IntelliJ IDEA 도구창](https://www.jetbrains.com/help/idea/tool-windows.html)

Windows 접근성 조회에는 창·시스템 메뉴 등 9개 요소가 나왔다. Project, Terminal, Problems, More Tool Windows를 이름으로 눌러 본 네 시도는 각각 `element_not_found`를 반환했다. 버튼 이름과 동작의 근거는 아래에 연결한 공식 문서다. 로컬 캡처 SHA-256은 `803ba0401dcf5d5b3f4a43cf44e6eaf38b7e89dc0508ff574ec008e44a3e7323`, 조작 기록 SHA-256은 `03b50ee3c83e383ef450d2747c662c64166021b738c8c407212dee6d1526071d`다.

## Rocketbrain 설치본 확인 기준

| 왼쪽 버튼 | 확인할 동작 |
| --- | --- |
| Project | 프로젝트 트리를 열고 닫는다. 현재 편집 파일과 프로젝트 선택을 유지한다. |
| Version Control | Git 저장소가 있는 작업 공간에서 기존 소스 제어 창을 열고 닫는다. |
| Output | 하단의 기존 Output 창을 열고 닫는다. 빌드는 상단 Build로 시작하며, Maven·Gradle 작업 로그는 기존 Terminal에서 확인한다. |
| Run · Debug | 실행 출력과 디버그 도구를 각각 연다. 도구창을 열고 닫아도 이미 실행 중인 세션은 유지한다. |
| Terminal · Problems | 기존 터미널과 진단 목록을 각각 열고 닫는다. |
| Structure | 오른쪽 파일 구조를 요청할 때 열고 닫는다. 모드 전환 시 열린 상태를 복원한다. |
| More Tools | 기존 도구창 선택기를 열고 원하는 도구를 찾아 연다. |

[작업창 위치와 조작](https://www.jetbrains.com/help/idea/guided-tour-around-the-user-interface.html) · [빌드·동기화 출력](https://www.jetbrains.com/help/idea/build-sync-tool-window.html) · [추가 도구창](https://www.jetbrains.com/help/idea/new-ui.html)

확인 시에는 편집 파일을 연 상태에서 왼쪽 버튼을 직접 누른다. 도구창의 방향과 열림·닫힘 상태를 확인하고, 마우스와 키보드로 같은 버튼에 접근할 수 있는지 확인한다. Java와 Database 모드를 전환한 뒤 현재 모드에 맞는 도구가 나오는지 확인한다.

0.2.0-preview.2 설치 파일에 포함된 Windows 앱에서 임시 Git 프로젝트로 12개 조작을 확인했다. 실제 버튼과 도구창을 열고 닫았으며, More Tools에서 Terminal을 골라 열었다. Windows 설치 실행은 기존 앱이 실행 중인 상태를 감지하고 파일을 쓰기 전에 중단했다. [배포 파일과 실행 검증](desktop-left-tool-windows-verification.json)

1.0.0까지는 익숙한 IDE 조작을 기존 기능에 연결하고 검증한다. Rocketbrain 전용 기능의 추가는 1.0.0 이후 사용자 피드백을 받아 진행한다.
