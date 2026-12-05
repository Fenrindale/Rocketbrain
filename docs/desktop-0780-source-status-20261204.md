# Desktop 0.78.0 소스 상태

2026-12-04. 내장 확장은 **0.229.0**이다. 아래 결과는 소스·일회용 서버·[CI 수정 후보의 격리 설치 해시 대조](desktop-0780-ci-fixed-candidate-20261204.md)다. IntelliJ IDEA·DataGrip 2026.3과 Rocketbrain 설치본의 같은 입력 수락은 아직 없다.

## 연결한 경로

- DataGrip Database Explorer의 `View Options > All Namespaces`에서 미인트로스펙션 스키마를 회색 행으로 표시하고, 선택한 행의 Refresh·Ctrl+F5로 해당 스키마를 선택한다. `N of M`은 데이터 소스 행에 표시한다. 첫 500개 이후는 사용자가 `More namespaces…`를 눌러 불러온다. [범위](datagrip-all-namespaces-078-source.md)
- `Data Sources and Drivers > Schemas`에서 저장·연결된 MySQL/MariaDB 소스의 가시 스키마를 체크한다. Test·Cancel은 선택을 저장하지 않고 Apply·OK에서만 반영한다. [범위와 서버 시험](datagrip-schemas-tab-078-source.md)
- 첫 실행의 Visual Studio Code 설정 가져오기에서 지원 편집기 값을 항목별로 선택한다. Back·Escape·Cancel은 미리보기를 폐기하고, 선택하지 않은 값은 적용하지 않는다. JetBrains ZIP 전체 구성요소와 수동 가져오기 창은 아직 연결되지 않았다. [차이와 남은 요구](idea-datagrip-settings-import-gap-078.md)
- Gradle 모델 가져오기가 실패했을 때 사용자가 명시적으로 선택하면 앱 데이터에 **별도** JDT 소스 인덱스를 만든다. 합성 2모듈 시험에서 열린 호출부에서 미개방 모듈의 원본 선언 URI로 이동했다. 복구 모드는 빌드 모델·의존성·동적 source set을 재현하지 않으며 사용자가 분리할 수 있다. [범위와 안전 조건](gradle-source-index-078-source.md)

## 확인한 범위

| 검사 | 결과 |
| --- | --- |
| Database Explorer의 All Namespaces·단축키 | 관련 소스 시험 42/42 통과 |
| Data Sources and Drivers Schemas | 데스크톱 UI 226/226, DB 소스 53/53 통과; 일회용 MySQL 8.4.13·MariaDB 11.4.8에서 각각 가시 스키마 조회, Test·Cancel 무변경, Apply 반영 확인 |
| 첫 실행 VS Code 설정별 선택 | 설정 가져오기·Workbench 233/233 통과 |
| Gradle 소스 인덱스 | Java 클라이언트·가져오기 관련 회귀 통과; 별도 JDT의 합성 2모듈 정의 이동과 원본 파일 목록·SHA-256 전후 동일 확인. 비공개 Enterprise 사본에서도 같은 모듈의 실제 호출에서 미개방 선언으로 이동했고 5,771개 파일의 전후 해시가 같음 |
| 실패 후 복구·격리 설치 | 별도 JDT 시작 실패 뒤 일반 Gradle/Maven import 복원 포함 Java 관련 19/19 통과; 원본으로 향하는 캐시 접합점 생성 전 차단. VSIX 41개 파일과 격리 설치본의 내장 확장·Workbench 해시는 영수증과 일치 |
| 일반 시험 묶음 | 통합 파일을 제외한 653개 파일의 3,602개 사례 중 3,286개 통과·315개 조건부 건너뜀·1개 실패. 실패한 일회용 MySQL 권한 사례는 단독 재실행 1/1 통과했으나 묶음 실패 원인은 미확정 |
| 공개 GitHub CI | 구현 커밋 `6964f321`의 8개 워크플로 성공. Windows 오프라인 시험 3,572건 중 3,233개 통과·339개 조건부 건너뜀·실패 0건; VSIX 빌드 성공. Dev Container 작업의 첫 Docker Hub 504는 해당 작업 재실행에서 통과 |
| 요구사항 원장 | 기존 기능 216행, 흐름 184개, 선택 P0 화면 46개·322관문, DataGrip 공급자 연결 357관문; 소스 판정 13개 제한적 경로·33개 부분 경로 |

비공개 Enterprise 사본은 Java 소스 루트 16개와 선언된 Gradle 모듈 17개 중 정적 검토 15개까지만 확인했다. 같은 모듈의 실제 호출 정의 이동은 별도 JDT에서 확인했지만, 다른 모듈로 향하는 호출 좌표를 찾지 못해 **실제 교차 모듈 이동은 미검증**이다. 원본 사용자의 모든 Java 파일에서 `Ctrl+클릭`이 실패한 원인도 미확정이다.

전체 기본 병렬 실행도 통과하지 못했다. Data Sources 대화상자 실서버 시험은 별도 재실행 3/3, 분산 스키마 조정자 시험은 별도 재실행 11/11이 통과했다. 병렬 실행 실패가 공유 자원 경쟁 때문인지는 확인되지 않았다. 묶음 실행에서 남은 일회용 MySQL 권한 시험의 임시 폴더 삭제는 자동 승인 검토가 차단해 보존했다.

원본·Rocketbrain 설치본의 동일 조건 수락은 화면 **0/322**, 공급자 연결 **0/357**이다. `All Namespaces`의 Quick Pick, Schemas 탭의 정확한 배치, Java 호버·클릭·대상 선택 팝업은 설치본에서 비교하지 않았다. 공개 Release에는 이 후보를 게시하지 않는다.

## 다음 판정

Windows 잠금 해제 통보 뒤 Craft Anything CLI로 IntelliJ의 Gradle 프로젝트 열기와 `Ctrl+호버/클릭`, DataGrip의 탐색기 View Options·Schemas 탭을 직접 조작한다. 같은 입력·화면 크기·시험 프로젝트와 DB를 격리 Rocketbrain 설치본에 적용하고 진입·조건·팝업·취소·오류·성공·재시작을 각각 기록한다. 첫 실행/수동 설정 ZIP 선택도 원본에서 관찰해 남은 구성요소 요구를 확정한다. 비공개 원시 화면·프로젝트·자격 정보는 공개 저장소 밖에 둔다.
