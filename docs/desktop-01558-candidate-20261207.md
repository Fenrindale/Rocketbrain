# Desktop 0.155.8 격리 설치 후보

2026-12-07. [IntelliJ IDEA 2026.3 Home View 관찰](idea-home-view-menu-observation-20261207.md)에 맞춰 빈 Java Home의 `Quick Switch Scheme`을 중앙 일곱 항목 팝업으로 바꿨다. `Recent Files`는 중앙의 두 열 팝업으로, `Recent Locations`는 별도 중앙 팝업으로 열리게 했다. Home의 `Ctrl+E`와 `Ctrl+Shift+E`를 이 화면에 연결하고 프로젝트 화면의 기존 `Ctrl+E` 경로는 유지했다. 지원하지 않는 선택 항목과 Local History 이동은 비활성으로 표시한다.

Workbench **407/407**, 키보드 기본값 **35/35**, 명령 등록 **3/3** 시험이 각각 통과했다. 팝업 배치 수정 집중 시험 **1/1**도 통과했다. 확장 빌드와 VSIX 41파일의 내용·CRC 검사가 통과했고, 최종 VSIX SHA-256은 `76fb5b9bb7bffd3bdd6a8cfeb620872f2d601342aedad9e45ccded846d102e00`이다. 최종 설치 파일 `RocketbrainDesktop-0.155.8-win32-x64-setup.exe` SHA-256은 `839aa4a97af921d2c8074cf835f0f4e5eee319bd129d236775ce443c6310909a`다. 별도 폴더에 설치한 Desktop 0.155.8·내장 확장 0.305.6의 Workbench SHA-256 `7f986acdafb849e3a714768f942625ded4de7a6dbb4dff210ef41a469048b558`가 패키지와 일치했고 일반 등록 설치는 바뀌지 않았다.

Craft Anything CLI로 실제 설치본의 Home `View > Quick Switch Scheme`을 눌러 중앙의 일곱 항목을 확인했다. 첫 설치 후보에서 `View > Recent Files`, `View > Recent Locations`와 `Recent Files` 왼쪽의 `Recent Locations` 버튼을 눌렀다. 배치를 수정한 최종 격리 설치본에서는 Quick Switch 창 **160×218**, 실제 `Ctrl+E`로 연 Recent Files 창 **500×350**, 실제 `Ctrl+Shift+E`와 View 메뉴로 연 Recent Locations 창 **700×500**을 다시 확인했다. `Escape`로 닫혔고 최근 파일 창의 왼쪽 다섯 항목은 한 줄 높이로 정렬됐다. 입력과 화면 원본은 비공개 `research/captures/paired/rb-01558-*`에 보관한다.

현재 최근 파일과 최근 위치는 빈 목록 화면만 구현했다. 원본에서 확인한 Quick Switch의 Theme·View Mode·Zoom 후속 중앙 목록, 실제 최근 파일·위치 기록, 일부 선택 항목의 설정 결과는 아직 맞추지 못했다. 원본과 설치본의 창 크기와 언어가 달라 동일 조건 P0 화면 수락은 **0/322**다. 216행 기능표는 **구현 178·부분 21·미구현 6·호스트 제공 11**이고 IntelliJ 워크플로 그룹 **96/124**는 아직 검토 전이다. 전체 제품 동등성 진행률은 산정하지 않으며 공개 릴리스는 게시하지 않는다.
