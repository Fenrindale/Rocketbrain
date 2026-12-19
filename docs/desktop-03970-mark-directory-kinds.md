# Desktop 0.397.0: 모듈 파일 프로젝트의 Mark Directory As 나머지 줄

IntelliJ IDEA 모듈 파일(.iml)이 있는 Java 모듈에서 Project 창 폴더 메뉴의 Mark Directory As 하위 메뉴가 모두 켜진다. Test Sources Root, Resources Root, Test Resources Root, Generated Sources Root, Excluded, Not Excluded, Unmark as … Root를 누르면 원본이 쓰던 모양 그대로 모듈 파일을 고친다. 0.391.0에서는 Sources Root와 Unmark as Sources Root만 있었다.

## 원본에서 본 것

IntelliJ IDEA 2026.3의 격리 프로젝트 ps-observe에서 2026-12-19에 각 줄을 한 번씩 누르고, 모듈 파일을 읽은 다음 원래 바이트로 되돌리고 동기화했다(md5 646f73cb…, HEAD와 git status 그대로).

- 역할 없는 폴더 lib
  - Test Sources Root: `<sourceFolder url="file://$MODULE_DIR$/lib" isTestSource="true" />`
  - Resources Root: `type="java-resource"`, Test Resources Root: `type="java-test-resource"`
  - Generated Sources Root: `isTestSource="false" generated="true"`
  - 네 줄 모두 content 안 마지막 sourceFolder 줄 뒤, excludeFolder 줄 앞에 들어갔다.
  - Excluded: `<excludeFolder url="file://$MODULE_DIR$/lib" />`가 마지막 excludeFolder 줄 뒤에 들어갔다.
- 소스 루트 src
  - 하위 메뉴는 Test Sources Root, Resources Root, Test Resources Root, Generated Sources Root, Excluded, Unmark as Sources Root였다.
  - Test Sources Root와 Resources Root는 그 줄을 제자리에서 바꿨다. Resources Root가 되면 isTestSource가 빠지고 type="java-resource"만 남았다.
  - Excluded는 src의 sourceFolder 줄을 빼고 마지막 excludeFolder 줄 뒤에 excludeFolder 줄을 넣었다.
- 매번 파일 끝의 마지막 줄바꿈이 없어졌다(0.391.0에서 본 것과 같다).
- 처음 되돌리고 동기화한 직후 원본 IDE가 오류를 남기고 멈췄다. 내가 띄운 그 프로세스를 끝내고 메모리를 늘려 다시 띄웠다. 프로젝트 파일은 바뀌지 않았다. 그 뒤로는 한 번 누를 때마다 12초 이상 기다렸다.

## 바뀐 것

- 모듈 파일 쓰기(src/java/iml-layout.js의 setFolderInModuleFile)가 모든 줄을 다룬다.
  - 루트 종류(source, test, resource, testResource, generated)는 그 폴더의 sourceFolder 줄이 있으면 제자리에서 속성만 바꾸고, 없으면 그 폴더를 가진 가장 깊은 content 안의 마지막 sourceFolder 줄 뒤에 넣는다.
  - excluded는 sourceFolder 줄을 빼고 excludeFolder 줄을 마지막 excludeFolder 줄 뒤(없으면 마지막 sourceFolder 줄 뒤)에 넣는다.
  - Unmark as … Root는 sourceFolder 줄을, Not Excluded는 excludeFolder 줄을 뺀다.
  - 0.391.0의 markInModuleFile은 이 함수의 source와 Unmark만 쓰는 이름으로 남는다.
- Mark Directory As 명령(src/java/project-structure-vscode.js)
  - 모듈 파일이 있는 모듈에서는 모든 줄을 받는다. Java 엔진이 컴파일하는 소스, 테스트, 생성 루트는 엔진의 소스 경로에 넣고, 리소스 루트와 제외 폴더, Unmark한 폴더는 엔진의 소스 경로에서 뺀다. 그다음 모듈 파일을 고치고 Java 모델을 다시 읽는다.
  - 모듈 파일이 없는 일반 Java 모듈은 전처럼 Sources Root와 Unmark as Sources Root만 받는다.
  - 모듈 파일만 테스트 루트라고 하는 루트를 엔진에서 뺄 수 있게 했다(전에는 테스트 루트라서 거절했다).
- 폴더 역할(src/java/folder-roles.js)에 kinds를 더했다. 모듈 파일이 있는 모듈의 폴더면 참이고, 제외 폴더는 모듈 파일이 이름으로 제외한 폴더일 때만 참이다. Project 트리 줄 종류에는 ".kinds"로 붙는다(src/project-tree.js).
- 메뉴(desktop/workbench/rocketbrainTitlebarMenu.ts)의 하위 메뉴 줄마다 rocketbrain.java.markDirectory 명령과 그 종류를 넣고, ".kinds"일 때 켠다. Sources Root와 Unmark as Sources Root는 전 조건에 ".kinds"를 더했다. 어느 줄이 보이는지는 전과 같다.

## 원본과 다른 점과 내가 정한 것

- 우리 파일은 끝의 줄바꿈을 그대로 둔다. CRLF 파일은 CRLF로 쓴다.
- 제외 폴더를 루트로 만들면 그 excludeFolder 줄을 뺀다. 원본에서 보지 않았다.
- Not Excluded는 모듈 파일이 이름으로 제외한 폴더에서만 켠다. 컴파일 출력 폴더 out과 그 안의 폴더는 꺼 둔다. 원본에서 out의 Not Excluded를 누르지 않았다.
- Generated Sources Root로 적은 폴더는 Project 창에서 소스 루트처럼 보이고, 하위 메뉴도 소스 루트의 줄(Unmark as Sources Root 등)을 보인다. 생성 루트만의 모양과 줄은 원본에서 보지 않았다.
- 소스 루트 안의 폴더를 Excluded로 하면 모듈 파일에는 적지만 Java 엔진은 그 안의 파일을 계속 컴파일한다. 0.391.0에서 모듈 파일이 제외한 폴더를 다루던 것과 같다.
- 원본은 누른 뒤 아무 말도 하지 않았다. 우리도 폴더 모양만 바뀐다. 모듈 파일을 쓰지 못하면 오류를 보인다.

## 시험

- test/java-mark-directory-kinds.test.js: 줄마다 원본이 쓴 속성과 자리, 제자리 바꿈, Excluded와 Not Excluded, 제외 폴더를 루트로 만들 때, Unmark, CRLF 유지, 명령이 엔진 소스 경로와 모듈 파일을 바꾸는 순서, 컴파일 출력 폴더 거절, 모듈 파일 프로젝트의 하위 메뉴 켜짐과 Rebuild·Build Module 줄 유지.
- test/java-iml-layout.test.js, test/desktop-mark-directory.test.js: 폴더 역할의 kinds 값.

## 0.396.0 설치본에서 고친 것

- 설치본 0.396.0에서 JAR 파일 줄의 Add as Library…가 Create Library 창을 열지 않고 "Java project/source paths must remain inside an open local workspace." 오류를 냈다. 경로 검사가 폴더만 받았기 때문이다. JAR 폴더 줄은 창을 열고 라이브러리를 적었다.
- src/java/project-structure-vscode.js: 고른 것이 파일이면 경로 검사에 파일이라고 알린다.
- test/java-add-as-library-command.test.js: 명령으로 JAR 파일과 JAR 폴더를 라이브러리로 적고, Cancel이면 아무것도 적지 않는 것.

## 설치본 결과

Windows 설치본 0.397.0(커밋 e5aa0cb2)을 프로필 s160으로 띄워 시험 프로젝트 qa-0397/ps와 qa-0397/libs의 IntelliJ IDEA 모드에서 확인했다.

- 시험 프로젝트 qa-0397/ps는 0.393.0의 모듈 파일 프로젝트(src 소스, test 테스트, res 리소스, tres 테스트 리소스 루트, made 제외 폴더)를 복사한 것이다.
- 역할 없는 폴더 lib의 Mark Directory As 하위 메뉴는 Sources Root, Test Sources Root, Resources Root, Test Resources Root, Generated Sources Root, Excluded였고 모두 켜져 있었다.
- lib의 Test Sources Root는 `<sourceFolder url="file://$MODULE_DIR$/lib" isTestSource="true" />`를 마지막 sourceFolder 줄(tres) 뒤, excludeFolder 줄 앞에 넣었다. 원본과 같은 줄과 자리다. 그 뒤 하위 메뉴 끝에 Unmark as Test Sources Root가 나왔다.
- 이어서 Resources Root는 그 줄을 제자리에서 `type="java-resource"`로 바꿨다. 리소스 루트의 하위 메뉴에는 Generated Sources Root가 없었다(줄이 보이는 조건은 전과 같다).
- Excluded는 lib의 sourceFolder 줄을 빼고 made의 excludeFolder 줄 뒤에 `<excludeFolder url="file://$MODULE_DIR$/lib" />`를 넣었다. 제외된 lib의 하위 메뉴 끝은 Not Excluded였고, 누르자 그 줄이 빠졌다.
- Generated Sources Root는 `isTestSource="false" generated="true"`를 넣었고, Unmark as Sources Root를 누르자 모듈 파일이 처음 바이트와 같아졌다.
- tres의 Test Sources Root는 그 줄을 제자리에서 `isTestSource="true"`로 바꿨고, Test Resources Root로 다시 누르자 처음 바이트와 같아졌다.
- src의 Excluded 뒤 약 25초 안에 test/demo/CalcTest.java에 "Calc cannot be resolved" 문제 세 개가 생겼다. Not Excluded와 Sources Root로 되돌리자 문제가 사라졌다. 이때 src 줄은 마지막 sourceFolder 줄 뒤로 갔다(문서에 적은 규칙대로다). 시험이 끝난 뒤 모듈 파일은 백업으로 되돌렸다.
- 0.396.0에서 오류가 났던 JAR 파일 하나의 Add as Library…: qa-0397/libs(라이브러리 줄이 없는 모듈)의 more/extra.jar에서 Create Library 창이 Name "extra", Project Library, libs로 열렸다. OK를 누르자 .idea/libraries/extra.xml(`jar://$PROJECT_DIR$/more/extra.jar!/` 루트)과 libs.iml의 `<orderEntry type="library" name="extra" level="project" />`가 생겼다. Main.java의 문제가 사라지고 Greeter로 가기가 extra.jar의 kit/Greeter를 가리켰다.
- 주 메뉴의 켜진 행은 Java 422개(꺼짐 104), Database 255개(꺼짐 64)다. 두 모드를 합친 켜진 행은 673개로, 원본 메뉴 행 841개의 80.0%다.
