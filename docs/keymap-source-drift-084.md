# Windows 키맵 소스 대조 (0.83 기준)

2026-12-05. [선택한 400행 원장](windows-keymap-audit.json)의 `linked: 400`과 `windowsVerified: 400`은 과거 소스·설치 기록이다. 현재 0.83 설치본에서 같은 조건으로 원본과 대조한 결과는 [검증 경계](keymap-parity-census-053.md) 기준 **0/400**이다. 400은 IntelliJ IDEA/DataGrip 기본 키맵 전체 항목 수도 아니다. 아래 소스 대조는 설치본의 키 입력 결과를 증명하지 않는다.

## 원장 명령명 drift

아래 9행은 원장의 명령 식별자가 현재 `desktop/keyboard-defaults.cjs`의 동일 키 경로와 다르다. 키가 빠졌다는 뜻은 아니다. 원장의 과거 설치 검증 기록도 현재 명령으로 옮겨 붙이지 않는다.

| 원장 행 | 키 | 원장 명령 | 0.83 현재 키 경로 |
| --- | --- | --- | --- |
| I003 | Alt+1 | `rocketbrain.project.focus` | `rocketbrain.desktop.focusProjectToolWindow` |
| I009, D008 | Ctrl+Alt+S | `workbench.action.openSettings` | `rocketbrain.desktop.settingsDialog` |
| I015, D014 | Alt+백틱 | `rocketbrain.editor.vcsActions` | `rocketbrain.desktop.vcsOperationsPopup` |
| I136, D132 | Ctrl+Shift+N | `workbench.action.quickOpen` | `rocketbrain.desktop.searchEverywhereDialog` (Files 탭) |
| I152 | Alt+Shift+F10 | `rocketbrain.java.workbench.run` | `rocketbrain.desktop.pickRunConfiguration` |
| I171 | Alt+4 | `rocketbrain.java.runTool.focus` | `workbench.view.extension.rocketbrain-java-run` |

## 선택 400행 밖에서 확인한 우선 후보

| 입력·동작 | 공식 근거 | 0.83 소스 상태 |
| --- | --- | --- |
| IntelliJ Ctrl+Alt+C → Extract Constant | [IntelliJ Extract constant](https://www.jetbrains.com/help/idea/extract-constant.html) | Java 명령은 있으나 Desktop 키가 없었다. 이번 변경에서 Java 편집기·선택·신뢰 문맥에 연결했다. 원본과 설치본 같은 조건 입력은 미검증. |
| IntelliJ Ctrl+Shift+H → Method Hierarchy | [IntelliJ Source code hierarchy](https://www.jetbrains.com/help/idea/viewing-structure-and-hierarchy-of-the-source-code.html?keymap=primary_default_for_windows) | 조사한 Desktop 키와 확장 명령 경로에 없음. 계층 모델과 화면을 포함한 별도 기능 구현 필요. |
| DataGrip F5 → Copy Table to | [DataGrip Database Explorer](https://www.jetbrains.com/help/datagrip/database-explorer.html?keymap=primary_default_for_windows) | 조사한 Database Explorer 키와 확장 명령 경로에 없음. 복사 대상 선택·스키마/데이터 전송 흐름을 포함한 별도 기능 구현 필요. |

`Ctrl+Alt+C`는 선택 400행 밖이므로 이번 연결로 400행의 현재 설치본 검증률을 올리지 않는다. 원본·설치본 입력 재생은 Windows 잠금 해제 후 같은 프로젝트·선택·모드에서 수행해야 한다.

이 문서의 9행은 최초 발견 목록이다. [400행 전수 소스 대조](keymap-source-snapshot-086.md)에서 추가 명령명 drift 6행을 확인해 총 15행을 기록했다.
