# Enterprise Spring 프로젝트 Java 엔진 실측 0.108

2026-12-05. 권한 있는 GitHub Enterprise 저장소의 Gradle·Spring 프로젝트를 공개 소스 트리 밖 D: 작업 경로에 새로 얕은 복제했다. 자격 증명·원격 주소·프로젝트 이름은 이 기록과 시험 출력에 넣지 않았다. 복제 직후 추적 파일 변경은 없었다.

`test/java-enterprise-project.manual.integration.test.js`를 비공개 경로 포인터로 명시 실행했다. 시험은 `.git`, 빌드 출력, IDE 캐시를 제외한 소스를 별도 임시 폴더에 복사하고 관리 JDT 서버를 시작했다. Gradle wrapper 8.4에 대해 현행 호환성 선택기가 별도 JDK 20을 골랐다. **178.4초**, 시험 **1/1 통과**: JDT `ServiceReady`, Gradle 프로젝트 **15개**, 소스 루트 **44개**, 복사본 Java 파일 **4,994개**, 메서드 선언 요청 **1/1 결과**를 확인했다.

가져오기 첫 상태는 예상 Java 루트 16개에 못 미치는 `review-required`였고, 계속하기 뒤에도 `observed-after-timeout`·부분 상태였다. 따라서 전체 Gradle 모델·모든 소스 루트의 완전한 가져오기나 사용자 Clone 창 성공으로 판정하지 않는다. Ctrl을 누른 호버와 실제 Ctrl+클릭, Enterprise 계정·URL 복제 화면은 이번 헤드리스 시험에 포함되지 않는다. 원본 IntelliJ와 Rocketbrain 격리 설치본의 동일 입력 수락은 잠금 해제 알림 뒤 별도로 확인한다.
