# 등록 Rocketbrain 0.59의 Java 탐색 설정 점검

2026-12-06. Windows 등록 정보, Rocketbrain 사용자 설정, 내장 확장 manifest와 사용자 로그를 **읽기 전용**으로 확인했다. 원본 JetBrains 파일을 읽거나 IDE 화면에 입력하지 않았다. 사용자 프로젝트 경로·자격 증명·설정 경로의 실제 값은 기록하지 않았다.

| 확인 항목 | 관찰 결과 | 판정 범위 |
| --- | --- | --- |
| Windows 등록본 | Desktop 0.59.0, 내장 확장 0.210.0 | 0.148.0 격리 후보와 다른 설치본이다. |
| 전역 `editor.multiCursorModifier` | 사용자 설정에 명시적 값이 없다 | 실패한 작업공간의 유효값은 미확인. [VS Code 공식 문서](https://code.visualstudio.com/docs/editing/codebasics)에 따르면 기본값 `alt`에서 정의 이동은 Ctrl+클릭이고, `ctrlCmd`를 설정하면 Alt+클릭으로 바뀐다. |
| 전역 Java 설정 | `rocketbrain.java.enabled=true`. 지정된 JDK 디렉터리·`java.exe`·JDT 서버 디렉터리·디버그 번들 파일이 존재한다 | 경로 존재는 해당 작업공간에서 엔진이 시작되거나 선언 공급자가 등록됐다는 증거가 아니다. |
| 내장 확장 활성화 선언 | `onStartupFinished`, `onLanguage:java`가 있다 | manifest 선언만으로 실제 활성화를 증명하지 않는다. |
| 작업공간 상태 | 저장소 기록 3개 중 한 개는 `rocketbrain.workspaceMode=intellij`, 두 개에는 모드 값이 없다 | 실패한 창이 어느 기록을 사용했는지와 `.vscode/settings.json`의 modifier 재정의 여부는 미확인. |
| 로그·프로세스 | Java 로그 11개 중 `ServiceReady` 흔적은 과거 기록에 2건 있다. 최신 Java/extension-host 로그 수정은 2026-12-02 14:55 UTC 무렵이며 조사 시 Rocketbrain 프로세스는 0개다 | 사용자가 보고한 Ctrl+클릭 실패를 재현한 현재 로그나 정의 요청 기록으로 취급하지 않는다. |

따라서 **전역 multiCursorModifier 설정만으로 전면 실패를 설명할 근거는 없다**. [등록본·격리 후보 Workbench 정적 비교](java-ctrl-click-headless-audit-151.md)에 기록된 0.59 제스처 차이도 가능한 원인 조건일 뿐, 이번 실패의 원인 판정은 아니다.

잠금 해제 완료 통지 후 실패 창의 실행 파일·PID·프로필·열린 Java 파일 언어 ID·작업공간 신뢰·유효 `editor.multiCursorModifier`·Java 엔진 상태를 먼저 고정한다. 같은 메서드 호출에서 Ctrl+호버, Ctrl+클릭, Ctrl+B, 필요하면 Alt+클릭을 입력해 첫 실패 단계와 선언 위치를 기록하고, 공개 Maven 표본으로 원본 IntelliJ와 0.148.0 격리 후보를 따로 대조한다. 이 문서는 설치본 입력 수락으로 계산하지 않는다.
