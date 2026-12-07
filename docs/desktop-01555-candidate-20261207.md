# Desktop 0.155.5 격리 설치 후보

2026-12-07. 원본 IntelliJ IDEA 2026.3 Home `File`을 직접 열어 `Export`와 `Local History`의 하위 항목 및 후속 화면을 관찰했다. 원본 `Export`에는 `Files or Selection to HTML…`, `Project to Eclipse…`가 순서대로 있으며, 각각 HTML 설정 대화상자와 모듈 내보내기 안내창을 연다. 원본 `Local History`에는 비활성 `History…`, 프로젝트 기록 창, 왼쪽 `Recent Changes` 도구창, 라벨 입력창의 네 경로가 있다. 원본 `Power Save Mode`는 체크가 바뀌는 토글이다. 개인 프로젝트 경로와 기록 내용은 비공개 화면 자료에만 남겼다. [Home File 관찰과 수락 기준](idea-home-file-menu-acceptance-20261207.md)

Rocketbrain Home의 `File > Export`에 원본 순서의 두 항목을 넣고 각 대화상자를 연결했다. HTML은 열린 파일 또는 선택 영역을 새 파일로 내보내며 기존 파일을 덮어쓰지 않는다. 줄 번호와 시스템 브라우저 열기를 연결했다. 빈 Home에서 HTML `Export`를 누르면 원본과 같이 창을 닫고 출력 폴더를 만들지 않는다. `Local History` 하위 메뉴는 원본의 네 항목과 구분선을 표시한다. 프로젝트 기록 창·왼쪽 최근 변경 패널·프로젝트 라벨 저장은 아직 없어 해당 항목을 비활성으로 두었다. 빈 Home에서 `Alt+Shift+C`가 다른 일반 선택기를 열던 연결도 제거했다.

`Reload All from Disk`와 Java 모드 `Ctrl+Alt+Y`를 연결했다. 열린 파일 중 저장되지 않은 편집이 없는 파일만 디스크에서 다시 읽고 탐색기를 새로 고친다. 빈 Home에서는 대화상자 없이 끝난다. 0.155.4 설치본에서 실제 키를 누를 때 서비스 접근 오류가 발견되어, 필요한 서비스를 비동기 작업 전에 확보하도록 고쳤다. 0.155.5에서는 동일 키와 `File` 메뉴 항목을 실제로 눌렀고 오류 알림 없이 Home으로 돌아왔다. 소스 시험에는 명령 서비스의 접근 수명이 끝난 뒤 다시 접근하면 실패하는 회귀 조건을 추가했다.

0.155.3 격리 설치본에서 `Export` 두 행·HTML 설정창·Eclipse 안내창과 `Local History` 네 행의 표시를 확인했다. 0.155.3 HTML 창은 마지막 옵션이 스크롤 아래로 잘려 실패했다. 간격을 조정한 0.155.4와 최종 0.155.5 설치본에서 세 옵션이 한 화면에 보이는 것을 확인했다. 0.155.5의 비공개 Craft Anything CLI·화면·입력 기록은 `rb-01555-home-reload-key`, `rb-01555-home-reload-menu`, `rb-01555-home-export-html-retry`, `rb-01555-home-html-cancel`에 있다. 키 입력 직후 메뉴줄이 키보드 초점을 가진 상태에서는 첫 `File` 클릭이 초점만 옮겼다. `Escape`로 그 상태를 닫고 다시 누르자 메뉴가 열렸다. 중간에 열린 가져오기 대화상자는 취소했으며 프로젝트를 가져오지 않았다.

0.305.3 VSIX는 41개 파일의 내용과 ZIP CRC 검사를 통과했고 SHA-256은 `7ab4a9fb88978ad58e92d7a055a8b5721f8fcdd131546ec3b36dbda2b2113424`다. 0.155.5 격리 설치 파일 SHA-256은 `ea204afe4cf8e1570add8341b136f014fa1f6ed6637c15a511bd61aad97488e0`다. 설치본 `product.json`은 Desktop 0.155.5·내장 확장 0.305.3이며 Workbench SHA-256 `03672a1557448aa73697599024c4c6737f9faae5c8b339fd98eae02dfe05f74d`가 패키지 기록과 일치한다. 일반 설치 등록은 격리 설치 전후 유지됐다.

Workbench·키맵·명령 등록 회귀 시험은 최종 소스에서 **442/442** 통과했다.

남은 범위는 HTML 디렉터리 일괄·클래스 링크·정확한 원본 구문 색과 도움말·기본 출력 폴더, 실제 Eclipse 프로젝트 변환, 프로젝트 단위 Local History 창·도구창·라벨 저장, 분석을 실제 중단하는 `Power Save Mode`다. 원본과 설치본은 현재 창 크기·언어가 달라 메뉴 좌표와 전체 화면 동등성을 수락하지 않는다. 동일 조건 P0 화면 관문 수락은 **0/322**이며 공개 릴리스는 게시하지 않는다.
