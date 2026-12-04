# Desktop 0.79.0 소스 상태

2026-12-04. 내장 확장은 **0.230.0**이다. 이 문서는 소스와 제한된 시험 결과를 기록한다. [회귀 수정 후 0.79 설치 후보](desktop-0790-ci-fixed-candidate-20261204.md)의 VSIX·설치 파일·격리 설치 해시는 확인했다. 원본 IntelliJ IDEA·DataGrip 2026.3과의 같은 입력 비교는 아직 끝나지 않았다.

## 이번 소스 범위

- Gradle 모델이 실패해 별도 JDT 소스 인덱스를 선택한 경우, Windows 문서 경로 별칭을 원본 파일의 실제 URI로 맞춰 정의 요청을 보낸다. 같은 물리 파일을 가리키는 여러 별칭의 문서 수명도 맞춘다. [범위](java-source-index-alias-079-source.md)
- Enterprise Clone 뒤 소스 인덱스 결과를 모델 가져오기 성공이나 일반 실패로 바꾸지 않는다. 같은 창의 안내와 새 창의 대기 기록에서 `source-indexed` 상태를 유지한다. 사용자가 인덱스를 분리한 뒤에만 일반 Gradle 모델 재시도를 제시한다. Java 소스 루트가 정적 검토에는 있지만 JDT 결과에 없으면 모델 완료 대신 결과 확인 상태를 유지한다. [범위](idea-clone-source-index-continuation-079-source.md)
- `File > Manage IDE Settings > Import Settings…`의 수동 경로에서 ZIP 파일 선택과 `Select Components to Import`를 분리했다. 기본 코드 스타일의 들여쓰기 스타일·너비만 선택할 수 있고, 다른 ZIP 구성요소는 존재를 표시하되 선택할 수 없다. 취소·원본 변경·설정 저장 실패의 복구와 결과 화면을 소스로 연결했다. [범위](manual-settings-components-079-source.md)
- 중앙 DataGrip Drivers의 저장된 사용자 JDBC 드라이버에서 이미 승인한 JAR 버전을 초안으로 고르고 Apply·OK 또는 Roll Back Changes·Cancel로 결정한다. 다른 승인 버전의 Test는 새 JAR 승인을 반복하지 않는다. 드라이버 변경과 기존 데이터 소스 재지정을 한 번에 Apply하면 부분 저장 전에 거절한다. 변경 후 기존 사용자 JDBC 소스는 해당 버전의 재지정과 Test를 요구한다. 공급자별 신규 연결 범위는 추가하지 않는다. [범위](datagrip-driver-version-079-source.md)

## 확인과 남은 판정

| 소스 검사 | 결과 |
| --- | --- |
| Clone·프로젝트 가져오기 상태 전이 | 관련 55/55 통과, Java Projects 포함 85/85 통과 |
| Java 소스 인덱스 경로 별칭 | 관련 8/8 통과; 합성 모듈·비공개 Enterprise 같은 모듈 JDT 근거는 0.78에서 확인 |
| 수동 설정 ZIP | ZIP·프로필 12/12, Workbench 229/229, 확장 빌드 통과 |
| 사용자 JDBC 버전 전이 | 드라이버·JDBC 관련 28/28 통과, 승인 JAR 모의 기록 사용 |
| 전체 오프라인 실행 | 수정 전 `53d01a5b`에서 3,618건 중 3,302건 통과·315건 조건부 건너뜀·1건 실패. Gradle의 기존 자식 모듈 관측을 `review-required`로 바꾼 회귀였고 GitHub Windows CI 두 작업도 같은 사례에서 실패 |
| Gradle 회귀 수정 | `0b8b9703`에서 기존 `existing-observation`과 미확정 기록을 보존. 관련 4개 파일 58/58, 확장 빌드 통과 |
| 회귀 수정 설치 후보 | VSIX 41개 파일과 별도 격리 설치본의 버전·내장 확장·Workbench 해시 일치. 실제 GUI 입력은 미검증 |
| 공개 GitHub CI | 코드 커밋 `0b8b9703`의 10개 작업 모두 성공. Windows 오프라인 시험 3,587건 중 3,248건 통과·339건 조건부 건너뜀·실패 0건 |

위 검사는 0.79 변경의 소스 경로다. 실제 Enterprise Clone, 전체 Gradle 모델·의존성·실행, 원본/설치본의 Ctrl+호버·클릭과 후보 팝업, 수동 설정 ZIP의 정확한 구성요소 위치, 드라이버 버전 UI·실서버 연결은 아직 확인하지 않았다. 사용자 환경의 모든 Java `Ctrl+클릭` 실패 원인도 미확정이다. 46개 선택 화면의 원본·설치본 동일 조건 수락은 **0/322**, DataGrip 공급자 연결은 **0/357**이다.

Windows 잠금 해제 통보 뒤 Craft Anything CLI로 원본의 해당 진입·선택·취소·오류·성공·재시작을 관찰하고, 같은 입력을 격리 Rocketbrain 설치본에 적용한다. 비공개 Enterprise 코드·자격 정보·원시 화면은 공개 저장소에 넣지 않는다.
