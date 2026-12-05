# Desktop 0.115.0 소스 상태

2026-12-05. 내장 확장 0.266.0. 이 회차는 IntelliJ의 화면 진입점과 가져오기·테스트 흐름에서 소스로 재현한 결함을 수정했다. Windows 잠금 해제 완료 통지가 없어 Craft Anything CLI로 원본과 설치본에 입력을 보내지 않았다.

- [Gradle Create Test](idea-create-test-gradle-source-115.md)는 가져온 Java main/test 루트와 직접 선언된 테스트 의존성을 확인해 기존 대화창으로 연다. [Testing library](idea-create-test-library-source-115.md)는 관찰된 JUnit 5 또는 TestNG를 선택하고 미리보기·생성 파일에 반영한다. TestNG의 fixture와 annotation, 취소·오류·변경 후 재검사를 소스 시험으로 확인했다. 라이브러리 자동 설치, JUnit 3/4와 임의 빌드 선언은 이 경로에 없다.
- [Project Structure > Modules > Dependencies](idea-project-structure-dependencies-source-115.md)는 Java 엔진이 보고한 classpath/modulepath 항목을 순서대로 보여 주고 선택한 항목의 경로·종류를 표시한다. 빌드 의존성의 scope·export와 편집은 Java 엔진 모델에 없어 표시하거나 추정하지 않는다.
- [View > Appearance > Status Bar Widgets](idea-status-bar-widgets-source-115.md)는 고정 Code OSS 상태 표시줄의 실제 항목과 표시 토글·체크 상태를 연결한다. 원본의 모든 위젯과 순서·위치를 재현했다는 뜻은 아니다.
- [Enterprise Clone 알림](enterprise-clone-review-notice-115.md)은 확인된 Java 모듈과 소스 루트 수를 별도로 보여 준다. 기존 작업 사본의 15/15 모듈·15/16 루트 상태를 '모듈 없음'으로 잘못 설명하지 않는다.
- [Maven·Gradle Reload](idea-import-reload-after-build-edit-115.md)는 빌드 파일 수정 뒤 확인창에서 검토한 현재 파일 지문으로 재동기화한다. Reload All은 확인 후 앞 프로젝트가 동기화되는 사이 뒤 프로젝트 파일이 다시 달라지면 실행을 멈춘다.
- [Ctrl+클릭 읽기 전용 점검](java-ctrl-click-current-installed-readonly-115.md)은 0.114 격리 설치 파일에 Windows Java 링크 제스처 코드가 있음을 확인했지만, 사용자가 실패한 실행 파일·입력 단계·정의 응답을 특정하지 못했다. 이 회차에서 Ctrl+클릭 해결을 주장하지 않는다.
- [DataGrip 공급자 소스 대조](datagrip-provider-source-audit-115.md)는 공식 51개 계열 중 중앙 제한 경로 11개, 별도 MongoDB 경로 1개, 전용 경로 없는 계열 39개를 구분한다. 메뉴 표시와 범용 JDBC를 전용 공급자 구현으로 세지 않는다.

기존 Enterprise 작업 사본을 재사용한 Clone·Create Test·탐색·빌드 도구창 집중 시험 **65/65**, 통합 Workbench 시험 **311/311**, 소유 MySQL/MariaDB의 Data Sources 대화창 단독 시험 **3/3**, 확장 빌드는 통과했다. 0.115 Windows 설치 파일과 분리된 설치본의 Workbench·manifest·bundle 해시는 [패키지 기록](desktop-01150-package-candidate-20261205.md)에 남긴다. 전체 자동탐색 소스 시험을 한 번 실행했으나, 병렬 데이터베이스 시험 중 소유 MySQL fixture 준비가 120초에 시간 초과되어 중단했다. 같은 DB 대화창 시험을 단독 실행할 때는 MySQL·MariaDB가 모두 통과했다. 병렬 실행의 시간 초과 원인은 아직 특정하지 못했으므로 그 전체 실행을 통과 근거로 쓰지 않는다.

기존 216행 집계 **구현 182·부분 16·미구현 6·호스트 제공 12**와 공식 후보 **175개**는 변경하지 않는다. 이 숫자는 제품 동등성이 아니다. 원본·설치본 같은 조건으로 수락한 선택 P0 화면 **0/322**, 공급자 **0/357**, 선택 키맵 **0/400**, 별도 보조 팝업 제안 **0/14**를 유지한다. 26개 가져오기 분기 원장은 소스 확인 **4·부분 22**, 설치본 완료 **0**이다.
