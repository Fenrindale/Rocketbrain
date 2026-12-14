# Eclipse 가져오기 메타데이터 위치: 0.140 조사

`IMPX-138-007`의 두 선택지 중 별도 디렉터리에 프로젝트·모듈 파일을 두는 경로는 아직 구현되지 않았다. IntelliJ의 [Eclipse 프로젝트 가져오기 안내](https://www.jetbrains.com/help/idea/2026.3/import-project-from-eclipse-page-1.html)는 `.classpath` 옆에 모듈 파일을 만들거나 별도 위치에 보관하는 두 선택지를 설명한다. 두 번째 선택에서는 기존 Eclipse 프로젝트를 수정하지 않는다고 설명한다.

## 실제 엔진에서 확인한 차이

2026-12-06 Windows에서 관리형 Temurin JDK 25와 Eclipse JDT LS 1.63.0을 사용해 `test/java-project-import.integration.test.js`의 Eclipse 표본을 실행했다. 표본의 `.project`, `.classpath`, `Example.java`를 바이트로 저장하고, `java.project.getAll`이 소스 루트 둘을 보고할 때 다시 비교했다. **Rocketbrain의 가져오기 명령이나 재동기화를 호출하기 전** `.project`가 346바이트에서 679바이트로 변경됐다. `.classpath` 347바이트와 `Example.java` 77바이트는 그대로였다. JDT가 작업공간의 기존 Eclipse 프로젝트를 발견하는 초기 단계에서도 메타데이터를 갱신한다. 이 검사는 JDT 동작을 확인한 것이며 원본 IntelliJ와 Rocketbrain 설치본의 같은 화면 비교는 아니다.

현재 `src/java/project-import-vscode.js`는 Eclipse 작업공간에서 프로젝트를 선택해 JDT에 넘긴다. 위치 선택과 원본 보존 경로는 없다. `src/java/index.js`의 일반 JDT 세션은 열린 작업공간을 자동 탐색한다. 따라서 위치 선택 UI만 덧붙이면 원본 보존을 보장하지 못한다.

같은 JDT 배포본에 별도의 임시 프로젝트를 만들어 초기화 설정도 비교했다. 작업공간을 Eclipse 프로젝트의 부모로 열고 `java.import.exclusions = ['**/eclipse-project']`를 전달하면 12초 뒤 `.project`는 **337→337바이트로 동일**했고 JDT 프로젝트 목록은 0개였다. Eclipse 프로젝트 자체를 열고 `java.import.generatesMetadataFilesAtProjectRoot = false`를 전달하면 `.project`가 **341→705바이트로 변경**됐고 JDT 프로젝트 목록은 1개였다. 첫 설정은 원본 자동 탐색을 막을 수 있지만 Java 모델도 만들지 않는다. 두 번째 설정은 기존 Eclipse 메타데이터의 변경을 막지 못한다. 이 결과는 해당 표본·JDT 버전의 실측이며 모든 Eclipse 작업공간에 대한 보장은 아니다.

## 완료 조건

1. 별도 위치 선택은 원본 Eclipse 경로를 JDT 작업공간으로 열기 **전에** 적용한다. 취소 시 원본 및 대상 위치 모두 변경되지 않아야 한다.
2. 별도 위치에서 실행되는 실제 Java 프로젝트 모델이 선택한 Eclipse 소스·라이브러리·테스트 루트를 인식해야 한다. Ctrl+클릭, 진단, 다시 열기까지 같은 모델을 사용해야 한다. 단순 복사본이나 화면에만 표시되는 경로는 완료로 보지 않는다.
3. 원본 `.project`, `.classpath`, Java 소스의 바이트를 가져오기 전후 및 다시 열기 뒤 비교한다. 쓰기 불가능한 대상, 중복 이름, 중단·재시도에서도 원본을 보존한다.
4. `.classpath` 옆에 두는 선택지는 실제로 쓰는 위치와 기존 파일 변경 가능성을 검토 화면에 명시한다.
5. 원본 IntelliJ와 Rocketbrain 설치본에서 같은 Eclipse 작업공간·선택·취소·다시 열기를 입력하고 결과를 대조한 뒤 원장 관문을 수락한다.

기존 `src/java/gradle-source-fallback.js`는 앱 데이터에 연결 소스 루트가 있는 보조 JDT 프로젝트를 만들지만, 현재 제공 범위는 Gradle 실패 시 소스 탐색이며 Eclipse의 전체 프로젝트 모델·라이브러리·진단·재열기 계약을 충족하지 않는다. 별도 위치를 연결하려면 기본 JDT 자동 탐색과 보조 세션 사이의 역할을 명확히 바꿔야 한다.

2026-12-14 추가: 위에서 본 것은 초기화 설정으로 넘긴 값이다. 같은 이름을 JVM 인자 `-Djava.import.generatesMetadataFilesAtProjectRoot=false`로 넘기면 Maven·Gradle·빌드 파일 없는 폴더에서 새 `.project`, `.classpath`, `.settings`가 엔진의 데이터 폴더에만 생긴다. 0.294.0부터 이 인자로 엔진을 띄운다. 이미 있는 Eclipse 파일에 대해서는 다시 재지 않았다.
