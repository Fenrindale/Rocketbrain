# Desktop 0.159.0 SQL 콘솔 화면 후보

2026-12-08. 이 후보는 [0.158.0 원본 관찰](desktop-01580-observation-20261208.md)에 기록한 DataGrip 2026.3의 진입점과 결과 화면을 기준으로 작성했다. 소스 구현·자동 시험은 화면을 사용하지 않고 진행했다. 설치본 조작은 사용자의 명시적인 화면 사용 허락을 받은 뒤 진행했고, 추가 입력은 새 허락을 기다린다.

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

첫 격리 설치는 종료 코드 1로 끝났다. Inno Setup 로그에 기존 0.158.0 격리 QA 앱의 `AppMutex`가 실행 중이라 취소했다는 문구가 남았다. 화면 사용을 명시적으로 허락받은 뒤 이전 **격리 QA 앱만** 닫고 같은 설치 파일을 다시 실행했다. `D:\Rocketbrain-CodeOSS\qa-install-01590-20261208\`에 설치가 성공했고, 설치된 Workbench SHA-256 `710bc2b5e257d113b55ad849a5f810a22ea7f946fc00e24d3a49dd3001ca5241`와 내장 확장 매니페스트 SHA-256 `e31aaed0825c67d42b0a0026727ff7ae1764b0bf0711470c19b2c80fd464e640`가 패키지 기록과 일치했다.

Craft Anything CLI로 설치본의 실제 **MySQL** 데이터 소스 버튼을 눌러 소유 MariaDB 11.4.8 시험 서버를 입력했다. **Test Connection**은 `Verified rocketbrain_fixture · 11.4.8-MariaDB`를 표시했고, **OK** 뒤 탐색기에서 `rb_qa_01590`를 선택해 **Open Dedicated Profile SQL Console**을 눌렀다. 열린 `console.sql` 탭의 SQL Console 줄에 **Explain**, **View Parameters**, **Playground**가 보였다. 이 단계에서는 새 팝업과 결과 표를 아직 누르지 않았으므로 동일 조건 수락에 포함하지 않는다.

추가로 허락받은 화면 사용 시간에는 소유 MariaDB 시험 서버에 대한 **Test Connection**이 다시 성공했다. 저장된 프로필의 **OK**는 남아 있는 전용 SQL 세션을 닫으라는 문구를 표시하며 변경 저장을 거부했다. `console.sql` 편집기 탭을 닫아도 해당 세션은 유지됐다. 따라서 Parameters·스키마 선택기·Query Plan 표 클릭은 수행하지 못했고, 시간이 끝나 화면 입력을 멈췄다.

216개 기능표의 수는 **구현 178·부분 21·미구현 6·호스트 제공 11**로 유지한다. 원본과 설치본의 동일 조건 P0 수락은 **0/322**이며, 설치본 입력은 화면 사용 허락을 받은 뒤 별도 기록한다.
