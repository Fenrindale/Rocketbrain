# IntelliJ 프로젝트 닫기: 소스 경로

2026-12-06. [IntelliJ IDEA 2026.3 공식 문서](https://www.jetbrains.com/help/idea/2026.3/open-close-and-move-projects.html#close-projects)는 File | Close Project, File | Close All Projects, File | Close Other Projects의 위치와 범위를 설명한다.

Rocketbrain의 File 메뉴에 세 항목을 추가했다. 현재 프로젝트 닫기는 Code OSS의 `workbench.action.closeFolder`를 실행해 현재 창을 Home 상태로 돌린다. 다른 프로젝트 닫기는 네이티브 주 창 중 열린 작업공간이 있는 창만 대상으로 하며, 현재 창과 빈 Home 창은 제외한다. 모두 닫기는 다른 프로젝트 창을 차례로 닫은 뒤 현재 프로젝트를 닫는다. 저장되지 않은 작업의 닫기 확인이 취소되어 대상 창이 남아 있으면 뒤의 창은 닫지 않는다. 이전에 노출되던 Code OSS의 Close Folder/Workspace File 메뉴 항목은 같은 위치의 Close Project로 대체했다. DataGrip 모드에서도 Close Project는 동작하고, Close All/Other는 Java 모드에만 노출된다.

창 목록은 Code OSS의 `INativeHostService.getWindows({ includeAuxiliaryWindows: false })`를 사용한다. 이 목록에는 Rocketbrain의 Java/DataGrip 모드 식별자가 없어서, 각 열린 창에 `BroadcastChannel` 요청을 보내 현재 모드를 확인한다. 살아 있는 창이 보낸 Java 모드 응답과 닫기 직전의 창 목록을 모두 확인한 뒤에만 해당 창을 닫는다. DataGrip 창과 이미 사라진 창은 제외한다. 모드를 확인할 수 없는 창은 그대로 두고 알림을 표시한다. Close All에서는 확인 가능한 다른 Java 창만 닫고 현재 프로젝트는 남긴다. 닫기 요청 후 창 목록을 다시 읽어 취소를 확인하지만, 모드 응답과 실제 닫기 사이의 짧은 시간에 대상 창이 모드를 바꾸는 경쟁은 아직 막지 못한다.

원본 IntelliJ와 Rocketbrain 설치본의 파일 저장 확인창 및 여러 창 동작은 아직 비교하지 않았다. 특히 공식 문서는 Close Project를 프로젝트 창 닫기와 나란히 설명하지만, 현재 구현은 열린 Java 프로젝트 창 수에 관계없이 현재 창을 Home으로 전환한다. 원본 다중 창에서 File | Close Project를 눌러 창이 종료되는지 Home으로 바뀌는지 직접 관찰한 뒤 이 분기를 확정해야 한다. `test/desktop-workbench.test.js`의 헤드리스 시험은 메뉴 등록, 현재/다른/모두 범위, Home 창 제외, DataGrip 가드, 확인 불가·이미 닫힌 창 제외, 취소 후 중단을 확인한다.
