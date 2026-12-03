# Project 도구창 Undock·Float·Window 호스트 설계

## 확인된 경계

격리된 IntelliJ IDEA 2026.3에서 직접 확인한 것은 Project 헤더 `Options > View Mode`의 다섯 행과 기본 `Dock Pinned` 선택 상태뿐이다. **나머지 세 모드를 클릭한 뒤의 화면, 닫기·포커스·재시작 결과는 직접 확인하지 않았다.** [원본 관찰 기록](idea-view-settings-cli-followup-20261203.md)의 Git 제외 증거와 [JetBrains 공식 모드 설명](https://www.jetbrains.com/help/idea/2026.3/viewing-modes.html)을 구분해서 사용한다. 공식 설명상 Undock은 도구창 막대에 연결된 채 편집기 위에 나타나고 다른 도구창이 활성화되면 사라진다. Float는 메인 프로젝트 창과 함께 보이는 별도 떠 있는 창, Window는 독립 응용 창이다. 상단 톱니의 별도 `View Mode…`와 Project 메뉴의 관계는 아직 미확인이다.

현재 Rocketbrain의 Project 뷰는 확장의 `rocketbrain.project` 트리가 `workbench.view.extension.rocketbrain` 컨테이너에 들어간다. 기존 `IViewDescriptorService.moveViewContainerToLocation`의 목적지는 Sidebar·Panel·AuxiliaryBar 세 곳이므로, 이것만으로 Undock·Float·Window를 표현할 수 없다. 하지만 고정 Code OSS `e6468682`에는 [IAuxiliaryWindowService](https://github.com/microsoft/vscode/blob/e646868227c3e3a9e3f24277c8c7220be42c0be7/src/vs/workbench/services/auxiliaryWindow/browser/auxiliaryWindowService.ts)가 있으며 `open({ bounds, alwaysOnTop })`으로 실제 보조 OS 창과 렌더링 컨테이너를 만든다. [Electron 구현](https://github.com/microsoft/vscode/blob/e646868227c3e3a9e3f24277c8c7220be42c0be7/src/vs/workbench/services/auxiliaryWindow/electron-browser/auxiliaryWindowService.ts)은 창 ID와 네이티브 위치·상태를 관리한다. Code OSS의 [ITreeView](https://github.com/microsoft/vscode/blob/e646868227c3e3a9e3f24277c8c7220be42c0be7/src/vs/workbench/common/views.ts)는 `show(container)`, `setVisibility`, `layout`, `focus`를 제공한다. 이 메서드만으로 기존 ViewPane의 소유권을 안전하게 넘길 수 있는지는 아직 시험하지 않았다.

## 구현 구조

1. `ProjectViewModeController`가 `mode`, 마지막 도킹 위치·폭, 떠 있는 창의 bounds, 열림 상태를 한 곳에서 관리한다. 전환은 준비 성공 뒤에만 저장한다. 호스트 생성 실패 시 원래 Dock Pinned 화면을 유지한다. 메뉴 선택 표시, 도구창 버튼, `Alt+1`, 프로젝트 트리 선택·확장 상태는 같은 컨트롤러를 따른다.
2. `ProjectTreeHost`가 **같은 Project 트리 인스턴스**를 한 장소에만 렌더링한다. 먼저 고정 Code OSS 트리 뷰의 `ITreeView.show(container)`와 기존 ViewPane의 visibility/lifecycle 충돌을 합성 프로젝트에서 시험한다. 된다면 정상 도킹 호스트와 분리 호스트 사이에서 `show`·`layout`·`focus`를 전환한다. 충돌하면 Code OSS ViewPane 소유권 계층에 명시적인 rehost API를 추가한다. DOM 복제나 단순 선택 상태 변경으로 구현하지 않는다. 확장 코드가 `projectView.visible`을 조건으로 사용하는 파일 열기·선택·컨텍스트 명령도 분리 호스트에서 동일하게 작동하도록 연결한다.
3. Undock은 메인 창 내부에 가장자리 기준 오버레이 호스트를 두고 Project 트리를 그 안으로 이동한다. 편집기 가용 폭은 원래 도킹 폭만큼 복원한다. Project가 비활성화되거나 다른 도구창이 활성화되면 오버레이를 닫되 도구창 버튼은 유지한다. 메뉴 선택·`Alt+1`·버튼으로 다시 같은 호스트를 연다.
4. Float와 Window는 Code OSS 보조 창 서비스를 공통 기반으로 쓰되 창 소유 관계를 구분한다. Float에는 메인 프로젝트 창에 종속되는 표시·숨김·최소화 동기화를 추가한다. Window는 별도 창으로 열고 메인 창의 포커스·가시성 변화에 독립적으로 둔다. `alwaysOnTop` 하나만으로 Float를 구현하지 않는다. [Electron BrowserWindow의 parent/child 규칙](https://www.electronjs.org/docs/latest/api/browser-window)은 별도 상위 창 관계가 필요함을 보여 주므로, 보조 창 생성 경로의 네이티브 소유 관계를 확인해 필요한 작은 패치를 적용한다. 두 모드 모두 창 이동·크기 변경 후 bounds를 저장한다.
5. 창 닫기·프로젝트 전환·앱 종료 시 트리를 한 번만 도킹 호스트로 반환하고 이벤트·창 참조를 해제한다. **원본에서 떠 있는 창을 닫았을 때 어떤 View Mode가 선택되는지는 관찰 전까지 확정하지 않는다.** 프로필 재시작에서는 모드·bounds를 읽되 Project 모델이 준비된 다음에만 재호스트한다.

## 검증 순서

| 단계 | 판정 기준 |
| --- | --- |
| 원본 직접 관찰 | 격리 IDEA의 합성 프로젝트에서 Undock·Float·Window 각각을 눌러 화면 좌표, 편집기 공간, 포커스·다른 도구창·메인 창 최소화, 닫기, 재시작을 Craft CLI로 기록한다. 사용자 프로필은 사용하지 않는다. |
| 호스트 단위 시험 | Project 트리의 단일 소유권, 전환 실패 시 원복, 창 닫기·재시작 상태, 파일 열기·선택·컨텍스트 메뉴·키보드 포커스를 검증한다. |
| 실제 설치본 | 동일 합성 프로젝트에서 각 메뉴 행을 직접 누른다. Undock의 편집기 오버레이와 두 개의 실제 OS 창을 창 소유 PID·HWND로 확인하고, 필요하면 두 모니터에 이동한다. 원본에서 확인한 닫기·복원 흐름과 대조한다. |

## 0.42 소스 구현 상태

세 행은 이제 소스에서 활성화되어 있다. 같은 `ITreeView`의 DOM을 원래 ViewPane과 분리 호스트 사이에서 옮기고, Undock은 편집기 위 오버레이, Float·Window는 `IAuxiliaryWindowService`의 별도 OS 창을 사용한다. 창 닫기·모드 전환·프로필 재시작, 새 native container 렌더링, 동시 열기와 실패 복귀를 모의 시험했다. 자세한 범위는 [0.42 소스 기록](project-tool-window-detached-host-042-source.md)에 있다.

아직 원본 세 모드의 직접 클릭 결과와 Rocketbrain 설치본을 대조하지 않았다. Float의 `alwaysOnTop`은 전역 상단 고정이며 원본의 프로젝트 창 종속 동작과 동등하다고 볼 수 없다. 현재는 트리 본문만 재호스트하고 native ViewPane의 나머지 헤더 도구는 옮기지 않는다. 기능표의 동등성 완료는 설치본 대조 뒤 판단한다.
