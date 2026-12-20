# Desktop 0.422.0: Tests outside src/test

IntelliJ IDEA 모드에서 모듈 파일(.iml)이 테스트 루트로 정한 폴더의 테스트 클래스도 Project 창에 Run, Debug, More Run/Debug 줄을 얻고, 그 줄로 테스트를 돌린다. 빌드 파일 없이 src/test/java만 있는 폴더의 테스트도 돌린다. 지금까지는 Maven과 Gradle 배치의 src/test 아래 테스트만 찾았다.

## 원본에서 본 것

- IntelliJ IDEA 2026.3에서 .iml 프로젝트 qa-0302/ps-tests의 test 루트를 열었을 때, 테스트 클래스 CalcTest에 Run 'CalcTest', Debug 'CalcTest', More Run/Debug가 있었고 패키지 demo와 테스트 루트에도 실행 줄이 있었다(docs/desktop-03040-project-tests.md).
- 2026-12-20에 ps-observe의 test/demo/CalcTest에서도 같은 세 줄을 보았다(docs/desktop-04090-modify-test-configuration.md).

## 설치본에서 본 차이

- 0.409.0 설치본에서 .iml 프로젝트 qa-0404/ps의 test/demo/CalcTest.java에는 실행 줄이 없었다. 테스트 탐색을 돌려도 찾은 프로젝트가 없었다.
- 빌드 파일 없는 qa-0409/mv의 TillTest.java에서 Run 'TillTest'는 "Java test projects must be inside an open local workspace."로 끝났다.
- 두 폴더 모두 우리 Java 엔진이 이 창의 저장소 안에 따로 둔 프로젝트로 읽는다. 엔진이 돌려준 프로젝트 위치와 클래스 폴더가 열린 폴더 밖이라 테스트 프로젝트로 받지 않았다.

## 바뀐 것

- src/java/testing-projects.js: 테스트 파일을 src/test 아래뿐 아니라 Java 프로젝트가 테스트 루트로 아는 폴더에서도 찾는다. 엔진이 이 창의 저장소에 둔 프로젝트면 프로젝트 폴더는 열린 폴더로 두고, 테스트 클래스는 엔진이 만든 클래스 폴더에서 찾는다. 열린 폴더 밖이면서 이 창의 저장소도 아닌 곳은 전처럼 받지 않는다.
- src/java/project-tests-vscode.js: Project 창의 실행 줄도 테스트 루트의 소스에서 읽는다. Java 프로젝트를 다시 읽어 테스트 루트가 바뀌면 줄을 다시 만든다.
- src/java/independent-tools-vscode.js: Java 프로젝트가 바뀐 것을 줄 모듈에 알린다.

## 원본과 다른 점과 내가 정한 것

- 테스트 루트 밖의 테스트 클래스는 원본에서 보지 않았다. 우리는 테스트 루트와 src/test 아래만 읽는다.
- ps-observe의 test/demo 패키지 메뉴에는 실행 줄이 없었지만 ps-tests의 demo 패키지에는 있었다. 그 차이의 이유를 보지 못해 패키지 줄은 ps-tests 기록대로 둔다.

## 시험

- test/java-testing-projects.test.js: 테스트 루트의 파일로 엔진이 저장소에 둔 프로젝트를 찾고, 프로젝트 폴더가 열린 폴더이고 테스트 클래스 폴더가 엔진의 폴더인 것. 저장소 밖의 위치는 받지 않는 것.
- test/java-project-tests-vscode.test.js: Java 프로젝트가 테스트 루트를 알린 뒤 그 루트의 테스트 클래스, 패키지, 루트에 줄이 생기는 것.

## 설치본 결과

설치본 확인 전.
