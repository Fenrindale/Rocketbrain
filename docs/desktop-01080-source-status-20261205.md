# Desktop 0.108.0 소스 상태

2026-12-05. 내장 확장 0.259.0. 원본 IntelliJ IDEA·DataGrip과 Rocketbrain 설치본의 같은 입력을 대조한 결과가 아닌 소스 후보 상태다.

| 대상 | 이번 소스와 백엔드 확인 | 남은 관찰·구현 |
| --- | --- | --- |
| DataGrip JDBC Log Settings | 데이터 소스 `Diagnostics > Show JDBC Log Settings…`에서 승인한 MySQL·MariaDB·PostgreSQL JDBC 드라이버의 JUL 이벤트 공급자·레벨·시각을 메모리에 최대 128건 기록한다. 소유 MySQL 서버에서 MySQL 드라이버 카탈로그와 이벤트 100건을 확인했다. MariaDB 드라이버는 이벤트 5건을 냈으나 로깅을 꺼도 같은 `S1009`로 카탈로그가 실패했다. | 원문 로그, 파일·추가 경로·사용자 JUL 구성, PostgreSQL 실서버, 원본·설치본 대화상자 입력. [범위](datagrip-jdbc-log-settings-source-107.md) |
| DataGrip Introspector diagnostics | 활성 MySQL·MariaDB 데이터 소스의 진단 메뉴에서 제한된 `dataSource.txt`, `introspector.txt`, `model.xml`을 만들고 알림에서 폴더를 연다. 소유 MySQL 8.4.13·MariaDB 11.4.8 서버의 메타데이터로 각 1/1 통과했다. | 원본 진단 파일의 정확한 형식·내용, 다른 공급자, 실패한 introspection 프로파일, 설치본 입력. [범위](datagrip-introspector-diagnostics-source-108.md) |
| Enterprise Spring Java | 비공개 저장소를 공개 트리 밖에 새로 복제해 JDT `ServiceReady`, Gradle 프로젝트 15개·소스 루트 44개·메서드 선언 응답 1건을 확인했다. | 모델은 부분 가져오기 상태다. 사용자 Clone 창·Java `Ctrl+클릭` 입력은 확인하지 않았다. [백엔드 기록](enterprise-ghe-live-backend-108.md) |

[DataGrip 추가 화면 6개 판정](datagrip-six-screen-source-delta-108.md)은 제한된 전용 경로 **4**, 부분 경로 **2**, 조사 범위에서 전용 경로 미발견 **0**이다. 여섯 화면의 설치본 동일 입력 수락은 **0/6**이다. IntelliJ 공식 고유 본문 **865/1,275**를 검토했다. DataGrip 미연결 공식 주제 **474/474**를 분류해 466개는 요구사항·후보 연결을 제안하고 8개는 적용 불가로 기록했다. 216행 기능표 집계 **구현 182·부분 16·미구현 6·호스트 제공 12**는 원본 제품 완성률이 아니다.

전체 오프라인 시험은 **3,858건 중 3,541 통과·317 조건부 건너뜀·실패 0건**이었다. 이 실행은 마지막 JDBC 드라이버 로깅·출력 상한 변경 전에 시작했다. 코드 검토에서 저장 MariaDB 프로필의 공급자 오표기와 수정된 JDBC 소스의 오래된 요약을 찾아 고쳤다. 수정 후 집중 시험 **59/59**, 소유 MariaDB 메타데이터 진단 파일 **1/1**, 두 JDBC 드라이버의 재실행 **1/1**, 확장 빌드를 확인했다. MySQL 드라이버의 카탈로그 성공은 켠 경우와 끈 경우에 명시적으로 검증한다. Craft Anything CLI의 clean-room 세션은 현재 대상·증거 **0건**이며 사용자의 Windows 잠금 해제 완료 알림 전 원본 및 설치본 입력은 보내지 않았다. P0 화면 **0/322**, 공급자 연결 **0/357**, 선택 키맵 **0/400**의 동일 입력 수락 수치는 그대로다.

[VSIX·Windows 설치 파일·격리 설치본](desktop-01080-package-candidate-20261205.md)의 버전과 내용 해시를 대조했다. 격리 설치는 등록 0.59.0을 변경하지 않았다. 패키지 일치는 화면 입력 검증으로 계산하지 않는다.

공개 PR #53의 소스 커밋 `27bbce8f`에서 CI **10/10**이 통과했다. Windows 오프라인 시험은 두 실행 모두 **3,831건 중 3,484 통과·347 건너뜀·실패 0건**이었다. 이 CI도 원본·설치본 동일 입력 수락으로 계산하지 않는다. Ctrl+클릭 기존 로그에는 클릭 시도·실행 버전이 없어서 현재 등록본의 실패 원인을 확정할 수 없다. [읽기 전용 조사](java-enterprise-user-blockers-readonly-audit-107.md)를 바로잡았고, [쌍 관찰 도구](clean-room-cli-paired-observation.md)는 오래 켜 둔 앱도 새 창 확인 시각과 고정된 PID·시작 시각으로 식별하도록 수정했다. 합성 확인 7/7이며 실제 앱 입력은 아직 없다.
