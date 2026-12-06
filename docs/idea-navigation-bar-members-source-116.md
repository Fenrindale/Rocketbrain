# IntelliJ Navigation Bar의 Show Members 소스 계약

2026-12-05. IDEA-001 / P0-SCREEN-001 연관 View 흐름의 0.116 소스 후보. 원본·설치본 동일 입력 수락 결과가 아니다.

## 공식 요구와 기존 상태

[IntelliJ IDEA 2026.3 Menus and toolbars](https://www.jetbrains.com/help/idea/customize-actions-menus-and-toolbars.html)의 `View > Appearance > Navigation Bar` 설명은 위치 전환 외에 필드와 메서드 표시 옵션을 명시한다. [User interface](https://www.jetbrains.com/help/idea/guided-tour-around-the-user-interface.html)는 기본 Status Bar 위치, Top / Don't show 전환과 `Alt+Home` 포커스를 설명한다.

Rocketbrain의 기존 별도 Navigation Bar는 위치 세 가지와 포커스, 경로·심볼 세그먼트를 구현했다. 그러나 메뉴에는 필드·메서드 표시 항목이 없었고 활성 심볼 경로의 모든 하위 항목을 항상 표시했다.

## 0.116 소스 변경

- 기존 Navigation Bar 하위 메뉴에 `Show Members` 토글을 추가했다. 현재 표시 상태를 메뉴 체크 상태와 프로필 저장 값에 연결했다. 이전부터 표시하던 기본값은 유지한다.
- 옵션을 끄면 Java 문서 심볼의 메서드·생성자·필드·속성·함수 세그먼트를 숨긴다. 클래스와 프로젝트·폴더·파일 세그먼트는 그대로 남는다. 다시 켜면 활성 커서의 멤버가 복원된다.
- `test/desktop-workbench.test.js`는 메뉴 위치, 메서드·필드 각각의 실제 표시 변경, 다른 창의 저장 상태 복원을 검사했다.

공식 문서는 현재 설치된 IntelliJ의 옵션 기본 체크 상태와 팝업의 세부 배치를 확정하지 않는다. 원본·Rocketbrain 설치본의 동일 클릭·키 입력은 Windows 잠금 해제 완료 통지 뒤에 비교해야 한다. 이 변경으로 해당 수락 게이트를 승격하지 않는다.
