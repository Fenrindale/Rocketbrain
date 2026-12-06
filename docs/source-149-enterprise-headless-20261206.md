# Enterprise Clone와 Java 엔진의 헤드리스 검증

2026-12-06. 권한이 있는 기존 GitHub Enterprise Cloud HTTPS 시험 사본을 `test/enterprise-live-clone-headless.manual.integration.test.js`의 입력으로 사용했다. 원격 주소·자격 증명·비공개 프로젝트 경로와 소스는 이 문서와 공개 시험 출력에 기록하지 않았다.

현재 통합 소스에서 원격 HEAD와 일치하는 얕은 복제를 실제로 수행하고 Java 파일 **670개**와 Gradle 구성원 **3개**를 확인했다. Clone → 프로젝트 모델 선택 → Java 가져오기 다음 단계 시험은 **1/1 통과**했다. 같은 시험을 실제 관리형 JDT 언어 서버로 반복해 소스 루트 인식과 Java 메서드 호출의 정의 위치 응답도 확인했다(**1/1 통과**). 두 실행 후 테스트가 만든 임시 복제 디렉터리가 **0개** 남은 것을 별도로 확인했다.

첫 실행의 `javaContinuation`은 모의 JDT를 사용했고, 두 번째 실행의 `jdtSourceIndex`는 실제 JDT가 통과했다. 전체 Gradle 빌드/JDT 가져오기 옵션은 실행하지 않았다. 이 결과는 Clone 서비스와 Java 엔진 단계의 검증이며, 사용자가 실패한 Rocketbrain 설치본의 Enterprise 계정·Clone 창, Trust/Open 화면, Ctrl+클릭 입력이나 원본 IntelliJ와의 화면 동등성 증거가 아니다. 첫 실패 단계는 설치본에서 재현할 때까지 미확정이다.
