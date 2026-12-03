# IntelliJ Project Window 재시작 후 활성 편집기

2026-12-03 설치된 IntelliJ IDEA 2026.3을 별도 `IDEA_PROPERTIES` 프로필과 합성 Maven 프로젝트 `synthetic-pom`으로 다시 열었다. Craft Anything CLI 0.6.1 `runtime-ui-read --clean-room`으로 PID 226976 소유 창을 입력 전에 읽었다. 원본 바이너리·리소스·실제 사용자 프로젝트는 조사하지 않았다. 원시 UI 트리와 화면은 Git에서 제외한 `D:\Workspace\Rocketbrain-idea-view-census-041\research\captures\idea-view-settings-20261203\evidence\`에 있다.

| 단계 | 직접 확인한 결과 | 원시 증거 |
| --- | --- | --- |
| 재시작 직후 | `Project - synthetic-pom` 별도 `SunAwtFrame`과 `synthetic-pom – Alpha.java` 메인 `SunAwtFrame`이 동시에 복원됐다. 메인 창 제목에 `Alpha.java`가 남았다. | `67-restart-active-tab-before-input/ui.json`, Craft ID `ev_81a8f462…` |
| 메인 창 확인 | 메인의 `Alpha.java` 탭이 선택돼 있고 Java 소스가 편집기에 보였다. 별도의 Java 설정 탭은 열리지 않았다. | `69-restart-main-active-alpha-after-focus/window.png`, SHA-256 `6878a344…` |
| Project 창 확인 | 분리 Project 창에 합성 프로젝트 트리가 남았다. | `70-restart-project-window/window.png`, `80-exact-project-focus/window.png` |

이 관찰은 앞선 [Project View Mode 기록](idea-project-view-mode-direct-observation-20261203.md)의 Window 재시작 결과에 **활성 편집기** 근거를 추가한다. 같은 격리 프로젝트에서 원본은 `Alpha.java`를 활성 탭으로 유지했다. Rocketbrain 0.42.0 후보는 엔진 미설정 상태에서 재시작마다 Java Setup을 자동으로 열어 활성 탭이 달라졌으므로, 자동 설정 화면을 작업공간별 첫 실행 한 번으로 제한하는 수정의 비교 근거가 된다.

이번 후속 세션에서 Float의 메인 창 최소화·닫기·재시작과 Undock 재시작은 완료하지 않았다. 원본의 팝업이 별도 `SunAwtWindow`로 표시되는 동안 기존 입력 보조 스크립트는 **같은 PID의 다른 창이 전경이어도** 입력할 수 있었다. 이 위험을 확인해 일반 창은 정확한 HWND의 전경을 요구하고, 팝업 클릭은 해당 HWND의 화면 위치를 맞히는지 확인하도록 보조 스크립트를 강화했다. 강화 뒤 Float·Undock 전체 흐름을 완주하지 않았으므로 결과는 미관찰로 남긴다. 세션의 합성 IDEA 프로세스는 종료했고, 실제 사용자 Edge 창과 프로젝트는 변경하지 않았다.
