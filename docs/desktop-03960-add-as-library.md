# Desktop 0.396.0: Add as Library…

Project 창에서 JAR 파일이나 JAR 파일이 든 폴더의 메뉴에 Add as Library…가 생겼다. 누르면 Create Library 창이 열리고, OK를 누르면 IntelliJ IDEA 프로젝트 파일에 라이브러리를 적는다. 0.395.0부터 Java 엔진이 그 파일들을 읽으므로 라이브러리의 JAR가 바로 클래스 경로에 들어간다.

## 원본에서 본 것

IntelliJ IDEA 2026.3, 격리 프로젝트 ps-observe. 메뉴와 창은 읽기만 했고 창은 Cancel로 닫았다. 시험 폴더(zz-a, zz-b/deep/probe.jar, zz-c/tools/x.jar)는 만들었다가 지우고 Synchronize했다. git 상태, HEAD, ps-observe.iml은 전과 같다.

- 폴더 메뉴: JAR 파일이 바로 들어 있는 폴더(lib, zz-b/deep, zz-c/tools)에만 Mark Directory As 다음, Diagrams 앞에 Add as Library…가 있다. 빈 폴더(zz-a), JAR가 더 아래에만 있는 폴더(zz-b), out, .idea, src, resources, web에는 없다. lib의 JAR들이 이미 라이브러리에 들어 있어도 lib에는 나온다.
- 파일 메뉴: 라이브러리에 없는 JAR(probe.jar)는 … Compare With…, Compare File with Editor, 구분선, Mark File As, Add as Library…, Diagrams 순서다. 라이브러리에 든 tools.jar에는 없다.
- Create Library 창(416×216): Name:(전체 선택, 포커스), Level:(Project Library. 목록은 Global Library, Project Library, Module Library), Add to module:(ps-observe, web. 파일이 든 모듈), OK, Cancel. 도움말 단추는 없다.
- 이름은 JAR 이름에서 .jar를 뺀 것(probe)이나 폴더 이름(deep)이다. 프로젝트에 같은 이름의 라이브러리가 있으면 "tools (2)"처럼 번호를 붙인다. 이름을 "tools"로 되돌려도 OK를 누르기 전에는 아무 말이 없다.
- 프로젝트 라이브러리 파일의 모양은 ps-observe의 .idea/libraries/tools.xml, checks.xml과 ps-observe.iml의 orderEntry를 읽어 확인했다. 원본에서 OK는 누르지 않았다.

## 바뀐 것

- src/project-tree.js: JAR 파일이 바로 든 폴더 행은 ".jars", 모듈 파일의 라이브러리에 없는 JAR 파일 행은 ".jar"를 contextValue에 붙인다. 그 프로젝트가 라이브러리를 받을 수 있으면(.idea와 모듈 파일이 있고 빌드 파일이 없는 모듈) ".iml"을 더 붙인다.
- desktop/workbench/rocketbrainTitlebarMenu.ts: 폴더 메뉴의 Mark Directory As 다음과 파일 메뉴의 Mark File As 다음에 Add as Library… 행을 넣었다. ".iml"이 없으면 행은 보이되 꺼져 있다. 0.392.0의 Rebuild 행 조건은 ".jars"가 붙은 폴더에서도 맞게 고쳤다.
- desktop/workbench/rocketbrainProjectDialogs.ts: Create Library 창. 이름이 비면 OK가 꺼진다.
- src/java/iml-libraries.js와 src/java/project-structure-vscode.js(rocketbrain.java.addAsLibrary): 이름, 수준, 모듈을 받아 적는다.
  - Project Library: .idea/libraries/<이름>.xml을 만들고, 고른 모듈 파일의 마지막 orderEntry 다음에 `<orderEntry type="library" name="…" level="project" />`를 넣는다.
  - Module Library: 고른 모듈 파일에 `<orderEntry type="module-library">`와 그 안의 library를 넣는다.
  - JAR 파일은 `jar://…!/` 루트 하나로 적는다. 폴더는 `file://…` 루트와 `<jarDirectory … recursive="false" />`로 적는다.
  - 적은 뒤 Project 창을 다시 읽는다. 0.395.0의 감시가 Java 엔진에 JAR 목록을 다시 보낸다.

## 원본과 다른 점과 내가 정한 것

- 원본에서 OK를 누르지 않았으므로 OK 뒤의 동작은 내가 정했다. 위의 파일 모양은 원본 프로젝트에 이미 있는 라이브러리 파일과 같은 모양이다. 폴더를 JAR 폴더(jarDirectory)로 적는 것, 라이브러리 파일 이름에서 영문자, 숫자, 밑줄이 아닌 글자를 밑줄로 바꾸는 것("tools (2)" → tools__2_.xml), 같은 이름의 파일이 있으면 _2, _3을 붙이는 것도 내가 정했다.
- 그 수준에 이미 있는 이름으로 OK를 누르면 창 아래에 "A library named … is already in the project."(모듈 라이브러리면 "… is already in <모듈>.")라고 쓰고 창을 닫지 않는다. 원본이 OK 뒤에 무엇을 하는지는 보지 못했다.
- Global Library는 IDE 전체 설정에 두는 라이브러리라 Rocketbrain에는 없다. 목록에 두되 고를 수 없다.
- Maven, Gradle처럼 빌드 파일이 있는 모듈이나 모듈 파일이 없는 프로젝트에서는 행이 보이되 꺼져 있다.
- 0.395.0과 같이 엔진은 라이브러리의 JAR를 모듈 구분 없이 프로젝트 폴더 전체의 클래스 경로에 넣는다.

## 시험

- test/java-add-as-library.test.js: JAR가 바로 든 폴더 판별, 이름과 모듈의 첫 값, "(2)", "(3)" 이름, 프로젝트 라이브러리와 모듈 라이브러리를 적은 파일 내용, CRLF 줄 끝 유지, 이미 있는 이름, Global, 빈 이름, 없는 모듈, 빌드 파일이 있는 모듈과 .idea 없는 폴더.
- test/desktop-add-as-library-row.test.js: 파일 메뉴와 폴더 메뉴의 행 위치와 꺼짐, Rebuild 행 유지, 명령에 넘기는 행, Project 트리의 ".jar", ".jars", ".iml" 표시, 브라우저에서 Create Library 창의 모양, 이름 거절, 모듈 라이브러리 답, Escape.

## 설치본 결과

Windows 설치본 0.396.0(커밋 0274251b)을 프로필 s160으로 띄워 시험 프로젝트 qa-0396/libs의 IntelliJ IDEA 모드에서 확인했다.

- 시험 프로젝트 qa-0396/libs는 0.395.0의 시험 프로젝트를 복사하고, 모듈 파일에서 util 라이브러리 줄을 빼고, more/extra.jar(같은 클래스가 든 JAR)를 더한 것이다.
- JAR 폴더 more의 메뉴: Compare With… 다음 구분선, Mark Directory As, Add as Library…, Diagrams 순서였다.
- more의 Add as Library…는 Create Library 창을 열었다. Name:은 "more"(전체 선택), Level:은 Project Library, Add to module:은 libs, OK와 Cancel.
- OK를 누르자 .idea/libraries/more.xml(file:// 루트와 jarDirectory)이 생기고 libs.iml의 마지막 orderEntry 다음에 `<orderEntry type="library" name="more" level="project" />`가 들어갔다. 문서의 모양과 같다.
- 그 뒤 Main.java에 문제가 없고, Greeter로 가기와 설명이 more/extra.jar의 kit/Greeter를 가리켰다. Project 창에 External Libraries가 생겼다.
- jars 폴더에서 Create Library에 이름 "more"를 넣고 OK를 누르자 창 아래에 "A library named more is already in the project."가 나오고 창이 남았다. 아무 파일도 바뀌지 않았다. Escape로 닫았다.
- 다른 점: JAR 파일 extra.jar의 메뉴에는 Mark File As 다음에 Add as Library…가 있었지만, 누르면 창을 열지 않고 "Java project/source paths must remain inside an open local workspace." 오류를 냈다. 경로 검사가 폴더만 받았기 때문이다. 0.397.0에서 고쳤다(커밋 e0fd0fbf).
- 다른 점: 원본의 JAR 파일 메뉴에는 Compare With… 다음에 Compare File with Editor가 있다. 우리 메뉴에는 없다. 뒤 버전에서 넣는다.
- 주 메뉴의 켜진 행은 Java 422개(꺼짐 104), Database 255개(꺼짐 64)다. 두 모드를 합친 켜진 행은 673개로, 원본 메뉴 행 841개의 80.0%다.
