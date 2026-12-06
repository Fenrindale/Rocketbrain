# Desktop 0.141.0 소스 상태

2026-12-06. 내장 확장 0.291.0. [가져오기·열기 수명주기 재점검](import-open-lifecycle-audit-141.md)의 우선 공백을 기준으로 소스 경로를 추가했다.

- IntelliJ 기존 소스의 중첩 모듈 `.iml` 충돌도 마법사에서 Yes/No/Cancel로 검토한다. 교체 전 백업과 실패 시 복원을 연결했다. 루트 `.idea`·`.iml`의 이전 경로를 확장한 것이며, 원본 UI와 설치본의 화면 대조는 아직 없다.
- Gradle 도구창의 Link에 이어 Unlink·Relink를 연결했다. Windows 짧은 경로와 실제 경로가 같은 물리 루트를 가리키면 동일 프로젝트로 취급한다. 프로젝트별 Gradle 설정과 원본 화면 일치는 아직 확인하지 않았다.
- [Eclipse 격리 모델](eclipse-isolated-model-141.md)은 원본 `.project`·`.classpath`를 보존한 채 실제 JDT에서 main/test 소스, JAR, 정의 이동 및 재시작을 확인했다. 이는 **제품에 연결되지 않은 엔진 시제품**이다. 기본 자동 탐색이 원본을 변경할 수 있어 일반 가져오기 성공으로 세지 않는다.
- [DataGrip 프로젝트 XML](datagrip-project-xml-first-open-141.md)은 Rocketbrain 상태가 없는 첫 열기에서만 엄격한 안전 부분집합을 읽는다. 단순 로컬 단일 호스트 MySQL/MariaDB 연결의 비밀 없는 메타데이터만 복원한다. 기존 Rocketbrain 기록을 우선하고 원본 XML을 수정하지 않는다. `db-forest-config.xml` 폴더 배치, 다른 공급자, 고급 JDBC 옵션과 비밀번호는 가져오지 않는다.
- 프로필 SQL 콘솔 파일은 앱 저장소에 소스별로 보존한다. 같은 프로필 재시작 시험과 잘못된 내용 거부 시험을 통과했다. SQL Draft는 별도 상태이며, 전역 설정 ZIP과 프로필 간 복사는 아직 연결되지 않았다.

집중 소스 시험 **68/68**, Desktop 관련 Workbench 시험 **66/66**, 실제 Eclipse/JDT 격리 모델 시험 **1/1**, 확장 빌드가 통과했다. [격리 설치 후보](desktop-01410-package-candidate-20261206.md)의 VSIX·설치 파일·설치된 Workbench 내용도 해시로 확인했다. 이번 변경으로 216행의 **구현 182·부분 16·미구현 6·호스트 제공 12** 분류를 올리지 않았다. 기존 분류는 제품 동등성 점수가 아니다.

Windows 잠금 해제 완료 통지 전이므로 Craft Anything CLI로 원본 IntelliJ·DataGrip과 설치본에 같은 입력을 주지 않았다. 쌍 수락은 P0 화면 **0/322**, 공급자 연결 **0/357**, 선정 키맵 **0/400**, 별도 팝업 **0/14**다. 다음은 공개 Java 표본의 Ctrl 호버·Ctrl+클릭과 가져오기·DataGrip 프로젝트 복원의 버튼, 팝업, 취소, 재시작을 원본과 설치본에서 같은 조건으로 대조하는 것이다.
