# Desktop 0.81.0 소스 상태

2026-12-04. IntelliJ IDEA·DataGrip 2026.3 원본의 저장 화면과 Craft Anything CLI 0.6.1 `--clean-room` 보고서를 대조했다. 원본·Rocketbrain의 새 화면 입력은 Windows 잠금 해제 알림 전이라 하지 않았다.

- DataGrip 저장 화면에서 활성 데이터 소스의 `1 of 3` 배지는 이름 바로 옆에 있으며, `Click here to display other schemas` 안내가 이 위치를 가리킨다. 배지를 클릭한 뒤의 팝업과 결과는 저장된 기록에 없다. [관찰 범위](saved-ui-observation-boundary-081.md)
- Rocketbrain의 고정 Code OSS 트리 렌더러에 `N of M` 독립 버튼을 추가했다. 선택된 소스의 기존 스키마 명령을 정확한 트리 항목으로 실행하고 행 선택·펼침 입력과 분리했다. 비활성 소스의 Connect와 다른 행의 설명은 유지한다. 소스/컴파일된 번들 양쪽 패치, 관련 시험 28건과 Workbench 시험 230건이 통과했다. [소스 범위](datagrip-source-schema-count-081-source.md)
- 184개 추가 작업 흐름 중 선택 화면 계약에 연결된 것은 22개, 제한적 직접 소스 경로만 확인된 것은 22개, 화면·직접 소스 근거가 없는 것은 140개다. 이번에 15개 P1 항목의 부분 경로를 직접 소스와 시험 심볼로 추가했다. 이 분류는 기능 완료 또는 제품 동등성이 아니다. [재생성 원장](workflow-screen-traceability-050.json)
- DataGrip의 `Repair IDE`는 현재 Java 전용 명령으로 거부된다. 공식 절차와 소스의 차이를 별도 기록했다. [복구 누락](datagrip-repair-ide-source-gap-081.md)
- 51개 DB 공급자 중 중앙 연결 경로가 제한적으로 있는 계열은 8개, 별도 경로만 있는 계열은 1개, 공급자별 연결 경로가 없는 계열은 42개다. generic JDBC를 42개 계열의 구현으로 계산하지 않는다. [공급자 원장](datagrip-provider-source-matrix-063.json)

0.81.0/0.232.0 VSIX와 설치 파일, 격리 설치의 해시·버전 확인은 [설치 후보](desktop-0810-package-candidate-20261204.md)에 기록했다. 원본과 설치본에 같은 입력을 넣어 수락한 관문은 선택 P0 화면 **0/322**, 공급자 연결 **0/357**이다. 사용자 환경의 모든 Java `Ctrl+클릭` 실패 원인은 아직 확정되지 않았다. 다음 입력 순서는 Java Ctrl+클릭, Enterprise Clone→모델 가져오기, Project/View 배치, Data Sources and Drivers, SQL 콘솔→결과 그리드, `N of M` 배지다.
