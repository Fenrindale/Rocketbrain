# Desktop 0.155.9 격리 설치 후보

2026-12-07. [IntelliJ IDEA 2026.3 Home View 관찰](idea-home-view-menu-observation-20261207.md)을 기준으로 `Quick Switch Scheme`의 Theme·View Mode·Zoom 후속 화면을 중앙 팝업으로 연결했다. Theme은 관찰한 아홉 행 중 설치본에 실제로 있는 High Contrast·Dark·Light만 선택할 수 있다. View Mode는 관찰한 여섯 행 중 기존 다섯 모드에 연결했고 Presentation Assistant는 비활성이다. Zoom은 70~200%의 아홉 값을 실제 `window.zoomLevel` 설정으로 저장한다.

집중 시험 **2/2**, Workbench **408/408**, 키보드 기본값 **35/35**, 명령 등록 **3/3**이 통과했다. 확장 빌드와 VSIX 41파일의 내용·CRC 검사가 통과했고 최종 VSIX SHA-256은 `12b5194ffac3ed3fb4d0c0eef6bc74860dbc740698a705a60abde558e6e84091`이다. 설치 파일 `RocketbrainDesktop-0.155.9-win32-x64-setup.exe` SHA-256은 `44f7b255ac2dcc7ec79c76c099e69c0d8f0a9d56c270575991728ab7e19b7eed`다. 별도 폴더에 설치한 Desktop 0.155.9·내장 확장 0.305.7의 Workbench SHA-256 `ad60ebe4479d783589155ffdef56b20dddb591b8f152882c5073ee9f628bc903`이 패키지 기록과 일치했고 일반 등록 설치는 바뀌지 않았다.

Craft Anything CLI로 실제 설치본의 Theme 아홉 행, View Mode 여섯 행, Zoom 아홉 행을 메뉴에서 직접 열었다. Theme의 Light를 선택하자 밝은 테마가 적용됐고 Dark로 복귀했다. View Mode의 Compact Mode를 켠 뒤 같은 메뉴로 껐다. Zoom의 110%를 선택하자 Home `Open` 버튼이 579×34에서 639×38로 커졌고 100%로 되돌리자 원래 크기로 복귀했다. Theme 팝업은 실제 `Escape`로 닫혔다. 화면·입력 원본은 비공개 `research/captures/paired/rb-01559-*`에 보관한다.

원본 IntelliJ에서는 공개 합성 Maven 프로젝트의 `Greeter.java`와 `App.java`가 `Ctrl+E` 최근 파일 창에 나타났고 `Recent Locations (1)`의 코드 미리보기에서 `Enter`로 파일 위치에 이동했다. Rocketbrain의 최근 파일·위치 팝업은 아직 빈 목록만 구현했다. Islands·Darcula 테마, Light with Light Header, Get More Themes, Presentation Assistant, Keymap·Layout 후속 화면과 원본 색상 동등성도 남아 있다. 원본과 설치본의 창 크기·언어가 달라 동일 조건 P0 화면 수락은 **0/322**다. 216행 기능표는 **구현 178·부분 21·미구현 6·호스트 제공 11**이고 IntelliJ 워크플로 그룹 **96/124**는 검토 전이다. 전체 제품 동등성 진행률은 산정하지 않으며 공개 릴리스는 게시하지 않는다.
