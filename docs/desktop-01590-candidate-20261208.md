# Desktop 0.159.0 SQL 콘솔 화면 후보

2026-12-08. 이 후보는 [0.158.0 원본 관찰](desktop-01580-observation-20261208.md)에 기록한 DataGrip 2026.3의 진입점과 결과 화면을 기준으로 작성했다. 이번 작업 중 새 Windows 화면 조작은 하지 않았다. 사용자가 화면 사용 전에 묻도록 요청했으므로, 0.159.0의 설치본 대조는 허락을 받은 뒤에만 진행한다.

## 소스에 연결한 흐름

| 원본 진입점 | 0.159.0 후보 | 현재 한계 |
| --- | --- | --- |
| View Parameters | 관리형 SQL 콘솔의 440×134 별도 보조 창에서 OK로 값을 보관하고, 다음 Ctrl+Enter에서는 Execute·Close로 실행을 다시 확인한다. Escape·X·OS 창 닫기는 검토를 취소한다. | 실제 설치본의 창 크기·포커스·입력은 아직 대조하지 않았다. |
| Settings > Database > Query Execution > Execute | 정책 선택지를 연 상태에서 첫 Escape는 둘 다 남기고, 두 번째는 선택지만, 세 번째는 Settings를 닫는 경로를 소스에 연결했다. | 기본 Windows 선택지의 실제 중간 팝업 상태는 설치본에서 확인해야 한다. |
| File Resolve Mode | 관리형 SQL 도구줄의 Script·Playground 표시와 체크 메뉴를 연결했다. | 모드에 따른 객체 참조·완성 의미는 아직 연결되지 않았다. [DataGrip 공식 설명](https://www.jetbrains.com/help/datagrip/run-a-query.html#resolve-modes)에 따른 해석 모드로 취급하며 Ctrl+Enter의 실행 범위를 바꾸지 않는다. |
| 오른쪽 콘솔 스키마 선택기 | 저장 프로필 스키마와 `information_schema`를 고를 수 있다. 선택한 전용 물리 세션에 `USE`를 적용하고 `SELECT DATABASE()`로 확인하며, 연결을 다시 열면 프로필 기본 스키마로 돌아간다. | 임의 스키마 선택, 내성 확대, `Introspect schema` 배너 버튼은 미구현이다. |
| Explain Analyse > 하단 Query Plan | `Operation`·`Params`·`Rows`·`Actual Rows`·`Raw Desc` 표와 오른쪽 `Property`·`Value` 영역을 추가했다. 연산자 펼침과 선택, Raw·Flame Graph·Diagram 경로를 유지한다. | 실제 설치본에서 원본과 나란히 배치·크기·입력 결과를 대조하지 않았다. |

## 검증과 남은 수락

통합 소스 빌드, 데스크톱 시험 **422/422**, SQL·계획·정적 계약 중심 시험 **84/84**가 통과했다. 별도의 MySQL 8.4.13·MariaDB 11.4.8 실서버 관리형 콘솔 시험 **3/3**에서 스키마 전환, 재연결 후 복귀, 두 프로필의 EXPLAIN과 실측 계획을 확인했다. 게시 파일 검사는 1MiB를 넘긴 테스트를 분리한 뒤 실패 **0건**이다. 이 검사는 0.159.0 설치본 화면 수락을 뜻하지 않는다.

확장 0.305.19 VSIX의 41개 파일 압축·내용 검사가 통과했다. SHA-256은 `50b63e0eef6ff2e7246cb7a586fe146af421186b60b78fcce65d3271b75025a0`이다. Desktop 0.159.0 설치 파일의 SHA-256은 `cf4144263b0f6fdded5a1de786ecd8f6a80a1f5d4a22f222583575e80ca72615`다. 설치 파일과 영수증은 `D:\Rocketbrain-CodeOSS\qa-package-01590-20261208\`에 있다.

첫 격리 설치는 종료 코드 1로 끝났다. Inno Setup 로그에 기존 0.158.0 격리 QA 앱의 `AppMutex`가 실행 중이라 취소했다는 문구가 남았다. 사용자의 새 화면 사용 규칙에 따라 그 앱을 닫거나 새 설치본을 열지 않았다. 따라서 설치 성공·설치 파일 해시 대조·실제 버튼 입력은 아직 검증하지 않았다.

216개 기능표의 수는 **구현 178·부분 21·미구현 6·호스트 제공 11**로 유지한다. 원본과 설치본의 동일 조건 P0 수락은 **0/322**이며, 설치본 입력은 화면 사용 허락을 받은 뒤 별도 기록한다.
