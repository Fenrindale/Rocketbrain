# Desktop 0.119.0 소스 상태

2026-12-05. 내장 확장 0.270.0. DataGrip의 세션 분배 설정을 MySQL·MariaDB 중앙 Data Sources 창의 Options > Connection settings에 연결했다. 새 소스는 Single shared를 기본값으로 쓰고, 모드가 없는 기존 저장 소스는 종전 분배 방식을 유지한다. 연결 중 설정을 바꾸면 Apply Changes에서 No·Yes·Cancel을 선택한다. No는 기존 연결을 유지하고 다음 연결에 새 모드를 적용하며, Yes는 미커밋 트랜잭션 롤백 가능성을 알리고 해당 소스를 연결 해제한다. 내부 세션 표시 설정과 재시작 후 빈 세션 복원은 남아 있다.

소유 MySQL 8.4.13·MariaDB 11.4.8에서 세 모드의 콘솔·테이블·메타데이터 서버 연결 ID, 트랜잭션 유지, 명시적 재연결을 확인했다. 활성 탐색기와 같은 저장 소스의 콘솔·테이블을 열어 공유 연결을 확인했고, 테이블 탭을 닫아도 미커밋 트랜잭션과 연결 ID가 유지됐다. 단일 공유 세션의 테이블 조회 중 메타데이터가 같은 큐에 재진입해 멈추던 결함을 수정하고, 늦게 실행된 콜백이 큐를 우회하지 않는 회귀 시험을 추가했다. [세션 상세](datagrip-session-control-source-120.md)

Firebird Basic 공급자 경로는 중앙 General·Advanced 설정, 승인한 Jaybird JAR, Test·Apply·Cancel, 탐색기, F4 콘솔, 테이블·뷰 조회, Ctrl+Enter 결과에 연결했다. 실제 Firebird 5.0.4·Jaybird 6.0.7에서 연결·저장·메타데이터·조회·오류·연결 해제를 7/7 확인했다. 늦은 Connect가 새 선택을 덮지 못하게 했다. 단순 SELECT 제한은 쓰기 차단 보증이 아니며 최소 권한 계정이 필요하다. [Firebird 범위](datagrip-firebird-basic-provider-120.md)

통합 소스·헤드리스 화면 시험은 **360/360** 통과했고 VSIX **41개 파일**의 내용과 CRC를 확인했다. Firebird General 폼의 도달 불가를 고쳤다. CockroachDB TLS/CA 폼은 렌더링 시험에서 이미 표시되어 코드를 바꾸지 않았다. [Ctrl+클릭 읽기 전용 진단](java-ctrl-click-120-readonly-diagnosis.md)은 등록 0.59.0과 격리 0.118.0의 제스처 바이트 차이를 기록하지만 사용자 클릭 실패의 원인을 확정하지 않는다.

이번 변경으로 51개 공급자 계열의 제한된 중앙 어댑터는 **12**, 별도 MongoDB 경로는 **1**, 전용 경로가 없는 계열은 **38**이다. 이는 공급자 완료 수가 아니다. 216행 기존 분류 **구현 182·부분 16·미구현 6·호스트 제공 12**는 변경하지 않았다. 원본·설치본 동일 입력 수락은 선택 P0 화면 **0/322**, 공급자 **0/357**, 키맵 **0/400**, 별도 제안 팝업 **0/14**다. Windows 잠금 해제 완료 통지를 받지 못해 원본 IntelliJ·DataGrip과 Rocketbrain 설치본에 입력하지 않았다.
