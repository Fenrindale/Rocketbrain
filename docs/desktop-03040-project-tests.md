# Desktop 0.304.0 Project 보기에서 테스트 실행, 테스트 러너 고침

0.303.0 설치본 확인에서 나온 테스트 러너의 차이를 고치고, IntelliJ IDEA처럼 Project 보기의 패키지, 소스 루트, 테스트 클래스에서 테스트를 돌린다.

## 원본 기록

IntelliJ IDEA 2026.3에서 `_local/qa-0302/ps-tests`를 열고 Project 보기의 행 메뉴를 기록했다. 기록은 `orig-idea/pages-0302`의 `project-package-menu-0304.json`, `project-package-more-0304.json`, `project-class-menu-0304.json`, `project-menu-*-0304.json`, `run-all-0304.png`다.

- 패키지 `demo`: Delete… 다음 구분선 뒤에 Rebuild 'demo'(Ctrl+Shift+F9), Run 'Tests in 'demo''(Ctrl+Shift+F10), Debug 'Tests in 'demo'', More Run/Debug ▸(Run 'Tests in 'demo'' with Coverage, Modify Run Configuration…), 구분선, Open In.
- 테스트 클래스 파일 `CalcTest`: Override File Type 다음 구분선 뒤에 Run 'CalcTest'(Ctrl+Shift+F10), Debug 'CalcTest', More Run/Debug ▸, 구분선, Open in Right Split.
- 소스 루트(`src`, `test`)와 모듈 루트: Run 'All Tests', Debug 'All Tests'.
- 테스트가 없는 폴더(`lib`)와 `.iml` 파일: 실행 행이 없다.
- 테스트 루트에서 Ctrl+Shift+F10: 탭 이름 "All in ps-tests", 트리 루트 "<default package>". 패키지는 루트가 "demo", 클래스나 메서드는 루트가 클래스 이름이다.
- 트리의 행에는 걸린 시간이 붙고, 엔진(JUnit Vintage, JUnit Jupiter) 줄은 없다. 무시된 테스트의 콘솔은 그 이유("not ready")를 보인다.

## 바꾼 것

- `src/java/project-tests-vscode.js`(새 파일): 테스트 탐색이 끝날 때마다 테스트가 든 폴더와 파일, 그 행의 이름을 워크벤치에 보낸다. Run, Debug, 커버리지 명령은 그 행 밑의 테스트 클래스를 돌리고, 실행 이름은 "demo in mvn-tests", "All in mvn-tests", "CalcTest"처럼 짓는다.
- `desktop/workbench/rocketbrainTitlebar.ts`, `rocketbrainTitlebarMenu.ts`: Project 보기의 폴더와 파일 메뉴에 기록된 자리대로 Run, Debug, More Run/Debug를 넣는다. 메뉴를 연 행의 이름을 행 제목에 쓰고, 테스트가 없는 행에서는 숨긴다. 트리는 메뉴를 만들기 전에 그 행으로 포커스를 옮기므로 이름이 늘 맞다.
- `desktop/keyboard-defaults.cjs`: Project 보기에서 테스트가 든 행을 고르고 Ctrl+Shift+F10을 누르면 그 테스트를 돌린다.
- `desktop/workbench/rocketbrainTestRunner.ts`: 엔진 줄을 숨기고 그 밑의 줄을 프로젝트 밑에 둔다. 프로젝트가 하나면 루트 이름을 실행 대상(패키지, 클래스, `<default package>`)으로 쓴다. 클래스 하나를 돌리면 그 클래스가 루트가 된다. 무시된 테스트는 이유를 보인다.
- `src/java/test-results-model.js`: 엔진이 시간을 주지 않으면 시작부터 끝까지 걸린 시간을 쓴다. 값을 따로 주지 않는 JUnit 4와 JUnit 5 실패는 메시지("expected:<8> but was:<12>")에서 Expected와 Actual을 읽는다. 무시된 이유를 남긴다.
- `src/java/test-runner-vscode.js`: 실행이 테스트 탐색을 오래된 것으로 표시해도 Rerun과 Rerun Failed Tests는 다시 탐색한 뒤 돌린다.
- `src/java/testing/index.js`: 테스트 JVM에 JUnit Vintage의 탐색 안내 줄을 끄는 설정을 넘긴다.

## 원본과 다른 점

- Rebuild 'demo'(패키지·모듈 다시 빌드) 행은 아직 없다. Ctrl+Shift+F9는 프로젝트 전체를 다시 빌드한다.
- IntelliJ IDEA의 `.iml` 프로젝트(ps-tests처럼 프로젝트 라이브러리를 쓰는 배치)는 아직 테스트를 찾지 못한다. Maven과 Gradle 배치는 찾는다.
- 스택의 내부 줄을 "<N internal lines>"로 접지 않는다.
- More Run/Debug의 Modify Run Configuration…은 표시만 한다.

## 확인

- `node --test test/java-project-tests-vscode.test.js test/java-test-results-model.test.js test/java-test-runner-vscode.test.js`
- `node --test test/desktop-debug-window.test.js`(테스트 러너 두 개)

## 설치본 결과

(설치본을 확인한 뒤에 쓴다.)
