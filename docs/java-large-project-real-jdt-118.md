# 실제 JDT LS의 31모듈 가져오기 (0.118)

2026-12-05. 독립 합성 Java 프로젝트 두 개를 임시 작업 폴더에 만들고, 관리형 Temurin 25.0.5와 JDT LS 1.63.0으로 각각 실행했다. Gradle 사례는 로컬 Gradle 9.7.1을 사용했다. 기업 프로젝트·자격증명·원본 IntelliJ·Rocketbrain 설치본 UI는 사용하지 않았다. 재현 시험은 `test/java-large-maven-jdt.integration.test.js`, `test/java-large-gradle-jdt.integration.test.js`다. 런타임 경로는 비공개 환경 변수 `RB_EXISTING_SOURCES_JDT_CONFIG`, `ROCKETBRAIN_GRADLE_HOME`으로 주입하고 공개 기록에 넣지 않는다.

| 합성 빌드 | `java.project.getAll` | Rocketbrain 모델 | 마지막 모듈 Java 파일 | `module31`의 `Api.answer()` 정의 | 시험 결과 |
| --- | ---: | ---: | --- | --- | --- |
| Maven 루트 + 하위 31개 | 31 | 32 (루트 포함) | 보임 | `module01/Api.java`, 선택 범위 `0:61–0:67` | 1/1 통과, 19.9초 |
| Gradle 하위 31개 | 31 | 31 | 보임 | `module01/Api.java`, 선택 범위 `0:61–0:67` | 1/1 통과, 23.1초 |

두 시험은 실제 JDT LSP의 프로젝트 목록, Rocketbrain `collectProjects` 결과, 마지막 파일의 트리 노출, `textDocument/definition`의 첫 모듈 메서드 범위를 순서대로 확인했다. 각 시험의 임시 폴더와 해당 Java 프로세스는 종료 후 잔존 **0건**으로 확인했다. CI에 독립 JDK/JDT/Gradle 경로가 없으면 두 시험은 조건부로 건너뛴다.

이 결과는 합성 Maven·Gradle 프로젝트의 **실제 언어 엔진** 검증이다. 별도 Gradle Tooling 모델 탐색기의 실서버 실행, 대형 Enterprise 프로젝트 31모듈, Rocketbrain 설치본 Ctrl+클릭과 원본 IntelliJ 동일 입력 결과까지 증명하지 않는다. 해당 수락 수치는 [0.118 소스 상태](desktop-01180-source-status-20261205.md)에서 그대로 0이다.
