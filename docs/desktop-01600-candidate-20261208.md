# Desktop 0.160.0 관리형 SQL 해석 모드와 설치 후보

2026-12-08. DataGrip 2026.3에서 관찰한 Playground·Script 전환과 [공식 해석 모드 설명](https://www.jetbrains.com/help/datagrip/run-a-query.html#resolve-modes)을 기준으로 구현했다. 설치본의 선택된 입력을 기록하지만 전체 화면 수락 기록은 아니다.

## 연결한 범위

관리형 MySQL·MariaDB SQL 콘솔에서 Playground는 문서의 시작 스키마를 사용한다. Script는 현재 구문보다 앞에 완료된 `USE`가 있으면 그 스키마를 사용한다. 선택 구문의 객체 완성·호버·문서 내 정의 해석에 이 모드를 적용한다. 필요한 스키마 메타데이터는 전용 읽기 세션에서 조회하며, 문서·세션·모드·연결이 바뀐 뒤 도착한 결과는 버린다. 모드는 `Ctrl+Enter`의 실행 범위를 바꾸지 않는다.

선택 구문은 `SELECT`·`WITH`·`INSERT`·`UPDATE`·`CALL`의 제한된 범위다. 앞선 구문이 불완전하거나 컨텍스트 변경 여부가 불명확하면 해석을 추측하지 않고 `unknown`을 반환한다. 128 KiB 또는 100구문을 넘는 문서, 동적 SQL, 물리 DB 객체 정의로의 이동, 쓰기 세션의 모든 변형은 이 후보의 수락 범위 밖이다.

저장된 데이터 소스에 전용 SQL 세션이 남았을 때는 편집 차단 메시지에 Database Explorer의 **Deactivate Data Source** 또는 Services의 세션 종료 경로를 표시한다. SQL 편집기 탭을 닫아도 서버 세션이 유지된다는 점도 명시했다. Windows에서 종료 신호를 받은 소유 MySQL·MariaDB 시험 서버를 계속 실행 중으로 오판하던 종료 판정도 고쳤다.

## 현재 검증 상태

통합 소스 빌드, 데스크톱·SQL·프로필 회귀 시험 **491/491**, 소유 MySQL 8.4.13·MariaDB 11.4.8의 관리형 콘솔 실서버 시험 **3/3**, 추가 정적 계약·종료 판정 시험 **3/3**이 통과했다. 게시 파일 감사와 P0 소스 재검사도 통과했으며, 원본과 설치본의 동일 조건 P0 수락은 별개다.

첫 확장 0.305.20 VSIX의 41개 파일 압축·내용 검사가 통과했다. SHA-256은 `faf59b1a0af9ec6d8c0664919219671670c7c9f68a0b47f1f006aaf285d17213`이다. 첫 Desktop 0.160.0 설치 파일은 `D:\Rocketbrain-CodeOSS\qa-package-01600-20261208\`에 만들었다. 설치 파일의 SHA-256 `d34a51815e58f045a5a61e0a76062c4202747f123204bc40caabee995ec3fc4b`, 크기 219142543바이트가 패키지 영수증과 업데이트 JSON에 일치한다. `D:\Rocketbrain-CodeOSS\qa-install-01600-20261208\` 격리 설치가 성공했고 설치된 Workbench와 내장 확장 매니페스트의 해시도 영수증에 일치한다.

화면 사용을 허락받은 동안 Craft Anything CLI로 첫 0.160.0 설치본의 소유 MariaDB 11.4.8 **Test Connection** 성공 문구를 확인했다. 관리형 콘솔에서 **View Parameters**를 눌러 별도 440×134 창과 값 입력·OK를 확인했다. 오른쪽 스키마 선택기에서 `information_schema`로 바꿨다가 시작 스키마로 돌아왔고, **Explain → Explain Analyse**가 하단 Query Plan을 열어 Operation·Params·Rows·Actual Rows·Raw Desc 열, `departments` 연산자 및 Property·Value 세부 표를 보였다. **Playground → Script** 메뉴 전환도 실제로 눌렀다. 모드별 객체 해석 결과는 설치본에서 아직 직접 비교하지 않았다.

이 화면 검사에서 상단 Explorer의 **More Actions → Disconnect Database**는 전용 세션을 닫지 않아 저장된 프로필 이름 변경이 차단됐다. 같은 데이터 소스 행 우클릭의 **Deactivate Data Source**는 `profile session closed`를 표시했고, 이후 같은 이름 변경이 저장됐다. 상단 메뉴와 실제 연결 해제 경로의 차이를 수정한 새 설치 파일의 재검사는 남아 있다. 원본 DataGrip에 남은 읽기 전용 SQL 초안은 편집기 내용이 관찰 도구에 드러나지 않아 안전하게 식별·정리하지 못했다.

이 차이를 고쳐 저장된 프로필을 선택했을 때 Explorer 상단에도 **Deactivate Data Source**가 나오도록 명령을 분기했다. 관련 메뉴·프로필·키맵 시험 **95/95**, 빌드, 게시 파일 감사가 통과했다. 수정된 VSIX SHA-256은 `2c2186936c6f4fcc4d325325cdce503d91c264fb89c11aa22be5af070bad0ecf`다. 두 번째 설치 파일과 업데이트 JSON은 `D:\Rocketbrain-CodeOSS\qa-package-01600-r2-20261208\`에 있으며 설치 파일의 SHA-256 `2e86a10ceb633df7e5aa82c2568a431fd9d89303ce218871bfe12d42353a970a`, 크기 219142355바이트가 영수증과 일치한다.

두 번째 격리 설치 `D:\Rocketbrain-CodeOSS\qa-install-01600-r2-20261208\`의 Workbench·내장 확장 매니페스트 해시가 영수증과 일치했다. 소유 MariaDB 11.4.8 연결 시험 뒤 저장된 데이터 소스에서 전용 SQL 콘솔을 열었다. 상단 **More Actions → Deactivate Data Source (Ctrl+F2)**를 실제로 눌러 `profile session closed`를 확인했고, 이어서 프로필 이름 변경이 저장됐다. 시험용 데이터 소스는 확인 후 UI에서 제거했고 시험 서버·임시 자격 증명·앱을 정리했다. 앞서 원본 DataGrip의 시험 콘솔에 남았던 `SELECT 1;SELECT 2;`를 화면에서 정확히 확인한 뒤 지우고 저장했다. 빈 편집기 화면을 다시 확인했다.

이전 0.159.0 격리 설치본에서는 소유 MariaDB 서버에 대한 **Test Connection**이 다시 성공했다. 저장된 프로필을 바꾸는 **OK**는 남아 있는 전용 SQL 세션 때문에 `Close this profile’s dedicated SQL sessions before editing or removing it.`을 표시하며 거부됐다. `console.sql` 편집기 탭을 닫아도 세션은 종료되지 않았다. 새 Parameters 창·스키마 선택기·Query Plan 표는 실제로 누르지 못했다. 해당 세션 종료 경로를 정리하고 사용자의 새로운 화면 사용 허락을 받은 뒤 설치본을 검사한다.

216개 기능표 분류는 **구현 178·부분 21·미구현 6·호스트 제공 11**로 유지한다. 원본과 설치본의 동일 조건 P0 수락은 **0/322**다. 설치본에서 모드별 객체 해석 결과와 원본의 전체 흐름을 동일 조건으로 비교하는 작업은 남아 있다. [Desktop 0.160.0 개발 채널 릴리즈](https://github.com/Fenrindale/Rocketbrain/releases/tag/desktop-v0.160.0)는 검증한 소스 커밋 `ae66934185ac4a0fe7bb33f707f974fd07264f57`에서 게시했다. 공개 설치 파일 SHA-256 `2e86a10ceb633df7e5aa82c2568a431fd9d89303ce218871bfe12d42353a970a`, 업데이트 JSON SHA-256 `43db3542464c0ec152747475cd25f7fb32525f8b017d92f37c514542026d203b`가 로컬 파일과 일치한다.
