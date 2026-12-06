# Enterprise Gradle 소스 인덱스의 실제 JDT 응답

2026-12-05. 기존 GitHub Enterprise 시험 저장소의 별도 비공개 사본을 읽기 전용 입력으로 사용했다. 공개 기록에는 저장소 식별자·주소·자격 증명·소스 파일명·소스 내용을 넣지 않는다. Rocketbrain의 `reviewGradleSourceFallback`는 Gradle 모듈 선언 17개 중 물리적으로 검토된 15개, 없는 선언 2개와 Java 소스 루트 16개를 보고했다.

제품의 `createGradleSourceShadow`로 **원본 밖의 임시 영역**에 소스 인덱스를 만들고 관리형 JDK 25·Eclipse JDT LS 1.63.0을 연결했다. 이 경로는 Gradle·Maven 자동 가져오기와 자동 빌드를 끈다. 비공개 프로젝트의 빌드 스크립트나 애플리케이션 코드를 실행하지 않았다. JDT의 `java.project.getAll`은 소스 인덱스 프로젝트를 보고했고, `java.project.getSettings`는 검토된 16개 Java 소스 루트를 모두 보고했다.

원본 Java 소스의 정적 메서드 호출을 찾은 뒤 `textDocument/definition`을 보냈다. **첫 번째로 시도한 실제 호출의 정의가 원본 체크아웃에 있는 선언 파일로 반환됐다.** 이 호출과 선언은 같은 소스 루트에 있었다. 비공개 체크아웃의 Git 상태는 전후 동일했다. 새 환경 지정 통합 시험 `test/enterprise-gradle-shadow-jdt.integration.test.js`가 **1/1 통과**했다. 환경 변수 `RB_ENTERPRISE_GRADLE_FIXTURE`와 `RB_EXISTING_SOURCES_JDT_CONFIG`가 없으면 이 시험은 건너뛴다.

이 결과는 사용자의 큰 프로젝트에서 **소스 전용 JDT 인덱스와 단일 실제 선언 이동 요청**이 동작함을 증명한다. 누락 선언 2개가 있는 Gradle 전체 모델 가져오기, 모듈 간 선언 이동, 외부 의존성 해석, 원본 IntelliJ와 설치본의 Ctrl+클릭 UI·팝업 동등성은 아직 입증하지 않는다. 앞선 오프라인 전체 Gradle 모델 시도는 플러그인 해소가 완료되지 않았다.
