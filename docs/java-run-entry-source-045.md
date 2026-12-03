# Java 소스 실행 진입점 소스 점검

기준은 [IntelliJ IDEA 2026.3의 실행 구성](https://www.jetbrains.com/help/idea/run-debug-configuration.html), [테스트 실행](https://www.jetbrains.com/help/idea/performing-tests.html), 그리고 기존 [실행 구성 소스 대조](idea-run-config-source-round-2026-12-03.md)다. Windows 원본 설치본의 gutter 팝업을 이번 변경에서 직접 누르지 않았다.

현재 `src/java/context-launch-vscode.js`는 Java main 위치에 Run·Debug CodeLens를 놓고 JDT가 확인한 main class를 실행한다. `src/java/testing-vscode.js`의 TestController는 테스트를 발견하면 소스 줄에 TestItem 범위와 Run·Debug 프로필을 제공한다. 그러나 main CodeLens는 편집기 여백의 클릭 가능한 실행 아이콘이 아니고, TestItem도 발견 전에는 비어 있다.

이번 소스 변경은 Java 편집기 문맥 메뉴에 현재 컨텍스트 Run·Debug를 추가했다. 문맥 메뉴 명령에 문서 URI가 전달되어도 CodeLens의 위치 토큰과 구분해 처리한다. 실행 직전에는 기존 JDT main/테스트 확인, 작업 공간 신뢰, 현재 파일·커서·버전 및 동시 실행 검사가 그대로 적용된다. 문맥 메뉴가 열린 위치가 아닌 **현재 커서 위치**를 선택 대상으로 사용한다.

Code OSS의 확장 장식 API는 `gutterIconPath`로 그림을 놓을 수 있으나 그 장식에 클릭 명령을 직접 연결하지 않는다. 동작하지 않는 그림은 추가하지 않았다. IntelliJ처럼 main 옆 gutter를 눌러 Run·Debug 선택 팝업을 여는 흐름은 별도의 Code OSS 편집기 이벤트 연결과 설치본 검수가 필요하다. 이번 변경을 해당 화면 계약의 완료로 세지 않는다.

`node --test test/java-context-launch.test.js`에서 문맥 메뉴 URI 인수와 Java 실행·디버그 전달을 검사했다. 실제 설치본의 우클릭 위치·커서 이동·실행 대상, TestController의 gutter 클릭 결과는 Windows 잠금 해제 뒤 비교한다.
