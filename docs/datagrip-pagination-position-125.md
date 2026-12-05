# DataGrip 페이지 탐색 위치 소스 구현

2026-12-06. [DataGrip 2026.3 Data Editor and Viewer 설정](https://www.jetbrains.com/help/datagrip/2026.3/settings-tools-database-data-views.html)의 `Position of the grid pagination control` 네 선택지를 Data Editor 설정에 추가했다. MySQL/MariaDB 테이블 그리드에서 페이지 탐색줄을 그리드 하단 중앙·좌측·우측 또는 데이터 편집기 도구막대로 옮긴다. 설정 Apply 결과는 열린 그리드에도 전달된다. 테이블의 More 메뉴를 닫아도 페이지 이동과 페이지 크기 목록에 접근할 수 있다.

`test/data-editor-viewer-settings.test.js`의 헤드리스 Webview 시험은 네 위치의 실제 DOM·좌표, 페이지 이동·크기 변경 메시지, 설정 변경을 확인했다. `test/desktop-workbench.test.js`는 Settings Apply/Cancel과 저장값을 확인했다. 이 시험은 원본 DataGrip이나 Rocketbrain Windows 설치본에 입력한 결과가 아니다.

범위는 현재의 25~500행 MySQL/MariaDB 테이블 탐색이다. 공식 설정의 제한 없는 페이지 크기, SQL 편집기 안의 결과 페이지 켜기, 다른 DB 제공자의 표 데이터, 원본의 실제 팝업/버튼 좌표는 아직 대응 입력 검증이 없다. `DG-DV-017`의 소스 판정은 제한된 설정·런타임 연결로 바꾸되 같은 입력 수락은 0으로 둔다.
