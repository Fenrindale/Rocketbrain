# Desktop 0.391.0: 모듈 파일(.iml)이 정한 폴더

IntelliJ IDEA 형식 모듈 파일(.iml)을 가진 일반 Java 모듈에서, Project 창의 Mark Directory As가 그 파일이 정한 폴더의 역할대로 줄을 보인다. 테스트 소스 루트, 리소스 루트, 테스트 리소스 루트, 제외 폴더(컴파일 출력 폴더 포함)가 원본처럼 보인다. Sources Root와 Unmark as Sources Root는 원본처럼 모듈 파일에도 줄을 넣고 뺀다.

## 원본에서 본 것

0.388.0 문서(docs/desktop-03880-mark-directory.md)에 적은 IntelliJ IDEA 2026.3 관찰을 다시 쓴다.

- 격리 프로젝트 ps-observe의 모듈 파일에서 test는 테스트 소스 루트였고, 그 폴더의 Mark Directory As에는 Unmark as Test Sources Root가 있었다.
- 리소스 루트 resources의 하위 메뉴에는 Unmark as Resources Root가 있었다.
- 프로젝트의 컴파일 출력 폴더 out과 그 안의 폴더 out/production은 제외 폴더였고, Not Excluded가 있었다.
- 원본은 이 역할을 모듈 파일과 프로젝트 설정(.idea/misc.xml의 출력 폴더)에서 읽는다.
- 2026-12-19에 lib의 Sources Root를 다시 눌러 모듈 파일을 읽었다.
  - 새 sourceFolder 줄(isTestSource="false")은 content 안 마지막 sourceFolder 줄 뒤, excludeFolder 줄 앞에 들어갔다. 이름순으로 정렬하지 않았다.
  - 줄 끝은 LF 그대로였고, 파일 끝의 마지막 줄바꿈은 없어졌다.
  - Unmark as Sources Root를 누르자 그 줄이 빠졌다. 원래 파일 바이트로 되돌리고 동기화했다(md5 646f73cb…, HEAD와 git status 그대로).

## 0.388.0 설치본에서 본 것

- 모듈 파일 ps-tests.iml(src는 소스 루트, test는 테스트 소스 루트, 출력은 프로젝트 것을 쓰고 제외)을 둔 _local/qa-0388/ps를 열었다.
- Java 엔진은 이 폴더를 빌드 파일 없는 일반 Java 모듈로 읽었다. test를 테스트인지 모르는 소스 루트로 보았고, out은 몰랐다.
- 그래서 test는 소스 루트의 줄(Unmark as Sources Root)을, out은 보통 폴더의 줄을 보였다.

## 바뀐 것

- 새 파일 src/java/iml-layout.js가 모듈 폴더에 하나뿐인 모듈 파일을 읽는다. 빌드 파일(pom.xml, build.gradle, .project, .classpath 등)이 있거나 모듈 파일이 둘 이상이면 읽지 않는다.
- 읽는 것은 NewModuleRootManager 안의 content, sourceFolder, excludeFolder, exclude-output, output, output-test다. 경로는 $MODULE_DIR$와 $PROJECT_DIR$로 시작하는 것만 받는다. 프로젝트 폴더는 모듈 폴더에서 위로 올라가며 처음 만나는 .idea가 있는 폴더(작업 폴더 안)다.
- 출력을 제외하고(exclude-output) 프로젝트 출력을 쓰면(inherit-compiler-output="true") .idea/misc.xml의 ProjectRootManager output을, 모듈 출력을 쓰면 output과 output-test를 제외 폴더로 친다. content 밖의 폴더는 버린다.
- Java 모델(src/java/workbench-model.js)이 일반 Java 모듈마다 이 결과를 더한다.
  - 엔진이 테스트인지 모르는 소스 루트를 모듈 파일이 테스트 소스 루트라고 하면 테스트 루트로 바꾼다.
  - 엔진에 없는 루트(리소스 루트 등)는 moduleRoots에, 제외 폴더는 moduleExcluded에 둔다.
- 폴더 역할(src/java/folder-roles.js)은 moduleExcluded를 제외 폴더로, moduleRoots를 그 종류의 루트로 본다. 그 안의 폴더는 루트 안의 폴더다.
- Sources Root와 Unmark as Sources Root(src/java/project-structure-vscode.js)는 Java 엔진의 소스 경로를 바꾼 뒤 모듈 파일도 고친다.
  - Sources Root는 그 폴더를 가진 가장 깊은 content 안의 마지막 sourceFolder 줄 뒤에 줄을 넣는다. sourceFolder가 없으면 content의 첫 줄 자리(excludeFolder 앞)에 넣는다.
  - 한 줄짜리 content 요소는 열고 닫는 두 줄로 바꿔 그 안에 넣는다.
  - Unmark as Sources Root는 그 폴더의 sourceFolder 줄을 뺀다.
  - 들여쓰기는 앞의 sourceFolder 줄을 따르고, 줄 끝(LF 또는 CRLF)은 파일의 것을 따른다.
  - 파일을 쓰지 못하면 "The source root changed, but <파일> could not be written: …" 오류를 보인다.

## 0.390.0 설치본에서 찾아 고친 것

- Project 창에서 파일과 폴더의 Compare With…가 꺼져 있었다. 원본에서는 켜져 있다. 그 줄의 조건이 편집기만 주는 resourceScheme 키를 기다렸기 때문이다. Project 창의 메뉴는 창과 행만 알려 준다. 이제 조건에서 그 키를 뺐다(package.json). 명령은 전처럼 로컬 파일과 폴더만 받는다.

## 원본과 다른 점과 내가 정한 것

- 모듈 파일에만 있는 루트(엔진에 없는 루트)의 Unmark 줄은 꺼 둔다. 엔진에서 뺄 것이 없다.
- 원본은 모듈 파일을 쓸 때 파일 끝의 마지막 줄바꿈을 없앴다. 우리는 파일의 나머지 바이트를 그대로 둔다.
- 엔진만 가진 소스 루트(모듈 파일에 없는 루트)를 Unmark하면 모듈 파일은 그대로다.
- Project Structure의 Sources 탭은 엔진의 루트와 제외 폴더만 보인다. 모듈 파일에만 있는 리소스 루트는 아직 보이지 않는다.
- 소스 폴더 종류는 java-source, java-resource, java-test-resource만 읽는다. Kotlin 등 다른 종류는 원본에서 보지 않았다.
- 모듈 파일의 라이브러리와 모듈 의존은 여기서 읽지 않는다. 엔진의 클래스패스는 그대로다.

## 시험

- test/java-iml-layout.test.js: 모듈 파일의 루트 종류와 제외 폴더, 프로젝트 출력과 모듈 출력, 읽지 않는 경우(빌드 파일, 모듈 파일 둘, 모듈 아닌 파일, DOCTYPE), 테스트 루트로 바뀌는 소스 루트, 모듈 파일 루트와 제외 폴더의 역할, Maven 모듈과 모듈 파일 없는 모듈, sourceFolder 줄을 넣는 자리와 빼기(CRLF, sourceFolder 없는 content, 한 줄짜리 content).
- test/java-project-structure.test.js: Mark Directory As 명령이 모듈 파일을 고치고 되돌리는 것.
- test/desktop-project-menu-conditions.test.js: Project 창 메뉴 줄의 조건이 그 창이 주지 않는 키를 기다리지 않는 것.

## 설치본 결과

Windows 설치본 0.391.0(커밋 4b8d8551)을 프로필 s160으로 띄워 모듈 파일만 있는 시험용 프로젝트에서 확인했다.

- 모듈 파일만 있는 시험용 프로젝트 _local/qa-0388/ps(ps-tests.iml에서 src는 소스 루트, test는 테스트 소스 루트, 출력은 프로젝트 것을 쓰고 제외)로 띄웠다.
- Project 창에서 test 행은 테스트 루트 색으로 보였다. test의 Mark Directory As에는 Test Sources Root 줄이 없고 Unmark as Test Sources Root가 있었다(모듈 파일에만 있는 루트라 꺼져 있다).
- out의 Mark Directory As에는 Excluded 대신 Not Excluded가 있었다(꺼져 있다). 제외 폴더로 읽혔다.
- lib의 Mark Directory As > Sources Root를 누르자 ps-tests.iml의 test 줄 다음에 `<sourceFolder url="file://$MODULE_DIR$/lib" isTestSource="false" />` 한 줄이 들어갔다. 같은 하위 메뉴의 Unmark as Sources Root를 누르자 그 줄이 빠져 파일이 원래 바이트와 같아졌다.
- 파일(ps-tests.iml)과 폴더(src) 메뉴의 Compare With…(Ctrl+D)가 켜져 있었다. 누르면 파일은 "Compare With File", 폴더는 "Compare With Directory" 선택 창이 열렸다. 둘 다 취소로 닫았다.
- 주 메뉴의 켜진 행은 Java 422개(꺼짐 104), Database 255개(꺼짐 64)다. 두 모드를 합친 켜진 행은 673개로, 원본 메뉴 행 841개의 80.0%다.
