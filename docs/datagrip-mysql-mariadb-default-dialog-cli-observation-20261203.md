# DataGrip MySQL·MariaDB 기본 연결창 CLI 관찰 (2026-12-03)

DataGrip 2026.3의 연결 없는 격리 `default` Home에서 Craft Anything CLI 0.6.1 `--clean-room --allow-run native-window-capture`를 공급자별로 새로 실행했다. 보조 CLI는 실행 파일 절대 경로·시작 시각·창 제목·PID와 HWND 소유를 확인하고 `Tab` 네 번·`Enter`로 `All Data Sources`를 열었다. 첫 행에서 MariaDB는 Down 19회(20번째 행), MySQL은 Down 23회(24번째 행)로 선택한 뒤 Enter를 보냈다. 선택 메뉴의 강조 행을 각각 촬영해 목표 공급자를 확인했다. 새로 나타난 같은 PID의 `SunAwtDialog` 한 개만 `PrintWindow`로 촬영했다. 원시 PNG·입력은 Git에서 제외한 `research/captures/datagrip-provider-config-20261203/{mariadb,mysql}/`에 있다. 사용자 프로젝트·DB·계정·서버 연결은 사용하지 않았다.

| 기본 General 화면 | MySQL | MariaDB |
| --- | --- | --- |
| 창·크기 | `Data Sources and Drivers`, 996×757 | 왼쪽과 같음 |
| 왼쪽 | Data Sources, Project Data Sources의 `@localhost`, Problems(숫자 없음) | Data Sources, Project Data Sources의 `@localhost`, Problems `1` |
| 위쪽 | Name `@localhost`, Color, Add comment | 왼쪽과 같음 |
| 탭 | General, Options, SSH/SSL, Schemas, Advanced; 오른쪽 Save as Template | 왼쪽과 같음 |
| Driver | `MySQL` 표시, 별도 Download 링크는 보이지 않음 | `MariaDB Not downloaded`, 오른쪽 Download 링크 |
| Connection type | `default`, `Unix Socket`, `URL only` | 왼쪽과 같음 |
| 연결 필드 | Host `localhost`, Port `3306`, User 빈칸, Database 빈칸(드롭다운 표시) | Host `localhost`, Port `3306`, User 빈칸, Database 빈칸(드롭다운 표시는 보이지 않음) |
| Authentication·Password | `User & Password`, Password 칸에 `<hidden>` 텍스트, Save `Forever` | 왼쪽과 같음 |
| URL | `jdbc:mysql://localhost:3306`, 아래 `Overrides settings above` | `jdbc:mariadb://localhost:3306`, 아래 `Overrides settings above` |
| 아래쪽 | Test Connection·MySQL, OK·Cancel·Apply | Test Connection·MariaDB, OK·Cancel·Apply; Apply가 흐린 색으로 보임 |

MySQL Craft 기록은 `ev_7089485efe5b175964312fee2276684b255f4a459fdcd0d42e7ab71148f1f3d7`, 선택 메뉴 SHA-256 `69085c193480e49a795265f0792842198dcf1abf01c6a1dc8fd6e62da90f897d`, 창 PNG SHA-256 `d4f8a640881d28b0c28ecb623edec2f039eceb1c70f95915769628fcc5d5b0aa`이다. MariaDB Craft 기록은 `ev_6ca8ed34bef6fd1051874af071ac0b100b1d8758d4b03be3cf1b5c82bd6412ef`, 선택 메뉴 SHA-256 `450e766c48ff203970da56b7e4228e9b5ff382f1a3f318cf82445e20fd2a9a10`, 창 PNG SHA-256 `0ef6c638b4905587ce56eb775dba4a280ad4fc47843d9ba61aad340f8dcaa292`이다. 각 실행 뒤 DataGrip 시험 프로세스는 0개였다.

`<hidden>`은 화면에 보인 글자일 뿐 저장된 비밀번호의 존재를 확인한 것이 아니다. Connection type·Authentication·Driver·Save의 **목록 내부**, 필드 변경·Download, Test Connection, OK·Apply의 결과는 관찰하지 않았다. Escape를 정확한 대화창 HWND에 게시했지만 400ms 뒤에도 창이 남아 있었으므로 **Cancel 결과도 미검증**이다. 프로그램 종료를 취소 버튼 결과로 대체하지 않는다. 이번 기록은 원본의 초기 화면과 위치에 한정하며 Rocketbrain 설치본과 같은 조건의 기능 비교는 별도 단계다.
