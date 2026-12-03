# Java 정의 공급자 초기 등록 — 0.65 소스 후보

`registerJavaFeatures`는 종전에는 디버거·리팩터링·워크벤치·언어별 보조 기능을 모두 등록한 다음 `file/java`와 `jdt/java` 정의 공급자를 등록했다. 이제 Java API 구성 직후 기존 정의 공급자를 등록한다. Quick Definition 팝업 명령 등록이 실패하면 오류를 Java 로그에 남기고 이 보조 기능만 비활성화한다. 필수 Java 초기화 오류는 계속 활성화를 중단한다. 정의 요청의 모드·신뢰·JDK/JDT 설정·프로젝트 인덱싱 조건과 JDT 전달 함수는 바꾸지 않았다.

`test/java-definition-registration-order.test.js`는 Quick Definition 등록에 예외를 주입한다. Java API가 정상 반환되고 정의 공급자가 먼저 등록되며, 모의 JDT 준비 신호 뒤 메서드 정의 위치가 전달되고 종료 때 공급자가 해제되는지 검사한다. 기존 `test/java-startup.test.js`와 함께 18/18건 통과했다. 이 시험은 사용자 프로필의 Ctrl+클릭 실패 원인이나 설치본 동등성을 입증하지 않는다. 원본 IntelliJ·Rocketbrain 설치본의 같은 입력 검증은 Windows 잠금 해제 알림 뒤 수행해야 한다.
