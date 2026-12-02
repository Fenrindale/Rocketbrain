# 대형 Gradle 프로젝트 Java 엔진 검증 (2026-12-03)

권한이 있는 GitHub Enterprise 저장소의 로컬 시험 사본을 별도 임시 디렉터리로 복사했다. 공개 저장소에는 원격 주소, 자격 증명, 프로젝트 소스와 원시 로그를 넣지 않았다. `test/java-enterprise-project.manual.integration.test.js`는 외부 포인터를 환경 변수로 받은 경우에만 실행한다.

실제 Eclipse JDT LS로 임시 사본을 가져온 결과 Java 파일 4,994개에서 Gradle 프로젝트 15개와 소스 루트 44개를 관찰했다. 서버의 `ServiceReady` 이후 가져온 Java 소스의 `String.valueOf(...)` 메서드 사용처에서 선언 위치 1개를 반환받았다. 이 검사는 실제 대형 프로젝트에 대한 JDT 모델·정의 요청 검사이며, 모의 응답은 사용하지 않았다.

같은 로컬 시험 사본을 Rocketbrain의 프로젝트 선택 분석기에 넣었을 때 루트 Gradle 모델 후보 1개가 반환됐다. 이는 소스의 가져오기 모델 선택까지만 확인한다. Enterprise 인증·복제나 설치본의 Open/Import 화면은 이 검사에서 실행하지 않았다.

첫 두 정의 조회는 빈 결과였다. 수동 시험 클라이언트가 Rocketbrain 앱의 JDT 설정과 달리 `classFileContentsSupport`, 정의 링크 지원 및 설정 변경 알림을 보내지 않은 점을 확인하고 이를 맞춘 뒤 같은 종류의 조회가 통과했다. 따라서 이 실패를 제품의 Ctrl+클릭 결함으로 판정하지 않는다. 15개 프로젝트가 저장소의 모든 Gradle 구성 요소라는 판정도 하지 않는다.

이 검사는 Rocketbrain 설치본의 Ctrl+호버 링크나 클릭 입력, Enterprise Clone 인증·복제·창 전환, 원본 IntelliJ와 같은 화면 배치를 검증하지 않았다. 그 항목은 설치본에서 같은 프로젝트를 열고 Craft Anything CLI로 입력·화면·결과를 기록해야 한다.
