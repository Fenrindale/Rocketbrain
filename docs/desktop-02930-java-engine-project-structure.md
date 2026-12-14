# Desktop 0.293.0 Java 엔진 내장과 Project Structure

Java 엔진을 설치 프로그램에 넣어 따로 받지 않게 하고, File › Project Structure와 Build › Build Artifacts를 원본 모양으로 새로 만들었다.

IntelliJ IDEA도 IDE가 쓰는 런타임과 프로젝트의 JDK가 따로다. 다만 런타임이 설치본에 들어 있어 사용자가 신경 쓸 일이 없다. 0.292.0까지는 엔진에 쓸 JDK 25를 사용자에게 받게 했는데 이 점이 원본과 달랐다.

## 원본 기록

- `orig-idea/pages-0293/ps-*`, `ps2-*`: Project Structure의 여덟 항목, 탭, 추가 목록, 언어 수준 목록, JDK 목록, JAR 만들기 창과 Main Class 고르기.
- `orig-idea/pages-0293/build-artifact*`: Build Artifact 팝업과 동작 목록.
- `orig-idea/pages-0293/footer`: 설정을 바꿨을 때의 Settings 창 아래쪽.
- 원본에는 아무것도 적용하지 않고 Escape로 닫았다.

## 바꾼 것

Java 엔진 (`desktop/java-engine.json`, `scripts/java-engine-bundle.js`, `src/java/bundled-engine.js`)

- Temurin JDK 25, Eclipse JDT LS, java-debug, JUnit·TestNG·JaCoCo 실행기를 CI가 해시를 확인해 받아 설치 프로그램에 넣는다. 라이선스 글은 `java-engine/NOTICE.txt`와 각 폴더에 있다.
- 프로젝트의 JDK는 프로그램 실행, 빌드, 테스트에 쓴다. 테스트는 JDK 17 이상이면 프로젝트의 JDK로 돌고, 그보다 낮으면 내장 JDK로 돌면서 그 사실을 알린다.
- Java Setup 화면과 명령, 도구 막대의 단추, 시험 실행기 설치 안내를 없앴다. 엔진이 멈추면 로그를 열고, JDK가 없으면 Project Structure를 연다. 상태 표시줄의 Java 항목은 진행 중이거나 문제가 있을 때만 나온다.

Project Structure (`desktop/workbench/rocketbrainProjectStructure.ts`, `src/java/project-structure-vscode.js`, `src/java/project-sdks.js`)

- Project, Modules, Libraries, Facets, Artifacts, SDKs, Global Libraries, Problems의 열과 자리가 원본과 같고, 마지막에 본 페이지로 다시 열린다.
- Project의 SDK와 언어 수준, 모듈의 언어 수준, 소스 폴더 표시, 아티팩트는 Apply나 OK에서 저장한다. SDK는 프로젝트마다 따로 기억한다.
- SDKs에서 디스크의 JDK를 더하거나 JDK를 받는다. New Project의 Download JDK…도 같은 창을 쓴다.
- Maven과 Gradle 모듈에서 빌드 파일이 정하는 값은 보이기만 한다.

Build Artifact

- Build › Build Artifacts…는 원본처럼 화면 가운데 팝업이다. 아티팩트를 고르면 Build, Rebuild, Clean, Edit…가 나온다.
- JAR은 추출 방식과 복사 방식, 테스트 포함, 모든 모듈, 메인 클래스를 고를 수 있다. Clean은 Rocketbrain이 만든 출력만 지운다.

0.292.0에서 찾은 차이

- New Scratch File 목록의 스크롤 막대, Create Resource Bundle의 화살표 단추, 경로의 드라이브 글자를 고쳤다.
- 저장하지 않은 탭에 점을 그리지 않는다. 원본의 Mark modified가 처음에 꺼져 있다.
- 상태 표시줄의 들여쓰기를 `2 spaces`, `Tab`으로 쓴다. Settings 창 아래의 바뀐 개수 글자를 뺐다.

## 원본과 다른 점

- Project Structure에서 라이브러리와 의존성 범위, Tests·Resources·Excluded 표시, 모듈별 SDK는 바꿀 수 없다. 그 단추는 흐리다.
- 의존성의 Export는 읽어 오지 못해 꺼진 것으로 보인다.
- 복사 방식 JAR은 라이브러리를 `lib` 폴더에 둔다. 원본이 만드는 폴더 모양은 보지 못했다.
- JDK 8~16 프로젝트의 테스트는 내장 JDK로 돈다.

## 시험

- `test/bundled-java-engine.test.js`: 내장 엔진의 파일과 실행. CI에서는 Java 11, 17, 21 프로젝트의 테스트를 실제로 돌린다.
- `test/desktop-project-structure.test.js`: 실제 브라우저에서 창의 자리, 항목, 저장 전 되돌림, JAR 만들기, Build Artifact 팝업.
- `test/java-project-structure.test.js`, `test/java-project-artifacts.test.js`: 저장, 거절, JAR 만들기와 Clean.
- `test/desktop-java-runtime.test.js`, `test/java-home-status.test.js`: JDK가 없을 때의 안내줄과 상태 표시줄.

## 설치본 결과

CI 실행 49259448798의 설치본(커밋 e7050ac7)을 새 프로필로 띄워 눌러 보았다. 설치 파일은 402MB, 설치한 폴더는 1.2GB다.

- 폴더를 열자 아무것도 내려받거나 설정하지 않고 Java 엔진이 떴다. 메뉴와 명령에 Java Setup이 없다.
- Project Structure의 여덟 페이지를 모두 열었다. 소스 폴더를 빼고 다른 폴더를 Sources로 표시해 Apply하니 편집기의 package 오류가 사라졌다.
- SDK 목록에서 Download JDK… 창을 열어 배치를 보고 닫았다. Download는 누르지 않았다. New Project 창에도 Download JDK…가 있다.
- Maven 모듈에서 Artifacts › + › JAR › From modules with dependencies…로 메인 클래스를 골라 아티팩트를 만들었다. Build Artifacts…의 Build로 생긴 JAR을 JDK 20으로 실행했고, Clean은 그 출력만 지웠고, Edit…는 Artifacts 페이지를 열었다.
- 저장하지 않은 탭에 점이 없고, New Scratch File의 스크롤 막대가 어둡고, 드라이브 글자가 대문자다.
- Create Resource Bundle의 화살표와 `2 spaces` 표시는 이번 설치본에서 다시 보지 않았다.

찾은 문제는 0.294.0에서 고친다.

- 빌드 파일이 없는 폴더에서 소스 루트를 `src/main/java`가 아니라 `src/main/java/demo`로 잡는다. 엔진에 어떤 Java 파일을 보고 시작했는지 알려 주지 않아서다. 새 프로필로 처음 열 때 package 줄에 오류가 보인다.
- 같은 폴더에서 엔진 내부의 컴파일 폴더 `bin`이 External Libraries, Project Structure의 Libraries, JAR 배치에 라이브러리로 보인다.
- 같은 폴더에서 JAR 만들기가 "컴파일 출력 폴더가 없다"며 멈춘다. Maven 모듈에서는 된다.

그 밖에 볼 것: Maven 폴더를 열면 프로젝트 루트에 `.project`, `.classpath`, `.settings`가 생긴다. 원본은 `.idea`만 만든다. 이 파일이 있는 폴더를 새 프로필로 열면 Java가 검토를 기다리며 멈춘다.
