# Project 창의 Space 미리보기 (2026-12-03)

[IntelliJ IDEA 2026.3 Project 창 설명](https://www.jetbrains.com/help/idea/project-tool-window.html)은 파일을 선택하고 `Space`를 누르는 **파일 미리보기 팝업**과 `Behavior | Enable Preview Tab`의 **편집기 미리보기 탭**을 별개 동작으로 설명한다. [편집기 탭 설명](https://www.jetbrains.com/help/idea/using-code-editor.html)은 미리보기 탭의 파일 선택과 더블클릭 시 영구 탭 전환을 설명한다.

기존 Rocketbrain에서는 `Space`가 편집기 preview 탭을 열어 이 두 동작이 합쳐져 있었다. 이제 `Space`는 현재 Project 파일을 읽기 전용 선택 팝업에 보여 주고, `Esc`로 닫으면 편집기 탭을 만들지 않는다. 팝업에서 `Open in Editor`를 선택하면 파일을 일반 탭으로 연다. 팝업은 256 KiB 이하의 일반 로컬 텍스트 파일에서 처음 120줄까지 보여 준다. `Enable Preview Tab`을 켠 경우의 파일 단일 클릭은 편집기 preview 탭을 열고 같은 파일의 두 번째 클릭은 일반 탭으로 연다. 해당 옵션을 켜 둔 동안 단일 클릭 열기를 끄는 선택은 제한한다.

`node --test --test-reporter=dot test/project-window.test.js test/project-tree.test.js`에서 14개 검사가 통과했다. 검사에는 `Space` 취소 시 탭이 열리지 않는 조건과 미리보기 탭 더블클릭 결과가 들어 있다.

현재 팝업은 Code OSS의 Quick Pick을 쓰므로 IntelliJ의 파일 미리보기 팝업과 **배치·본문 렌더링·스크롤·강조 표시가 같지는 않다**. Project 창 전체 노드 메뉴, 설치본의 `Space` 입력, 원본과의 위치 비교도 아직 검증하지 않았다. P0-SCREEN-001은 계속 partial이다.
