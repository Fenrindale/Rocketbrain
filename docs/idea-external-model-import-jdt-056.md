# 외부 프로젝트 모델의 JDT LS 실측

2026-12-04. `test/java-project-import.integration.test.js`는 소유한 독립 JDK 25와 Eclipse JDT LS 1.63.0을 실행해 `Project from Existing Sources`의 외부 모델 선택을 검사한다. 화면 명령 응답은 시험 호스트가 제공하지만, 프로젝트 목록, nature, 소스 루트, `java.project.changeImportedProjects` 결과는 실제 JDT LS 응답이다. 같은 세 모델에 대해 제품 `registerJavaWorkbench().resyncProject()`도 실제 JDT LS에 연결해 확인한다.

| 선택 모델 | 일회용 입력 | JDT에서 확인한 결과 |
| --- | --- | --- |
| Maven | 저장소 내 Spring Maven 샘플 복사본 | Maven nature와 `src/main/java` 소스 루트 |
| Gradle | 저장소 내 Spring Gradle 샘플 복사본 | Buildship nature와 `src/main/java` 소스 루트 |
| Eclipse | 시험에서 생성한 `.project`, `.classpath`, Java 파일 | Java nature와 `src/main/java` 소스 루트. Maven·Buildship nature 없음 |

Maven·Gradle 소스 트리에는 JDT가 `.project`를 생성할 수 있다. 이 경우 모델 선택 목록에는 외부 빌드 모델과 Eclipse 후보가 함께 나타날 수 있다. 검증에서는 해당 Maven·Gradle 모델을 명시적으로 선택했으며, 선택한 설명자와 해시가 제품 동기화 요청에 전달되고 JDT에서 같은 모델이 관찰됐다. `.project`가 처음부터 존재한 Eclipse 프로젝트와 JDT가 나중에 생성한 메타데이터를 일반적인 파일 존재 검사만으로 구별할 수 없다. 이 항목은 후속 화면 관찰에서 선택 문구와 기본 선택 흐름을 점검해야 한다.

검증 범위는 단일 프로젝트의 모델 선택과 소스 루트다. 설치된 Rocketbrain 화면 입력, 원본 IntelliJ의 동일 조건 화면 비교, 외부 서비스 자격 증명, 대규모 프로젝트 가져오기, 다중 모듈의 세부 설정은 이 시험에서 확인하지 않았다. 따라서 화면 동등성 지표를 올리는 근거로 사용하지 않는다.

실행 시 `ROCKETBRAIN_JAVA_TEST_CONFIG`에 독립 `javaHome`·`serverPath` JSON 파일을, Gradle 검증에는 `ROCKETBRAIN_GRADLE_HOME`을 지정한다. 시험은 임시 폴더에 소스를 복사하고 종료 후 해당 임시 폴더를 삭제한다.
