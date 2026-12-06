# 프로젝트 재시작 복원: 소스 경로와 호스트 경계

2026-12-06. [IntelliJ IDEA 2026.3 공식 문서](https://www.jetbrains.com/help/idea/2026.3/open-close-and-move-projects.html#always-reopen-projects)는 Settings (`Ctrl+Alt+S`) › Appearance & Behavior › System Settings › Project의 **Reopen projects on startup**을 설명한다. 여러 프로젝트를 열어 둔 채 종료하면 다음 실행 때 다시 연다.

Rocketbrain의 Java와 DataGrip System Settings의 **Project** 섹션에 같은 체크박스를 놓고, 둘 다 Code OSS의 애플리케이션 설정 `window.restoreWindows`에 연결했다. 체크하면 `all`, 해제하면 `none`을 사용자 설정에 저장한다. Settings의 Cancel은 값을 바꾸지 않고 Apply/OK가 저장한다. Code OSS의 `windowsMainService.doGetPathsFromLastSession()`은 이 설정으로 이전 창 상태에서 다시 열 경로를 결정한다. `windowsStateHandler.saveWindowsState()`는 여러 주 창의 폴더·작업공간 경로를 저장한다. Rocketbrain 확장의 `src/workspace-mode.js`는 각 작업공간의 Java/DataGrip 모드를 workspaceState에 저장해 복원된 창에서 다시 설정한다. Java 창을 따로 추측한 목록으로 복원하지 않는다.

이 설정은 Code OSS 호스트가 소유한 **앱 전체** 옵션이다. Java에서 해제하면 DataGrip 창의 자동 복원도 꺼지므로 두 모드에 같은 체크박스와 범위 설명을 표시한다. Java 창만 별도로 복원하는 정책에는 호스트의 창 상태에 Java/DataGrip 모드 메타데이터가 필요하다. 현재 `INativeHostService.getWindows()`와 저장된 창 상태에는 이 메타데이터가 없어서 Java 전용 옵션을 만들지 않았다. 또한 Code OSS의 `all`은 빈 창도 포함하고, 명시적 파일·프로젝트 경로로 시작하면 이전 창 복원 방식이 달라질 수 있다. 업데이트 직후에는 호스트가 설정과 관계없이 `all`을 선택한다. 이 차이를 숨기는 별도 재시작 처리는 추가하지 않았다.

`test/desktop-workbench.test.js`의 헤드리스 시험은 Java·DataGrip 양쪽 Settings에서 값의 단계적 편집, 취소, 적용, 재열기 반영을 확인한다. 원본 IntelliJ와 Rocketbrain 설치본에서 여러 Java·DataGrip 창을 연 뒤 종료·재시작한 결과는 Windows 잠금 해제 통보 후 직접 검증해야 한다.
