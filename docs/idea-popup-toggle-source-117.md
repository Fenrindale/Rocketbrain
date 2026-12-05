# 체크 메뉴 팝업 유지: 0.117 소스 범위

2026-12-05. `P0-SCREEN-001` Project Options의 닫기·재열기 흐름과 연관된 View 설정 소스 점검. 원본·설치본 동일 입력 수락 결과가 아니다.

## 교차 근거

- [IntelliJ IDEA 2026.3 Appearance](https://www.jetbrains.com/help/idea/settings-appearance.html)는 `Keep popups open for toggle items`를 켜면 메뉴의 체크 항목 변경 후 메뉴가 열린 채 남고, 다른 UI로 포커스를 옮기거나 Escape를 누르면 닫힌다고 설명한다.
- 저장된 [Craft Anything CLI 관찰](idea-view-settings-cli-followup-20261203.md)은 원본 Project 헤더 Options에 체크된 `Group Tabs` 행과 View Mode 하위 메뉴의 Escape 결과를 기록했다. **Group Tabs 클릭 결과와 해당 설정의 원본 기본 체크 상태는 관찰하지 않았다.** 원시 PNG 일부도 현재 보관 경로에 없어 당시 기록과 설치본 동일 입력 시험을 구분해야 한다.
- 기존 Rocketbrain 소스는 Settings에 이 설정이 없고, Project `Group Tabs`, DataGrip Explorer `Show Toolbar`, Database 도구창 바 `Show Tool Window Names`의 커스텀 체크 메뉴를 누를 때마다 닫았다.

## 구현과 한계

- Settings > Appearance & Behavior > Appearance에 이 체크박스를 추가했다. Cancel은 변경을 버리고 Apply/OK는 프로필에 저장한다. Rocketbrain의 기존 기본 닫힘 동작은 유지하며, 이것을 원본 기본값으로 주장하지 않는다.
- 활성화하면 위 세 커스텀 체크 메뉴가 토글 뒤 열린 상태를 유지하고 `aria-checked`를 즉시 갱신한다. Escape, 메뉴 밖 포인터, 메뉴 밖 포커스 이동은 팝업을 닫는다. 재열기와 새 창에서 저장 상태를 복원한다.
- 고정 Code OSS 1.143.1의 상단 네이티브 메뉴는 `Menubar`의 실행 전 닫힘을 체크 항목에 한해 건너뛴다. `MenuItemAction`의 생성 시점 체크 상태를 실행 후 다시 평가하고 열린 하위 메뉴의 체크 표시도 갱신한다. 현재 Rocketbrain View > Appearance > Main Menu의 세 위치 행, Navigation Bar의 세 위치 행과 Show Members, Code OSS가 같은 상단 메뉴에 남긴 체크 행에 적용된다. 기본 설정과 일반 명령 행은 기존 닫힘 동작을 따른다.
- Code OSS가 자체 생성하는 **다른 컨텍스트 메뉴**와 타 확장의 메뉴는 이 설정을 따르지 않는다. 메인 메뉴 위치 변경은 명령 자체가 메뉴의 배치나 표시 방식을 바꾸므로 팝업 유지 결과를 설치본에서 따로 확인해야 한다. 원본의 전역 메뉴 정책과 동일하다는 판정은 보류한다.

`test/desktop-workbench.test.js`에서 Settings 취소·적용, 세 커스텀 체크 항목의 유지·닫기, Escape·포커스 이탈, 새 창 복원을 확인했다. `test/native-toggle-menus.test.js`에서 네이티브 메뉴 기본 닫힘과 설정 활성화 분기, 일반 명령 구별, 저장소 오류 시 닫힘, source/compiled 변환 앵커를 확인했다. 고정 원본 Code OSS 소스 세 파일은 TypeScript로 파싱했고 원본 compiled 번들은 변환 뒤 ES 모듈로 파싱했다. **네이티브 메뉴를 실제 설치본에서 클릭한 수락 결과는 없다.** Windows 잠금 해제 완료 통지 전 원본 또는 Rocketbrain 설치본에 입력을 보내지 않았고 수락 게이트를 승격하지 않았다.
