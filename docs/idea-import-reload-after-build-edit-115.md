# Maven·Gradle 빌드 파일 수정 뒤 다시 가져오기

2026-12-05 소스 재점검. [IntelliJ IDEA의 가져오기 과정](https://www.jetbrains.com/help/idea/importing-process.html)은 빌드 스크립트 변경 후 도구창의 Reload로 모델을 다시 가져오는 흐름을 설명한다. 이 기록은 [프로젝트 가져오기 26개 분기 원장](idea-import-flow-census-092.json)의 `IMP-010`, `IMP-011`, `IMP-022`, `IMP-024`를 현재 소스에 다시 연결한다. 원본 또는 Rocketbrain 설치본에 새 입력을 보내지 않았다.

| 원장 분기 | 확인한 소스 연결 | 남은 범위 |
| --- | --- | --- |
| IMP-010 Maven | `pom.xml` Open, 선택적 첫 가져오기 설정, JDT 동기화, Maven 도구창 Reload | 별도 importer JDK, 설치본 입력 결과 |
| IMP-011 Gradle | Gradle 설명자 Open, JVM·배포판·사용자 홈 검토, JDT 동기화, Gradle 도구창 Reload | 자동 재동기화 정책, 프로젝트별 설정, 설치본 입력 결과 |
| IMP-022 Clone 이어받기 | Open·Trust·창 선택·Java 보류 상태, 검토된 모듈/소스 루트 수의 Clone 알림 | Enterprise에서 Java 편집까지 한 설치본 세션 |
| IMP-024 복구·Reload | Java Projects의 보류 상태와 Maven·Gradle 도구창 Reload/Reload All | 실패·재시작·취소의 설치본 결과, 자동 Reload |

## 이번에 수정한 결함

Maven 또는 Gradle 파일을 편집하면 도구창은 기존 JDT 관찰과 디스크가 다름을 표시했다. 그러나 `Reload Project`도 같은 오래된 지문을 요구해, 사용자가 바로 다시 가져올 수 없었다. 이제 Reload는 변경된 설명자를 확인창에 명시하고, 사용자가 승인한 **현재** 파일 지문을 JDT 재동기화 요청에 고정한다. 확인창이 열린 사이 파일이나 모듈 그래프가 다시 달라지면 실행하지 않는다. 기존 작업·의존성 명령은 오래된 트리에서 계속 차단된다.

`test/java-build-tool-windows.test.js` 9/9는 Maven·Gradle 수정 뒤 Reload, 취소, 오래된 작업 차단, 두 Maven 프로젝트의 Reload All을 확인했다. 첫 프로젝트 재동기화로 도구창 모델이 다시 만들어져도 두 번째 프로젝트로 이어졌고, 그 사이 두 번째 POM이 달라지면 승인 전 지문과 대조해 실행을 중단했다. Maven 경로 한 건은 모의 JDT를 사용하는 실제 Java workbench의 `java.project.changeImportedProjects` 호출까지 확인했다. 실제 Gradle/Maven 서버 동기화, 원본 UI 배치, 설치본에서 버튼 클릭은 이 검사의 결과가 아니다.
