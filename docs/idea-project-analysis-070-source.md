# IntelliJ 프로젝트 분석 흐름: 0.70 소스 범위

2026-12-04. [IntelliJ IDEA 2026.3 공식 Project analysis](https://www.jetbrains.com/help/idea/2026.3/project-analysis.html.md)는 파일 스캔과 프로젝트 분석을 구분한다. 진행은 하단 오른쪽 상태바에서 보이며, 이를 누르면 Processes 대화창이 열린다. 스캔은 일시 정지·취소할 수 없다. 분석은 일시 정지·재개할 수 있지만 취소할 수 없다. 완료되면 진행 표시가 사라진다. 파일·폴더 제외는 다음 분석에 영향을 준다.

이번 소스 후보는 독립 JDT 언어 서버의 시작·진행 알림·준비·실패에 따라 하단 오른쪽 상태바를 갱신하고, 상태바에서 Processes 대화창을 연다. 대화창은 스캔·분석 단계와 유효한 진행률, 완료·실패 상태를 표시하고 상태를 주기적으로 다시 읽는다. JDT 알림의 원문 작업명·하위 작업명은 프로젝트 경로나 소스 이름을 포함할 수 있어 화면으로 전달하지 않는다. 일반 Java 상태 항목은 분석 완료 시 숨긴다.

JDT가 JetBrains 분석의 일시 정지·재개와 같은 동작을 제공하는 경로는 아직 확인되지 않았다. 따라서 Processes의 Pause는 비활성화했고 취소 버튼은 만들지 않았다. 폴더·파일 제외, 모듈 언로드, 분석 재시작 및 원본과 같은 위치·크기·단계 전환은 미구현 또는 미검증이다. 이번 대화창은 요구사항의 일부를 실제 엔진 상태에 연결한 소스 후보이며 원본 IntelliJ 화면 동등성 판정이 아니다.

`test/java-project-analysis-core.test.js`, `test/java-definition-registration-order.test.js`, `test/java-startup.test.js`의 21개 시험과 Processes 화면을 포함한 Workbench 179개 시험이 통과했다. 원본 IntelliJ와 Rocketbrain 설치본의 같은 프로젝트·입력 대조는 Windows 잠금 해제 안내 전이라 실행하지 않았다.
