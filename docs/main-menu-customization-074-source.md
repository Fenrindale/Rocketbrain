# Main Menu 사용자 지정: 소스 후보

2026-12-04. [IntelliJ IDEA 2026.3 공식 메뉴·도구모음 설명](https://www.jetbrains.com/help/idea/2026.3/customize-actions-menus-and-toolbars.html)은 Settings → Appearance & Behavior → Menus and Toolbars에서 메뉴 항목의 Add, Edit Icon, Move Up/Down, Remove, Restore와 OK 적용을 안내한다. 이 소스 후보는 기존의 메뉴별 순서·추가·제거·복원·Apply/Cancel 경로에 Add Action 검색·범주 탐색과 기본 아이콘 선택을 연결한다.

Add Action에는 현재 Rocketbrain Main Menu에 등록된 보이는 명령만 나온다. File·Edit·View 등 루트와 중첩 메뉴별 목록을 열고, 검색하면 다른 범주도 찾는다. 메뉴 밖의 Code OSS·AI·내부 명령을 자동으로 끌어오지 않는다. 같은 명령이 여러 등록 메뉴에서 다른 이름으로 보이면 사용자가 선택한 등록 이름을 실제 메뉴와 재시작 후에도 유지한다. 저장된 이름이 어떤 등록 이름과도 일치하지 않으면 적용하지 않는다. 선택한 명령의 아이콘은 허용된 내장 아이콘 목록에서 고르며, 실제 메뉴 항목과 재시작 후 저장 상태에 반영된다. 저장된 알 수 없는 아이콘은 무시한다.

`test/desktop-workbench.test.js`는 검색·범주·선택한 등록 이름·실제 메뉴 명령·초안 취소·아이콘 적용·재시작·원래 아이콘 복원을 확인한다. Workbench 시험 **194/194**가 통과했다. 공식 설명의 사용자 지정 PNG/SVG 파일 Browse, 전체 JetBrains 액션 트리, 원본의 팝업 위치·초점·이미지 배치와 설치본 입력 결과는 이 후보에 포함되지 않았다. 현재 46개 선택 화면의 원본/설치본 수락 **0/322**, DB 공급자 수락 **0/357**은 그대로다.
