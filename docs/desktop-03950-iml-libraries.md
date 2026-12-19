# Desktop 0.395.0: 모듈 파일의 라이브러리

빌드 파일 없이 IntelliJ IDEA 모듈 파일(.iml)로만 된 프로젝트에서, 모듈 파일이 쓰는 라이브러리의 JAR를 Java 엔진이 클래스 경로에 넣는다. 지금까지는 엔진이 스스로 찾는 lib 폴더 안의 JAR만 쓰였다.

## 원본에서 본 것과 설치본에서 본 것

- IntelliJ IDEA 2026.3의 격리 프로젝트 ps-observe에는 프로젝트 라이브러리 tools와 checks가 .idea/libraries에 있고, 모듈 파일이 `<orderEntry type="library" … level="project" />`로 그 이름을 쓴다. 라이브러리 파일은 JAR를 `jar://$PROJECT_DIR$/lib/tools.jar!/`처럼 적는다.
- 0.390.0 설치본으로 시험 프로젝트 _local/qa-0395/libs를 열었다. jars/util.jar를 라이브러리 util로 쓰는 프로젝트다. Main.java에 "The import kit cannot be resolved"와 "Greeter cannot be resolved"가 났다. IntelliJ IDEA라면 이 라이브러리로 컴파일된다.

## 바뀐 것

- src/java/iml-libraries.js: 작업 폴더마다 .idea가 있으면 .idea/modules.xml의 모듈 파일(없으면 프로젝트 폴더의 모듈 파일 하나)을 읽는다. 각 모듈 파일에서 다음 라이브러리의 JAR를 모은다.
  - 프로젝트 라이브러리(level="project")는 .idea/libraries의 같은 이름 라이브러리에서 읽는다.
  - 모듈 파일 안의 라이브러리(type="module-library")도 읽는다.
  - CLASSES의 JAR와 jarDirectory 폴더의 JAR를 모은다. 라이브러리에 JAR 하나와 소스 JAR 하나가 있으면 둘을 짝짓는다.
  - 주소는 $PROJECT_DIR$, $MODULE_DIR$, $MAVEN_REPOSITORY$(사용자 폴더의 .m2/repository), $USER_HOME$와 온전한 로컬 경로를 읽는다.
  - 빌드 파일(pom.xml, build.gradle 등)이 있는 모듈은 빌드 도구에 맡긴다. 있는 파일만 넣는다.
- src/java/index.js: 그 JAR들을 엔진 설정 java.project.referencedLibraries에 lib/**/*.jar와 함께 넣는다. 그런 라이브러리가 없으면 설정을 두지 않아 엔진은 전처럼 lib/**/*.jar만 쓴다. 모듈 파일, .idea/libraries, .idea/modules.xml이 바뀌면 다시 읽어 엔진에 보낸다.

## 원본과 다른 점과 내가 정한 것

- 엔진은 이 JAR들을 모듈 구분 없이 프로젝트 폴더 전체의 클래스 경로에 넣는다. 그래서 scope="TEST"인 라이브러리도 테스트 아닌 코드에서 보인다. IntelliJ IDEA는 테스트 코드에서만 보인다.
- 애플리케이션 수준 라이브러리(Global Libraries, level="application")는 IDE 설정에 있어서 읽지 않는다.
- 클래스 폴더(JAR 아닌 file:// 루트)와 다른 경로 변수는 넣지 않는다. 엔진의 이 설정은 JAR만 받기 때문이다.

## 시험

- test/java-iml-libraries.test.js: 라이브러리 파일과 모듈 파일의 주소, 프로젝트 라이브러리, 모듈 안 라이브러리, JAR 폴더, 없는 파일과 쓰지 않는 라이브러리, 소스 JAR, 빌드 파일이 있는 모듈, .idea가 없는 폴더, modules.xml 없는 프로젝트.

## 설치본 결과

Windows 설치본 0.395.0(커밋 6b2b3fe5)을 프로필 s160으로 띄워 내 시험용 프로젝트 _local/qa-0395/libs에서 확인했다.

- 처음에는 Database 모드로 떠서, 제목 줄의 Java를 눌러 IntelliJ IDEA 모드로 바꾼 뒤 보았다.
- Main.java에 문제가 없었다(편집기 오른쪽 위 녹색 표시). import kit.Greeter의 Greeter로 가기는 jars/util.jar 안의 kit/Greeter로 갔고, 설명에도 util.jar가 나왔다. Project 창에 External Libraries가 있었다.
- 모듈 파일 libs.iml에서 `<orderEntry type="library" name="util" level="project" />` 줄을 빼자 약 40초 안에 "The import kit cannot be resolved"와 "Greeter cannot be resolved" 두 문제가 생기고 External Libraries가 사라졌다.
- 그 줄을 원래대로 되돌리자 두 문제가 사라지고 External Libraries가 다시 나왔다. libs.iml은 원래 바이트 그대로다.
- 주 메뉴의 켜진 행은 Java 422개(꺼짐 104), Database 255개(꺼짐 64)다. 두 모드를 합친 켜진 행은 673개로, 원본 메뉴 행 841개의 80.0%다.
