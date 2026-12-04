# Java Show Usages 팝업: 소스 후보

[IntelliJ IDEA 2026.3의 사용처 검색 설명](https://www.jetbrains.com/help/idea/find-highlight-usages.html)은 `Ctrl+Alt+F7` 결과를 화면에서 옮길 수 있는 별도 창으로 표시하고, 현재 검색 범위와 전체 건수, 상단 필터, 처음 100개와 이후 100개씩 추가 표시, 단축키 재입력 시 기본 범위로 복귀를 설명한다.

Rocketbrain의 기존 Java·Kotlin·Spring 사용처 검색, 취소, 결과 세대 확인, 공급자 필터, 100개씩 추가, Find 창 전환, 이동 전 소스 재검증은 유지했다. Rocketbrain Desktop에서는 Code OSS Quick Pick 대신 Workbench DOM 팝업을 열고, 검색 결과를 확장 호스트에서 별도 명령 브리지로 갱신한다. 팝업 상단을 끌어 이동할 수 있고 Esc·바깥 클릭·닫기·Java 모드 이탈로 닫힌다. 결과와 경로는 `textContent`로 넣는다. Desktop 명령이 없는 일반 확장 호스트에서는 기존 Quick Pick을 사용한다.

합성 소스 시험은 Workbench의 이동·필터 버튼·행 이동·키보드 선택·닫기·오래된 갱신 거부와 확장 호스트의 범위·필터·추가 표시·Find 전환·취소·재검색을 확인한다. `Ctrl+Alt+F7`의 두 번째 바인딩은 DOM 팝업에 초점이 있어도 기본 범위로 돌아갈 수 있도록 팝업 가시 상태에 연결했다.

원본 IntelliJ 설치본의 이 화면은 아직 전수 관찰 색인 `P0-SCREEN-007`에 연결되지 않았다. 따라서 창의 정확한 위치·크기·포커스·드래그 동작과 Rocketbrain 설치본의 실제 키·마우스 입력은 동등성 완료로 판정하지 않는다. 원본·설치본 동일 조건 화면 수락은 여전히 **0/322**다.
