# Desktop 0.42.0 설치 후보 검사 (2026-12-03)

0.42.0은 이 기록 시점에 **공개 릴리스 전 통합 후보**다. 확장 0.196.0의 VSIX SHA-256은 `1b20743b2386a281c0a9b6150fbd55cd1bf20522968ad988164957057e3a641d`다. 설치 파일 `RocketbrainDesktop-0.42.0-win32-x64-setup.exe`는 218,516,587바이트, SHA-256 `8b27795ff792fe81e0b35d14ba0577fcae0a8d2b08e5e4c8b337bfc4b9ed0a7a`로 패키지 영수증에 적은 값과 실제 파일을 대조했다. 영수증 원본은 Git에서 제외한 `D:\Rocketbrain-CodeOSS\artifacts\desktop-0420-releasecandidate2-20261203\desktop-package-receipt.json`에 있다. `/RB_ISOLATED=1` 설치 폴더의 표식·제품 버전·내장 확장 0.196.0을 확인했고, 설치된 workbench SHA-256 `64d5bb8b9130357e9d2ef0cdba310a3053b9c8414b40b5f920ca7316e396a744`가 영수증과 일치했다. 기반 Code OSS 커밋은 `e646868227c3e3a9e3f24277c8c7220be42c0be7`이다.

## 설치본에서 누른 입력

- **Project View Mode:** Project 헤더 Options의 Dock Pinned·Dock Unpinned·Undock·Float·Window 다섯 행을 눌렀다. Dock Unpinned는 편집기 클릭으로 닫히고 왼쪽 Project 버튼으로 돌아왔다. Undock는 편집기 위 오버레이로 열리고 코드 클릭으로 닫혔으며 Project 버튼으로 다시 열렸다. Float는 별도 장식 없는 창으로 열렸고 Project 헤더와 트리가 보였다. 운영체제 창 크기는 456×927, 클라이언트 상단 여백은 0픽셀이었다. Window는 별도 네이티브 제목 표시줄 창 472×935, 상단 여백 31픽셀이었다. 정확한 Window HWND를 활성화하고 Alt+F4를 눌렀을 때 그 창만 닫혔고, 메인 창의 Project 버튼으로 다시 열었다. 같은 격리 프로필·프로젝트로 앱을 재시작하면 Window 모드의 별도 Project 창과 트리가 자동으로 복원됐다. 메인 POM 탭도 남았으며, 재시작 직후 활성 탭은 Java Setup이었다. POM 탭을 다시 선택해 내용을 확인했다. [원본 IntelliJ 직접 관찰](idea-project-view-mode-direct-observation-20261203.md)의 해당 모드 위치·크기·복원 흐름과 비교하는 근거다.
- **중앙 테이블 편집기:** 소유 MySQL 8.4.13과 MariaDB 11.4.8에서 각각 Database Explorer 테이블 한 번 클릭은 선택만 했다. F4는 SQL 텍스트 문서나 하단 결과 대신 중앙 데이터 탭을 열었고 다시 F4를 누르면 같은 탭을 사용했다. 셀 수정 뒤 탭을 닫고 다시 열면 초안 검토 화면이 나타났으며, `Resume Recovered Draft` 후 제출·커밋한 값을 별도 서버 연결에서 확인했다. SQL 콘솔 `Ctrl+Enter` 결과는 중앙 테이블 탭 아래의 Database Output에 남았다. [원본 DataGrip 직접 관찰](datagrip-central-data-editor-original-ui-observation-20261203.md)은 캐시된 테이블의 단일 클릭·F4·닫기·더블클릭·Alt+8 위치를 확인한 자료다.

화면·운영체제 창·입력·결과의 원시 기록은 Git에서 제외한 `research/captures/project-view-0420-releasecandidate2/project-modes-042-e0Xo0c/`, `research/captures/project-restart-0420-releasecandidate2/project-restart-042-qTalVJ/`, `research/captures/central-table-0420-installed-mysql/central-table-mysql-cmKwkK/`, `research/captures/central-table-0420-installed-mariadb/central-table-mariadb-h6KOvf/`에 있다. 각 폴더의 `assertions.json`과 `*.png`, Project 검사의 `window-alt-f4.json`·`window-restore-state.json`을 함께 대조했다.

## 아직 완료로 판정하지 않은 범위

원본 DataGrip의 MySQL 시험 서버가 이번 관찰 시점에 없어 연결이 거절됐다. 원본의 실제 행 그리드·셀 수정·커밋과 Rocketbrain의 두 실서버 편집은 **같은 조건에서 대조하지 못했다**. 원본은 연결 실패 뒤에도 중앙 테이블 탭과 오류를 유지하는데, 현재 Rocketbrain은 그 실패 경로에서 탭을 닫는다. 다른 DB 공급자, SQLite 데모·연관 행 미리보기, 모든 데이터 타입·오류·취소 흐름은 이번 설치본 검사 범위 밖이다.

Project의 Float는 원본의 `SunAwtDialog` 소유 관계 대신 Code OSS 보조 창을 사용한다. 메인 창 최소화·다른 앱 앞뒤 관계, Float와 Undock의 앱 재시작 결과, 다른 도구창의 모든 View Mode는 이번 설치본 검사에서 완료로 확인하지 않았다. Window 재시작에서 별도 창과 POM 탭은 복원됐으나 원본과 같은 편집기 활성 상태까지 확인된 것은 아니다. 이 검사는 216개 기존 기능표나 400개 키맵 전체의 재검증이 아니다. 동일 조건의 원본·Rocketbrain 일곱 관문 완주와 공급자별 51×7 연결 관문은 여전히 0건이다.
