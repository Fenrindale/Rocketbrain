# IntelliJ Run Anything 중앙 팝업: 소스 범위

2026-12-05. [IntelliJ IDEA 2026.3 공식 Run Anything 설명](https://www.jetbrains.com/help/idea/2026.3/running-anything.html)은 Ctrl 두 번으로 팝업을 열고, 입력에 맞는 실행 구성·작업·명령·최근 프로젝트를 제안하며, 우측 상단에서 작업 디렉터리를 바꾸는 흐름을 설명한다. Space로 제안을 완성하고, Alt를 누른 실행은 현재 파일의 디렉터리를 사용한다. `?`는 IDE 명령을, `open`은 최근 프로젝트를 찾는다. Shift를 누른 실행 구성은 디버깅으로 시작한다. 이름 붙인 HTTP 요청에 Shift를 누르면 전송 환경을 선택한다.

Rocketbrain 소스는 Java 모드의 기존 Run Anything 명령을 호스트 중앙 팝업으로 연결했다. 팝업은 처음 입력에 초점을 놓고, 저장된 Java 실행 구성·관찰된 Maven/Gradle 작업·이름 붙인 HTTP 요청과 호스트의 최근 프로젝트를 같은 목록에 제안한다. 위·아래 방향키로 선택하고 Enter로 실행한다. `?`는 IDE 명령 선택으로, `open`은 최근 프로젝트 목록으로 전환한다. 팝업의 우측 상단에서 작업 디렉터리를 선택하며, Alt+Enter는 현재 파일 디렉터리 실행을 요청한다. Shift+Enter는 실행 구성과 HTTP 요청에만 허용한다. Esc와 바깥 클릭은 아무 명령도 실행하지 않는다.

팝업은 확장의 새 카탈로그 세션을 통해 선택한 행의 ID와 작업 디렉터리를 전달한다. 확장은 행·세션·작업 디렉터리를 다시 확인하고, 작업 공간 변경 후의 오래된 선택을 거부한다. 명시적으로 입력한 터미널 명령은 신뢰된 작업 공간에서만 실행한다. 최근 프로젝트는 호스트의 최근 항목 서비스를 사용한다. 이 동작은 `desktop/workbench/rocketbrainTitlebar.ts`, `desktop/workbench/rocketbrainWorkbench.css`, `src/java/run-anything.js`, `src/java/workbench.js`에 있다.

소스 테스트는 중앙 팝업의 입력 초점·키 입력·선택·취소·디렉터리·최근 프로젝트·`?` 명령 목록과 확장 카탈로그의 실행·변경 무효화를 확인했다. `node --test test/desktop-workbench.test.js` 281/281, `node --test test/java-workbench.test.js` 34/34. 이는 공식 문서에 따른 구현 검사다. **원본 앱의 실제 팝업 위치·크기·행 표현을 직접 관찰한 결과는 없고, 설치본에서 Ctrl 두 번과 나머지 키를 누른 비교도 없다.** 따라서 `P0-SCREEN-035`의 원본·설치본 같은 입력 수락은 여전히 0/7이다. Space의 제안 완성은 현재 카탈로그 행의 문자열 완성까지만 구현했으며, 명령별 다음 제안과 동일한지 검증하지 않았다.
