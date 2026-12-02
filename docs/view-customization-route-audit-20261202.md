# View 설정: 현재 Rocketbrain 진입 경로 대조

2026-12-02 소스 `desktop/workbench/rocketbrainTitlebar.ts`와 IntelliJ IDEA·DataGrip 2026.3의 공식 문서 요구를 정적으로 대조했다. [IntelliJ 10개 상태 전환](idea-view-customization-20261202.md)과 [DataGrip DG-095의 15개 상태](datagrip-functional-inventory-20261202.json)를 기준으로 한다. 이 표는 현재 설치본에서 버튼을 누른 결과가 아니다. 원본 앱에서 직접 누른 결과도 이 범위에서는 없다.

| 원본의 작업 | Rocketbrain 현재 소스에서 찾은 경로 | 아직 판정할 부분 |
| --- | --- | --- |
| View > Appearance의 Toolbar·Status Bar·Tool Window Bars·Navigation Bar | View > Appearance에 대응 메뉴 명령이 선언돼 있다. Toolbar·Status Bar·Tool Window Bars는 별도 상태 저장 코드를 사용하고, Navigation Bar는 `breadcrumbs.toggle`에 연결된다. | 원본과 같은 위치·설정 세부값·취소·재시작 결과 및 Navigation Bar의 하위 옵션은 설치본 비교가 필요하다. |
| Main Menu 배치 3종 | `workbench.action.toggleMenuBar` 한 명령이 메뉴에 연결된다. | Hamburger, Main Toolbar 병합, Toolbar 위 표시의 세 선택·적용 결과는 현재 소스 경로에서 확인되지 않았다. 다른 코어 경로 존재 여부와 설치본 화면을 확인해야 한다. |
| Tool Window Bars 이름, widescreen·좌우 side-by-side, 창별 크기 기억 | titlebar 파일에는 바 전체와 single-bar 토글, 도구창 이동·숨김, 모드별 레이아웃 스냅샷 경로가 있다. | 이름 표시, widescreen, 좌·우 side-by-side, 창마다 다른 크기 옵션의 동등한 진입·저장 결과는 추적되지 않았다. |
| Dock Pinned/Unpinned, Undock, Float, Window | 도구창 버튼의 이동·숨김과 레이아웃 저장·복원 경로가 있다. | 다섯 View Mode의 창·포커스·덮기 동작은 개별 구현·설치본 검증이 필요하다. `databasePinnedTools`는 DataGrip의 Dock Pinned 모드와 동의어로 취급하지 않는다. |
| Layout 저장·전환·기본 복원 | `saveNewLayout`, `saveCurrentLayout`, `quickSwitchLayout`, `resetToolWindowLayout` 명령이 등록돼 있다. | 원본의 Save Changes, Apply, Rename/Delete, Default 제한, 크기·모드 저장 범위와 설치본 결과를 비교해야 한다. |
| Full Screen·Zen·Distraction Free·Presentation·Compact | `quickSwitchViewMode`와 해당 전환 명령이 선언돼 있다. Compact는 `localStorage`에 저장된다. | 각 모드의 메뉴·툴바·도구창·편집기 표시와 종료 후 원상 복원은 미검증이다. |
| Settings의 팝업 토글 유지·Apply/OK/Cancel | titlebar 파일의 View 메뉴 토글 등록은 확인된다. | 원본 Settings 대화창의 토글 연속 입력, 팝업 닫힘 조건과 Apply/OK/Cancel 결과에 대응하는 흐름을 아직 찾지 못했다. |
| 메뉴·툴바 액션 추가·순서·아이콘·Restore | Quick Switch와 레이아웃 저장 명령은 있다. | 액션 자체의 추가·재배치·아이콘 변경·기본 복원은 별도 요구 `IDEA-OFFICIAL-GAP-118`과 DataGrip 메뉴 사용자 구성 후보로 추적한다. |

다음 검수는 원본 설치본과 Rocketbrain 0.28.1의 같은 상태에서 메뉴를 직접 열고 선택·취소·재시작한 결과를 한 행씩 연결한다. 정적 명령 등록만으로 기능 완료나 화면 동등성을 판정하지 않는다.
