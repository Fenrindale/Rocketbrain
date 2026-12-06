# Java Ctrl+클릭: 현재 사용자 환경의 읽기 전용 점검

2026-12-05. 사용자가 보고한 **모든 Java 메서드 Ctrl+클릭 실패는 미해결**이다. Windows 잠금 해제 통보 전이라 IntelliJ IDEA와 Rocketbrain에 화면 입력을 보내지 않았다.

| 확인한 항목 | 현재 근거 | 한계 |
| --- | --- | --- |
| 등록 설치본 | Desktop 0.59.0, 내장 확장 0.210.0. 격리 QA 후보는 Desktop 0.101.0, 확장 0.252.0. | 점검 시 Rocketbrain 프로세스가 없어서 사용자가 실패를 본 실행 파일을 특정하지 못했다. |
| Java 링크 제스처 | 등록 0.59 Workbench는 `editor.multiCursorModifier` 설정을 따른다. 0.101 격리본은 Windows Java 편집기에서 Ctrl+클릭을 유지하는 보정이 들어 있다. | [기존 0.90 감사](java-ctrl-click-090-static-audit.md)와 같은 조건부 차이다. 유효한 작업공간 설정을 확인하지 못해 전체 실패 원인이라고 단정할 수 없다. |
| 사용자 설정·저장 상태 | 전역 Java 사용 설정과 JDK/JDT 경로 설정이 있고, 전역 `editor.multiCursorModifier` 재정의는 없다. 저장된 세 작업공간 상태 중 하나에 IntelliJ 모드 값이 있다. | 상태 파일과 실패한 현재 창의 대응 관계, 작업공간별 설정·신뢰·활성 Java 문서는 미확인이다. |
| Java 로그 | 최근 로그 일곱 개는 Java 서버 `stopped` 한 줄뿐이다. 그보다 이른 로그 한 건은 JDT `ServiceReady`까지 도달했지만 정의 요청 단계는 없다. | 그 세션에서 사용자가 Ctrl+클릭을 했는지 알 수 없다. 로그만으로 입력 누락과 공급자 실패를 구별할 수 없다. |
| 저장된 Craft Anything 기록 | `--clean-room core-evidence-show`의 21건 중 IntelliJ 화면 캡처는 6건이며 Java Ctrl+클릭 조작 기록은 0건이다. | 원본 클릭 결과를 기록한 근거가 없다. |

현재 소스의 제스처·정의 공급자·등록 순서·Ctrl+B 집중 시험은 **13/13 통과**했다. 이는 사용자 설치본의 실제 마우스 입력 검증이 아니다.

잠금 해제 통보 뒤 사용자에게 실패가 발생한 **같은 Rocketbrain 창과 Java 파일**에서 실행 파일/확장 버전, 활성 문서의 scheme·언어, 작업공간 모드·신뢰·유효 `editor.multiCursorModifier`, Java 엔진·프로젝트 상태를 먼저 기록한다. 같은 호출 위치에서 직접 정의 공급자와 F12/Ctrl+B를 실행하고 첫 요청의 시간과 대상, Java 로그의 `definition request`→`provider-ready`→`jdt-request`→`jdt-result`를 맞춘다. 이어 Ctrl 호버 링크·Ctrl+클릭 이동을 검사한다. 공급자는 응답하는데 링크가 없으면 제스처/언어 경로를, 링크는 있는데 이동하지 않으면 클릭 라우팅을 조사한다. 격리 0.101 후보 및 원본 IntelliJ에도 같은 파일·입력을 적용해 차이를 확인한다. 현재 사용자 실패가 재현되지 않고 원인이 확정되기 전에는 `IDEA-015`를 수락하지 않는다.
