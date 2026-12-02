# Run/Debug Configurations 중앙 화면 연결 (2026-12-02)

IntelliJ IDEA 2026.3의 [Run/Debug Configurations](https://www.jetbrains.com/help/idea/2026.3/run-debug-configuration.html)와 [Application 구성](https://www.jetbrains.com/help/idea/2026.3/run-debug-configuration-java-application.html)을 기준으로 상단 실행 구성 선택, `Run > Edit Configurations…`, `Alt+Shift+F10` 선택 팝업의 `0` 입력이 같은 중앙 화면으로 들어가게 했다. 중앙 화면 안에서 `Alt+Insert`는 Application 구성을 추가한다. `Shift+F10` 직접 실행과 `Alt+Shift+F9` 디버그 입력은 유지한다.

왼쪽 구성 목록과 추가·복제·삭제, 오른쪽 Application 입력, Before launch, 환경변수, 하단 Run·Debug·Apply·OK·Cancel을 기존 실행 구성 상태 모델에 연결했다. Apply 전 초안은 취소할 수 있고 환경변수 값은 화면 상태 응답에 실리지 않는다. Desktop 키·DOM 및 백엔드 집중 검사는 통과했지만 이 검사는 모의 상태이며 원본과 Rocketbrain 설치본의 같은 버튼·키를 직접 누른 증거가 아니다.

현재 중앙 화면은 영구 Application 구성과 기존 Spring Boot 구성의 일부 표시·실행에 한정된다. 임시 구성, 템플릿 기본값, 다중 Before launch 단계, 원격 실행, 공유 구성과 선택 상태의 재시작 보존, gutter에서 만든 임시 실행의 편집 전환, 원본의 모든 오류·취소 팝업은 아직 동등성 판정이 없다. 실제 Java·Spring 프로젝트에서 같은 진입·입력·실행·디버그·재시작 순서를 양쪽 설치본으로 확인해야 한다.
