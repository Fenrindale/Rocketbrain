# Project View Mode 분리 창 소스 기록

2026-12-03 격리 IntelliJ IDEA 2026.3에서 Project 헤더 `Options > View Mode`의 다섯 행, Undock의 오버레이·포커스 복원, Float의 장식 없는 대화창, Window의 독립 프레임·닫기·재시작을 직접 확인했다. 단계별 근거와 미관찰 범위는 [직접 관찰 기록](idea-project-view-mode-direct-observation-20261203.md)에 있다. [공식 모드 설명](https://www.jetbrains.com/help/idea/2026.3/viewing-modes.html)도 비교 기준이다.

## 구현한 동작

- Project 옵션의 원본 순서대로 다섯 선택지를 활성화했다. `Alt+1`과 Project 버튼은 분리된 Project에도 연결했다.
- `Undock`은 Project 트리를 메인 창의 편집기 위 오버레이로 옮긴다. 다른 영역으로 포커스가 가면 닫고 Project 버튼으로 복원한다. `Move to`로 도킹 가장자리가 바뀌면 오버레이 위치도 갱신한다.
- `Float`와 `Window`는 고정 Code OSS `e6468682`의 [`IAuxiliaryWindowService.open`](https://github.com/microsoft/vscode/blob/e646868227c3e3a9e3f24277c8c7220be42c0be7/src/vs/workbench/services/auxiliaryWindow/browser/auxiliaryWindowService.ts)을 이용해 실제 보조 창을 연다. Float는 `frameless`와 드래그 가능한 자체 헤더, Window는 `nativeTitlebar`를 요청한다. 분리 호스트의 숨기기 버튼과 원래 Project 버튼의 복원 경로를 연결했다.
- [`ITreeView.show`](https://github.com/microsoft/vscode/blob/e646868227c3e3a9e3f24277c8c7220be42c0be7/src/vs/workbench/browser/parts/views/treeView.ts)를 통해 **한 트리 인스턴스**만 이동한다. native ViewPane이 다시 `show`·`layout`·`setVisibility`를 호출할 때도 분리 호스트 소유권을 지키며, native host가 새로 만들어지면 그 위치를 복원 대상으로 갱신한다.
- 창을 닫으면 트리를 native 컨테이너로 되돌리고, 선택 모드·열림 상태·창 크기와 위치를 프로필에 저장한다. 재시작에서는 Project 모델을 연 뒤 다시 호스트한다. 보조 창 생성 실패 시 이전 모드와 트리를 복구한다. 이전 호스트도 다시 열 수 없으면 Dock Pinned로 복귀한다.

## 소스 검증

`NODE_PATH=D:/Workspace/Rocketbrain/node_modules node --test test/desktop-workbench.test.js`: 112/112 통과. 분리 호스트 관련 시험은 Undock 포커스 닫기·복원, Float/Window 서비스 옵션·숨기기·재시작, 생성 실패 복귀와 이중 실패 시 도킹, 접힌 Project 트리 열기, native host 교체, 동시 호출의 단일 창 유지, Undock 가장자리 이동을 다룬다. 이는 모의 DOM과 서비스 검사이며 Rocketbrain 설치본의 OS 창 검증은 아니다.

## 남은 대조

Rocketbrain 격리 설치본에서 세 모드의 실제 OS 창·포커스·닫기·재시작을 대조해야 한다. 특히 Code OSS 보조 창 서비스의 `alwaysOnTop`은 전역 상단 고정이고 Float의 원본 `SunAwtDialog` 소유 관계를 구현하지 않는다. Float 메인 창 최소화·다른 앱 앞뒤 관계는 원본에서도 이번에 관찰하지 않았다. 현 소스는 트리 본문과 자체 Options·숨기기만 옮기며 원래 ViewPane의 나머지 헤더 작업은 보조 창에 없다. 상단 톱니의 별도 `View Mode…` 행도 같은 명령인지 관찰되지 않아 연결하지 않았다.
