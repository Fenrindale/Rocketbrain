# Java 라이브러리 소스 안의 정의 이동 · 0.59 소스 후보

2026-12-04. Java 파일에서 JDK·JAR 선언을 열면 JDT의 `jdt://contents` 읽기 전용 문서가 열린다. 기존 Java 정의 공급자는 `file` 문서만 등록했고, 이 가상 문서의 언어를 Java로 지정하지 않아 그 안의 Ctrl+클릭 정의 조회가 공급자에 닿지 않았다.

Eclipse JDT LS 1.63.0과 소유한 Maven 표본으로 먼저 `App.java`의 `String` 선언에서 JDT 가상 문서를 열고, 그 문서의 `Objects.requireNonNull` 호출에 `textDocument/definition`을 직접 보냈다. JDT는 위치 범위가 있는 다른 `jdt://contents` 선언을 반환했다. 이 결과에 따라 파일·JDT Java 문서를 같은 정의 선택자에 넣고, `jdt://contents`의 `.class`·`.java` 문서가 열릴 때 언어를 Java로 지정했다. Java 파일의 기존 선택자는 유지한다.

확인: 실제 JDT LS Maven 통합 시험 1건, 라이브러리 원본 소스 연결·해제 시험 2건, Java 시작·정의 전달 시험 17건과 확장 빌드가 통과했다. 소스 분류 시험은 기존에 열려 있던 JDT 문서와 뒤에 열린 문서 모두 Java가 되는지, 일반 파일에는 적용하지 않는지 확인한다.

원본 IntelliJ와 Rocketbrain 설치본의 같은 호출·같은 Ctrl+호버·클릭·대상 탭·뒤로 가기는 Windows 잠금 해제 알림 뒤에 비교한다. 사용자 프로필에서 보고된 모든 Ctrl+클릭 실패의 원인은 이 소스 변경만으로 확정하지 않는다. 선택 화면 수락 **0/315**와 공급자 연결 수락 **0/357**을 유지한다.
