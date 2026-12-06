# Eclipse 원본 보존 경로: 격리 JDT 모델 시험

`src/java/eclipse-isolated-model.js`는 검토한 단일 Eclipse Java 프로젝트에서 별도의 JDT 프로젝트를 앱 데이터 쪽에 만든다. 원본의 `.project`와 `.classpath`는 복사하거나 수정하지 않는다. 새 프로젝트는 Eclipse linked resource로 원본 소스 폴더와 로컬 라이브러리를 참조한다. 원본의 test 속성은 새 classpath에 보존한다.

이 경로는 좁게 제한했다. 프로젝트 참조, 사용자 정의 builder·nature, 기존 linked resource, `.settings`, 프로젝트 루트 자체가 소스인 형태, classpath의 포함·제외 규칙과 추가 속성, 특정 JRE container, `bin` 이외의 출력 위치는 생성 전에 거절한다. 입력 검토 후 메타데이터가 바뀐 경우에도 저장 공간에 쓰기 전에 거절한다. 저장 경로는 원본 Eclipse 작업공간과 겹치지 않아야 한다.

관리형 Temurin 25와 실제 Eclipse JDT LS 1.63.0으로 `test/java-eclipse-isolated-model.integration.test.js`를 실행했다. 단일 프로젝트의 main/test 소스 두 루트와 로컬 JAR을 JDT가 보고했고, 원본 `Usage.java`에서 `Helper.java`로 정의 이동이 동작했다. JDT를 종료하고 같은 격리 모델을 다시 열었을 때도 정의 이동과 라이브러리가 유지됐다. 원본 `.project`, `.classpath`, 두 Java 소스와 JAR 다섯 파일은 첫 실행 및 재시작 후 바이트가 같았다. 별도 단위 시험 세 개가 지원하지 않는 classpath 규칙, 사용자 정의 builder, 오래된 검토와 원본 내부 저장 경로를 거절하는지 확인했다. CI에서 JDT 경로가 주입되지 않으면 실제 JDT 시험은 건너뛴다.

이것은 **엔진 경로의 실증**이다. 현재 제품의 일반 JDT 세션은 원본 작업공간을 자동 탐색하므로, 격리 모델을 만드는 명령을 추가하는 것만으로 원본 보존을 보장할 수 없다. 일반 JDT가 원본을 처음 읽기 전 제외하는 설정, 선택한 격리 모델의 영속 등록, 소스 URI를 사용하는 정의 이동·진단·완성 등 전체 기능 라우팅이 필요하다. 기존 `collectProjects`는 격리 프로젝트 밖의 원본 소스 루트를 `source-unavailable`로 표시한다. 해당 표시를 검토한 원본 루트에만 한정하여 연결하는 작업도 남았다. 원본 IntelliJ 화면과 Rocketbrain 설치본의 같은 입력 검증은 Windows 잠금 해제 안내 후 진행한다.

재현: 로컬 JDK/JDT 경로만 포함한 JSON 파일을 `ROCKETBRAIN_JAVA_TEST_CONFIG`에 지정하고 `node --test test/java-eclipse-isolated-model.test.js test/java-eclipse-isolated-model.integration.test.js`를 실행한다.
