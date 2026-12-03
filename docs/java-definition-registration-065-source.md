# Java 정의 공급자 초기 등록 — 0.65 소스 후보

`registerJavaFeatures`는 종전에는 디버거·리팩터링·워크벤치·언어별 보조 기능을 모두 등록한 다음 `file/java`와 `jdt/java` 정의 공급자를 등록했다. 그 앞의 동기 초기화 예외는 정의 공급자 등록 자체를 건너뛰게 했다. 이제 Java API 구성 직후, 보조 기능 등록 전에 기존 정의 공급자를 등록한다. 정의 요청의 모드·신뢰·JDK/JDT 설정·프로젝트 인덱싱 조건과 JDT 전달 함수는 바꾸지 않았다.

`test/java-definition-registration-order.test.js`는 디버거 등록에 예외를 주입해 정의 공급자가 먼저 등록되는지 확인하고, 모의 JDT 준비 신호 뒤 메서드 정의 위치가 전달되는지 검사한다. 기존 `test/java-startup.test.js`와 함께 18/18건 통과했다. 이 시험은 실제 확장 활성화 실패 후 Code OSS가 공급자를 유지하는지, 사용자 프로필의 Ctrl+클릭 실패 원인이나 설치본 동등성을 입증하지 않는다. 원본 IntelliJ·Rocketbrain 설치본의 같은 입력 검증은 Windows 잠금 해제 알림 뒤 수행해야 한다.
