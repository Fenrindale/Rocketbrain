# Desktop 0.155.6 격리 설치 후보

2026-12-07. 0.155.5 후보의 [원본 Home File 관찰](idea-home-file-menu-acceptance-20261207.md)과 [설치본 검사](desktop-01555-candidate-20261207.md)를 이어받아 HTML 내보내기의 세 결손을 고쳤다. 줄 번호를 켜면 Monaco 복사 HTML의 중첩 구조를 가정하지 않고 줄마다 별도 요소를 생성한다. 파일 저장 후 시스템 브라우저 열기에 실패하면 저장 성공 사실과 실패 이유를 알린다. Java 프로젝트가 열린 상태의 Eclipse 내보내기는 빈 Home의 모듈 안내 대신 미지원 사실을 표시한다. Java 편집기 출력과 브라우저 실패는 소스 시험으로 확인했고 설치본에서 실제 내보내기를 실행한 결과는 아니다.

집중 HTML 시험 **3/3**, 최종 소스의 Workbench·키맵·명령 등록 회귀 시험 **443/443** 통과. 0.305.4 VSIX는 41파일의 내용과 ZIP CRC를 검증했고 SHA-256은 `36e04ecc61103bbb7928aa3a60f2d0e3d173fd0d9d2e20a0669271f3e346a79e`다. 설치 파일 `RocketbrainDesktop-0.155.6-win32-x64-setup.exe` SHA-256은 `8a040eef0f180e85a130ca067d1d9f3b24b55d441091103f8a766282d1faf7b1`다. 격리 설치본은 Desktop 0.155.6·내장 확장 0.305.4이고 Workbench SHA-256 `05c62664bb82670f74032e70ad6b4c808606e36ac766d3724e42e26e143ab295`가 패키지 기록과 일치했다. 처음 설치 시 이전 격리 시험 앱이 실행 중이어서 설치가 종료 코드 1로 끝났다. 해당 시험 앱만 닫고 새 폴더에 설치하자 성공했으며 일반 설치 등록은 바뀌지 않았다.

Craft Anything CLI와 대상 창 일치 검사를 사용해 0.155.6 설치본의 Home `File` 메뉴, `Export` 하위 메뉴 두 행, HTML 설정 대화상자의 세 옵션, 취소 후 복귀를 직접 확인했다. 실제 `Ctrl+Alt+Y` 키도 눌렀고 오류 알림 없이 Home에 머물렀다. 비공개 입력·화면 기록은 `rb-01556-home-file`, `rb-01556-home-export`, `rb-01556-home-export-html`, `rb-01556-home-html-cancel`, `rb-01556-home-reload-key`에 보관했다.

원본과 설치본의 창 크기·언어가 다르고, Java 편집기 결과물·브라우저 실패 알림·Eclipse 변환·프로젝트 Local History·Power Save Mode는 같은 조건의 설치본 검사로 수락하지 않았다. 동일 조건 P0 화면 수락은 **0/322**이며 공개 릴리스는 게시하지 않는다.
