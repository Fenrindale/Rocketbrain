# IntelliJ IDEA·DataGrip Home 배치 소스 수정

2026-12-05. Craft Anything CLI 0.6.1의 클린룸 창 캡처로 얻은 IntelliJ IDEA 2026.3 Home (`ev_917452990681ab909b6c5b88a3510c0b1203116b981df827443f1ad5542a6666`)과 DataGrip 2026.3 빈 `default` 프로젝트 (`ev_4a9e678fa1cca89b0d701700877d62d0b3dada3d1ce6eb6779898a3e51662e63`)를 기준으로 소스의 Home 배치를 다시 대조했다. 원본 PNG는 공개 제외된 `research/captures/idea-20261203-recheck.png`, `research/captures/datagrip-20261203-recheck.png`에 있다.

| 화면 | 원본 캡처에서 관찰한 구성 | 이번 소스 수정 |
| --- | --- | --- |
| IDEA 왼쪽 Home | Projects and Files 제목과 오른쪽 `…`, Open·New·Clone Repository, 분리된 Search projects 줄, 그 아래 최근 프로젝트 영역 | 별도 Recent Projects 제목줄을 제거했다. 기존 All Recent 명령을 제목줄의 `…`에 두고 검색 아이콘·입력 줄을 작업 버튼 바로 아래에 배치했다. 최근 프로젝트 항목 클릭과 검색 필터는 그대로 동작한다. |
| IDEA 중앙 Home | 중앙의 New Markdown File·Open File·Open Terminal, 아래쪽 Plugins·Theme | Plugins·Theme의 DOM 부모를 왼쪽 프로젝트 영역에서 중앙 Home으로 옮기고 아래쪽에 배치했다. 기존 명령 연결은 유지한다. |
| DataGrip 중앙 Home | New Agent Session·New Data Source·Online Help, 그 아래 Take a Quick Tour, 맨 아래 Plugins·Theme·Keymap | 푸터는 이미 아래쪽 절대 배치였다. 중앙 두 묶음의 수직 위치를 원본 캡처 방향으로 올렸다. |

`test/desktop-workbench.test.js`의 Home 경로 시험 242/242 통과, 확장 빌드 통과, 공개 파일 감사 4,237개 파일에서 실패 0건이다. 시험은 DOM 부모·순서, 검색, 최근 항목, 버튼 명령 연결을 검사한다.

원본 캡처는 한 화면 크기·한 상태를 보여 준다. 원본의 제목줄 `…` 팝업 내용, 다른 해상도·테마, Rocketbrain 설치본의 실제 픽셀 위치와 클릭 결과는 이번 소스 시험으로 확인하지 않았다. 새 원본/설치본 입력은 사용자의 Windows 잠금 해제 알림 전까지 수행하지 않았다.
