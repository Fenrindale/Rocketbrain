# Maven 외부 모델과 선택한 저장소 연결

2026-12-06 소스 작업. 첫 Maven 프로젝트 창의 **Local repository**와 **User settings file**은 앞선 0.121.0 후보에서 JDT LS의 의존성 클래스패스에 연결했다. 이번 작업은 Spring starter 검토와 Java 이동 검토가 사용하는, SHA-256으로 고정된 외부 Maven 부모 POM·BOM 분석에 별도 설정 파일 경로를 전달한다.

- Spring starter 검토는 `rocketbrain.spring.mavenModelRepository`가 비어 있으면 `rocketbrain.java.maven.localRepository`를 사용하고, `rocketbrain.java.maven.userSettings`를 함께 검토한다. 선택한 물리 저장소와 설정 파일의 `<localRepository>`가 같은 경로일 때만 고정된 외부 모델을 읽는다. 설정 파일의 내용 또는 선택 경로가 바뀌면 적용 전에 중단한다.
- Java 이동 검토의 `mavenBuild(root, { repository, userSettings })`도 동일한 검사를 수행할 수 있다. 저장소는 외부 모델 핀 파일의 정확한 POM 해시, 좌표, 로컬 출처 메타데이터 검사를 계속 통과해야 한다. 다른 저장소를 가리키는 설정, 동적 경로, 링크, 읽을 수 없는 XML은 거부한다.
- 로컬 SNAPSHOT 외부 모델은 기존 `.mvn/maven.config`의 명시 설정 계약을 유지한다. 별도 사용자 설정과 섞는 경로는 이번 작업에서 받지 않는다.

이는 **정적 외부 모델 검토**의 소스 범위다. 원본 IntelliJ와 Rocketbrain 설치본의 화면·입력 결과를 비교하지 않았고, 이 검사만으로 JDT 가져오기의 Maven 배포판이나 importer JDK 선택을 입증하지 않는다. [m2e 릴리즈 노트](https://github.com/eclipse-m2e/m2e-core/blob/main/RELEASE_NOTES.md)는 다른 기본 런타임을 선택해도 내부 분석에 embedded 런타임을 쓴다고 설명한다. [Red Hat Java 확장 설정](https://github.com/redhat-developer/vscode-java/blob/main/package.json)은 Maven user/global settings 파일은 공개하지만 별도 Maven importer JDK 또는 Maven home 설정은 제시하지 않는다. Rocketbrain에서 외부 Maven 배포판과 별도 importer JDK가 JDT 모델 가져오기를 변경한다고 표시하지 않는다.

집중 검증: `test/java-maven-external-v27.test.js`의 일치/불일치 저장소와 사후 변경, `test/spring-project-tools.test.js`의 고정 BOM starter 검토, `test/spring-project-tools-vscode.test.js`와 Maven 설정 시험. 실제 Spring 빌드나 MySQL/MariaDB 서버 연결, 설치본 입력은 이번 소스 작업에 포함되지 않았다.
